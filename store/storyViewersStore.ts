/**
 * Story viewers (Zustand + AsyncStorage).
 *
 * One store for the three lists behind a story: viewers, likes and replies.
 * It is separate from `store/storyStore.ts` because that store owns the story
 * itself (slides, seen rings, stickers, settings), while this one owns the rows
 * only the owner can read.
 *
 * Privacy is the first rule: `ensure()` does nothing when the signed-in account
 * does not own the story, and the API mock returns 403. The sheets also check
 * `canView()` before they draw a list, so a deep link opened by someone else
 * shows the owner-only message and never a name.
 *
 * Seen logic: a viewer opens a story for one second (three for a video), the
 * viewer calls `markSeen(storyId)`, and that writes `POST /stories/:id/seen` and
 * `storyStore.addViewer`. A socket `new_viewer` calls `addViewer()` for the
 * owner live; the sheet animates the new row in at the top and pops the count.
 *
 * Rows are built from the seeded stories (`lib/mockStoryViewers.ts`), so the
 * demo has no invented people: every viewer is a real profile row.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { followersOf, useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  buildInsights,
  buildLikes,
  buildReplies,
  buildViewers,
  timeAgoLabel,
  type StoryInsights,
  type StoryReplyRow,
  type ViewerRow,
} from '@/lib/mockStoryViewers';
import {
  fetchStoryLikesRemote,
  fetchStoryViewersRemote,
  postStoryLike,
  postStorySeen,
} from '@/lib/storyViewersApi';
import type { ProfileUser } from '@/lib/profileData';

const STORAGE_KEY = 'instaclone.storyViewers.v1';
// Device caches from older versions may contain generated viewer fixtures.
// Clear them once per remote story before fetching its authoritative list.
const initializedRemoteStories = new Set<string>();

type Persisted = {
  viewers: Record<string, ViewerRow[]>;
  likes: Record<string, ViewerRow[]>;
  replies: Record<string, StoryReplyRow[]>;
  seenSent: Record<string, boolean>;
};

type StoryViewersState = {
  viewers: Record<string, ViewerRow[]>;
  likes: Record<string, ViewerRow[]>;
  replies: Record<string, StoryReplyRow[]>;
  /** Stories whose rows were built from the seed. */
  loaded: Record<string, boolean>;
  /** Story ids I already sent `POST /seen` for. */
  seenSent: Record<string, boolean>;
  /** The newest socket row, so the sheet can fade it in for two seconds. */
  lastAdded: { storyId: string; username: string; at: number } | null;

  hydrate: () => Promise<void>;
  /** Build the rows for one story, once. Owner only. */
  ensure: (storyId: string) => void;
  /** GET /api/stories/:id/viewers. Keeps the device rows when it fails. */
  syncViewers: (storyId: string) => Promise<boolean>;
  /** True when the signed-in account owns the story. */
  canView: (storyId: string) => boolean;
  /** A socket `new_viewer`, or a view that arrives while the sheet is open. */
  addViewer: (storyId: string, username: string, at?: string) => void;
  addLike: (storyId: string, username: string) => void;
  addReply: (storyId: string, username: string, text: string) => void;
  likeReply: (storyId: string, replyId: string) => void;
  /** I opened the story: record the view after the dwell time. */
  markSeen: (storyId: string) => void;
  hideFrom: (username: string) => Promise<boolean>;
  unhideFrom: (username: string) => Promise<boolean>;
  insights: (storyId: string) => StoryInsights | null;
  reset: () => void;
};

const EMPTY = {
  viewers: {} as Record<string, ViewerRow[]>,
  likes: {} as Record<string, ViewerRow[]>,
  replies: {} as Record<string, StoryReplyRow[]>,
  loaded: {} as Record<string, boolean>,
  seenSent: {} as Record<string, boolean>,
};

