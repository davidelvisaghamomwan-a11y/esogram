import { cacheMediaSource, freshSection, readBackgroundContent } from '@/lib/backgroundContentCache';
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
  deleteReelRemote,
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
import { useFeedStore } from '@/store/feedStore';
import { removePostEverywhere } from '@/lib/postRemoval';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { likeCommentRequest } from '@/lib/commentApi';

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
  /** Session mute. Reels start with sound on after each launch. */
  muted: boolean;
  hiddenIds: string[];
  pendingDeleteIds: string[];
  viewedIds: string[];
  page: number;
  loadingMore: boolean;
  toast: ReelToast | null;
  lastError: string | null;
  /** Account whose feed is currently in memory. */
  loadedFor: string | null;

  load: () => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  addPublished: (reel: Reel) => void;
  updateReelCaption: (reelId: string, caption: string) => void;
  updateReelEdits: (
    reelId: string,
    patch: Partial<Pick<Reel, 'caption' | 'tagPins' | 'tagged' | 'location' | 'locationId'>>
  ) => void;
  addProfileReels: (viewer: string, reels: Reel[]) => void;
  /** Adds reels loaded by an audio page so its grid order is swipeable. */
  mergeReels: (reels: Reel[]) => void;
  setCurrentIndex: (index: number) => void;
  toggleLike: (reelId: string) => void;
  toggleSave: (reelId: string) => void;
  addComment: (reelId: string, text: string) => void;
  toggleCommentLike: (commentId: string) => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  markViewed: (reelId: string) => void;
  hideReel: (reelId: string) => void;
  removeReel: (reelId: string, reason?: string, note?: string) => Promise<boolean>;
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

