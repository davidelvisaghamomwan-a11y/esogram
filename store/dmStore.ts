/**
 * Direct message state (Zustand + AsyncStorage).
 *
 * One store holds every thread, message, note, draft and DM setting. Screens
 * read it with selectors and call the actions below; a sent message, a reaction
 * or a read state shows on every screen at once because they all read this
 * store.
 *
 * The app works with no server, so sending is optimistic: a message is added
 * with `sending`, then the local transport marks it `sent` and `delivered`.
 * When `EXPO_PUBLIC_DM_SOCKET_URL` is set, Socket.io events (`message:new`,
 * `message:read`, `typing`) do the same work through `lib/dm/realtime.ts`; the
 * timers below then only cover the sender's own copy.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  DEFAULT_DM_SETTINGS,
  DEMO_MESSAGES,
  DM_ONLINE,
  DEMO_NOTES,
  DEMO_RECENT_SEARCHES,
  DEMO_THREADS,
  type DmMessage,
  type DmMessageKind,
  type DmNote,
  type DmSettings,
  type DmTheme,
  type DmThread,
  type DmThreadSummary,
} from '@/lib/dmData';
import { previewOf } from '@/lib/dm/format';
import { useProfileStore } from '@/store/profileStore';

export type OutgoingMessage = {
  kind: DmMessageKind;
  text?: string;
  media?: string;
  durationMs?: number;
  postId?: string;
  reelId?: string;
  storyId?: string;
  username?: string;
  locationId?: string;
  locationName?: string;
  call?: DmMessage['call'];
  replyToId?: string;
  noteRef?: DmMessage['noteRef'];
};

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
  /** Set by the chat screen, so an incoming message is read at once. */
  activeThreadId: string | null;

  send: (threadId: string, payload: OutgoingMessage) => string | null;
  receive: (threadId: string, payload: OutgoingMessage & { senderId: string }) => void;
  retry: (threadId: string, messageId: string) => void;
  markRead: (threadId: string) => void;
  markSeenBy: (threadId: string, username: string) => void;
  setActiveThread: (threadId: string | null) => void;
  setTyping: (threadId: string, username: string, typing: boolean) => void;

  toggleReaction: (threadId: string, messageId: string, emoji: string) => void;
  deleteMessage: (threadId: string, messageId: string) => void;
  unsendMessage: (threadId: string, messageId: string) => void;
  editMessage: (threadId: string, messageId: string, text: string) => void;
  toggleStar: (threadId: string, messageId: string) => void;
  togglePinMessage: (threadId: string, messageId: string) => void;
  forward: (messageId: string, fromThreadId: string, toThreadIds: string[]) => void;

  ensureThreadWith: (username: string) => string | null;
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

  togglePinThread: (threadId: string) => void;
  toggleMuteThread: (threadId: string) => void;
  toggleArchiveThread: (threadId: string) => void;
  markUnread: (threadId: string) => void;
  deleteThread: (threadId: string) => void;
  clearMessages: (threadId: string) => void;
  setTheme: (threadId: string, theme: DmTheme) => void;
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
    threads: DEMO_THREADS,
    messages: DEMO_MESSAGES,
    notes: DEMO_NOTES,
    drafts: {} as Record<string, string>,
    settings: DEFAULT_DM_SETTINGS,
    recentSearches: DEMO_RECENT_SEARCHES,
    typing: {} as Record<string, string[]>,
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
  const list = state.messages[thread.id] ?? [];
  const lastMessage = list[list.length - 1];
  const other = thread.kind === 'direct' ? thread.members.find((member) => member !== handle) : undefined;
  const mine = lastMessage?.senderId === handle;
  const preview =
    thread.kind === 'group' && lastMessage
      ? `${mine ? 'You' : lastMessage.senderId}: ${previewOf(lastMessage, mine)}`
      : previewOf(lastMessage, mine);
  return {
    thread,
    lastMessage,
    other,
    name: thread.nickname || thread.title || other || 'Conversation',
    preview: thread.request && !lastMessage ? 'Message request' : preview,
    online: Boolean(other && DM_ONLINE.includes(other)),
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

/** Demo transport: delivered at once, seen a moment later, when no socket is set. */
const HAS_SOCKET = Boolean(process.env.EXPO_PUBLIC_DM_SOCKET_URL);

export const useDmStore = create<DmState>()((set, get) => ({
  ...initialState(),

  send: (threadId, payload) => {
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
      durationMs: payload.durationMs,
      postId: payload.postId,
      reelId: payload.reelId,
      storyId: payload.storyId,
      username: payload.username,
      locationId: payload.locationId,
      locationName: payload.locationName,
      call: payload.call,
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

    // The socket ack replaces these timers when a server is configured.
    const timer = (ms: number, status: DmMessage['status']) =>
      setTimeout(() => {
        set((state) => ({
          messages: {
            ...state.messages,
            [threadId]: (state.messages[threadId] ?? []).map((item) =>
              item.id === id && item.status !== 'failed' ? { ...item, status } : item
            ),
          },
        }));
      }, ms);
    timer(400, 'sent');
    timer(1000, 'delivered');
    if (!HAS_SOCKET && thread.kind === 'direct') {
      // Demo only: the other person "reads" the message a moment later.
      timer(2800, 'seen');
    }
    return id;
  },

  receive: (threadId, payload) => {
    const thread = get().threads.find((item) => item.id === threadId);
    if (!thread) return;
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const message: DmMessage = {
      id,
      threadId,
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
      call: payload.call,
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
      const active = state.activeThreadId === threadId;
      return {
        messages: { ...state.messages, [threadId]: [...(state.messages[threadId] ?? []), message] },
        threads: state.threads.map((item) =>
          item.id === threadId
            ? {
                ...item,
                lastActivity: message.createdAt,
                unread: active ? 0 : item.unread + 1,
                lastReadAt: active ? message.createdAt : item.lastReadAt,
                hiddenRequest: item.request && hidden ? true : item.hiddenRequest,
              }
            : item
        ),
      };
    });
  },

  retry: (threadId, messageId) => {
    const target = (get().messages[threadId] ?? []).find((item) => item.id === messageId);
    if (!target) return;
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: state.messages[threadId].map((item) =>
          item.id === messageId ? { ...item, status: 'sending' } : item
        ),
      },
    }));
    const timer = (ms: number, status: DmMessage['status']) =>
      setTimeout(() => {
        set((state) => ({
          messages: {
            ...state.messages,
            [threadId]: (state.messages[threadId] ?? []).map((item) =>
              item.id === messageId ? { ...item, status } : item
            ),
          },
        }));
      }, ms);
    timer(400, 'sent');
    timer(1000, 'delivered');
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

  deleteMessage: (threadId, messageId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).filter((item) => item.id !== messageId),
      },
    })),

  unsendMessage: (threadId, messageId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((item) =>
          item.id === messageId
            ? { ...item, deleted: true, text: undefined, media: undefined, reactions: {} }
            : item
        ),
      },
    })),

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

  ensureThreadWith: (username) => {
    const handle = me();
    if (!username || username === handle) return null;
    const profile = useProfileStore.getState();
    if (!profile.users[username] || profile.blocked.includes(username)) return null;
    const existing = findDirect(get().threads, handle, username);
    if (existing) return existing.id;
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

  acceptRequest: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, request: false, hiddenRequest: false, unread: 0 } : item
      ),
    })),

  declineRequest: (threadId) =>
    set((state) => ({
      threads: state.threads.filter((item) => item.id !== threadId),
    })),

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

  togglePinThread: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, pinned: !item.pinned } : item
      ),
    })),

  toggleMuteThread: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, muted: !item.muted } : item
      ),
    })),

  toggleArchiveThread: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, archived: !item.archived } : item
      ),
    })),

  markUnread: (threadId) =>
    set((state) => ({
      threads: state.threads.map((item) => (item.id === threadId ? { ...item, unread: 1 } : item)),
    })),

  deleteThread: (threadId) =>
    set((state) => {
      const messages = { ...state.messages };
      delete messages[threadId];
      return { threads: state.threads.filter((item) => item.id !== threadId), messages };
    }),

  clearMessages: (threadId) =>
    set((state) => ({ messages: { ...state.messages, [threadId]: [] } })),

  setTheme: (threadId, theme) =>
    set((state) => ({
      threads: state.threads.map((item) => (item.id === threadId ? { ...item, theme } : item)),
    })),

  setNickname: (threadId, nickname) =>
    set((state) => ({
      threads: state.threads.map((item) =>
        item.id === threadId ? { ...item, nickname: nickname.trim() || undefined } : item
      ),
    })),

  setDraft: (threadId, text) =>
    set((state) => ({ drafts: { ...state.drafts, [threadId]: text } })),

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

