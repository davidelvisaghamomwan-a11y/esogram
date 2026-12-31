import { dismissReadPushNotifications } from '@/lib/pushPresentation';
import { useNotificationStore } from '@/store/notificationStore';
import { freshSection, readBackgroundContent } from '@/lib/backgroundContentCache';
import { auth } from '@/lib/firebase';
/**
 * Direct message state (Zustand + AsyncStorage).
 *
 * One store holds every thread, message, note, draft and DM setting. Screens
 * read it with selectors and call the actions below; a sent message, a reaction
 * or a read state shows on every screen at once because they all read this
 * store.
 *
 * Text, photos, videos and voice notes are uploaded to R2 and committed to D1.
 * The Worker response decides the bubble state; failed transfers remain local
 * and can be retried from the message bubble.
 * When `EXPO_PUBLIC_DM_SOCKET_URL` is set, Socket.io events (`message:new`,
 * `message:read`, `typing`) do the same work through `lib/dm/realtime.ts`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ensureLaunchCleanup } from '@/lib/launchCleanup';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import {
  acceptMessageRequest,
  declineMessageRequest,
  fetchMessageRequests,
  saveThreadPrefs,
  sendVoiceNote,
} from '@/lib/chatApi';
import {
  DEFAULT_DM_SETTINGS,
  type DmMessage,
  type DmMessageKind,
  type DmNote,
  type DmSettings,
  type DmTheme,
  type DmThread,
  type DmThreadSummary,
} from '@/lib/dmData';
import { previewOf } from '@/lib/dm/format';
import { notifyRequest } from '@/lib/dm/notifications';
import { MAX_PINNED, muteLength, type MuteDuration } from '@/data/mockOrganize';
import { profileSessionReady, useProfileStore } from '@/store/profileStore';
import { useGiftStore } from '@/store/giftStore';
import { usePollStore } from '@/store/pollStore';
import { clearThreadMessagesRemote, deleteThreadMessage, deleteThreadRemote, fetchThreadMessages, fetchThreadTyping, fetchThreads, markThreadRead, openThread, postThreadMessage, postThreadMedia } from '@/lib/dmApi';
import { uploadMessageFile } from '@/lib/uploads';
import { isApiConfigured } from '@/lib/config';
import { generatePostLink, generateReelLink } from '@/utils/deepLink';
import { guardRestrictedAction } from '@/lib/restrictedActions';

/**
 * The Worker id for a thread, when it already has one. Device-created chats
 * (`dm-...`) get their real id on the first send or when threads sync.
 */
function workerThreadId(threadId: string): string | null {
  const thread = useDmStore.getState().threads.find((item) => item.id === threadId);
  if (!thread) return threadId.startsWith('dm-') ? null : threadId;
  if (thread.serverId) return thread.serverId;
  return threadId.startsWith('dm-') ? null : threadId;
}

/** Finds or creates the Worker thread, then remembers its id on the local chat. */
async function resolveWorkerThreadId(threadId: string): Promise<string | null> {
  const existing = workerThreadId(threadId);
  if (existing) return existing;
  const thread = useDmStore.getState().threads.find((item) => item.id === threadId);
  if (!thread || !isApiConfigured) return null;
  const peer = thread.kind === 'direct' ? thread.members.find((member) => member !== me()) : undefined;
  const peerId = peer ? useProfileStore.getState().users[peer]?.id : undefined;
  if (!peerId) return null;
  const serverId = await openThread(peerId);
  if (!serverId) return null;
  useDmStore.setState((state) => ({
    threads: state.threads.map((item) =>
      item.id === threadId ? { ...item, serverId } : item
    ),
  }));
  return serverId;
}

async function publishVoice(message: DmMessage) {
  try {
    if (!message.media) throw new Error('Missing recording');
    const target = await resolveWorkerThreadId(message.threadId);
    if (!target) throw new Error('No chat with this account');
    const saved = await sendVoiceNote(target, {
      uri: message.media, duration: message.durationMs ?? 0, requestId: message.id, caption: message.text,
    });
    useDmStore.setState((state) => {
      const rows = state.messages[message.threadId] ?? [];
      if (rows.some((row) => row.id === saved.id)) {
        return { messages: { ...state.messages, [message.threadId]: rows.filter((row) => row.id !== message.id) } };
      }
      return { messages: { ...state.messages, [message.threadId]: rows.map((row) =>
        row.id === message.id ? {
          ...row, id: saved.id, text: saved.body ?? row.text, media: saved.media_url, durationMs: saved.duration,
          createdAt: saved.created_at, status: 'sent' as const,
        } : row
      ) } };
    });
  } catch {
    useDmStore.setState((state) => ({
      messages: { ...state.messages, [message.threadId]: (state.messages[message.threadId] ?? []).map((row) =>
        row.id === message.id ? { ...row, status: 'failed' as const } : row
      ) },
    }));
  }
}

export type OutgoingMessage = {
  kind: DmMessageKind;
  text?: string;
  media?: string;
  /** GIPHY MP4 for a `gif` message. */
  gifMp4?: string;
  durationMs?: number;
  postId?: string;
  reelId?: string;
  storyId?: string;
  username?: string;
  locationId?: string;
  locationName?: string;
  /** Live location: the shared position and when the share ends. */
  latitude?: number;
  longitude?: number;
  liveUntil?: string;
  liveUpdatedAt?: string;
  call?: DmMessage['call'];
  /** Poll, question or quiz id for the interactive kinds. */
  interactionId?: string;
  replyToId?: string;
  noteRef?: DmMessage['noteRef'];
};

/**
 * A rich card whose data is already on the message (sticker glyph, gif media,
 * a place, a live position, a shared profile).
 */
function hasRichCardData(message: DmMessage): boolean {
  switch (message.kind) {
    case 'sticker':
      return Boolean(message.text);
    case 'gif':
      return Boolean(message.media) || Boolean(message.gifMp4);
    case 'location':
      return Boolean(message.locationId) || Boolean(message.locationName);
    case 'live_location':
      return Number.isFinite(message.latitude) && Number.isFinite(message.longitude);
    case 'profile':
      return Boolean(message.username);
    default:
      return false;
  }
}

/**
 * A rich card that references a poll, question, quiz or gift that already
 * exists in its local store, so the bubble can render it from the
 * interaction id.
 */
function hasLocalInteraction(message: DmMessage): boolean {
  if (!message.interactionId) return false;
  if (message.kind === 'gift') {
    return useGiftStore.getState().gifts.some((item) => item.id === message.interactionId);
  }
  if (message.kind === 'poll') {
    return usePollStore.getState().polls.some((item) => item.id === message.interactionId);
  }
  if (message.kind === 'question') {
    return usePollStore.getState().questions.some((item) => item.id === message.interactionId);
  }
  if (message.kind === 'quiz') {
    return usePollStore.getState().quizzes.some((item) => item.id === message.interactionId);
  }
  return false;
}

