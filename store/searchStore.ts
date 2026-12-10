/**
 * Search state (Zustand + AsyncStorage).
 *
 * The store owns the three things that must survive a restart:
 *   - `history`   the last 20 searches, newest first
 *   - `paused`    when on, a search is not written to history
 *
 * The results are not stored. They are derived from the profile store with
 * `buildSearchResults`, so liking a post or following an account changes the
 * answer without a second copy of the data. `search()` records the query once;
 * the screen runs it through the pure matcher on every keystroke.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { SEED_SEARCH_HISTORY } from '@/lib/mockSearch';

const STORAGE_KEY = 'instaclone.search.v1';
/** The brief allows 20 rows: enough to reuse, short enough to scan. */
export const MAX_SEARCH_HISTORY = 20;

type SearchState = {
  history: string[];
  paused: boolean;
  status: 'idle' | 'ready';
  hydrate: () => Promise<void>;
  /** Adds one query, keeps the newest copy and caps the list. */
  addHistory: (query: string) => void;
  removeHistory: (query: string) => void;
  clearHistory: () => void;
  setPaused: (value: boolean) => void;
  /** The brief's search() action: records the query unless history is paused. */
  search: (query: string) => void;
  reset: () => void;
};

function persisted(history: string[], paused: boolean) {
  return JSON.stringify({ history: history.slice(0, MAX_SEARCH_HISTORY), paused });
}

function save(history: string[], paused: boolean) {
  AsyncStorage.setItem(STORAGE_KEY, persisted(history, paused)).catch(() => {});
}

export const useSearchStore = create<SearchState>((set, get) => ({
  history: SEED_SEARCH_HISTORY,
  paused: false,
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw) as { history?: unknown; paused?: unknown };
        const history = Array.isArray(data.history)
          ? data.history.filter((item): item is string => typeof item === 'string')
          : SEED_SEARCH_HISTORY;
        set({
          history: history.slice(0, MAX_SEARCH_HISTORY),
          paused: Boolean(data.paused),
          status: 'ready',
        });
        return;
      }
    } catch {
      // A corrupt blob starts from the seeds.
    }
    set({ status: 'ready' });
  },

  addHistory: (query) => {
    const text = query.trim();
    if (!text || get().paused) return;
    const history = [text, ...get().history.filter((item) => item !== text)].slice(
      0,
      MAX_SEARCH_HISTORY
    );
    set({ history });
    save(history, get().paused);
  },

  removeHistory: (query) => {
    const history = get().history.filter((item) => item !== query);
    set({ history });
    save(history, get().paused);
  },

  clearHistory: () => {
    set({ history: [] });
    save([], get().paused);
  },

  setPaused: (value) => {
    set({ paused: value });
    save(get().history, value);
  },

  search: (query) => {
    get().addHistory(query);
  },

  reset: () => {
    set({ history: SEED_SEARCH_HISTORY, paused: false, status: 'ready' });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

if (typeof window !== 'undefined') {
  void useSearchStore.getState().hydrate();
}
