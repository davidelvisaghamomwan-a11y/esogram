/**
 * Explore state (Zustand + AsyncStorage).
 *
 * One store feeds every Explore screen: the wall, its category filter, the
 * search history, the tags and categories the viewer follows, hidden tiles and
 * the two preference switches. The pool is rebuilt from the feed, the device's
 * posts and the reels, so a gate the viewer opens on a detail screen is the same
 * row the grid showed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import type { ProfileReel } from '@/lib/profileData';
import {
  EXPLORE_CATEGORIES,
  buildExploreTiles,
  hideExploreTile,
  likedCategoriesFrom,
  rankTiles,
  resetExploreRemote,
  setTagFollowing,
  type ExploreCategory,
  type ExploreTile,
} from '@/lib/exploreData';

const storageKey = () => `esogram.explore.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;
/** Tiles per page. The wall grows 12 at a time while the end is near. */
const PAGE_SIZE = 12;

export type ExploreToast = {
  id: string;
  text: string;
  undo?: () => void;
};

type Persisted = {
  hiddenIds: string[];
  searchHistory: string[];
  followedTags: string[];
  followedCategories: string[];
  savedLocationIds: string[];
  likedCategories: string[];
  hideSensitive: boolean;
  snoozeSuggested: boolean;
};

type ExploreState = {
  status: 'idle' | 'loading' | 'ready';
  refreshing: boolean;
  loadingMore: boolean;
  page: number;
  hasMore: boolean;
  seed: number;
  pool: ExploreTile[];
  tiles: ExploreTile[];
  categories: ExploreCategory[];
  activeCategory: string;
  hiddenIds: string[];
  searchHistory: string[];
  followedTags: string[];
  followedCategories: string[];
  savedLocationIds: string[];
  likedCategories: string[];
  hideSensitive: boolean;
  snoozeSuggested: boolean;
  toast: ExploreToast | null;

  /** Reads the device state; called once from the Explore screen. */
  hydrate: () => Promise<void>;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  setCategory: (categoryId: string) => void;
  toggleSave: (tile: ExploreTile) => void;
  followTag: (tag: string) => void;
  followCategory: (categoryId: string) => void;
  saveLocation: (locationId: string) => void;
  hide: (tile: ExploreTile) => void;
  undoHide: () => void;
  clearToast: () => void;
  addToHistory: (query: string) => void;
  removeFromHistory: (query: string) => void;
  clearHistory: () => void;
  setHideSensitive: (value: boolean) => void;
  setSnoozeSuggested: (value: boolean) => void;
  resetExplore: () => void;
};

function persist(state: ExploreState) {
  if (!auth?.currentUser?.uid) return;
  const data: Persisted = {
    hiddenIds: state.hiddenIds,
    searchHistory: state.searchHistory,
    followedTags: state.followedTags,
    followedCategories: state.followedCategories,
    savedLocationIds: state.savedLocationIds,
    likedCategories: state.likedCategories,
    hideSensitive: state.hideSensitive,
    snoozeSuggested: state.snoozeSuggested,
  };
  AsyncStorage.setItem(storageKey(), JSON.stringify(data)).catch(() => {});
  void saveSetting('explorePreferences', data).catch(() => {});
}

/** The personalisation signal: categories of the posts the viewer liked. */
function interests(): string[] {
  const profile = useProfileStore.getState();
  const likedIds = Object.entries(profile.likedPosts)
    .filter(([, liked]) => liked)
    .map(([id]) => id);
  const reelsLiked = Object.entries(useReelsStore.getState().likedIds)
    .filter(([, liked]) => liked)
    .map(([id]) => id);
  if (!likedIds.length && !reelsLiked.length) return [];
  const base = buildExploreTiles({
    posts: profile.posts,
    reels: [...serverReelsForExplore(), ...profile.reels],
    feedPosts: useFeedStore.getState().posts,
    users: profile.users,
  });
  const fromPosts = likedCategoriesFrom(likedIds, profile.posts, base);
  const fromReels = base
    .filter((tile) => tile.reelId && reelsLiked.includes(tile.reelId) && tile.category !== 'all')
    .map((tile) => tile.category);
  return [...new Set([...fromPosts, ...fromReels])];
}

