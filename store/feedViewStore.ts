/**
 * Which feed the Home dropdown shows, and the accounts in Favorites.
 *
 * The Worker has no favorites route, so both live on the device and survive a
 * restart. `view` is the choice the dropdown makes: every post, the accounts
 * you follow, or your favorite accounts only.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type FeedView = 'all' | 'following' | 'favorites';

type FeedViewState = {
  view: FeedView;
  favorites: string[];
  ready: boolean;
  hydrate: () => Promise<void>;
  setView: (view: FeedView) => void;
  toggleFavorite: (username: string) => void;
};

const STORAGE_KEY = 'esogram.feedview.v1';

function save(view: FeedView, favorites: string[]) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ view, favorites })).catch(() => {
    // The in-memory choice still holds for this session.
  });
}

export const useFeedViewStore = create<FeedViewState>((set, get) => ({
  view: 'all',
  favorites: [],
  ready: false,

  hydrate: async () => {
    if (get().ready) return;
    let view: FeedView = 'all';
    let favorites: string[] = [];
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { view?: string; favorites?: unknown };
        if (saved.view === 'following' || saved.view === 'favorites') view = saved.view;
        if (Array.isArray(saved.favorites)) {
          favorites = saved.favorites.filter((item): item is string => typeof item === 'string');
        }
      }
    } catch {
      // A bad record starts from all posts and no favorites.
    }
    set({ view, favorites, ready: true });
  },

  setView: (view) => {
    set({ view });
    save(view, get().favorites);
  },

  toggleFavorite: (username) => {
    const handle = String(username ?? '').trim();
    if (!handle) return;
    const favorites = get().favorites.includes(handle)
      ? get().favorites.filter((item) => item !== handle)
      : [...get().favorites, handle];
    set({ favorites });
    save(get().view, favorites);
  },
}));
