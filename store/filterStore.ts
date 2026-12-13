/**
 * Filter state (Zustand + AsyncStorage).
 *
 * One store for every place a filter is picked: the story editor, the post
 * editor, the reel editor, `/filters` and the custom filter builder.
 *
 * `allFilters` holds the built-in rows plus the public custom rows from the
 * Worker; `storyFilters` / `postFilters` are the tray order for each surface
 * (Normal, then favorites and recents, then the rest). Favorites, recents and
 * the creator's own filters are also kept on the device, so they survive a
 * restart and show with no network.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { FILTERS, NORMAL_FILTER, findBuiltIn } from '@/config/filters';
import {
  addFavorite as addFavoriteRemote,
  createFilter,
  deleteFilter as deleteFilterRemote,
  fetchFavorites,
  fetchFilters,
  fetchFilter,
  fetchMyFilters,
  hasFilterEffect,
  removeFavorite as removeFavoriteRemote,
  recordUse as recordUseRemote,
  scaleParams,
  type Filter,
  type FilterCategory,
  type FilterParams,
} from '@/lib/filters';

const STORAGE_KEY = 'esogram.filters.v1';

type Persisted = {
  customFilters: Filter[];
  favorites: string[];
  recentFilters: string[];
  lastSelected: string | null;
};

type FilterState = {
  allFilters: Filter[];
  storyFilters: Filter[];
  postFilters: Filter[];
  customFilters: Filter[];
  favorites: string[];
  recentFilters: string[];
  /** Id of the filter the editors are showing. */
  selectedFilter: string;
  /** 0 to 1. The tray slider writes here. */
  intensity: number;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  loadFilters: (force?: boolean) => Promise<void>;
  applyFilter: (filterId: string, intensity?: number) => void;
  setIntensity: (value: number) => void;
  saveFavorite: (filterId: string) => Promise<void>;
  removeFavorite: (filterId: string) => Promise<void>;
  toggleFavorite: (filterId: string) => Promise<void>;
  createCustomFilter: (input: {
    name: string;
    category: FilterCategory;
    params: FilterParams;
    isPublic: boolean;
  }) => Promise<Filter | null>;
  deleteCustomFilter: (filterId: string) => Promise<boolean>;
  getFilterById: (filterId: string) => Filter | null;
  /** The live params for the preview: the selected filter at the set intensity. */
  activeParams: () => FilterParams;
  recordUse: (filterId: string) => void;
};

let persistTimer: ReturnType<typeof setTimeout> | null = null;
const hiddenDeletedFilters = new Set<string>();

function save(state: Pick<FilterState, 'customFilters' | 'favorites' | 'recentFilters' | 'selectedFilter'>) {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const data: Persisted = {
      customFilters: state.customFilters,
      favorites: state.favorites,
      recentFilters: state.recentFilters,
      lastSelected: state.selectedFilter,
    };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
  }, 120);
}

/** One row with the device flags applied. */
function mark(filter: Filter, favorites: string[], recent: string[]): Filter {
  return {
    ...filter,
    isFavorite: favorites.includes(filter.id),
    isRecent: recent.includes(filter.id),
  };
}