/** One sponsored cell, taken from a real account so its tap has a page. */
function withSponsored(pool: ExploreTile[], me: string): ExploreTile[] {
  const sponsor = pool.find(
    (tile) => tile.kind !== 'reel' && tile.username !== me && tile.postId
  );
  if (!sponsor) return pool;
  const insertAt = Math.min(pool.length, 6);
  const card: ExploreTile = {
    ...sponsor,
    id: `sponsored-${sponsor.id}`,
    kind: 'sponsored',
    sponsored: { advertiser: sponsor.username, label: 'Sponsored' },
  };
  return [...pool.slice(0, insertAt), card, ...pool.slice(insertAt)];
}

function serverReelsForExplore(): ProfileReel[] {
  const users = useProfileStore.getState().users;
  const uri = (source: unknown): string => {
    if (typeof source === 'string') return source;
    if (source && typeof source === 'object' && typeof (source as { uri?: unknown }).uri === 'string') {
      return (source as { uri: string }).uri;
    }
    return '';
  };
  return useReelsStore
    .getState()
    .reels.filter((reel) => Boolean(reel.video))
    .map((reel) => ({
      id: reel.id,
      username: reel.username,
      image: uri(reel.poster) || uri(users[reel.username]?.avatar),
      caption: reel.caption,
      isVerified: reel.isVerified,
      audioId: reel.audio.id,
      audioName: `${reel.audio.name}${reel.audio.artist ? ` · ${reel.audio.artist}` : ''}`,
      videoVolume: reel.audio.videoVolume,
      musicVolume: reel.audio.musicVolume,
      likes: reel.likes,
      comments: reel.comments,
      views: reel.views,
      gifts: reel.gifts,
      video: reel.video,
      createdAt: reel.createdAt,
      tagged: reel.tagPins.map((tag) => tag.username),
      location: reel.location,
      shares: reel.shares,
      allowDownloads: reel.allowDownloads,
    }));
}

function buildPool(state: ExploreState): { pool: ExploreTile[]; interests: string[] } {
  const profile = useProfileStore.getState();
  const feed = useFeedStore.getState();
  const me = profile.me;
  const blocked = profile.blocked;
  const all = buildExploreTiles({
    posts: profile.posts,
    reels: [...serverReelsForExplore(), ...profile.reels],
    feedPosts: feed.posts,
    users: profile.users,
  });

  const found = interests();
  const ranked = rankTiles(
    all.filter((tile) => !blocked.includes(tile.username) && !state.hiddenIds.includes(tile.id)),
    { likedCategories: found, seed: state.seed, category: state.activeCategory }
  );
  const pool = state.activeCategory === 'all' ? withSponsored(ranked, me) : ranked;
  return { pool, interests: [...new Set([...state.likedCategories, ...found])] };
}

function visible(pool: ExploreTile[], page: number) {
  return pool.slice(0, Math.min(pool.length, page * PAGE_SIZE));
}

