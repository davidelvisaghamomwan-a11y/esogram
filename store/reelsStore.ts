/**
 * Reels state (Zustand + AsyncStorage).
 *
 * One store feeds the Reels tab, `/reel/:reelId`, the audio page, the effect
 * page and the saved grid:
 *
 *   reels (paged) -> currentIndex -> only that reel plays
 *   like / save / comment -> optimistic, POST /api/reels/:id/*, revert on failure
 *
 * The reels themselves come from the Worker when it has reel rows and from the
 * accounts on the device otherwise, so the player works offline. Likes and
 * comments are mirrored into `store/profileStore.ts`, so the profile Reels tab
 * and the like count stay on the same number.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import {
  fetchReelPage,
  formatCount,
  mapProfileReel,
  REELS_PAGE_SIZE,
  sendReelComment,
  sendReelLike,
  sendReelSave,
  type Reel,
  type ReelComment,
} from '@/lib/reels';
import { useProfileStore } from '@/store/profileStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';

export type ReelToast = {
  id: number;
  text: string;
  /** Present when the toast offers "View saved". */
  savedReelId?: string;
};

export type ReelsState = {
  reels: Reel[];
  status: 'idle' | 'loading' | 'ready';
  source: 'd1' | 'local';
  /** Index of the reel on screen. */
  currentIndex: number;
  likedIds: Record<string, boolean>;
  /** Saved reel ids, newest first. */
  savedIds: string[];
  comments: Record<string, ReelComment[]>;
  commentLikes: Record<string, boolean>;
  /** Global mute, remembered between launches. */
  muted: boolean;
  hiddenIds: string[];
  viewedIds: string[];
  page: number;
  loadingMore: boolean;
  toast: ReelToast | null;
  lastError: string | null;

  load: () => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  setCurrentIndex: (index: number) => void;
  toggleLike: (reelId: string) => void;
  toggleSave: (reelId: string) => void;
  addComment: (reelId: string, text: string) => void;
  toggleCommentLike: (commentId: string) => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  markViewed: (reelId: string) => void;
  hideReel: (reelId: string) => void;
  removeReel: (reelId: string) => void;
  showToast: (text: string, savedReelId?: string) => void;
  clearToast: () => void;
};

/* -------------------------------------------------------------------------- */
/* Local reels: the accounts on the device                                    */
/* -------------------------------------------------------------------------- */

function toReelComments(
  list: { id: string; username: string; text: string; createdAt: string; isVerified?: boolean }[] | undefined
): ReelComment[] {
  return (list ?? []).map((comment) => ({
    id: comment.id,
    username: comment.username,
    text: comment.text,
    createdAt: comment.createdAt,
    isVerified: comment.isVerified,
    likes: 0,
  }));
}

/** Every seeded reel, newest first, in the player's shape. */
export function localReels(): Reel[] {
  const profile = useProfileStore.getState();
  const following = profile.following[profile.me] ?? [];
  return [...profile.reels]
    .sort((a, b) => {
      const left = new Date(a.createdAt ?? 0).getTime();
      const right = new Date(b.createdAt ?? 0).getTime();
      return right - left;
    })
    .map((reel) =>
      mapProfileReel(reel, {
        avatar: profile.users[reel.username]?.avatar ?? reel.image,
        following: following.includes(reel.username),
        liked: Boolean(profile.likedReels[reel.id]),
        saved: false,
      })
    );
}

/** Applies the store's like/save/comment state on top of freshly loaded reels. */
function decorate(reels: Reel[], state: Pick<ReelsState, 'likedIds' | 'savedIds' | 'comments'>): Reel[] {
  return reels.map((reel) => {
    const comments = state.comments[reel.id];
    const liked = Boolean(state.likedIds[reel.id] ?? reel.likedByMe);
    const saved = state.savedIds.includes(reel.id) || reel.savedByMe;
    return {
      ...reel,
      likedByMe: liked,
      savedByMe: saved,
      comments: comments ? comments.length || reel.comments : reel.comments,
      likes: reel.likes + (liked && !reel.likedByMe ? 1 : 0),
    };
  });
}

function initialComments(): Record<string, ReelComment[]> {
  const profile = useProfileStore.getState();
  const map: Record<string, ReelComment[]> = {};
  for (const [reelId, list] of Object.entries(profile.comments)) {
    if (list?.length) map[reelId] = toReelComments(list);
  }
  return map;
}

/* -------------------------------------------------------------------------- */
/* Store                                                                      */
/* -------------------------------------------------------------------------- */