export type DmState = {
  threads: DmThread[];
  messages: Record<string, DmMessage[]>;
  notes: DmNote[];
  /** Thread id -> composer text that was not sent. */
  drafts: Record<string, string>;
  settings: DmSettings;
  recentSearches: string[];
  /** threadId -> usernames typing right now. */
  typing: Record<string, string[]>;
  /** Who is online right now (the brief's `onlineUsers`). */
  onlineUsers: string[];
  /** Set by the chat screen, so an incoming message is read at once. */
  activeThreadId: string | null;

  send: (threadId: string, payload: OutgoingMessage) => string | null;
  /** GET /api/threads — the inbox list from the Worker. */
  syncThreads: () => Promise<void>;
  /** GET /api/threads/:id/messages — fills one conversation. */
  loadMessages: (threadId: string) => Promise<void>;
  receive: (threadId: string, payload: OutgoingMessage & { senderId: string }) => void;
  retry: (threadId: string, messageId: string) => void;
  markRead: (threadId: string) => void;
  markSeenBy: (threadId: string, username: string) => void;
  setActiveThread: (threadId: string | null) => void;
  setTyping: (threadId: string, username: string, typing: boolean) => void;
  /** GET /api/threads/:id/typing — the server's live typers (AI story replies). */
  syncThreadTyping: (threadId: string) => Promise<void>;
  /** Start the countdown on a seen disappearing message. */
  armDisappearing: (threadId: string) => void;
  /** Remove the disappearing messages whose countdown has ended. */
  purgeVanished: (threadId: string) => void;

  toggleReaction: (threadId: string, messageId: string, emoji: string) => void;
  /** A new position for a live location the signed-in account is sharing. */
  updateLiveLocation: (threadId: string, messageId: string, fix: { latitude: number; longitude: number }) => void;
  /** End a live location share early. */
  stopLiveLocation: (threadId: string, messageId: string) => void;
  deleteMessage: (threadId: string, messageId: string) => void;
  unsendMessage: (threadId: string, messageId: string) => void;
  editMessage: (threadId: string, messageId: string, text: string) => void;
  toggleStar: (threadId: string, messageId: string) => void;
  togglePinMessage: (threadId: string, messageId: string) => void;
  forward: (messageId: string, fromThreadId: string, toThreadIds: string[]) => void;

  ensureThreadWith: (username: string) => string | null;
  /** Opens the Worker thread with one person, or creates it first. */
  openChatWith: (username: string) => Promise<string | null>;
  createGroup: (title: string, members: string[], avatar?: string) => string;
  renameGroup: (threadId: string, title: string) => void;
  setGroupAvatar: (threadId: string, avatar: string) => void;
  addMembers: (threadId: string, members: string[]) => void;
  removeMember: (threadId: string, username: string) => void;
  leaveGroup: (threadId: string) => void;

  acceptRequest: (threadId: string) => void;
  declineRequest: (threadId: string) => void;
  hideRequest: (threadId: string) => void;
  unhideRequest: (threadId: string) => void;
  /** Send a request to the Spam tab, with the reason the filter gives. */
  markRequestSpam: (threadId: string, reason?: DmThread['spamReason']) => void;
  /** Spam tab -> Requests: "Not spam". */
  unspamRequest: (threadId: string) => void;

  togglePinThread: (threadId: string) => void;
  toggleMuteThread: (threadId: string) => void;
  toggleArchiveThread: (threadId: string) => void;
  /** Pin, up to MAX_PINNED. Returns false when the top is full. */
  pinThread: (threadId: string) => boolean;
  unpinThread: (threadId: string) => void;
  /** Mute for a length of time, or forever. */
  muteThreadFor: (threadId: string, duration: MuteDuration) => void;
  unmuteThread: (threadId: string) => void;
  /** Archive also unpins: a chat cannot be both. */
  archiveChat: (threadId: string) => void;
  unarchiveChat: (threadId: string) => void;
  /** Timed mutes end by themselves; the inbox calls this on open. */
  clearExpiredMutes: () => void;
  unpinAll: () => void;
  unarchiveAll: () => void;
  unmuteAll: () => void;
  markUnread: (threadId: string) => void;
  deleteThread: (threadId: string) => void;
  clearMessages: (threadId: string) => void;
  setTheme: (threadId: string, theme: DmTheme) => void;
  /** Theme for both people: sets it, then adds the system line in the chat. */
  applyTheme: (threadId: string, theme: DmTheme, name: string, by: string) => void;
  /** Wallpaper for you only. `null` removes it. */
  setWallpaper: (threadId: string, wallpaper: import('@/data/mockThemes').WallpaperConfig | null) => void;
  setQuickEmoji: (threadId: string, emoji: string) => void;
  setNickname: (threadId: string, nickname: string) => void;

  setDraft: (threadId: string, text: string) => void;
  setSettings: (patch: Partial<DmSettings>) => void;
  addHiddenWord: (word: string) => void;
  removeHiddenWord: (word: string) => void;
  setNote: (text: string, emoji: string) => void;
  clearNote: () => void;
  addRecentSearch: (value: string) => void;
  clearRecentSearches: () => void;
  reset: () => void;
};

function initialState() {
  return {
    // Nothing is invented: a thread exists only after the app or the Worker
    // made it, so the inbox starts empty.
    threads: [] as DmThread[],
    messages: {} as Record<string, DmMessage[]>,
    notes: [] as DmNote[],
    drafts: {} as Record<string, string>,
    settings: DEFAULT_DM_SETTINGS,
    recentSearches: [] as string[],
    typing: {} as Record<string, string[]>,
    onlineUsers: [] as string[],
    activeThreadId: null,
  };
}

/** The signed-in handle. Read at call time so a rename does not break the store. */
function me(): string {
  return useProfileStore.getState().me;
}

function nowIso() {
  return new Date().toISOString();
}

/** Pinned threads first, then the newest activity. */
export function sortThreads(threads: DmThread[]): DmThread[] {
  return [...threads].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime();
  });
}

/** The values an inbox or request row needs, from one thread. */
export function summarizeThread(state: Pick<DmState, 'messages'>, thread: DmThread): DmThreadSummary {
  const handle = me();
  // A theme-change line is not a message: the row shows the last real one.
  const list = (state.messages[thread.id] ?? []).filter((item) => !item.system);
  const lastMessage = list[list.length - 1];
  const other = thread.kind === 'direct' ? thread.members.find((member) => member && member !== handle) : undefined;
  const mine = lastMessage?.senderId === handle;
  // The thread list can be newer than the messages saved on this device
  // (for example a reply sent from another phone). Prefer the server preview
  // until loadMessages fills the newer bubbles.
  const serverPreviewFresh = Boolean(thread.lastPreview) && Boolean(thread.lastPreviewAt) &&
    (!lastMessage || new Date(thread.lastPreviewAt ?? 0).getTime() > new Date(lastMessage.createdAt).getTime());
  const preview = serverPreviewFresh
    ? thread.lastPreview ?? previewOf(undefined)
    : lastMessage
      ? thread.kind === 'group'
        ? `${mine ? 'You' : lastMessage.senderId}: ${previewOf(lastMessage, mine)}`
        : previewOf(lastMessage, mine)
      : thread.lastPreview ?? previewOf(undefined);
  return {
    thread,
    lastMessage,
    other,
    name: thread.nickname || thread.title || other || 'Conversation',
    preview: thread.request && thread.requestIncoming !== false && !lastMessage ? 'Message request' : preview,
    online: Boolean(other && useDmStore.getState().onlineUsers.includes(other)),
    storyLike: lastMessage ? Boolean(lastMessage.storyLike) : Boolean(thread.lastPreviewLike),
  };
}

/** A direct thread that already contains exactly these two people. */
function findDirect(threads: DmThread[], handle: string, username: string): DmThread | undefined {
  return threads.find(
    (thread) =>
      thread.kind === 'direct' &&
      thread.members.length === 2 &&
      thread.members.includes(handle) &&
      thread.members.includes(username)
  );
}

/**
 * True when `username` does not follow the signed-in account. Instagram puts
 * those conversations in Message requests instead of the inbox.
 */
function isUnknownSender(username: string): boolean {
  const profile = useProfileStore.getState();
  return !(profile.following[username] ?? []).includes(profile.me);
}

