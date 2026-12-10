/**
 * Search state (Zustand + AsyncStorage).
 *
 * The store owns the things that must survive a restart or a screen change:
 *   - `query`           the words in the field right now (`setQuery`)
 *   - `recentSearches`  the last 20 rows, newest first, each with its target
 *   - `history`         the same words as plain strings, for `/search`
 *   - `paused`          when on, nothing new is written
 *
 * A recent row is an object, not a word, because a tap must go straight to the
 * profile, tag, place or sound that was opened. That is the brief's
 * `recentSearches: Recent[]` and `POST /search/recent`.
 *
 * Results are not stored. They are derived from the profile store and
 * `lib/searchData.ts` (`buildSearchResults`), so following an account or a tag
 * changes the answer without a second copy of the data going stale.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { SEED_SEARCH_HISTORY } from '@/lib/mockSearch';
import type { RecentSearch } from '@/lib/searchData';

const STORAGE_KEY = 'instaclone.search.v1';
/** The brief allows 20 rows: enough to reuse, short enough to scan. */
export const MAX_SEARCH_HISTORY = 20;
export const MAX_RECENT_SEARCHES = 20;

type SearchState = {
  /** The live text in the field. Not persisted: a restart starts empty. */
  query: string;
  history: string[];
  recentSearches: RecentSearch[];
  paused: boolean;
  status: 'idle' | 'ready';
  hydrate: () => Promise<void>;
  /** The brief's setQuery: one writer for the field and every tab. */
  setQuery: (query: string) => void;
  /** Adds one query string, keeps the newest copy and caps the list. */
  addHistory: (query: string) => void;
  removeHistory: (query: string) => void;
  clearHistory: () => void;
  /** Adds a typed row and moves a duplicate to the top. */
  addRecent: (item: Omit<RecentSearch, 'at'>) => void;
  removeRecent: (id: string) => void;
  /** The brief's name for one-row removal. */
  clearOne: (id: string) => void;
  clearRecent: () => void;
  setPaused: (value: boolean) => void;
  /** The brief's search() action: records the query unless history is paused. */
  search: (query: string) => void;
  reset: () => void;
};

/** The four first-run rows, typed so each one already knows where it goes. */
function seedRecents(): RecentSearch[] {
  const at = Date.now();
  return SEED_SEARCH_HISTORY.map((label, index) => {
    const base = { id: '', kind: 'user' as const, label, subtitle: '', at: at - index };
    if (label.startsWith('#')) {
      const tag = label.slice(1);
      return { ...base, id: `tag:${tag}`, kind: 'tag' as const, subtitle: 'Hashtag', tag };
    }
    if (label === 'maya.films' || label.includes('.')) {
      return {
        ...base,
        id: `user:${label}`,
        kind: 'user' as const,
        subtitle: label,
        username: label,
      };
    }
    return {
      ...base,
      id: `place:${label}`,
      kind: 'place' as const,
      subtitle: 'Place',
      placeId: label,
    };
  });
}

function isRecent(value: unknown): value is RecentSearch {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<RecentSearch>;
  return (
    typeof row.id === 'string' &&
    typeof row.label === 'string' &&
    ['user', 'tag', 'place', 'audio'].includes(String(row.kind))
  );
}

function save(state: Pick<SearchState, 'history' | 'recentSearches' | 'paused'>) {
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      history: state.history.slice(0, MAX_SEARCH_HISTORY),
      recentSearches: state.recentSearches.slice(0, MAX_RECENT_SEARCHES),
      paused: state.paused,
    })
  ).catch(() => {});
}

export const useSearchStore = create<SearchState>((set, get) => ({
  query: '',
  history: SEED_SEARCH_HISTORY,
  recentSearches: seedRecents(),
  paused: false,
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw) as {
          history?: unknown;
          recentSearches?: unknown;
          paused?: unknown;
        };
        const history = Array.isArray(data.history)
          ? data.history.filter((item): item is string => typeof item === 'string')
          : SEED_SEARCH_HISTORY;
        const recentSearches = Array.isArray(data.recentSearches)
          ? data.recentSearches.filter(isRecent).slice(0, MAX_RECENT_SEARCHES)
          : seedRecents();
        set({
          history: history.slice(0, MAX_SEARCH_HISTORY),
          recentSearches,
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

  setQuery: (query) => set({ query }),

  addHistory: (query) => {
    const text = query.trim();
    if (!text || get().paused) return;
    const history = [text, ...get().history.filter((item) => item !== text)].slice(
      0,
      MAX_SEARCH_HISTORY
    );
    set({ history });
    save(get());
  },

  removeHistory: (query) => {
    const history = get().history.filter((item) => item !== query);
    set({ history });
    save(get());
  },

  clearHistory: () => {
    set({ history: [] });
    save(get());
  },

  addRecent: (item) => {
    // Pausing history stops the whole log, typed rows included.
    if (get().paused) return;
    const row: RecentSearch = { ...item, at: Date.now() };
    const recentSearches = [row, ...get().recentSearches.filter((entry) => entry.id !== row.id)].slice(
      0,
      MAX_RECENT_SEARCHES
    );
    const history = [row.label, ...get().history.filter((entry) => entry !== row.label)].slice(
      0,
      MAX_SEARCH_HISTORY
    );
    set({ recentSearches, history });
    save(get());
  },

  removeRecent: (id) => {
    const recentSearches = get().recentSearches.filter((entry) => entry.id !== id);
    set({ recentSearches });
    save(get());
  },

  clearOne: (id) => get().removeRecent(id),

  clearRecent: () => {
    set({ recentSearches: [] });
    save(get());
  },

  setPaused: (value) => {
    set({ paused: value });
    save(get());
  },

  search: (query) => {
    get().addHistory(query);
  },

  reset: () => {
    set({
      query: '',
      history: SEED_SEARCH_HISTORY,
      recentSearches: seedRecents(),
      paused: false,
      status: 'ready',
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

if (typeof window !== 'undefined') {
  void useSearchStore.getState().hydrate();
}
