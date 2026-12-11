/**
 * GIPHY state (Zustand + AsyncStorage).
 *
 * One store for the picker, the three screens and every place a GIF is used:
 *   trendingGifs, trendingStickers, searchResults, categories, favorites,
 *   recentGifs, isLoading.
 *
 * `searchGifs` waits 300 ms after the last keystroke, so one search is one
 * request. Favorites and recents are kept on the device at once and copied to
 * the Worker, so they follow the signed-in account to another phone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  addFavorite as addFavoriteRemote,
  addRecent as addRecentRemote,
  categories as fetchCategoryList,
  fetchFavorites,
  fetchRecent,
  getGifById as fetchGif,
  isGiphyConfigured,
  removeFavorite as removeFavoriteRemote,
  searchGifs as searchGifsApi,
  trending,
  trendingStickers,
  type GiphyCategory,
  type GiphyGif,
} from '@/lib/giphy';

const STORAGE_KEY = 'esogram.giphy.v1';
const SEARCH_DEBOUNCE_MS = 300;

type Persisted = { favorites: GiphyGif[]; recentGifs: GiphyGif[] };

export type GiphyTab = 'gifs' | 'stickers';

type GiphyState = {
  trendingGifs: GiphyGif[];
  trendingStickers: GiphyGif[];
  searchResults: GiphyGif[];
  categories: GiphyCategory[];
  favorites: GiphyGif[];
  recentGifs: GiphyGif[];
  isLoading: boolean;
  /** A search request is in flight (shows the shimmer, keeps the old grid). */
  isSearching: boolean;
  error: string | null;
  query: string;
  tab: GiphyTab;
  category: string | null;
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  getTrending: (force?: boolean) => Promise<void>;
  getStickers: (force?: boolean) => Promise<void>;
  getCategories: () => Promise<void>;
  searchGifs: (query: string) => Promise<void>;
  setTab: (tab: GiphyTab) => void;
  setCategory: (slug: string | null) => Promise<void>;
  addFavorite: (gif: GiphyGif) => Promise<void>;
  removeFavorite: (gifId: string) => Promise<void>;
  toggleFavorite: (gif: GiphyGif) => Promise<void>;
  addRecent: (gif: GiphyGif) => void;
  getGifById: (gifId: string) => Promise<GiphyGif | null>;
  sync: () => Promise<void>;
  clearSearch: () => void;
};

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let searchSeq = 0;