/** Keep the inbox avatar current from the thread list's peer photo. */
function mergeThreadPeerAvatars(rows: { peer?: { username?: string | null; avatar_url?: string | null } | null }[]) {
  const state = useProfileStore.getState();
  const next = { ...state.users };
  let changed = false;
  for (const row of rows) {
    const username = row.peer?.username;
    const avatar = row.peer?.avatar_url;
    if (!username || !avatar) continue;
    const existing = next[username];
    if (existing) {
      if (existing.avatar !== avatar) {
        next[username] = { ...existing, avatar };
        changed = true;
      }
    } else {
      next[username] = {
        id: '',
        username,
        displayName: username,
        avatar,
        bio: '',
        website: null,
        pronouns: '',
        gender: '',
        isPrivate: false,
        isVerified: false,
        links: [],
      };
      changed = true;
    }
  }
  if (changed && typeof useProfileStore.setState === 'function') {
    useProfileStore.setState({ users: next });
  }
}

// Keep background rows in the expiring account cache. Do not serialize them
// again into the older, unscoped DM persistence.
const backgroundThreads = new Set<string>();
const backgroundMessages = new Map<string, Set<string>>();

function withoutBackgroundMessages(messages: Record<string, DmMessage[]>) {
  return Object.fromEntries(Object.entries(messages).map(([id, rows]) =>
    [id, rows.filter((row) => !backgroundMessages.get(id)?.has(row.id))]));
}

