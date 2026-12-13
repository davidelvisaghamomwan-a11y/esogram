/**
 * Live state (Zustand + AsyncStorage).
 *
 * One store for the stream in progress, the chat, the gifts, the schedule and
 * the archive:
 *   - `startLive` builds a session and writes POST /live/start;
 *   - `joinLive` opens a session by id, or by host handle for an old link;
 *   - `addComment` and `sendGift` append locally, then POST;
 *   - `endLive` makes the archive row with the peak, views and gifts;
 *   - `scheduleLive` keeps a reminder the Profile can show.
 *
 * The schedule and the archive survive a restart (AsyncStorage). The live
 * itself does not: a stream without a server cannot outlive the app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  GIFTS,
  SEED_ARCHIVE,
  SEED_COMMENTS,
  SEED_LIVE,
  giftById,
  makeId,
  type LiveArchiveItem,
  type LiveAudience,
  type LiveComment,
  type LiveGiftItem,
  type LiveSession,
  type LiveTopic,
  type ScheduledLive,
} from '@/lib/mockLive';
import {
  cancelScheduledRequest,
  endLiveRequest,
  postLiveComment,
  postLiveGift,
  scheduleLiveRequest,
  startLiveRequest,
} from '@/lib/liveApi';
import { fetchLiveComments } from '@/lib/api';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { useTopGifterStore } from '@/store/topGifterStore';

const STORAGE_KEY = 'instaclone.live.v1';

type Persisted = {
  scheduled: ScheduledLive[];
  archive: LiveArchiveItem[];
};

type LiveState = Persisted & {
  status: 'idle' | 'ready';
  /** The stream on screen, host or viewer. */
  session: LiveSession | null;
  isHost: boolean;
  viewers: number;
  comments: LiveComment[];
  gifts: LiveGiftItem[];
  /** Newest event for the "Alex sent Rose" line, cleared by the screen. */
  lastGift: LiveGiftItem | null;
  /** Set by endLive: the summary the ended screen shows. */
  ended: LiveArchiveItem | null;

  hydrate: () => Promise<void>;
  startLive: (input: { title: string; topic: LiveTopic | null; audience: LiveAudience }) => LiveSession;
  /** Opens a live by id, or by host handle when an old link used a username. */
  joinLive: (idOrHost: string) => LiveSession | null;
  leaveLive: () => void;
  endLive: () => LiveArchiveItem | null;
  addComment: (text: string, text_fromHost?: boolean) => LiveComment | null;
  addIncoming: (comment: { username: string; avatar: string; text: string }) => void;
  /** Pulls the shared chat from the Worker and merges it by id. */
  syncComments: (liveId: string) => Promise<void>;
  sendGift: (giftId: string) => LiveGiftItem | null;
  /**
   * A gift from another person in the live. It adds to the chat, the ranking
   * and the host's earnings, but never to this device's wallet.
   */
  receiveGift: (input: {
    username: string;
    avatar: string;
    giftId: string;
    quantity?: number;
  }) => LiveGiftItem | null;
  /** The host's "Delete" on a comment. */
  removeComment: (id: string) => void;
  /** The crown row: "@name is now the top gifter". */
  announceTopGifter: (username: string, avatar: string) => void;
  clearGift: () => void;
  setViewers: (count: number) => void;
  scheduleLive: (input: { title: string; topic: LiveTopic | null; startsAt: string; audience: LiveAudience }) => ScheduledLive | null;
  cancelScheduled: (id: string) => void;
  deleteArchive: (id: string) => void;
  /** "Share as Reel" — links an archive row to the reel it made. */
  attachReel: (id: string, reelId: string) => void;
  toggleSaved: (id: string) => void;
  reset: () => void;
};

function seed(): Persisted {
  return {
    scheduled: [],
    archive: SEED_ARCHIVE.map((item) => ({ ...item })),
  };
}

function save(data: Persisted) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

/** Calls the Worker without blocking the UI on a missing route. */
function fire(promise: Promise<unknown>) {
  void promise.catch(() => {});
}