export const useExploreStore = create<ExploreState>((set, get) => ({
  status: 'idle',
  refreshing: false,
  loadingMore: false,
  page: 1,
  hasMore: false,
  seed: 0,
  pool: [],
  tiles: [],
  categories: EXPLORE_CATEGORIES,
  activeCategory: 'all',
  hiddenIds: [],
  searchHistory: [],
  followedTags: [],
  followedCategories: [],
  savedLocationIds: [],
  likedCategories: [],
  hideSensitive: true,
  snoozeSuggested: false,
  toast: null,

  hydrate: async () => {
    if (get().status !== 'idle') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    let local: Partial<Persisted> = {};
    if (uid) {
      try {
        const raw = await AsyncStorage.getItem(storageKey());
        if (raw) local = JSON.parse(raw) as Partial<Persisted>;
      } catch {
        // A corrupt device cache starts with server defaults.
      }
      const remote = await loadRemoteSettings();
      if (auth?.currentUser?.uid !== uid) return;
      const remotePrefs = remote?.explorePreferences as Partial<Persisted> | undefined;
      const hasRemote = Boolean(remotePrefs && typeof remotePrefs === 'object');
      const data = hasRemote ? remotePrefs! : local;
      set({
        hiddenIds: Array.isArray(data.hiddenIds) ? data.hiddenIds : [],
        searchHistory: Array.isArray(data.searchHistory) ? data.searchHistory.slice(0, 20) : [],
        followedTags: Array.isArray(data.followedTags) ? data.followedTags : [],
        followedCategories: Array.isArray(data.followedCategories) ? data.followedCategories : [],
        savedLocationIds: Array.isArray(data.savedLocationIds) ? data.savedLocationIds : [],
        likedCategories: Array.isArray(data.likedCategories) ? data.likedCategories : [],
        hideSensitive: typeof data.hideSensitive === 'boolean' ? data.hideSensitive : true,
        snoozeSuggested: typeof data.snoozeSuggested === 'boolean' ? data.snoozeSuggested : false,
      });
      if (!hasRemote) void saveSetting('explorePreferences', data).catch(() => {});
    } else {
      set({
        hiddenIds: [], searchHistory: [], followedTags: [], followedCategories: [],
        savedLocationIds: [], likedCategories: [], hideSensitive: true, snoozeSuggested: false,
      });
    }
    await get().load();
  },

  load: async () => {
    if (get().status === 'loading') return;
    set({ status: get().tiles.length ? get().status : 'loading' });
    const state = get();
    const { pool, interests: found } = buildPool(state);
    set({
      pool,
      tiles: visible(pool, 1),
      page: 1,
      hasMore: pool.length > PAGE_SIZE,
      likedCategories: found,
      status: 'ready',
    });
    persist(get());
  },

  refresh: async () => {
    set({ refreshing: true, seed: get().seed + 1 });
    // A short pause shows the refresh spinner, like a network page.
    await new Promise((resolve) => setTimeout(resolve, 450));
    const { pool, interests: found } = buildPool(get());
    set({
      pool,
      tiles: visible(pool, 1),
      page: 1,
      hasMore: pool.length > PAGE_SIZE,
      likedCategories: found,
      refreshing: false,
      status: 'ready',
    });
    persist(get());
  },

  loadMore: async () => {
    const state = get();
    if (state.loadingMore || !state.hasMore) return;
    set({ loadingMore: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const nextPage = get().page + 1;
    const next = visible(get().pool, nextPage);
    set({
      page: nextPage,
      tiles: next,
      hasMore: next.length < get().pool.length,
      loadingMore: false,
    });
  },

  setCategory: (categoryId) => {
    if (get().activeCategory === categoryId) return;
    set({ activeCategory: categoryId, status: 'loading', tiles: [] });
    const { pool, interests: found } = buildPool(get());
    set({
      pool,
      tiles: visible(pool, 1),
      page: 1,
      hasMore: pool.length > PAGE_SIZE,
      likedCategories: found,
      status: 'ready',
    });
  },

  toggleSave: (tile) => {
    const profile = useProfileStore.getState();
    const feed = useFeedStore.getState();
    const reels = useReelsStore.getState();
    if (tile.reelId) {
      reels.toggleSave(tile.reelId);
      return;
    }
    if (!tile.postId) return;
    if (tile.source === 'feed' && feed.posts.some((post) => post.id === tile.postId)) {
      feed.toggleSave(tile.postId);
      return;
    }
    profile.toggleSave(tile.postId);
  },

  followTag: (tag) => {
    const needle = tag.toLowerCase().replace(/^#/, '');
    const following = get().followedTags.includes(needle);
    set((state) => ({
      followedTags: following
        ? state.followedTags.filter((item) => item !== needle)
        : [...state.followedTags, needle],
    }));
    persist(get());
    setTagFollowing(needle, !following).catch(() => {
      // The Worker has no tag follows yet: the device state stands.
    });
  },

  followCategory: (categoryId) => {
    set((state) => ({
      followedCategories: state.followedCategories.includes(categoryId)
        ? state.followedCategories.filter((item) => item !== categoryId)
        : [...state.followedCategories, categoryId],
    }));
    persist(get());
  },

  saveLocation: (locationId) => {
    set((state) => ({
      savedLocationIds: state.savedLocationIds.includes(locationId)
        ? state.savedLocationIds.filter((item) => item !== locationId)
        : [...state.savedLocationIds, locationId],
    }));
    persist(get());
  },

  hide: (tile) => {
    const hidden = [...new Set([...get().hiddenIds, tile.id])];
    set({
      hiddenIds: hidden,
      tiles: get().tiles.filter((item) => item.id !== tile.id),
      pool: get().pool.filter((item) => item.id !== tile.id),
      toast: {
        id: `${Date.now()}`,
        text: "We'll show fewer posts like this",
        undo: () => get().undoHide(),
      },
    });
    persist(get());
    if (tile.postId) {
      hideExploreTile(tile.postId).catch(() => {
        // Local hide holds even without the Worker route.
      });
    }
  },

  undoHide: () => {
    const state = get();
    const lastHidden = state.hiddenIds[state.hiddenIds.length - 1];
    if (!lastHidden) return;
    const hiddenIds = state.hiddenIds.filter((id) => id !== lastHidden);
    const { pool, interests: found } = buildPool({ ...state, hiddenIds });
    set({
      hiddenIds,
      pool,
      tiles: visible(pool, state.page),
      likedCategories: found,
      toast: null,
    });
    persist(get());
  },

  clearToast: () => set({ toast: null }),

  addToHistory: (query) => {
    const text = query.trim();
    if (!text) return;
    set((state) => ({
      searchHistory: [text, ...state.searchHistory.filter((item) => item !== text)].slice(0, 20),
    }));
    persist(get());
  },

  removeFromHistory: (query) => {
    set((state) => ({ searchHistory: state.searchHistory.filter((item) => item !== query) }));
    persist(get());
  },

  clearHistory: () => {
    set({ searchHistory: [] });
    persist(get());
  },

  setHideSensitive: (value) => {
    set({ hideSensitive: value });
    persist(get());
  },

  setSnoozeSuggested: (value) => {
    set({ snoozeSuggested: value });
    persist(get());
  },

  resetExplore: () => {
    set({ likedCategories: [], searchHistory: [], seed: get().seed + 1 });
    const { pool } = buildPool(get());
    set({ pool, tiles: visible(pool, 1), page: 1, hasMore: pool.length > PAGE_SIZE, toast: null });
    persist(get());
    resetExploreRemote().catch(() => {
      // Local reset always applies.
    });
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useExploreStore.setState({
      status: 'idle',
      refreshing: false,
      loadingMore: false,
      page: 1,
      hasMore: false,
      pool: [],
      tiles: [],
      hiddenIds: [],
      searchHistory: [],
      followedTags: [],
      followedCategories: [],
      savedLocationIds: [],
      likedCategories: [],
      hideSensitive: true,
      snoozeSuggested: false,
      toast: null,
    });
    if (user) void useExploreStore.getState().hydrate();
  });
}

/* -------------------------------------------------------------------------- */
/* Small hooks                                                                */
/* -------------------------------------------------------------------------- */

/** True when this tile is in Saved, read from the store that owns it. */
export function useTileSaved(tile: ExploreTile): boolean {
  const feedSaved = useFeedStore((state) => (tile.postId ? state.savedIds.includes(tile.postId) : false));
  const reelSaved = useReelsStore((state) => (tile.reelId ? state.savedIds.includes(tile.reelId) : false));
  const profileSaved = useProfileStore((state) =>
    tile.postId ? state.savedPostIds.includes(tile.postId) : false
  );
  if (tile.reelId) return reelSaved;
  if (tile.source === 'feed') return feedSaved;
  return profileSaved;
}

/** The accounts Explore can suggest: everyone but the viewer and blocked rows. */
export function explorePeople() {
  const profile = useProfileStore.getState();
  return Object.values(profile.users).filter(
    (user) => user.username !== profile.me && !profile.blocked.includes(user.username)
  );
}
