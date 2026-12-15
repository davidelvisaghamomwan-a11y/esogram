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
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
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

const VIEWS: FeedView[] = ['forYou', 'following', 'followers', 'favorites'];

function save(view: FeedView) {
  void saveAccountState('homeFeedView', view);
}

export const useFeedViewStore = create<FeedViewState>((set, get) => ({
  view: 'forYou',
  favorites: [],
  ready: false,

  hydrate: async () => {
    if (get().ready) return;
    const saved = await loadAccountState<FeedView>('homeFeedView', 'forYou');
    const view = VIEWS.includes(saved.value) ? saved.value : 'forYou';
    const remote = await fetchFavoriteAccounts().catch(() => []);
    if (saved.uid && auth?.currentUser?.uid !== saved.uid) return;
    set({ view, favorites: remote.map((row) => row.username), ready: true });
  },

  setView: (view) => {
    set({ view });
    save(view);
  },

  toggleFavorite: (username) => {
    const handle = String(username ?? '').trim();
    if (!handle) return;
    const favorites = get().favorites.includes(handle)
      ? get().favorites.filter((item) => item !== handle)
      : [...get().favorites, handle];
    set({ favorites });
    save(get().view);
    void setFavoriteAccount(handle, favorites.includes(handle)).catch(() => {});
  },
}));


if (auth) {
  onAuthStateChanged(auth, () => {
    useFeedViewStore.setState({ view: 'forYou', favorites: [], ready: false });
    void useFeedViewStore.getState().hydrate();
  });
}
