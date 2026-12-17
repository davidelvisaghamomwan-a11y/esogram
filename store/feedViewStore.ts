/**
 * Which feed the Home dropdown shows, and the accounts in Favorites.
 *
 * The Worker keeps the favorites (`/api/favorites`) and the view choice stays on
 * the device. `view` is the choice the dropdown makes:
 *   forYou    - everyone, mixed at random (the default)
 *   following - only the accounts you follow
 *   followers - only the accounts that follow you
 *   favorites - only your favorite accounts
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { fetchFavoriteAccounts, setFavoriteAccount } from '@/lib/api';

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

// Startup and Home can read the same device preference without duplicating storage I/O.
let pendingView: Promise<{ view: FeedView; favorites: string[] }> | null = null;

export function readLocalFeedView() {
  if (!pendingView) {
    pendingView = (async () => {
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
      return { view, favorites };
    })().finally(() => { pendingView = null; });
  }
  return pendingView;
}

export const useFeedViewStore = create<FeedViewState>((set, get) => ({
  view: 'forYou',
  favorites: [],
  ready: false,

  hydrate: async () => {
    if (get().ready) return;
    const { view, favorites } = await readLocalFeedView();
    if (get().ready) return;
    set({ view, favorites, ready: true });
    // The account's favourites come from the Worker, so they follow a new phone.
    const remote = await fetchFavoriteAccounts().catch(() => []);
    if (remote.length) {
      const merged = Array.from(new Set([...favorites, ...remote.map((row) => row.username)]));
      set({ favorites: merged });
      save(view, merged);
    }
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
    void setFavoriteAccount(handle, favorites.includes(handle)).catch(() => {});
  },
}));