/** Demo transport: delivered at once, seen a moment later, when no socket is set. */
export const useDmStore = create<DmState>()((set, get) => ({
  ...initialState(),

  // The Worker owns the shared threads. Saved device state keeps mute, theme
  // and pin choices; a thread the Worker no longer returns stays until deleted.
  syncThreads: async () => {
    // Wait for the account cache to restore before naming direct thread
    // members or filling avatars; an early sync can be wiped by hydration.
    await profileSessionReady().catch(() => {});
    // Wait for the signed-in handle before naming direct thread members.
    if (!me()) return;
    const owner = auth?.currentUser?.uid;
    const pendingThreads = fetchThreads();
    const pendingRequests = fetchMessageRequests();
    const cached = freshSection((await readBackgroundContent())?.threads);
    if (cached && owner && auth?.currentUser?.uid === owner) applyThreads(cached, true, null);
    const [rows, requestResult] = await Promise.all([pendingThreads, pendingRequests]);
    const requests = requestResult?.requests ?? null;
    if (rows && auth?.currentUser?.uid === owner) applyThreads(rows, false, requests);
    else if (requests && auth?.currentUser?.uid === owner) applyThreads([], false, requests);

    function applyThreads(
      rows: NonNullable<Awaited<ReturnType<typeof fetchThreads>>>,
      fromCache: boolean,
      requestRows: { id: string; threadId: string; status: string; createdAt: string; from?: { username?: string; avatarUrl?: string } }[] | null
    ) {
      const handle = me();
      const myId = useProfileStore.getState().users[handle]?.id;
      if (rows.length) mergeThreadPeerAvatars(rows);
      const peerAvatars = new Map<string, string>();
      set((state) => {
        const threads = [...state.threads];
        const latestRequest = new Map<string, { id: string; status: string; createdAt: string; username?: string; avatarUrl?: string }>();
        for (const req of requestRows ?? []) {
          const previous = latestRequest.get(req.threadId);
          if (!previous || req.createdAt > previous.createdAt) {
            latestRequest.set(req.threadId, {
              id: req.id, status: req.status, createdAt: req.createdAt,
              username: req.from?.username, avatarUrl: req.from?.avatarUrl,
            });
          }
        }
        for (const row of rows) {
          const peer = row.peer?.username;
          if (!peer || peer === handle) continue;
          const at = row.last_message_at ?? row.created_at;
          let index = threads.findIndex((item) => item.id === row.id || item.serverId === row.id);
          // Reuse a device-created chat for the same person, so one chat does not
          // split into two rows after the first message reaches the Worker.
          if (index < 0 && !fromCache) {
            index = threads.findIndex((item) =>
              item.kind === 'direct' && item.id.startsWith('dm-') && !item.serverId &&
              item.members.includes(handle) && item.members.includes(peer)
            );
          }
          // A request belongs in Requests only when another account sent it to
          // me. My own pending request keeps the chat in my inbox.
          const listed = latestRequest.get(row.id);
          const fromId = row.request?.from_id ?? null;
          const toId = row.request?.to_id ?? null;
          const incoming = Boolean(row.request) && (
            listed !== undefined ||
            (Boolean(myId) && (toId ? toId === myId : fromId !== myId))
          );
          const incomingRequest = incoming ? row.request : null;
          const listedRequest = incomingRequest?.id
            ? {
                id: incomingRequest.id,
                status: incomingRequest.status,
                createdAt: row.created_at,
                username: latestRequest.get(row.id)?.username,
                incoming: true,
                avatarUrl: latestRequest.get(row.id)?.avatarUrl,
              }
            : null;
          const listedFallback = listed ? { ...listed, incoming: true } : null;
          const rowRequest = row.request?.id
            ? { id: row.request.id, status: row.request.status ?? 'pending', createdAt: row.created_at, incoming }
            : null;
          const request: {
            id: string;
            status: string;
            createdAt: string;
            username?: string;
            avatarUrl?: string;
            incoming?: boolean;
          } | null = listedRequest ?? listedFallback ?? rowRequest;
          if (!fromCache) backgroundThreads.delete(row.id);
          const lastKind = row.last_kind ?? 'text';
          const action = row.last_story_action
            ?? (lastKind === 'story_reply' ? (String(row.last_message ?? '').trim() === '❤️' ? 'like' : 'reply') : undefined);
          const previewMessage: DmMessage = {
            id: `preview-${row.id}`,
            threadId: index >= 0 ? threads[index].id : row.id,
            senderId: row.last_sender ?? '',
            kind: lastKind === 'story_reply' || lastKind === 'story_mention' ? 'story' : 'text',
            text: row.last_message ?? undefined,
            storyReply: lastKind === 'story_reply',
            storyLike: action === 'like',
            storyHighlightId: row.last_story_highlight_id ?? undefined,
            reactions: {},
            status: 'sent',
            createdAt: at,
          };
          const lastPreview = row.last_message ? previewOf(previewMessage, row.last_sender === handle) : undefined;
          const lastPreviewAt = at;
          const lastPreviewLike = action === 'like';
          const peerAvatar = row.peer?.avatar_url || request?.avatarUrl || undefined;
          if (peerAvatar) peerAvatars.set(peer, peerAvatar);
          if (index >= 0) {
            if (fromCache) continue;
            const pending = request?.status === 'pending';
            const requestIncoming = pending ? Boolean(request?.incoming) : undefined;
            threads[index] = {
              ...threads[index],
              serverId: row.id,
              // Repair direct members when an earlier sync ran before the
              // signed-in profile handle was ready.
              members: handle && peer ? [handle, peer] : threads[index].members,
              avatar: peerAvatar ?? threads[index].avatar,
              lastActivity: at,
              unread: state.activeThreadId === threads[index].id ? 0 : row.unread_count ?? threads[index].unread,
              lastPreview, lastPreviewAt, lastPreviewLike,
              request: pending,
              requestId: pending ? request?.id : undefined,
              requestIncoming,
              hiddenRequest: pending && requestIncoming ? threads[index].hiddenRequest : false,
              spam: pending && requestIncoming ? threads[index].spam : false,
              spamReason: pending && requestIncoming ? threads[index].spamReason : undefined,
            };
            continue;
          }
          if (fromCache) backgroundThreads.add(row.id);
          const pending = request ? request.status === 'pending' : false;
          threads.push({
            id: row.id,
            serverId: row.id,
            requestId: pending ? request?.id : undefined,
            requestIncoming: pending ? request?.incoming : undefined,
            kind: 'direct',
            members: [handle, peer],
            avatar: peerAvatar,
            createdAt: row.created_at,
            lastActivity: at,
            unread: Math.max(0, row.unread_count ?? 0),
            pinned: false,
            muted: false,
            archived: false,
            request: pending,
            hiddenRequest: false,
            blocked: false,
            theme: 'default',
            lastPreview,
            lastPreviewAt,
            lastPreviewLike,
          });
        }
        // A pending request may exist before its thread has a message row.
        if (!fromCache) {
          for (const [threadId, req] of latestRequest) {
            if (req.status !== 'pending' || !req.username || req.username === handle) continue;
            if (threads.some((item) => item.id === threadId || item.serverId === threadId)) continue;
            if (req.avatarUrl) peerAvatars.set(req.username, req.avatarUrl);
            threads.push({
              id: threadId,
              serverId: threadId,
              requestId: req.id,
              kind: 'direct',
              members: [handle, req.username],
              avatar: req.avatarUrl || undefined,
              createdAt: req.createdAt,
              lastActivity: req.createdAt,
              unread: 0,
              pinned: false,
              muted: false,
              archived: false,
              request: true,
              requestIncoming: true,
              hiddenRequest: false,
              blocked: false,
              theme: 'default',
            });
          }
        }
        return { threads: sortThreads(threads) };
      });
      if (peerAvatars.size > 0) {
        useProfileStore.setState((state) => {
          let changed = false;
          const nextUsers = { ...state.users };
          for (const [username, avatar] of peerAvatars) {
            const existing = nextUsers[username];
            if (existing?.avatar === avatar) continue;
            nextUsers[username] = { ...(existing ?? { username, name: username }), avatar } as typeof existing;
            changed = true;
          }
          return changed ? { users: nextUsers } : state;
        });
      }
    }
  },

  loadMessages: async (threadId) => {
    const owner = auth?.currentUser?.uid;
    // A device-created chat has no Worker id until its first message is sent.
    const target = workerThreadId(threadId);
    if (!target) return;
    const pending = fetchThreadMessages(target);
    const cached = freshSection((await readBackgroundContent())?.messages)?.[target];
    if (cached && owner && auth?.currentUser?.uid === owner && !(get().messages[threadId]?.length)) {
      backgroundMessages.set(threadId, new Set(cached.map((message) => message.id)));
      applyMessages(cached);
    }
    const rows = await pending;
    if (!rows || auth?.currentUser?.uid !== owner) return;
    backgroundMessages.delete(threadId);
    if (get().activeThreadId === threadId && (Platform.OS === 'web' || AppState.currentState === 'active')) {
      void markThreadRead(target, rows.filter((row) => !row.is_mine).map((row) => row.id)).then(async (read) => {
        if (!read || auth?.currentUser?.uid !== owner) return;
        await dismissReadPushNotifications({ threadId });
        if (auth?.currentUser?.uid === owner) void useNotificationStore.getState().refresh();
      });
    }
    applyMessages(rows);

    function applyMessages(rows: NonNullable<Awaited<ReturnType<typeof fetchThreadMessages>>>) {
      set((state) => {
        // A message that is still on its way here must not be dropped, and
        // local-only rich cards (sticker, gif, location, live location,
        // profile, gift, poll, question, quiz) stay until the server has them.
        const remoteIds = new Set(rows.map((row) => row.id));
        const localOnlyKinds = new Set(['sticker', 'gif', 'location', 'live_location', 'profile', 'gift', 'poll', 'question', 'quiz']);
        const pending = (state.messages[threadId] ?? []).filter((item) =>
          item.status === 'sending' || item.status === 'failed' ||
          (localOnlyKinds.has(item.kind) && !remoteIds.has(item.id))
        );
        const remote: DmMessage[] = rows.map((row) => ({
          id: row.id,
          threadId,
          senderId: row.username,
          kind: row.kind === 'story_mention' || row.kind === 'story_reply' ? 'story' : row.kind && row.kind !== 'text'
            ? row.kind as DmMessageKind
            : row.media_url
              ? 'photo'
              : 'text',
          text: row.body ?? undefined,
          media: row.kind === 'story_mention' || row.kind === 'story_reply' ? row.story_thumbnail ?? undefined : row.media_url ?? undefined,
          storyId: row.story_id ?? undefined,
          storyCaption: row.story_caption ?? undefined,
          storyReply: row.kind === 'story_reply',
          storyLike: row.story_like === true || row.story_action === 'like',
          storyHighlightId: row.story_highlight_id ?? undefined,
          storyOwner: row.story_owner ?? undefined,
          storyVideo: row.story_video === true || ['VIDEO', 'BOOMERANG'].includes(String(row.story_media_type ?? '').toUpperCase()),
          storyUnavailable: row.story_unavailable === true || (row.kind === 'story_reply' && !row.story_id && !row.story_highlight_id),
          durationMs: row.duration_ms ? Number(row.duration_ms) : undefined,
          reactions: {},
          status: row.is_mine && row.seen ? 'seen' : 'sent',
          createdAt: row.created_at,
        }));
        // A reply from the other person accepts the request this account
        // started, so the chat becomes a normal conversation at once.
        const accepted = rows.some((row) => row.is_mine === false || (Boolean(row.username) && row.username !== me()));
        const threads = state.threads.map((item) =>
          item.id === threadId && item.request && item.requestIncoming === false && accepted
            ? { ...item, request: false, requestId: undefined, requestIncoming: undefined }
            : item
        );
        return { threads, messages: { ...state.messages, [threadId]: [...remote, ...pending] } };
      });
    }
  },

  send: (threadId, payload) => {
    if (!guardRestrictedAction('dm')) return null;
    const thread = get().threads.find((item) => item.id === threadId);
    if (!thread) return null;
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const message: DmMessage = {
      id,
      threadId,
      senderId: me(),
      kind: payload.kind,
      text: payload.text?.trim() || undefined,
      media: payload.media,
      gifMp4: payload.gifMp4,
      durationMs: payload.durationMs,
      postId: payload.postId,
      reelId: payload.reelId,
      storyId: payload.storyId,
      username: payload.username,
      locationId: payload.locationId,
      locationName: payload.locationName,
      latitude: payload.latitude,
      longitude: payload.longitude,
      liveUntil: payload.liveUntil,
      liveUpdatedAt: payload.liveUntil ? nowIso() : undefined,
      call: payload.call,
      interactionId: payload.interactionId,
      replyToId: payload.replyToId,
      noteRef: payload.noteRef,
      reactions: {},
      status: 'sending',
      createdAt: nowIso(),
    };
    set((state) => ({
      messages: { ...state.messages, [threadId]: [...(state.messages[threadId] ?? []), message] },
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, lastActivity: message.createdAt, unread: 0 } : item
      ),
      drafts: { ...state.drafts, [threadId]: '' },
    }));

    if (message.kind === 'voice') {
      if (isApiConfigured) void publishVoice(message);
      else set((state) => ({
        messages: { ...state.messages, [threadId]: (state.messages[threadId] ?? []).map((row) =>
          row.id === id ? { ...row, status: 'sent' as const } : row
        ) },
      }));
      return id;
    }

    const settle = (status: DmMessage['status'], patch: Partial<DmMessage> = {}) =>
      set((state) => ({
        messages: {
          ...state.messages,
          [threadId]: (state.messages[threadId] ?? []).map((item) =>
            item.id === id ? { ...item, ...patch, status } : item
          ),
        },
      }));

    // Every user-authored text/photo/video/voice message is committed to D1.
    // Local file bytes are uploaded to the private message/ R2 namespace first.
    // Rich cards that live in the local poll/gift stores or carry their data
    // on the message are delivered as local cards, with or without the API.
    if (message.kind === 'gift' || message.kind === 'poll' || message.kind === 'question' || message.kind === 'quiz') {
      if (!hasLocalInteraction(message)) { settle('failed'); return null; }
      settle('sent');
      return id;
    }
    if (message.kind === 'sticker' || message.kind === 'gif' || message.kind === 'location' || message.kind === 'live_location' || message.kind === 'profile') {
      if (!hasRichCardData(message)) { settle('failed'); return null; }
      settle('sent');
      return id;
    }
    if (!isApiConfigured) {
      settle('failed');
    } else if (message.media && ['photo', 'video'].includes(message.kind)) {
      const uri = message.media;
      const isLocal = uri.startsWith('file://') || uri.startsWith('content://') || uri.startsWith('ph://') || uri.startsWith('blob:');
      if (!isLocal) {
        settle('failed');
      } else {
        const extension = message.kind === 'video' ? 'mp4' : 'jpg';
        const mime = message.kind === 'video' ? 'video/mp4' : 'image/jpeg';
        const fileName = `dm-${id}.${extension}`;
        void (async () => {
          const target = await resolveWorkerThreadId(threadId);
          if (!target) { settle('failed'); return; }
          const uploaded = await uploadMessageFile(uri, fileName, mime);
          const saved = await postThreadMedia(target, uploaded.key, message.kind as 'photo' | 'video', message.durationMs, message.text, message.id);
          if (!saved) { settle('failed'); return; }
          settle('sent', { id: saved.id, text: saved.body ?? message.text, media: saved.media_url ?? uploaded.url, createdAt: saved.created_at });
        })().catch(() => settle('failed'));
      }
    } else if ((message.kind === 'post' && message.postId) || (message.kind === 'reel' && message.reelId)) {
      const kind = message.kind;
      const sharedId = kind === 'post' ? message.postId : message.reelId;
      if (sharedId) {
        const link = kind === 'post' ? generatePostLink(sharedId) : generateReelLink(sharedId);
        // A local rich card remains a card; other devices receive its link.
        const owner = auth?.currentUser?.uid;
        const profile = useProfileStore.getState();
        const localThread = threadId.startsWith('dm-');
        void (async () => {
          const target = await resolveWorkerThreadId(threadId);
          if (!target || auth?.currentUser?.uid !== owner || useProfileStore.getState().me !== profile.me) return false;
          return postThreadMessage(target, link, { id: sharedId, kind, messageId: id });
        })().then((saved) => {
          if (saved && typeof saved === 'object' && saved.id) {
            settle('sent', { id: saved.id, createdAt: saved.created_at ?? message.createdAt });
          } else settle(saved ? 'sent' : 'failed');
          if (saved && localThread) void get().syncThreads();
        });
      }
    } else if (message.kind === 'text' && message.text) {
      // A message is not delivered until the Worker confirms its D1 write.
      // Resolve local chats to the real Worker thread first.
      const text = message.text;
      void (async () => {
        const target = await resolveWorkerThreadId(threadId);
        if (!target) { settle('failed'); return; }
        const saved = await postThreadMessage(target, text, undefined, message.id);
        if (saved && typeof saved === 'object' && saved.id) {
          settle('sent', { id: saved.id, text: saved.body ?? message.text, createdAt: saved.created_at ?? message.createdAt });
        } else settle(saved ? 'sent' : 'failed');
      })().catch(() => settle('failed'));
    } else {
      // Rich cards need their own server representation; never report them as
      // delivered when only a local device row exists.
      settle('failed');
    }
    return id;
  },

  receive: (threadId, payload) => {
    const thread = get().threads.find((item) => item.id === threadId || item.serverId === threadId);
    if (!thread) return;
    // A local chat keeps its route id, so remap a Worker id from realtime.
    const localThreadId = thread.id;
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const message: DmMessage = {
      id,
      threadId: localThreadId,
      senderId: payload.senderId,
      kind: payload.kind,
      text: payload.text,
      media: payload.media,
      durationMs: payload.durationMs,
      postId: payload.postId,
      reelId: payload.reelId,
      storyId: payload.storyId,
      username: payload.username,
      locationId: payload.locationId,
      locationName: payload.locationName,
      latitude: payload.latitude,
      longitude: payload.longitude,
      liveUntil: payload.liveUntil,
      liveUpdatedAt: payload.liveUntil ? nowIso() : undefined,
      call: payload.call,
      interactionId: payload.interactionId,
      replyToId: payload.replyToId,
      noteRef: payload.noteRef,
      reactions: {},
      status: 'sent',
      createdAt: nowIso(),
    };
    set((state) => {
      const hidden = state.settings.hiddenWords.some((word) =>
        (message.text ?? '').toLowerCase().includes(word.toLowerCase())
      );
      const active = state.activeThreadId === localThreadId;
      return {
        messages: { ...state.messages, [localThreadId]: [...(state.messages[localThreadId] ?? []), message] },
        threads: state.threads.map((item) =>
          item.id === localThreadId
            ? {
                ...item,
                ...(item.request && item.requestIncoming === false
                  ? { request: false, requestId: undefined, requestIncoming: undefined }
                  : {}),
                lastActivity: message.createdAt,
                unread: active ? 0 : item.unread + 1,
                // Keep Archived ON (the default): a new message does not pull the
                // chat back into the inbox. OFF: it returns and can notify.
                archived: item.archived && state.settings.keepArchived,
                archivedAt: item.archived && state.settings.keepArchived ? item.archivedAt : undefined,
                lastReadAt: active ? message.createdAt : item.lastReadAt,
                // A blocked keyword moves a request into Spam, never into the
                // inbox: no push, no badge, the sender is not told.
                spam: item.request && item.requestIncoming !== false && hidden ? true : item.spam,
                spamReason: item.request && item.requestIncoming !== false && hidden ? 'none' : item.spamReason,
                hiddenRequest: item.request && item.requestIncoming !== false && hidden ? false : item.hiddenRequest,
              }
            : item
        ),
      };
    });
    // A request that is not spam and not hidden rings the phone. The banner
    // opens the request screen, where Accept / Decline / Block live.
    const state = get();
    if (
      thread.request &&
      thread.requestIncoming !== false &&
      !thread.hiddenRequest &&
      !thread.spam &&
      state.settings.messageRequests &&
      !state.settings.hiddenWords.some((word) =>
        (payload.text ?? '').toLowerCase().includes(word.toLowerCase())
      )
    ) {
      void notifyRequest(payload.senderId, localThreadId);
    }
  },

  retry: (threadId, messageId) => {
    const target = (get().messages[threadId] ?? []).find((item) => item.id === messageId);
    if (!target || target.status !== 'failed') return;
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: state.messages[threadId].map((item) =>
          item.id === messageId ? { ...item, status: 'sending' } : item
        ),
      },
    }));
    const settle = (status: DmMessage['status']) =>
      set((state) => ({
        messages: {
          ...state.messages,
          [threadId]: (state.messages[threadId] ?? []).map((item) =>
            item.id === messageId ? { ...item, status } : item
          ),
        },
      }));
    if (target.kind === 'voice' && isApiConfigured) {
      void publishVoice(target);
      return;
    }
    // Retry the attachment and caption together; do not send a caption-only duplicate.
    if (target.media && ['photo', 'video'].includes(target.kind)) {
      const uri = target.media;
      const isLocal = uri.startsWith('file://') || uri.startsWith('content://') || uri.startsWith('ph://') || uri.startsWith('blob:');
      if (!isLocal) { settle('failed'); return; }
      const extension = target.kind === 'video' ? 'mp4' : 'jpg';
      const mime = target.kind === 'video' ? 'video/mp4' : 'image/jpeg';
      void (async () => {
        const workerId = await resolveWorkerThreadId(threadId);
        if (!workerId) { settle('failed'); return; }
        const uploaded = await uploadMessageFile(uri, `dm-${messageId}.${extension}`, mime);
        const saved = await postThreadMedia(workerId, uploaded.key, target.kind as 'photo' | 'video', target.durationMs, target.text, target.id);
        if (!saved) { settle('failed'); return; }
        settle('sent');
        set((state) => ({
          messages: {
            ...state.messages,
            [threadId]: (state.messages[threadId] ?? []).map((item) =>
              item.id === messageId ? { ...item, id: saved.id, text: saved.body ?? target.text, media: saved.media_url ?? uploaded.url, createdAt: saved.created_at } : item
            ),
          },
        }));
      })().catch(() => settle('failed'));
      return;
    }
    if (target.text) {
      if (target.kind === 'post' || target.kind === 'reel') {
        settle('failed');
        return;
      }
      const text = target.text;
      void (async () => {
        const workerId = await resolveWorkerThreadId(threadId);
        if (!workerId) { settle('failed'); return; }
        const saved = await postThreadMessage(workerId, text, undefined, target.id);
        if (saved && typeof saved === 'object' && saved.id) {
          settle('sent');
          set((state) => ({
            messages: {
              ...state.messages,
              [threadId]: (state.messages[threadId] ?? []).map((item) =>
                item.id === messageId ? { ...item, id: saved.id!, text: saved.body ?? target.text, createdAt: saved.created_at ?? item.createdAt } : item
              ),
            },
          }));
        } else settle(saved ? 'sent' : 'failed');
      })().catch(() => settle('failed'));
      return;
    }
    settle('failed');
  },

  markRead: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, unread: 0, lastReadAt: nowIso() } : item
      ),
    })),

  markSeenBy: (threadId, username) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.senderId === me() && item.status !== 'sending' && item.status !== 'failed'
            ? { ...item, status: 'seen' }
            : item
        ),
      },
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, lastReadAt: nowIso() } : item
      ),
    })),

  setActiveThread: (threadId) => {
    set({ activeThreadId: threadId });
    if (threadId) get().markRead(threadId);
  },

  setTyping: (threadId, username, typing) =>
    set((state) => {
      const current = state.typing[threadId] ?? [];
      const next = typing
        ? Array.from(new Set([...current, username]))
        : current.filter((item) => item !== username);
      return { typing: { ...state.typing, [threadId]: next } };
    }),

  syncThreadTyping: async (threadId) => {
    const target = workerThreadId(threadId);
    if (!target) return; // local chats have no Worker thread: fetchThreadTyping(threadId)
    const usernames = await fetchThreadTyping(target);
    if (usernames === null) return;
    set((state) => {
      const current = state.typing[threadId] ?? [];
      const next = Array.from(new Set(usernames));
      if (current.length === next.length && current.every((name) => next.includes(name))) return {};
      return { typing: { ...state.typing, [threadId]: next } };
    });
  },

  /*
   * Vanish mode: the sender writes `vanishAt` nothing; the receiver's chat
   * starts the countdown the moment it opens, which is the "vanishes after
   * seen" rule. Eight seconds gives the reader time to read it.
   */
  armDisappearing: (threadId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.kind === 'disappearing' &&
          item.senderId !== me() &&
          !item.deleted &&
          !item.vanishAt
            ? { ...item, vanishAt: new Date(Date.now() + 8000).toISOString() }
            : item
        ),
      },
    })),

  purgeVanished: (threadId) =>
    set((state) => {
      const list = state.messages[threadId] ?? [];
      const now = Date.now();
      const next = list.filter(
        (item) => !(item.kind === 'disappearing' && item.vanishAt && new Date(item.vanishAt).getTime() <= now)
      );
      if (next.length === list.length) return {};
      return { messages: { ...state.messages, [threadId]: next } };
    }),

  toggleReaction: (threadId, messageId, emoji) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) => {
          if (item.id !== messageId) return item;
          const handle = me();
          const previous = Object.keys(item.reactions).find((key) =>
            item.reactions[key].includes(handle)
          );
          const reactions: Record<string, string[]> = {};
          for (const [key, people] of Object.entries(item.reactions)) {
            const next = people.filter((person) => person !== handle);
            if (next.length) reactions[key] = next;
          }
          if (previous !== emoji) {
            reactions[emoji] = [...(reactions[emoji] ?? []), handle];
          }
          return { ...item, reactions };
        }),
      },
    })),

  deleteMessage: (threadId, messageId) => {
    const stored = (get().messages[threadId] ?? []).find((item) => item.id === messageId);
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).filter((item) => item.id !== messageId),
      },
    }));
    if (!isApiConfigured || !stored || stored.status === 'sending' || stored.status === 'failed') return;
    const target = workerThreadId(threadId);
    if (target) void deleteThreadMessage(target, messageId);
  },

  unsendMessage: (threadId, messageId) => {
    const stored = (get().messages[threadId] ?? []).find((item) => item.id === messageId);
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.id === messageId
            ? { ...item, deleted: true, text: undefined, media: undefined, reactions: {} }
            : item
        ),
      },
    }));
    if (!isApiConfigured || !stored || stored.status === 'sending' || stored.status === 'failed') return;
    if (stored.senderId !== me()) return;
    const target = workerThreadId(threadId);
    if (target) void deleteThreadMessage(target, messageId, true);
  },

  editMessage: (threadId, messageId, text) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.id === messageId ? { ...item, text: text.trim(), editedAt: nowIso() } : item
        ),
      },
    })),

  toggleStar: (threadId, messageId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.id === messageId ? { ...item, starred: !item.starred } : item
        ),
      },
    })),

  togglePinMessage: (threadId, messageId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.id === messageId ? { ...item, pinned: !item.pinned } : item
        ),
      },
    })),

  forward: (messageId, fromThreadId, toThreadIds) => {
    const source = (get().messages[fromThreadId] ?? []).find((item) => item.id === messageId);
    if (!source) return;
    for (const threadId of toThreadIds) {
      const id = get().send(threadId, {
        kind: source.kind,
        text: source.text,
        media: source.media,
        durationMs: source.durationMs,
        postId: source.postId,
        reelId: source.reelId,
        storyId: source.storyId,
        username: source.username,
        locationId: source.locationId,
        locationName: source.locationName,
      });
      if (!id) continue;
      set((state) => ({
        messages: {
          ...state.messages,
          [threadId]: state.messages[threadId].map((item) =>
            item.id === id ? { ...item, forwarded: true } : item
          ),
        },
      }));
    }
  },

  openChatWith: async (username) => {
    const handle = me();
    if (!username || username === handle) return null;
    const profile = useProfileStore.getState();
    if (!profile.users[username] || profile.blocked.includes(username)) return null;
    const peerId = profile.users[username]?.id;
    const existing = findDirect(get().threads, handle, username);
    if (existing) {
      if (existing.serverId || !existing.id.startsWith('dm-') || !isApiConfigured || !peerId) return existing.id;
      const serverId = await openThread(peerId);
      if (serverId) {
        set((state) => ({
          threads: state.threads.map((item) =>
            item.id === existing.id ? { ...item, serverId } : item
          ),
        }));
      }
      return existing.id;
    }
    if (isApiConfigured && peerId) {
      const serverId = await openThread(peerId);
      if (serverId) {
        const thread: DmThread = {
          id: serverId,
          serverId,
          kind: 'direct',
          members: [handle, username],
          createdAt: nowIso(),
          lastActivity: nowIso(),
          unread: 0,
          pinned: false,
          muted: false,
          archived: false,
          request: isUnknownSender(username),
          requestIncoming: false,
          hiddenRequest: false,
          blocked: false,
          theme: 'default',
        };
        set((state) => ({ threads: [thread, ...state.threads], messages: { ...state.messages, [serverId]: [] } }));
        return serverId;
      }
    }
    return get().ensureThreadWith(username);
  },

  ensureThreadWith: (username) => {
    const handle = me();
    if (!username || username === handle) return null;
    // A chat that already exists always opens, even before the other person's
    // profile is cached on this device (a gift receipt opens it this way).
    const existing = findDirect(get().threads, handle, username);
    if (existing) return existing.id;
    const profile = useProfileStore.getState();
    if (!profile.users[username] || profile.blocked.includes(username)) return null;
    const id = `dm-${username}-${Date.now()}`;
    const thread: DmThread = {
      id,
      kind: 'direct',
      members: [handle, username],
      createdAt: nowIso(),
      lastActivity: nowIso(),
      unread: 0,
      pinned: false,
      muted: false,
      archived: false,
      request: isUnknownSender(username),
      requestIncoming: false,
      hiddenRequest: false,
      blocked: false,
      theme: 'default',
    };
    set((state) => ({ threads: [thread, ...state.threads], messages: { ...state.messages, [id]: [] } }));
    return id;
  },

  createGroup: (title, members, avatar) => {
    const handle = me();
    const id = `dm-group-${Date.now()}`;
    const people = Array.from(new Set([handle, ...members])).filter(Boolean);
    const thread: DmThread = {
      id,
      kind: 'group',
      title: title.trim() || 'New group',
      avatar,
      members: people,
      createdBy: handle,
      createdAt: nowIso(),
      lastActivity: nowIso(),
      unread: 0,
      pinned: false,
      muted: false,
      archived: false,
      request: false,
      hiddenRequest: false,
      blocked: false,
      theme: 'default',
    };
    set((state) => ({ threads: [thread, ...state.threads], messages: { ...state.messages, [id]: [] } }));
    return id;
  },

  renameGroup: (threadId, title) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, title: title.trim() || item.title } : item
      ),
    })),

  setGroupAvatar: (threadId, avatar) =>
    set((state) => ({
      threads: state.threads.map((item) => (item.id === threadId ? { ...item, avatar } : item)),
    })),

  addMembers: (threadId, members) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId
          ? { ...item, members: Array.from(new Set([...item.members, ...members])) }
          : item
      ),
    })),

  removeMember: (threadId, username) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId
          ? { ...item, members: item.members.filter((member) => member !== username) }
          : item
      ),
    })),

  leaveGroup: (threadId) =>
    set((state) => {
      const handle = me();
      return {
        threads: state.threads.map((item) =>
          item.id === threadId
            ? { ...item, members: item.members.filter((member) => member !== handle) }
            : item
        ),
      };
    }),

  acceptRequest: (threadId) => {
    const target = get().threads.find((item) => item.id === threadId);
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId
          ? { ...item, request: false, requestId: undefined, requestIncoming: undefined, hiddenRequest: false, spam: false, spamReason: 'none', unread: 0 }
          : item
      ),
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).filter((row) =>
          !(row.status === 'failed' && row.text === 'I accepted your message request.')
        ),
      },
    }));
    if (!target || !isApiConfigured) return;
    void (async () => {
      const workerId = target.serverId ?? (target.id.startsWith('dm-') ? null : target.id);
      const listed = await fetchMessageRequests();
      const matched = listed?.requests.find((item) =>
        item.status === 'pending' &&
        (workerId ? item.threadId === workerId : item.id === target.requestId)
      );
      const requestId = matched?.id ?? (listed === null ? target.requestId : undefined);
      if (requestId) await acceptMessageRequest(requestId);
    })().catch(() => {});
  },

  declineRequest: (threadId) => {
    const target = get().threads.find((item) => item.id === threadId);
    set((state) => ({
      threads: state.threads.filter((item) => item.id !== threadId),
    }));
    if (!target || !isApiConfigured) return;
    void (async () => {
      const workerId = target.serverId ?? (target.id.startsWith('dm-') ? null : target.id);
      const listed = await fetchMessageRequests();
      const matched = listed?.requests.find((item) =>
        item.status === 'pending' &&
        (workerId ? item.threadId === workerId : item.id === target.requestId)
      );
      const requestId = matched?.id ?? (listed === null ? target.requestId : undefined);
      if (requestId) await declineMessageRequest(requestId);
    })().catch(() => {});
  },

  hideRequest: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, hiddenRequest: true } : item
      ),
    })),

  unhideRequest: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, hiddenRequest: false } : item
      ),
    })),

  markRequestSpam: (threadId, reason) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, spam: true, spamReason: reason ?? 'none' } : item
      ),
    })),

  unspamRequest: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, spam: false, spamReason: 'none' } : item
      ),
    })),

  togglePinThread: (threadId) => {
    const target = get().threads.find((item) => item.id === threadId);
    if (!target) return;
    if (target.pinned) get().unpinThread(threadId);
    else get().pinThread(threadId);
  },

  toggleMuteThread: (threadId) => {
    const target = get().threads.find((item) => item.id === threadId);
    if (!target) return;
    if (target.muted) get().unmuteThread(threadId);
    else get().muteThreadFor(threadId, 'forever');
  },

  toggleArchiveThread: (threadId) => {
    const target = get().threads.find((item) => item.id === threadId);
    if (!target) return;
    if (target.archived) get().unarchiveChat(threadId);
    else get().archiveChat(threadId);
  },

  pinThread: (threadId) => {
    const pinnedCount = get().threads.filter((item) => item.pinned).length;
    const target = get().threads.find((item) => item.id === threadId);
    if (!target || target.pinned) return true;
    // Three is the cap: the top of the inbox must stay short.
    if (pinnedCount >= MAX_PINNED) return false;
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId
          ? { ...item, pinned: true, pinnedAt: nowIso(), archived: false, archivedAt: undefined }
          : item
      ),
    }));
    return true;
  },

  unpinThread: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, pinned: false, pinnedAt: undefined } : item
      ),
    })),

  muteThreadFor: (threadId, duration) => {
    const length = muteLength(duration);
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId
          ? {
              ...item,
              muted: true,
              muteType: duration,
              mutedUntil: length ? new Date(Date.now() + length).toISOString() : undefined,
            }
          : item
      ),
    }));
  },

  unmuteThread: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId
          ? { ...item, muted: false, mutedUntil: undefined, muteType: undefined }
          : item
      ),
    })),

  archiveChat: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId
          ? {
              ...item,
              archived: true,
              archivedAt: nowIso(),
              // A chat cannot be pinned and archived at the same time.
              pinned: false,
              pinnedAt: undefined,
            }
          : item
      ),
    })),

  unarchiveChat: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, archived: false, archivedAt: undefined } : item
      ),
    })),

  clearExpiredMutes: () =>
    set((state) => {
      const now = Date.now();
      let changed = false;
      const threads = state.threads.map((item) => {
        if (!item.muted || !item.mutedUntil) return item;
        if (new Date(item.mutedUntil).getTime() > now) return item;
        changed = true;
        return { ...item, muted: false, mutedUntil: undefined, muteType: undefined };
      });
      return changed ? { threads } : {};
    }),

  unpinAll: () =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.pinned ? { ...item, pinned: false, pinnedAt: undefined } : item
      ),
    })),

  unarchiveAll: () =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.archived ? { ...item, archived: false, archivedAt: undefined } : item
      ),
    })),

  unmuteAll: () =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.muted ? { ...item, muted: false, mutedUntil: undefined, muteType: undefined } : item
      ),
    })),

  markUnread: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) => (item.id === threadId ? { ...item, unread: 1 } : item)),
    })),

  updateLiveLocation: (threadId, messageId, fix) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.id === messageId
            ? { ...item, latitude: fix.latitude, longitude: fix.longitude, liveUpdatedAt: nowIso() }
            : item
        ),
      },
    })),

  stopLiveLocation: (threadId, messageId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.id === messageId ? { ...item, liveStopped: true, liveUntil: nowIso() } : item
        ),
      },
    })),

  deleteThread: (threadId) => {
    const target = workerThreadId(threadId);
    set((state) => {
      const messages = { ...state.messages };
      delete messages[threadId];
      return { threads: state.threads.filter((item) => item.id !== threadId), messages };
    });
    if (isApiConfigured && target) void deleteThreadRemote(target);
  },

  clearMessages: (threadId) => {
    const target = workerThreadId(threadId);
    set((state) => ({ messages: { ...state.messages, [threadId]: [] } }));
    if (isApiConfigured && target) void clearThreadMessagesRemote(target);
  },

  setTheme: (threadId, theme) => {
    set((state) => ({
      threads: state.threads.map((item) => (item.id === threadId ? { ...item, theme } : item)),
    }));
    // The Worker keeps the theme with the chat, so it survives a reinstall.
    void saveThreadPrefs(threadId, { themeId: theme });
  },

  applyTheme: (threadId, theme, name, by) => {
    // Both people see the change: the chat gets a centred system line that says
    // who changed it, and to what. It is not a message from anyone.
    const line: DmMessage = {
      id: `sys-${Date.now()}`,
      threadId,
      senderId: by,
      kind: 'text',
      text: `${by === me() ? 'You' : by} changed the theme to ${name}`,
      reactions: {},
      status: 'seen',
      createdAt: nowIso(),
      system: true,
    };
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, theme, lastActivity: line.createdAt } : item
      ),
      messages: {
        ...state.messages,
        [threadId]: [...(state.messages[threadId] ?? []), line],
      },
    }));
  },

  setWallpaper: (threadId, wallpaper) => {
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, wallpaper: wallpaper ?? undefined } : item
      ),
    }));
    void saveThreadPrefs(threadId, { wallpaperId: wallpaper?.id ?? '' });
  },

  setQuickEmoji: (threadId, emoji) => {
    set((state) => ({
      threads: state.threads.map((item) => (item.id === threadId ? { ...item, quickEmoji: emoji } : item)),
    }));
    void saveThreadPrefs(threadId, { quickEmoji: emoji });
  },

  setNickname: (threadId, nickname) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, nickname: nickname.trim() || undefined } : item
      ),
    })),

  setDraft: (threadId, text) => {
    set((state) => ({ drafts: { ...state.drafts, [threadId]: text } }));
    // Draft text has its own tiny key so early typing survives a process kill
    // even while the larger DM snapshot is still hydrating.
    if (typeof window !== 'undefined') {
      AsyncStorage.setItem(DM_DRAFTS_KEY, JSON.stringify(get().drafts)).catch(() => {});
    }
  },

  setSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),

  addHiddenWord: (word) =>
    set((state) => {
      const value = word.trim();
      if (!value || state.settings.hiddenWords.includes(value)) return {};
      return { settings: { ...state.settings, hiddenWords: [...state.settings.hiddenWords, value] } };
    }),

  removeHiddenWord: (word) =>
    set((state) => ({
      settings: {
        ...state.settings,
        hiddenWords: state.settings.hiddenWords.filter((item) => item !== word),
      },
    })),

  setNote: (text, emoji) =>
    set((state) => {
      const handle = me();
      const note: DmNote = { username: handle, text: text.trim(), emoji, updatedAt: nowIso() };
      const others = state.notes.filter((item) => item.username !== handle);
      return { notes: [note, ...others] };
    }),

  clearNote: () =>
    set((state) => ({ notes: state.notes.filter((item) => item.username !== me()) })),

  addRecentSearch: (value) =>
    set((state) => {
      const term = value.trim();
      if (!term) return {};
      return {
        recentSearches: [term, ...state.recentSearches.filter((item) => item !== term)].slice(0, 8),
      };
    }),

  clearRecentSearches: () => set({ recentSearches: [] }),

  reset: () => set(initialState()),
}));