function save(state: StoryViewersState) {
  const data: Persisted = {
    viewers: state.viewers,
    likes: state.likes,
    replies: state.replies,
    seenSent: state.seenSent,
  };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

/** A viewer row for a username that was not in the seed. */
function rowFor(storyId: string, username: string, at: string): ViewerRow {
  const profile = useProfileStore.getState();
  const user: ProfileUser | undefined = profile.users[username];
  const following = profile.following[profile.me] ?? [];
  const followers = followersOf({ users: profile.users, following: profile.following }, profile.me);
  const closeFriends = useSettingsStore.getState().closeFriends;
  return {
    id: `${storyId}-${username}`,
    username,
    name: user?.displayName ?? username.replace(/[._]/g, ' '),
    avatarUrl: user?.avatar ?? '',
    isFollowing: following.includes(username),
    isFollower: followers.includes(username),
    viewedAt: timeAgoLabel(at),
    viewedAtTimestamp: at,
    liked: false,
    isCloseFriend: closeFriends.includes(username),
    isVerified: Boolean(user?.isVerified),
  };
}

export const useStoryViewersStore = create<StoryViewersState>((set, get) => ({
  ...EMPTY,
  lastAdded: null,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<Persisted>;
      const uninitialized = <T,>(rows: Record<string, T> | undefined) =>
        Object.fromEntries(Object.entries(rows ?? {}).filter(([id]) => !initializedRemoteStories.has(id)));
      set((state) => ({
        viewers: { ...state.viewers, ...uninitialized(saved.viewers) },
        likes: { ...state.likes, ...uninitialized(saved.likes) },
        replies: { ...state.replies, ...uninitialized(saved.replies) },
        seenSent: { ...state.seenSent, ...(saved.seenSent ?? {}) },
        loaded: { ...state.loaded, ...Object.keys(saved.viewers ?? {}).reduce((acc, id) => ({ ...acc, [id]: true }), {}) },
      }));
    } catch {
      // A broken record falls back to the seed on first open.
    }
  },

  canView: (storyId) => {
    const story = useStoryStore.getState().storyById(storyId);
    const me = useProfileStore.getState().me;
    return Boolean(story && story.username === me);
  },

  ensure: (storyId) => {
    const story = useStoryStore.getState().storyById(storyId);
    if (!story) return;
    if (story.remoteId) {
      if (!initializedRemoteStories.has(storyId)) {
        initializedRemoteStories.add(storyId);
        set((state) => ({ loaded: { ...state.loaded, [storyId]: true },
          viewers: { ...state.viewers, [storyId]: [] },
          likes: { ...state.likes, [storyId]: [] }, replies: { ...state.replies, [storyId]: [] } }));
      }
      return;
    }
    if (get().loaded[storyId]) return;

    set((state) => ({
      loaded: { ...state.loaded, [storyId]: true },
      // Never build rows for a story you do not own.
      viewers: get().canView(storyId)
        ? state.viewers[storyId]
          ? state.viewers
          : { ...state.viewers, [storyId]: [] }
        : state.viewers,
      likes: state.likes,
      replies: state.replies,
    }));

    if (!get().canView(storyId)) return;

    const profile = useProfileStore.getState();
    const me = profile.me;
    const following = profile.following[me] ?? [];
    const followsMe = followersOf({ users: profile.users, following: profile.following }, me);

    const rows = buildViewers(
      story,
      profile.users,
      following,
      followsMe,
      useSettingsStore.getState().closeFriends
    );
    const likes = buildLikes(rows);
    const replies = buildReplies(story, rows);

    set((state) => ({
      viewers: { ...state.viewers, [storyId]: rows },
      likes: { ...state.likes, [storyId]: likes },
      replies: { ...state.replies, [storyId]: replies },
    }));
    save(get());
  },

  syncViewers: async (storyId) => {
    if (!get().canView(storyId)) return false;
    const remoteId = useStoryStore.getState().storyById(storyId)?.remoteId;
    if (!remoteId) return false;
    const [rows, likeRows] = await Promise.all([
      fetchStoryViewersRemote(remoteId),
      fetchStoryLikesRemote(remoteId),
    ]);
    if (!rows) return false;
    const profile = useProfileStore.getState();
    const me = profile.me;
    const following = profile.following[me] ?? [];
    const followers = followersOf({ users: profile.users, following: profile.following }, me);
    const closeFriends = useSettingsStore.getState().closeFriends;
    set((state) => {
      const previous = state.viewers[storyId] ?? [];
      const previousLikes = state.likes[storyId] ?? [];
      const likes = likeRows === null
        ? previousLikes
        : likeRows.map((row) => {
            const user = profile.users[row.username];
            return {
              id: row.id,
              username: row.username,
              name: row.display_name || user?.displayName || row.username,
              avatarUrl: row.avatar_url ?? user?.avatar ?? '',
              isFollowing: following.includes(row.username),
              isFollower: followers.includes(row.username),
              viewedAt: timeAgoLabel(row.reacted_at),
              viewedAtTimestamp: row.reacted_at,
              liked: true,
              isCloseFriend: closeFriends.includes(row.username),
              isVerified: Boolean(user?.isVerified),
            };
          });
      const likedBy = new Set(likes.map((row) => row.username));
      return {
        loaded: { ...state.loaded, [storyId]: true },
        viewers: {
          ...state.viewers,
          [storyId]: rows.map((row) => {
            const user = profile.users[row.username];
            return {
              id: row.id,
              username: row.username,
              name: row.display_name || user?.displayName || row.username,
              avatarUrl:
                row.avatar_url ??
                user?.avatar ??
                '',
              isFollowing: following.includes(row.username),
              isFollower: followers.includes(row.username),
              viewedAt: timeAgoLabel(row.seen_at),
              viewedAtTimestamp: row.seen_at,
              liked: likedBy.has(row.username) || (previous.find((item) => item.username === row.username)?.liked ?? false),
              isCloseFriend: row.is_close_friend || closeFriends.includes(row.username),
              isVerified: Boolean(user?.isVerified),
            };
          }),
        },
        likes: { ...state.likes, [storyId]: likes },
      };
    });
    save(get());
    return true;
  },

  addViewer: (storyId, username, at) => {
    const me = useProfileStore.getState().me;
    // The owner is never a viewer of their own story.
    if (username === me) return;
    get().ensure(storyId);
    const stamp = at ?? new Date().toISOString();

    set((state) => {
      const rows = state.viewers[storyId] ?? [];
      const existing = rows.find((row) => row.username === username);
      const next = existing
        ? rows.map((row) =>
            row.username === username
              ? { ...row, viewedAt: timeAgoLabel(stamp), viewedAtTimestamp: stamp }
              : row
          )
        : [rowFor(storyId, username, stamp), ...rows];
      return {
        viewers: { ...state.viewers, [storyId]: next },
        lastAdded: { storyId, username, at: Date.now() },
      };
    });

    // Keep the viewer count on the story itself in step, so the story bottom
    // bar and the archive badge show the same number.
    useStoryStore.getState().addViewer(storyId, username);
    save(get());
  },

  addLike: (storyId, username) => {
    get().ensure(storyId);
    set((state) => {
      const rows = state.viewers[storyId] ?? [];
      const likes = state.likes[storyId] ?? [];
      if (likes.some((row) => row.username === username)) return state;
      const row = rows.find((item) => item.username === username) ?? rowFor(storyId, username, new Date().toISOString());
      return {
        viewers: {
          ...state.viewers,
          [storyId]: rows.map((item) => (item.username === username ? { ...item, liked: true } : item)),
        },
        likes: { ...state.likes, [storyId]: [{ ...row, liked: true }, ...likes] },
      };
    });
    void postStoryLike(storyId, username).catch(() => {});
    save(get());
  },

  addReply: (storyId, username, text) => {
    get().ensure(storyId);
    const reply: StoryReplyRow = {
      id: `${storyId}-reply-${Date.now()}`,
      storyId,
      username,
      text: text.trim(),
      at: new Date().toISOString(),
      liked: false,
    };
    set((state) => ({
      replies: { ...state.replies, [storyId]: [...(state.replies[storyId] ?? []), reply] },
    }));
    save(get());
  },

  likeReply: (storyId, replyId) => {
    set((state) => ({
      replies: {
        ...state.replies,
        [storyId]: (state.replies[storyId] ?? []).map((row) =>
          row.id === replyId ? { ...row, liked: !row.liked } : row
        ),
      },
    }));
    save(get());
  },

  markSeen: (storyId) => {
    if (get().seenSent[storyId]) return;
    set((state) => ({ seenSent: { ...state.seenSent, [storyId]: true } }));
    void postStorySeen(storyId, useProfileStore.getState().me).catch(() => {});
    save(get());
  },

  hideFrom: (username) => useSettingsStore.getState().setStoryAudienceMember('hideStoryFrom', username, true),

  unhideFrom: (username) => useSettingsStore.getState().setStoryAudienceMember('hideStoryFrom', username, false),

  insights: (storyId) => {
    if (!get().canView(storyId)) return null;
    get().ensure(storyId);
    const story = useStoryStore.getState().storyById(storyId);
    const rows = get().viewers[storyId] ?? [];
    if (!story) return null;
    return buildInsights(story, rows);
  },

  reset: () => {
    initializedRemoteStories.clear();
    set({ ...EMPTY, lastAdded: null });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

/** Relationship order for the "Top" sort: close friends first, then follows. */
export function viewerRank(row: ViewerRow): number {
  if (row.isCloseFriend) return 0;
  if (row.isFollowing && row.isFollower) return 1;
  if (row.isFollower) return 2;
  if (row.isFollowing) return 3;
  return 4;
}