export const useLiveStore = create<LiveState>((set, get) => ({
  ...seed(),
  status: 'idle',
  session: null,
  isHost: false,
  viewers: 0,
  comments: [],
  gifts: [],
  lastGift: null,
  ended: null,

  hydrate: async () => {
    if (get().status !== 'idle') return;
    let data = seed();
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        data = {
          scheduled: Array.isArray(saved.scheduled)
            ? saved.scheduled.filter((item) => item && item.id !== 'sched-1')
            : data.scheduled,
          archive: Array.isArray(saved.archive) ? saved.archive : data.archive,
        };
      }
    } catch {
      // A corrupt blob starts from the seeds.
    }
    set({ ...data, status: 'ready' });
  },

  startLive: (input) => {
    const profile = useProfileStore.getState();
    const me = profile.users[profile.me];
    const session: LiveSession = {
      id: makeId('live'),
      hostUsername: profile.me,
      hostName: me?.displayName ?? profile.me,
      hostAvatar: me?.avatar ?? '',
      title: input.title.trim() || 'Live',
      topic: input.topic,
      audience: input.audience,
      startedAt: new Date().toISOString(),
      viewers: 0,
      // The device camera is the stream. There is no RTMP server in this build,
      // so the session keeps a null URL and the host screen draws the preview.
      streamUrl: null,
      poster: me?.avatar ?? '',
      peakViewers: 0,
      totalViews: 0,
      giftsEarned: 0,
      commentsCount: 0,
      hearts: 0,
    };
    set({
      session,
      isHost: true,
      viewers: 0,
      comments: [],
      gifts: [],
      lastGift: null,
      ended: null,
    });
    fire(startLiveRequest({ title: session.title, topic: session.topic, audience: session.audience }));
    return session;
  },

  joinLive: (idOrHost) => {
    const state = get();
    // An old link carried the host handle: /live/:username.
    const byHost =
      SEED_LIVE.hostUsername === idOrHost || SEED_LIVE.id === idOrHost
        ? SEED_LIVE
        : state.session && (state.session.id === idOrHost || state.session.hostUsername === idOrHost)
          ? state.session
          : null;
    if (!byHost) return null;
    if (state.session?.id === byHost.id && state.comments.length > 0) {
      // Rejoining the same stream keeps the chat already on screen.
      return byHost;
    }
    if (state.session?.id === byHost.id && state.isHost) return byHost;
    set({
      session: byHost,
      isHost: false,
      viewers: byHost.viewers,
      comments: SEED_COMMENTS.map((comment) => ({ ...comment })),
      gifts: [],
      lastGift: null,
      ended: null,
    });
    return byHost;
  },

  leaveLive: () => set({ session: null, isHost: false, viewers: 0, comments: [], gifts: [], lastGift: null, ended: null }),

  endLive: () => {
    const { session, isHost, viewers, comments, gifts } = get();
    if (!session) return null;
    const started = new Date(session.startedAt).getTime();
    const durationSec = Math.max(1, Math.round((Date.now() - started) / 1000));
    const peak = Math.max(session.peakViewers, viewers, session.viewers);
    // The ranking is kept with the live, and its first name wears the crown on
    // their profile for 24 hours.
    const users = useProfileStore.getState().users;
    const totals = new Map<string, number>();
    // Gifts sent, per person: the summary counts them beside the coins.
    const sends = new Map<string, number>();
    // Gifts this device sent (viewer) and gifts the stream received (host).
    for (const gift of useGiftStore.getState().gifts) {
      if (gift.liveId !== session.id) continue;
      const name = gift.senderUsername || gift.senderId;
      totals.set(name, (totals.get(name) ?? 0) + gift.priceCoins);
      sends.set(name, (sends.get(name) ?? 0) + 1);
    }
    for (const gift of gifts) {
      totals.set(gift.username, (totals.get(gift.username) ?? 0) + gift.price);
      sends.set(gift.username, (sends.get(gift.username) ?? 0) + (gift.quantity ?? 1));
    }
    const topGifters = [...totals.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 10)
      .map(([name, coins]) => ({
        username: name,
        avatar: users[name]?.avatar ?? '',
        coins,
        gifts: sends.get(name) ?? 0,
      }));
    if (topGifters[0]) {
      useTopGifterStore.getState().award(topGifters[0].username, session.hostUsername);
    }

    const item: LiveArchiveItem = {
      id: session.id,
      title: session.title,
      endedAt: new Date().toISOString(),
      durationSec,
      topGifters,
      views: session.totalViews + Math.max(viewers, 1),
      peakViewers: peak,
      comments: comments.length,
      giftsEarned: gifts.reduce((sum, gift) => sum + gift.price, 0),
      giftCount: gifts.reduce((sum, gift) => sum + (gift.quantity ?? 1), 0),
      newFollowers: Math.floor(viewers / 12),
      thumbnail:
        comments[0]?.avatar ?? session.poster ?? 'https://picsum.photos/seed/live-ended/400/600',
      reelId: null,
      // The summary offers "Save Live Replay"; it joins the archive at once but
      // the host can still drop it with Delete.
      saved: false,
    };
    const archive = isHost ? [item, ...get().archive] : get().archive;
    set({
      archive,
      ended: item,
      isHost: false,
      session: { ...session, viewers: 0, peakViewers: peak, commentsCount: comments.length },
    });
    save({ scheduled: get().scheduled, archive });
    fire(endLiveRequest(session.id, { duration: durationSec, peak, gifts: item.giftsEarned }));
    return item;
  },

  addComment: (text, text_fromHost = false) => {
    const { session, isHost } = get();
    const body = text.trim();
    if (!session || !body) return null;
    const profile = useProfileStore.getState();
    const me = profile.users[profile.me];
    const comment: LiveComment = {
      id: makeId('comment'),
      username: profile.me,
      avatar: me?.avatar ?? '',
      text: body,
      createdAt: new Date().toISOString(),
      fromHost: text_fromHost || isHost,
    };
    set({
      comments: [...get().comments, comment],
      session: { ...session, commentsCount: session.commentsCount + 1 },
    });
    // The Worker assigns the real id. Swap it in at once, so the next sync does
    // not add the same comment a second time under a local id.
    void postLiveComment(session.id, body)
      .then((saved) => {
        if (!saved.ok || !saved.data?.comment?.id) return;
        const stored = saved.data.comment;
        set((state) => ({
          comments: state.comments.map((item) =>
            item.id === comment.id
              ? { ...item, id: stored.id, avatar: stored.avatar_url ?? item.avatar, createdAt: stored.created_at ?? item.createdAt }
              : item
          ),
        }));
      })
      .catch(() => {});
    return comment;
  },

  addIncoming: ({ username, avatar, text }) => {
    const { session } = get();
    if (!session) return;
    const comment: LiveComment = {
      id: makeId('comment'),
      username,
      avatar,
      text,
      createdAt: new Date().toISOString(),
    };
    set({
      comments: [...get().comments, comment].slice(-120),
      session: { ...session, commentsCount: session.commentsCount + 1 },
    });
  },

  syncComments: async (liveId) => {
    try {
      const rows = await fetchLiveComments(liveId);
      const remote: LiveComment[] = rows.map((row) => ({
        id: row.id,
        username: row.username,
        avatar: row.avatar_url ?? '',
        text: row.text,
        createdAt: row.created_at,
      }));
      set((state) => {
        const byId = new Map(state.comments.map((item) => [item.id, item]));
        for (const item of remote) byId.set(item.id, { ...(byId.get(item.id) ?? {}), ...item } as LiveComment);
        const merged = [...byId.values()]
          .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
          .slice(-120);
        return {
          comments: merged,
          session: state.session
            ? { ...state.session, commentsCount: Math.max(state.session.commentsCount, merged.length) }
            : null,
        };
      });
    } catch {
      // Offline or the route is not live: keep the chat already on screen.
    }
  },

  sendGift: (giftId) => {
    const { session } = get();
    const gift = giftById(giftId);
    if (!session || !gift) return null;
    const profile = useProfileStore.getState();
    // You cannot gift your own live.
    if (session.hostUsername === profile.me) return null;
    const me = profile.users[profile.me];
    const item: LiveGiftItem = {
      id: makeId('gift'),
      username: profile.me,
      avatar: me?.avatar ?? '',
      giftId: gift.id,
      giftName: gift.name,
      emoji: gift.emoji,
      price: gift.price,
      createdAt: new Date().toISOString(),
    };
    // Everyone in the live sees the same system row in the chat.
    const announcement: LiveComment = {
      id: makeId('comment'),
      username: profile.me,
      avatar: me?.avatar ?? '',
      text: `@${profile.me} sent a ${gift.name} gift`,
      createdAt: new Date().toISOString(),
      kind: 'gift',
      giftEmoji: gift.emoji,
    };
    set({
      gifts: [...get().gifts, item],
      lastGift: item,
      comments: [...get().comments, announcement].slice(-120),
      session: {
        ...session,
        giftsEarned: session.giftsEarned + gift.price,
        commentsCount: session.commentsCount + 1,
      },
    });
    fire(postLiveGift(session.id, gift.id, gift.price));
    return item;
  },

  receiveGift: ({ username, avatar, giftId, quantity = 1 }) => {
    const { session } = get();
    const gift = giftById(giftId);
    if (!session || !gift) return null;
    const count = Math.max(1, Math.round(quantity));
    const item: LiveGiftItem = {
      id: makeId('gift'),
      username,
      avatar,
      giftId: gift.id,
      giftName: gift.name,
      emoji: gift.emoji,
      quantity: count,
      price: gift.price * count,
      createdAt: new Date().toISOString(),
    };
    const announcement: LiveComment = {
      id: makeId('comment'),
      username,
      avatar,
      text: `@${username} sent ${count > 1 ? `${count}× ` : 'a '}${gift.name} gift`,
      createdAt: item.createdAt,
      kind: 'gift',
      giftEmoji: gift.emoji,
    };
    set({
      gifts: [...get().gifts, item],
      lastGift: item,
      comments: [...get().comments, announcement].slice(-120),
      session: {
        ...session,
        giftsEarned: session.giftsEarned + item.price,
        commentsCount: session.commentsCount + 1,
      },
    });
    return item;
  },

  removeComment: (id) => {
    set({ comments: get().comments.filter((comment) => comment.id !== id) });
  },

  announceTopGifter: (username, avatar) => {
    const { session } = get();
    if (!session || !username) return;
    const row: LiveComment = {
      id: makeId('comment'),
      username,
      avatar,
      text: `@${username} is now the top gifter`,
      createdAt: new Date().toISOString(),
      kind: 'top',
    };
    set({ comments: [...get().comments, row].slice(-120) });
  },

  clearGift: () => set({ lastGift: null }),

  setViewers: (count) => {
    const { session } = get();
    if (!session) return;
    const viewers = Math.max(0, Math.round(count));
    set({
      viewers,
      session: { ...session, viewers, peakViewers: Math.max(session.peakViewers, viewers) },
    });
  },

  scheduleLive: (input) => {
    const profile = useProfileStore.getState();
    const ownerId = profile.users[profile.me]?.id;
    if (!ownerId) return null;
    const item: ScheduledLive = {
      ownerId,
      id: makeId('sched'),
      title: input.title.trim() || 'Live',
      topic: input.topic,
      startsAt: input.startsAt,
      audience: input.audience,
      createdAt: new Date().toISOString(),
      notified: true,
    };
    const scheduled = [...get().scheduled, item].sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    );
    set({ scheduled });
    save({ scheduled, archive: get().archive });
    fire(
      scheduleLiveRequest({
        title: item.title,
        topic: item.topic,
        starts_at: item.startsAt,
        audience: item.audience,
      })
    );
    return item;
  },

  cancelScheduled: (id) => {
    const profile = useProfileStore.getState();
    const ownerId = profile.users[profile.me]?.id;
    if (!ownerId) return;
    const current = get().scheduled;
    const scheduled = current.filter((item) => item.id !== id || item.ownerId !== ownerId);
    if (scheduled.length === current.length) return;
    set({ scheduled });
    save({ scheduled, archive: get().archive });
    fire(cancelScheduledRequest(id));
  },

  deleteArchive: (id) => {
    const archive = get().archive.filter((item) => item.id !== id);
    set({ archive });
    save({ scheduled: get().scheduled, archive });
  },

  attachReel: (id, reelId) => {
    const archive = get().archive.map((item) => (item.id === id ? { ...item, reelId } : item));
    set({ archive });
    save({ scheduled: get().scheduled, archive });
  },

  toggleSaved: (id) => {
    const archive = get().archive.map((item) =>
      item.id === id ? { ...item, saved: !item.saved } : item
    );
    // The summary holds its own copy of the row, so it flips too.
    const ended = get().ended;
    set({
      archive,
      ended: ended && ended.id === id ? { ...ended, saved: !ended.saved } : ended,
    });
    save({ scheduled: get().scheduled, archive });
  },

  reset: () => {
    set({ ...seed(), status: 'ready', session: null, isHost: false, viewers: 0, comments: [], gifts: [], lastGift: null, ended: null });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

if (typeof window !== 'undefined') {
  void useLiveStore.getState().hydrate();
}

/** Total value of the gifts in this stream. */
export function giftTotal(gifts: LiveGiftItem[]): number {
  return gifts.reduce((sum, gift) => sum + gift.price, 0);
}

/** One gift for the empty state or a storyboard. */
export const LIVE_GIFTS = GIFTS;
