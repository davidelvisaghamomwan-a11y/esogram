/**
 * Effects library (Zustand + AsyncStorage).
 *
 * An effect is used in the camera or the reel recorder. Save is a bookmark.
 * Categories filter the grid; `category` is one of Beauty, Funny, World,
 * Vintage or Light.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { MOCK_EFFECTS, type Effect } from '@/lib/mockAll';

const storageKey = () => `esogram.effects.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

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
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(storageKey(), JSON.stringify({ savedIds, recentIds })).catch(() => {});
  void saveSetting('effectsLibrary', { savedIds, recentIds }).catch(() => {});
}

export const useEffectStore = create<EffectState>((set, get) => ({
  effects: MOCK_EFFECTS,
  savedIds: [],
  recentIds: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) { set({ savedIds: [], recentIds: [], status: 'ready' }); return; }
    let local: Partial<{ savedIds: string[]; recentIds: string[] }> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        local = JSON.parse(raw) as Partial<{ savedIds: string[]; recentIds: string[] }>;
      }
    } catch {
      // Empty library.
    }
    const remote = await loadRemoteSettings();
    if (auth?.currentUser?.uid !== uid) return;
    const remoteLibrary = remote?.effectsLibrary as { savedIds?: unknown; recentIds?: unknown } | undefined;
    const hasRemote = Boolean(remoteLibrary && Array.isArray(remoteLibrary.savedIds) && Array.isArray(remoteLibrary.recentIds));
    const savedIds = hasRemote ? remoteLibrary!.savedIds as string[] : Array.isArray(local.savedIds) ? local.savedIds : [];
    const recentIds = hasRemote ? remoteLibrary!.recentIds as string[] : Array.isArray(local.recentIds) ? local.recentIds : [];
    set({ savedIds, recentIds, status: 'ready' });
    if (!hasRemote) void saveSetting('effectsLibrary', { savedIds, recentIds }).catch(() => {});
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


if (auth) {
  onAuthStateChanged(auth, (user) => {
    useEffectStore.setState({ savedIds: [], recentIds: [], status: 'idle' });
    if (user) void useEffectStore.getState().hydrate();
  });
}