/** Normal first, then favorites, then recents, then the rest of the list. */
function trayOrder(list: Filter[], favorites: string[], recent: string[]): Filter[] {
  const rank = (filter: Filter) => {
    if (filter.id === NORMAL_FILTER.id) return 0;
    if (favorites.includes(filter.id)) return 1;
    if (recent.includes(filter.id)) return 2;
    return 3;
  };
  return list
    .map((filter) => mark(filter, favorites, recent))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

function uniqueById(list: Filter[]): Filter[] {
  const seen = new Set<string>();
  return list.filter((filter) => {
    if (!filter.id || seen.has(filter.id)) return false;
    seen.add(filter.id);
    return true;
  });
}

export const useFilterStore = create<FilterState>((set, get) => ({
  allFilters: FILTERS,
  storyFilters: FILTERS,
  postFilters: FILTERS,
  customFilters: [],
  favorites: [],
  recentFilters: [],
  selectedFilter: NORMAL_FILTER.id,
  intensity: 1,
  isLoading: false,
  isSaving: false,
  error: null,
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        const custom = Array.isArray(saved.customFilters) ? saved.customFilters : [];
        set({
          customFilters: custom,
          favorites: Array.isArray(saved.favorites) ? saved.favorites : [],
          recentFilters: Array.isArray(saved.recentFilters) ? saved.recentFilters : [],
          selectedFilter: saved.lastSelected ?? NORMAL_FILTER.id,
        });
        const merged = uniqueById([...FILTERS, ...custom]);
        set({
          allFilters: merged,
          storyFilters: trayOrder(merged, get().favorites, get().recentFilters),
          postFilters: trayOrder(merged, get().favorites, get().recentFilters),
        });
      }
    } catch {
      // A corrupt blob starts from the built-in list.
    }
    set({ status: 'ready' });
    void get().loadFilters();
  },

  /** Built-in rows from the Worker, with the account's favorites and uses. */
  loadFilters: async (force = false) => {
    if (get().isLoading && !force) return;
    set({ isLoading: true, error: null });
    const [remote, favorites, mine] = await Promise.all([
      fetchFilters().catch(() => []),
      fetchFavorites(),
      fetchMyFilters(),
    ]);
    const base = remote.length ? remote : FILTERS;
    // The built-in config list keeps the tray whole when the Worker has no rows yet.
    const merged = uniqueById([...FILTERS, ...base, ...mine, ...get().customFilters]).filter((filter) => !hiddenDeletedFilters.has(filter.id));
    const favoriteIds = uniqueById([...favorites, ...get().customFilters.filter((f) => f.isFavorite)])
      .map((f) => f.id)
      .concat(get().favorites);
    const favoritesList = Array.from(new Set(favoriteIds)).filter((id) => !hiddenDeletedFilters.has(id));
    set((state) => ({
      allFilters: merged,
      customFilters: uniqueById([...state.customFilters, ...mine]).filter((filter) => !hiddenDeletedFilters.has(filter.id)),
      favorites: favoritesList,
      storyFilters: trayOrder(merged, favoritesList, state.recentFilters),
      postFilters: trayOrder(merged, favoritesList, state.recentFilters),
      isLoading: false,
    }));
    save(get());
  },

  applyFilter: (filterId, intensity) => {
    const filter = get().getFilterById(filterId) ?? findBuiltIn(filterId) ?? NORMAL_FILTER;
    const recent = [filter.id, ...get().recentFilters.filter((id) => id !== filter.id)].slice(0, 12);
    set((state) => ({
      selectedFilter: filter.id,
      intensity: intensity ?? (state.selectedFilter === filter.id ? state.intensity : 1),
      recentFilters: recent,
      storyFilters: trayOrder(state.allFilters, state.favorites, recent),
      postFilters: trayOrder(state.allFilters, state.favorites, recent),
    }));
    save(get());
  },

  setIntensity: (value) => {
    set({ intensity: Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1)) });
  },

  saveFavorite: async (filterId) => {
    if (get().favorites.includes(filterId)) return;
    const favorites = [filterId, ...get().favorites];
    set((state) => ({
      favorites,
      allFilters: state.allFilters.map((f) => (f.id === filterId ? { ...f, isFavorite: true } : f)),
      storyFilters: trayOrder(state.storyFilters, favorites, state.recentFilters),
      postFilters: trayOrder(state.postFilters, favorites, state.recentFilters),
    }));
    save(get());
    await addFavoriteRemote(filterId);
  },

  removeFavorite: async (filterId) => {
    const favorites = get().favorites.filter((id) => id !== filterId);
    set((state) => ({
      favorites,
      allFilters: state.allFilters.map((f) => (f.id === filterId ? { ...f, isFavorite: false } : f)),
      storyFilters: trayOrder(state.storyFilters, favorites, state.recentFilters),
      postFilters: trayOrder(state.postFilters, favorites, state.recentFilters),
    }));
    save(get());
    await removeFavoriteRemote(filterId);
  },

  toggleFavorite: async (filterId) => {
    if (get().favorites.includes(filterId)) await get().removeFavorite(filterId);
    else await get().saveFavorite(filterId);
  },

  createCustomFilter: async (input) => {
    const name = input.name.trim().slice(0, 30);
    if (!name) return null;
    set({ isSaving: true, error: null });
    const local: Filter = {
      id: `custom-${Date.now().toString(36)}`,
      name,
      category: input.category,
      params: input.params,
      previewUrl: null,
      isCustom: true,
      creatorId: 'me',
      creatorUsername: null,
      usesCount: 0,
      isFavorite: false,
      isRecent: false,
      isPublic: input.isPublic,
      createdAt: new Date().toISOString(),
    };
    try {
      const remote = await createFilter({
        name,
        category: input.category,
        params: input.params,
        isPublic: input.isPublic,
      });
      const filter = remote ?? local;
      const custom = uniqueById([filter, ...get().customFilters]);
      const merged = uniqueById([...get().allFilters, filter]);
      set((state) => ({
        customFilters: custom,
        allFilters: merged,
        storyFilters: trayOrder(merged, state.favorites, state.recentFilters),
        postFilters: trayOrder(merged, state.favorites, state.recentFilters),
        isSaving: false,
      }));
      save(get());
      return filter;
    } catch {
      set({ isSaving: false, error: 'Could not save the filter' });
      return null;
    }
  },

  deleteCustomFilter: async (filterId) => {
    const filter = get().customFilters.find((item) => item.id === filterId);
    if (!filter || hiddenDeletedFilters.has(filterId)) return false;
    const wasFavorite = get().favorites.includes(filterId);
    hiddenDeletedFilters.add(filterId);
    set((state) => {
      const merged = state.allFilters.filter((item) => item.id !== filterId);
      const favorites = state.favorites.filter((id) => id !== filterId);
      return { customFilters: state.customFilters.filter((item) => item.id !== filterId), allFilters: merged, favorites,
        storyFilters: trayOrder(merged, favorites, state.recentFilters), postFilters: trayOrder(merged, favorites, state.recentFilters) };
    });
    let deleted = true;
    try {
      if (!filter.id.startsWith('custom-')) deleted = await deleteFilterRemote(filterId);
    } catch {
      deleted = false;
    }
    if (!deleted) {
      hiddenDeletedFilters.delete(filterId);
      set((state) => {
        const merged = uniqueById([...state.allFilters, filter]);
        const favorites = wasFavorite ? [...new Set([...state.favorites, filterId])] : state.favorites;
        return { customFilters: uniqueById([...state.customFilters, filter]), allFilters: merged, favorites,
          storyFilters: trayOrder(merged, favorites, state.recentFilters), postFilters: trayOrder(merged, favorites, state.recentFilters) };
      });
    }
    save(get());
    return deleted;
  },

  getFilterById: (filterId) =>
    get().allFilters.find((filter) => filter.id === filterId) ??
    get().customFilters.find((filter) => filter.id === filterId) ??
    findBuiltIn(filterId),

  activeParams: () => {
    const filter = get().getFilterById(get().selectedFilter) ?? NORMAL_FILTER;
    return scaleParams(filter.params, get().intensity);
  },

  recordUse: (filterId) => {
    const filter = get().getFilterById(filterId);
    if (!filter || !hasFilterEffect(filter.params)) return;
    set((state) => ({
      allFilters: state.allFilters.map((item) =>
        item.id === filterId ? { ...item, usesCount: item.usesCount + 1 } : item
      ),
    }));
    void recordUseRemote(filterId);
  },
}));

/** Loads the device lists once; the root layout also calls this. */
if (typeof window !== 'undefined') {
  void useFilterStore.getState().hydrate();
}

export { FILTERS };