const STORAGE_KEY = 'instaclone.dm.v1';

/**
 * Data fields only. Zustand's `persist` middleware ships `import.meta`, which
 * breaks the classic web script the dev server serves, so this store writes the
 * same way `store/profileStore.ts` does.
 */
function persistedFields(state: DmState): Record<string, unknown> {
  const {
    send, receive, retry, markRead, markSeenBy, setActiveThread, setTyping, toggleReaction,
    deleteMessage, unsendMessage, editMessage, toggleStar, togglePinMessage, forward,
    ensureThreadWith, createGroup, renameGroup, setGroupAvatar, addMembers, removeMember,
    leaveGroup, acceptRequest, declineRequest, hideRequest, unhideRequest, togglePinThread,
    toggleMuteThread, toggleArchiveThread, markUnread, deleteThread, clearMessages, setTheme,
    setNickname, setDraft, setSettings, addHiddenWord, removeHiddenWord, setNote, clearNote,
    addRecentSearch, clearRecentSearches, reset, activeThreadId, typing, ...data
  } = state;
  return data;
}

const canPersist = typeof window !== 'undefined';
let hydrated = false;

async function hydrate() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<DmState>;
      // Data only: actions and live values stay from this bundle.
      useDmStore.setState((state) => ({ ...state, ...saved, activeThreadId: null, typing: {} }));
    }
  } catch {
    // Corrupt or missing values start from the demo set.
  } finally {
    hydrated = true;
  }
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