/* -------------------------------------------------------------------------- */
/* AsyncStorage persistence                                                   */
/* -------------------------------------------------------------------------- */

// v2: builds before this shipped demo threads, so their saved rows are dropped.
const STORAGE_KEY = 'esogram.dm.v1';
const DM_DRAFTS_KEY = 'esogram.dm.drafts.v1';

/**
 * Data fields only. Zustand's `persist` middleware ships `import.meta`, which
 * breaks the classic web script the dev server serves, so this store writes the
 * same way `store/profileStore.ts` does.
 */
function persistedFields(state: DmState): Record<string, unknown> {
  const {
    send, receive, retry, markRead, markSeenBy, setActiveThread, setTyping, syncThreadTyping, armDisappearing, purgeVanished, toggleReaction,
    deleteMessage, unsendMessage, editMessage, toggleStar, togglePinMessage, forward,
    ensureThreadWith, openChatWith, createGroup, renameGroup, setGroupAvatar, addMembers, removeMember,
    leaveGroup, acceptRequest, declineRequest, hideRequest, unhideRequest, markRequestSpam, unspamRequest, togglePinThread,
    pinThread, unpinThread, muteThreadFor, unmuteThread, archiveChat, unarchiveChat, clearExpiredMutes,
    unpinAll, unarchiveAll, unmuteAll,
    toggleMuteThread, toggleArchiveThread, markUnread, deleteThread, clearMessages, setTheme,
    applyTheme, setWallpaper, setQuickEmoji, setNickname, setDraft, setSettings, addHiddenWord, removeHiddenWord, setNote, clearNote,
    addRecentSearch, clearRecentSearches, reset, activeThreadId, typing, drafts, ...data
  } = state;
  return {
    ...data,
    threads: data.threads.filter((thread) => !backgroundThreads.has(thread.id)),
    messages: withoutBackgroundMessages(data.messages),
  };
}