/** Each load gets a run id, so a slow answer for an old account cannot change newer state. */
let loadRun = 0;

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
  pendingDeleteIds: [],
  viewedIds: [],
  page: 0,
  loadingMore: false,
  toast: null,
  lastError: null,
  loadedFor: null,

  load: async () => {
    if (get().status === 'loading') {
      await new Promise<void>((resolve) => {
        const unsubscribe = useReelsStore.subscribe((state) => {
          if (state.status !== 'loading') {
            unsubscribe();
            resolve();
          }
        });
      });
      return;
    }
    const run = ++loadRun;
    const profile = useProfileStore.getState();
    const previousAccount = get().loadedFor;
    set({
      status: 'loading', lastError: null,
      ...(previousAccount !== null && previousAccount !== profile.me ? { reels: [], currentIndex: 0 } : {}),
    });
    const likedIds: Record<string, boolean> = { ...profile.likedReels };
    const comments = initialComments();
    const savedIds = get().savedIds;

    // A cache read must never keep the player on its loading spinner.
    const background = await readBackgroundContent().catch(() => null);
    if (run !== loadRun) return;
    const snapshot = freshSection(background?.reels);
    if (background && snapshot?.length && useProfileStore.getState().me === profile.me && !get().reels.length) {
      const items = snapshot.filter((reel) => !get().hiddenIds.includes(reel.id) && !get().pendingDeleteIds.includes(reel.id))
        .map((reel) => {
          const local = cacheMediaSource(background, reel.video);
          return { ...reel, poster: cacheMediaSource(background, reel.poster), cachedVideo: typeof local === 'string' && local !== reel.video ? local : undefined };
        });
      set({ reels: decorate(items, { likedIds, savedIds, comments }), loadedFor: profile.me, source: 'local' });
    }

    let remote: Reel[] | null = null;
    try {
      remote = await fetchReelPage(1, REELS_PAGE_SIZE);
    } catch {
      if (run !== loadRun) return;
      const local = localReels().filter((reel) => !get().hiddenIds.includes(reel.id) && !get().pendingDeleteIds.includes(reel.id));
      if (useProfileStore.getState().me !== profile.me) {
        // The account changed while the request was in flight. Leave the loading
        // state so the next load can run for the new account.
        set(get().loadedFor === profile.me
          ? { status: 'idle', reels: [], loadedFor: null }
          : { status: 'idle' });
        return;
      }
      const previous = get();
      const sameAccount = previous.loadedFor === profile.me;
      set({
        reels: sameAccount && previous.reels.length ? previous.reels : decorate(local, { likedIds, savedIds, comments }),
        likedIds, comments, status: 'ready', source: sameAccount ? previous.source : 'local',
        page: sameAccount ? previous.page : 1, loadedFor: profile.me,
        lastError: 'Could not load reels. Check your connection and try again.',
      });
      return;
    }

    if (run !== loadRun) return;
    if (useProfileStore.getState().me !== profile.me) {
      // The account changed while the request was in flight. Leave the loading
      // state so the next load can run for the new account.
      set(get().loadedFor === profile.me
        ? { status: 'idle', reels: [], loadedFor: null }
        : { status: 'idle' });
      return;
    }

    const { hiddenIds, pendingDeleteIds } = get();
    const local = localReels().filter((reel) => !hiddenIds.includes(reel.id) && !pendingDeleteIds.includes(reel.id));
    if (!remote && get().source === 'local' && snapshot?.length && get().reels.length) {
      set({ status: 'ready' });
      return;
    }
    const visibleRemote = remote?.filter((reel) => !hiddenIds.includes(reel.id) && !pendingDeleteIds.includes(reel.id)).map((reel) => {
      const local = background ? cacheMediaSource(background, reel.video) : reel.video;
      return { ...reel, cachedVideo: typeof local === 'string' && local !== reel.video ? local : undefined };
    }) ?? [];
    const list = remote === null ? local : visibleRemote;

    set({
      reels: decorate(list, { likedIds, savedIds, comments }),
      currentIndex: Math.max(0, Math.min(get().currentIndex, list.length - 1)),
      likedIds,
      comments,
      status: 'ready',
      source: remote === null ? 'local' : 'd1',
      page: 1,
      loadedFor: profile.me,
    });
  },

  refresh: async () => {
    await get().load();
  },

  addPublished: (reel) => set((state) => ({
    reels: [reel, ...state.reels.filter((item) => item.id !== reel.id)],
    currentIndex: 0,
    status: 'ready',
    lastError: null,
  })),

  updateReelCaption: (reelId, caption) => set((state) => ({
    reels: state.reels.map((reel) => (reel.id === reelId ? { ...reel, caption } : reel)),
  })),

  updateReelEdits: (reelId, patch) => set((state) => ({
    reels: state.reels.map((reel) => (reel.id === reelId ? { ...reel, ...patch } : reel)),
  })),

  addProfileReels: (viewer, reels) => set((state) => {
    if (useProfileStore.getState().me !== viewer || state.loadedFor !== viewer) return state;
    const known = new Set(state.reels.map((item) => item.id));
    const fresh = reels.filter((item) => !known.has(item.id) && !state.hiddenIds.includes(item.id) && !state.pendingDeleteIds.includes(item.id));
    // A reel already in the feed store gets the profile pin state from the grid.
    const pins = new Map(reels.map((item) => [item.id, item]));
    const updated = state.reels.map((item) => {
      const row = pins.get(item.id);
      if (!row) return item;
      const pinned = Boolean(row.pinned);
      const pinnedAt = row.pinnedAt ?? null;
      return item.pinned === pinned && (item.pinnedAt ?? null) === pinnedAt ? item : { ...item, pinned, pinnedAt };
    });
    return { reels: [...updated, ...decorate(fresh, state)] };
  }),

  mergeReels: (reels) => set((state) => {
    const known = new Set(state.reels.map((item) => item.id));
    const fresh = reels.filter((item) => !known.has(item.id) && !state.hiddenIds.includes(item.id) && !state.pendingDeleteIds.includes(item.id));
    if (!fresh.length) return state;
    return { reels: [...state.reels, ...decorate(fresh, state)] };
  }),

  loadMore: async () => {
    const { loadingMore, source, page, loadedFor, status } = get();
    if (loadingMore || source !== 'd1' || status !== 'ready') return;
    set({ loadingMore: true });
    try {
      const next = await fetchReelPage(page + 1, REELS_PAGE_SIZE);
      if (next?.length) {
        set((state) => {
          if (state.status !== 'ready' || state.loadedFor !== loadedFor || state.page !== page || useProfileStore.getState().me !== loadedFor) return state;
          const fresh = next.filter((reel) => !state.hiddenIds.includes(reel.id) && !state.pendingDeleteIds.includes(reel.id) && !state.reels.some((item) => item.id === reel.id));
          return { reels: [...state.reels, ...decorate(fresh, state)], page: page + 1 };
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
    const liked = !get().commentLikes[commentId];
    set((state) => ({
      commentLikes: { ...state.commentLikes, [commentId]: liked },
    }));
    likeCommentRequest(commentId, liked).catch(() => {});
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

  removeReel: async (reelId, reason, note) => {
    const state = get();
    const index = state.reels.findIndex((reel) => reel.id === reelId);
    const reel = state.reels[index];
    if (!reel || state.pendingDeleteIds.includes(reelId)) return false;
    const viewer = useProfileStore.getState().me;
    const localOnly = useProfileStore.getState().reels.some((item) => item.id === reelId);
    useFeedStore.setState((feed) => ({ pendingDeleteIds: [...new Set([...feed.pendingDeleteIds, reelId])] }));
    set((state) => ({
      reels: state.reels.filter((reel) => reel.id !== reelId),
      pendingDeleteIds: [...state.pendingDeleteIds, reelId],
      currentIndex: Math.max(0, Math.min(state.currentIndex, state.reels.length - 2)),
    }));
    let deleted = false;
    try {
      const result = await deleteReelRemote(reelId, reason, note);
      deleted = result === 'stored' || (result === 'unsupported' && localOnly);
    } catch {
      deleted = false;
    }
    if (deleted) {
      useProfileStore.setState((profile) => ({ reels: profile.reels.filter((item) => item.id !== reelId) }));
      removePostEverywhere(reelId);
      set((current) => ({
        pendingDeleteIds: current.pendingDeleteIds.filter((id) => id !== reelId),
        hiddenIds: [...new Set([...current.hiddenIds, reelId])],
        savedIds: current.savedIds.filter((id) => id !== reelId),
      }));
    } else {
      set((current) => {
        const reels = [...current.reels];
        if (useProfileStore.getState().me === viewer && !reels.some((item) => item.id === reelId)) {
          reels.splice(Math.min(index, reels.length), 0, reel);
        }
        return { reels, pendingDeleteIds: current.pendingDeleteIds.filter((id) => id !== reelId) };
      });
    }
    useFeedStore.setState((feed) => ({ pendingDeleteIds: feed.pendingDeleteIds.filter((id) => id !== reelId) }));
    return deleted;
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
        viewedIds?: string[];
        hiddenIds?: string[];
      };
      useReelsStore.setState((state) => ({
        savedIds: Array.isArray(saved.savedIds) ? saved.savedIds : state.savedIds,
        likedIds: { ...state.likedIds, ...(saved.likedIds ?? {}) },
        // Mute is per session: every new launch starts Reels with sound on.
        muted: false,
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

useProfileStore.subscribe((state, previous) => {
  if (state.me === previous.me) return;
  const store = useReelsStore.getState();
  if (store.loadedFor && store.loadedFor !== state.me) {
    useReelsStore.setState({ reels: [], loadedFor: null, status: 'idle', currentIndex: 0 });
  }
});
