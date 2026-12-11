/**
 * Which feed the Home dropdown shows, and the accounts in Favorites.
 *
 * The Worker has no favorites route, so both live on the device and survive a
 * restart. `view` is the choice the dropdown makes:
 *   forYou    - everyone, mixed at random (the default)
 *   following - only the accounts you follow
 *   followers - only the accounts that follow you
 *   favorites - only your favorite accounts
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type FeedView = 'forYou' | 'following' | 'followers' | 'favorites';

type FeedViewState = {
  view: FeedView;
  favorites: string[];
  ready: boolean;
  hydrate: () => Promise<void>;
  setView: (view: FeedView) => void;
  toggleFavorite: (username: string) => void;
};

const STORAGE_KEY = 'esogram.feedview.v1';

const VIEWS: FeedView[] = ['forYou', 'following', 'followers', 'favorites'];

function save(view: FeedView, favorites: string[]) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ view, favorites })).catch(() => {
    // The in-memory choice still holds for this session.
  });
}

export const useFeedViewStore = create<FeedViewState>((set, get) => ({
  view: 'forYou',
  favorites: [],
  ready: false,

  hydrate: async () => {
    if (get().ready) return;
    let view: FeedView = 'forYou';
    let favorites: string[] = [];
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { view?: string; favorites?: unknown };
        // 'all' was the old name for the mixed feed.
        if (saved.view === 'all') view = 'forYou';
        else if (VIEWS.includes(saved.view as FeedView)) view = saved.view as FeedView;
        if (Array.isArray(saved.favorites)) {
          favorites = saved.favorites.filter((item): item is string => typeof item === 'string');
        }
      }
    } catch {
      // A bad record starts from the mixed feed and no favorites.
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