const canPersist = typeof window !== 'undefined';
let hydrated = false;

async function hydrate() {
  try {
    // An app update clears saved DM drafts before they are read back.
    await ensureLaunchCleanup();
    const [raw, rawDrafts] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEY),
      AsyncStorage.getItem(DM_DRAFTS_KEY),
    ]);
    const saved = raw ? JSON.parse(raw) as Partial<DmState> : {};
    let dedicated: Record<string, string> = {};
    try {
      const parsed = rawDrafts ? JSON.parse(rawDrafts) as unknown : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        dedicated = Object.fromEntries(
          Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
        );
      }
    } catch {
      // Keep drafts from the main snapshot if the small key is unreadable.
    }
    // Older builds added a failed "I accepted your message request." bubble.
    // Drop that automatic note when its send failed; it was never user text.
    const savedMessages = saved.messages && typeof saved.messages === 'object'
      ? Object.fromEntries(Object.entries(saved.messages).map(([id, rows]) => [
          id,
          Array.isArray(rows)
            ? rows.filter((row) => !(row && row.status === 'failed' && row.text === 'I accepted your message request.'))
            : rows,
        ]))
      : saved.messages;
    useDmStore.setState((state) => ({
      ...state,
      ...saved,
      messages: { ...(savedMessages ?? {}), ...state.messages },
      // Live text typed while the disk read was in flight wins over old text.
      drafts: { ...(saved.drafts ?? {}), ...dedicated, ...state.drafts },
      activeThreadId: null,
      typing: {},
    }));
  } catch {
    // Corrupt or missing values start empty.
  } finally {
    hydrated = true;
  }
}

if (auth) {
  let owner = auth.currentUser?.uid;
  auth.onAuthStateChanged((user) => {
    if (owner === user?.uid) return;
    owner = user?.uid;
    if (!backgroundThreads.size && !backgroundMessages.size) return;
    useDmStore.setState((state) => ({
      threads: state.threads.filter((thread) => !backgroundThreads.has(thread.id)),
      messages: withoutBackgroundMessages(state.messages),
    }));
    backgroundThreads.clear();
    backgroundMessages.clear();
  });
}

if (canPersist) {
  void hydrate();
  useDmStore.subscribe((state) => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(state))).catch(() => {});
  });
}

/** Read-only helper for screens that are not subscribed to the store. */
export const dmStore = useDmStore;