export const useReelsStore = create<ReelsState>()((set, get) => ({
  reels: [],
  status: 'idle',
  source: 'local',
  currentIndex: 0,
  likedIds: {},
  savedIds: [],
  comments: {},
  commentLikes: {},
  muted: false,
  hiddenIds: [],
  viewedIds: [],
  page: 0,
  loadingMore: false,
  toast: null,
  lastError: null,

  load: async () => {
    if (get().status === 'loading') return;
    set({ status: 'loading', lastError: null });

    const profile = useProfileStore.getState();
    const likedIds: Record<string, boolean> = { ...profile.likedReels };
    const comments = initialComments();
    const hiddenIds = get().hiddenIds;
    const savedIds = get().savedIds;

    let remote: Reel[] | null = null;
    try {
      remote = await fetchReelPage(1, REELS_PAGE_SIZE);
    } catch {
      remote = null;
    }

    const local = localReels().filter((reel) => !hiddenIds.includes(reel.id));
    const list = remote && remote.length ? [...remote, ...local.filter((reel) => !remote!.some((item) => item.id === reel.id))] : local;

    set({
      reels: decorate(list, { likedIds, savedIds, comments }),
      likedIds,
      comments,
      status: 'ready',
      source: remote && remote.length ? 'd1' : 'local',
      page: 1,
    });
  },

  refresh: async () => {
    await get().load();
  },

  loadMore: async () => {
    const { loadingMore, source, page, reels, likedIds, savedIds, comments } = get();
    if (loadingMore || source !== 'd1') return;
    set({ loadingMore: true });
    try {
      const next = await fetchReelPage(page + 1, REELS_PAGE_SIZE);
      if (next?.length) {
        const fresh = next.filter((reel) => !reels.some((item) => item.id === reel.id));
        set({
          reels: [...reels, ...decorate(fresh, { likedIds, savedIds, comments })],
          page: page + 1,
        });
      }
    } catch {
      // Keep the page number so the next swipe tries again.
    } finally {
      set({ loadingMore: false });
    }
  },

  setCurrentIndex: (index) => {
    const { reels } = get();
    if (index < 0 || index >= reels.length) return;
    set({ currentIndex: index });
    // The end of the list asks for the next page.
    if (index >= reels.length - 2) void get().loadMore();
  },

  toggleLike: (reelId) => {
    if (!guardRestrictedAction('like')) return;
    const liked = !get().likedIds[reelId];
    const before = get().reels;

    set((state) => ({
      likedIds: { ...state.likedIds, [reelId]: liked },
      reels: state.reels.map((reel) =>
        reel.id === reelId
          ? {
              ...reel,
              likedByMe: liked,
              likes: Math.max(0, reel.likes + (liked ? 1 : -1)),
            }
          : reel
      ),
    }));

    // The profile Reels tab reads its own like map: keep both the same.
    const profile = useProfileStore.getState();
    if (profile.reels.some((reel) => reel.id === reelId)) {
      if (Boolean(profile.likedReels[reelId]) !== liked) profile.toggleLikeReel(reelId);
    }

    sendReelLike(reelId, liked).catch(() => {
      set((state) => ({
        reels: before,
        likedIds: { ...state.likedIds, [reelId]: !liked },
      }));
      get().showToast('Could not update the like. Try again.');
    });
  },

  toggleSave: (reelId) => {
    const saved = !get().savedIds.includes(reelId);
    set((state) => ({
      savedIds: saved
        ? [reelId, ...state.savedIds]
        : state.savedIds.filter((id) => id !== reelId),
      reels: state.reels.map((reel) =>
        reel.id === reelId ? { ...reel, savedByMe: saved } : reel
      ),
      toast: {
        id: Date.now(),
        text: saved ? 'Saved to Saved' : 'Removed from saved',
        savedReelId: saved ? reelId : undefined,
      },
    }));

    sendReelSave(reelId, saved).catch(() => {
      set((state) => ({
        savedIds: saved
          ? state.savedIds.filter((id) => id !== reelId)
          : [reelId, ...state.savedIds],
        reels: state.reels.map((reel) =>
          reel.id === reelId ? { ...reel, savedByMe: !saved } : reel
        ),
      }));
      get().showToast('Could not save the reel. Try again.');
    });
  },

  addComment: (reelId, text) => {
    if (!guardRestrictedAction('comment')) return;
    const body = text.trim();
    if (!body) return;
    // The comments live in the profile store too, so the post comment sheet and
    // the reel comment sheet show the same list.
    useProfileStore.getState().addComment(reelId, body);
    const list = useProfileStore.getState().comments[reelId] ?? [];
    set((state) => ({
      comments: { ...state.comments, [reelId]: toReelComments(list) },
      reels: state.reels.map((reel) =>
        reel.id === reelId ? { ...reel, comments: list.length } : reel
      ),
    }));
    sendReelComment(reelId, body).catch(() => {
      get().showToast('Comment saved on this device only.');
    });
  },

  toggleCommentLike: (commentId) => {
    if (!guardRestrictedAction('like')) return;
    set((state) => ({
      commentLikes: { ...state.commentLikes, [commentId]: !state.commentLikes[commentId] },
    }));
  },

  setMuted: (muted) => set({ muted }),

  toggleMuted: () => set((state) => ({ muted: !state.muted })),

  markViewed: (reelId) =>
    set((state) =>
      state.viewedIds.includes(reelId)
        ? state
        : { viewedIds: [...state.viewedIds, reelId] }
    ),

  hideReel: (reelId) =>
    set((state) => {
      const reels = state.reels.filter((reel) => reel.id !== reelId);
      return {
        reels,
        hiddenIds: state.hiddenIds.includes(reelId)
          ? state.hiddenIds
          : [...state.hiddenIds, reelId],
        currentIndex: Math.max(0, Math.min(state.currentIndex, reels.length - 1)),
        toast: {
          id: Date.now(),
          text: 'You will see fewer reels like this.',
        },
      };
    }),

  removeReel: (reelId) => {
    const index = get().reels.findIndex((reel) => reel.id === reelId);
    useProfileStore.setState((state) => ({
      reels: state.reels.filter((reel) => reel.id !== reelId),
    }));
    set((state) => ({
      reels: state.reels.filter((reel) => reel.id !== reelId),
      savedIds: state.savedIds.filter((id) => id !== reelId),
      currentIndex: Math.max(0, Math.min(state.currentIndex, state.reels.length - 2)),
      toast: { id: Date.now(), text: 'Reel deleted.' },
    }));
    // The deleted reel is the one on screen, so step back one row.
    if (index >= 0) set({ currentIndex: Math.max(0, index - (index === 0 ? 0 : 1)) });
  },

  showToast: (text, savedReelId) => set({ toast: { id: Date.now(), text, savedReelId } }),

  clearToast: () => set({ toast: null }),
}));

