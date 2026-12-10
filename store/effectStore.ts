/**
 * Effects library (Zustand + AsyncStorage).
 *
 * An effect is used in the camera or the reel recorder. Save is a bookmark.
 * Categories filter the grid; `category` is one of Beauty, Funny, World,
 * Vintage or Light.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { MOCK_EFFECTS, type Effect } from '@/lib/mockAll';

const STORAGE_KEY = 'instaclone.effects.v1';

type EffectState = {
  effects: Effect[];
  savedIds: string[];
  recentIds: string[];
  status: 'idle' | 'ready';
  byId: (id: string) => Effect | undefined;
  search: (query: string) => Effect[];
  toggleSave: (id: string) => void;
  remember: (id: string) => void;
  hydrate: () => Promise<void>;
};

function persist(savedIds: string[], recentIds: string[]) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ savedIds, recentIds })).catch(() => {});
}

export const useEffectStore = create<EffectState>((set, get) => ({
  effects: MOCK_EFFECTS,
  savedIds: [],
  recentIds: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{ savedIds: string[]; recentIds: string[] }>;
        set({ savedIds: saved.savedIds ?? [], recentIds: saved.recentIds ?? [] });
      }
    } catch {
      // Empty library.
    }
    set({ status: 'ready' });
  },

  byId: (id) => get().effects.find((effect) => effect.id === id),

  search: (query) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return get().effects;
    return get().effects.filter(
      (effect) =>
        effect.name.toLowerCase().includes(needle) ||
        effect.creator.toLowerCase().includes(needle) ||
        effect.category.toLowerCase().includes(needle)
    );
  },

  toggleSave: (id) => {
    const savedIds = get().savedIds.includes(id)
      ? get().savedIds.filter((item) => item !== id)
      : [id, ...get().savedIds];
    set({ savedIds });
    persist(savedIds, get().recentIds);
  },

  remember: (id) => {
    const recentIds = [id, ...get().recentIds.filter((item) => item !== id)].slice(0, 8);
    set({ recentIds });
    persist(get().savedIds, recentIds);
  },
}));