function save(state: Pick<GiphyState, 'favorites' | 'recentGifs'>) {
  const data: Persisted = { favorites: state.favorites, recentGifs: state.recentGifs };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

function pushRecent(list: GiphyGif[], gif: GiphyGif): GiphyGif[] {
  return [{ ...gif, isRecent: true }, ...list.filter((item) => item.id !== gif.id)].slice(0, 12);
}

/** Marks favorites and recents that came back from GIPHY. */
function mark(list: GiphyGif[], favorites: GiphyGif[], recent: GiphyGif[]): GiphyGif[] {
  return list.map((gif) => ({
    ...gif,
    isFavorite: favorites.some((item) => item.id === gif.id),
    isRecent: recent.some((item) => item.id === gif.id),
  }));
}

export const useGiphyStore = create<GiphyState>((set, get) => ({
  trendingGifs: [],
  trendingStickers: [],
  searchResults: [],
  categories: [],
  favorites: [],
  recentGifs: [],
  isLoading: false,
  isSearching: false,
  error: null,
  query: '',
  tab: 'gifs',
  category: null,
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        set({
          favorites: Array.isArray(saved.favorites) ? saved.favorites : [],
          recentGifs: Array.isArray(saved.recentGifs) ? saved.recentGifs : [],
        });
      }
    } catch {
      // A corrupt blob starts with empty lists.
    }
    set({ status: 'ready' });
    void get().sync();
  },

  getTrending: async (force = false) => {
    if (!isGiphyConfigured()) return;
    if (get().trendingGifs.length && !force) return;
    set({ isLoading: true, error: null });
    try {
      const gifs = await trending();
      set((state) => ({
        trendingGifs: mark(gifs, state.favorites, state.recentGifs),
        isLoading: false,
      }));
    } catch {
      set({ isLoading: false, error: 'Could not load GIFs' });
    }
  },

  getStickers: async (force = false) => {
    if (!isGiphyConfigured()) return;
    if (get().trendingStickers.length && !force) return;
    try {
      const gifs = await trendingStickers();
      set((state) => ({
        trendingStickers: mark(gifs, state.favorites, state.recentGifs),
      }));
    } catch {
      // The GIF tab still works when stickers do not.
    }
  },

  getCategories: async () => {
    if (get().categories.length || !isGiphyConfigured()) return;
    const list = await fetchCategoryList();
    set({ categories: list });
  },

  /** One request for the last keystroke; a slow answer cannot replace a newer one. */
  searchGifs: async (query) => {
    const term = query.trim();
    set({ query });
    if (searchTimer) clearTimeout(searchTimer);
    if (!term) {
      searchSeq += 1;
      set({ searchResults: [], isSearching: false });
      return;
    }
    set({ isSearching: true, error: null });
    searchTimer = setTimeout(async () => {
      searchSeq += 1;
      const seq = searchSeq;
      const isSticker = get().tab === 'stickers';
      const results = await searchGifsApi(term, isSticker);
      if (seq !== searchSeq) return;
      set((state) => ({
        searchResults: mark(results, state.favorites, state.recentGifs),
        isSearching: false,
      }));
    }, SEARCH_DEBOUNCE_MS);
  },

  setTab: (tab) => {
    if (get().tab === tab) return;
    set({ tab, searchResults: [] });
    if (tab === 'stickers') void get().getStickers();
    else void get().getTrending();
  },

  setCategory: async (slug) => {
    set({ category: slug });
    if (!slug) {
      set({ searchResults: [] });
      return;
    }
    set({ isSearching: true });
    const results = await searchGifsApi(slug.replace(/-/g, ' '), get().tab === 'stickers');
    set((state) => ({
      searchResults: mark(results, state.favorites, state.recentGifs),
      isSearching: false,
    }));
  },

  addFavorite: async (gif) => {
    set((state) => ({
      favorites: [{ ...gif, isFavorite: true }, ...state.favorites.filter((item) => item.id !== gif.id)],
    }));
    save(get());
    await addFavoriteRemote(gif);
  },

  removeFavorite: async (gifId) => {
    set((state) => ({ favorites: state.favorites.filter((item) => item.id !== gifId) }));
    save(get());
    await removeFavoriteRemote(gifId);
  },

  toggleFavorite: async (gif) => {
    if (get().favorites.some((item) => item.id === gif.id)) await get().removeFavorite(gif.id);
    else await get().addFavorite(gif);
  },

  addRecent: (gif) => {
    set((state) => ({ recentGifs: pushRecent(state.recentGifs, gif) }));
    save(get());
    void addRecentRemote(gif);
  },

  getGifById: async (gifId) => {
    const known = [
      ...get().favorites,
      ...get().recentGifs,
      ...get().trendingGifs,
      ...get().trendingStickers,
      ...get().searchResults,
    ].find((gif) => gif.id === gifId);
    if (known) return known;
    const gif = await fetchGif(gifId);
    return gif ? { ...gif, isFavorite: get().favorites.some((item) => item.id === gif.id) } : null;
  },

  sync: async () => {
    const [favorites, recent] = await Promise.all([fetchFavorites(), fetchRecent()]);
    if (!favorites.length && !recent.length) return;
    set((state) => ({
      favorites: favorites.length ? favorites : state.favorites,
      recentGifs: recent.length ? recent : state.recentGifs,
    }));
  },

  clearSearch: () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchSeq += 1;
    set({ query: '', searchResults: [], isSearching: false });
  },
}));

/** Loads the device lists once; the root layout also calls this. */
if (typeof window !== 'undefined') {
  void useGiphyStore.getState().hydrate();
}

export { SEARCH_DEBOUNCE_MS };