/* -------------------------------------------------------------------------- */
/* AsyncStorage                                                               */
/* -------------------------------------------------------------------------- */

const STORAGE_KEY = 'esogram.reels.v2';
const canPersist = typeof window !== 'undefined';
let hydrated = false;

async function hydrateReels() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as {
        savedIds?: string[];
        likedIds?: Record<string, boolean>;
        muted?: boolean;
        viewedIds?: string[];
        hiddenIds?: string[];
      };
      useReelsStore.setState((state) => ({
        savedIds: Array.isArray(saved.savedIds) ? saved.savedIds : state.savedIds,
        likedIds: { ...state.likedIds, ...(saved.likedIds ?? {}) },
        muted: typeof saved.muted === 'boolean' ? saved.muted : state.muted,
        viewedIds: Array.isArray(saved.viewedIds) ? saved.viewedIds : state.viewedIds,
        hiddenIds: Array.isArray(saved.hiddenIds) ? saved.hiddenIds : state.hiddenIds,
      }));
    }
  } catch {
    // A corrupt value starts from the seeded state.
  } finally {
    hydrated = true;
  }
}

if (canPersist) {
  void hydrateReels();
  useReelsStore.subscribe((state) => {
    if (!hydrated) return;
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        savedIds: state.savedIds,
        likedIds: state.likedIds,
        muted: state.muted,
        viewedIds: state.viewedIds,
        hiddenIds: state.hiddenIds,
      })
    ).catch(() => {});
  });
}

/* -------------------------------------------------------------------------- */
/* Hooks                                                                      */
/* -------------------------------------------------------------------------- */

/** One reel by id, from the loaded list or the seeded accounts. */
export function useReel(reelId: string | undefined): Reel | undefined {
  const reels = useReelsStore((state) => state.reels);
  return useMemo(
    () => (reelId ? reels.find((reel) => reel.id === reelId) : undefined),
    [reelId, reels]
  );
}

/** The comments of one reel, oldest first. */
export function useReelComments(reelId: string | undefined): ReelComment[] {
  const fromStore = useReelsStore((state) => (reelId ? state.comments[reelId] : undefined));
  const fromProfile = useProfileStore((state) => (reelId ? state.comments[reelId] : undefined));
  return useMemo(() => {
    if (fromStore?.length) return fromStore;
    if (fromProfile?.length) return toReelComments(fromProfile);
    return [];
  }, [fromStore, fromProfile]);
}

/** Counts and labels the player and the grids share. */
export { formatCount };
