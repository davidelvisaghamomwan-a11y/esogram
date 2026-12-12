/**
 * Posts a person removed themselves from, or hid, on their Tagged tab.
 *
 * Removing a tag deletes the `post_tags` row on the Worker, so the post leaves
 * the Tagged tab. This store hides it at once on this device as well, without
 * waiting for the next fetch, and keeps it hidden after a restart.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const STORAGE_KEY = 'esogram.tagged.hidden.v1';

type TagHideState = {
  hidden: string[];
  hide: (postId: string) => void;
  unhide: (postId: string) => void;
  reset: () => void;
};

export const useTagHideStore = create<TagHideState>((set, get) => ({
  hidden: [],

  hide: (postId) => {
    if (!postId || get().hidden.includes(postId)) return;
    set((state) => ({ hidden: [...state.hidden, postId] }));
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(get().hidden)).catch(() => {});
  },

  unhide: (postId) => {
    set((state) => ({ hidden: state.hidden.filter((id) => id !== postId) }));
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(get().hidden)).catch(() => {});
  },

  reset: () => {
    set({ hidden: [] });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

/** Restores the list once, at app start. */
export async function hydrateTagHides(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (Array.isArray(saved)) {
      useTagHideStore.setState({ hidden: saved.filter((id) => typeof id === 'string') });
    }
  } catch {
    // A corrupt value starts empty.
  }
}
