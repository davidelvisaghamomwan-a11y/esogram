/**
 * Post notifications for another profile.
 *
 * The bell in the profile bar turns "notify me when this account posts" on and
 * off. The choice belongs to this device, so it lives in AsyncStorage and not
 * in the profile row: no other screen has to load it, and a reinstall starts
 * with the bell off, like a fresh follow.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const STORAGE_KEY = 'instaclone.postNotifications.v1';

type PostNotificationsState = {
  /** username -> true when the bell is on. */
  on: Record<string, boolean>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  isOn: (username: string) => boolean;
  /** Flips the bell and returns the new state. */
  toggle: (username: string) => boolean;
};

function save(on: Record<string, boolean>) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ on })).catch(() => {});
}

export const usePostNotificationsStore = create<PostNotificationsState>((set, get) => ({
  on: {},
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    let saved: Record<string, boolean> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { on?: Record<string, boolean> };
        if (parsed.on && typeof parsed.on === 'object') saved = parsed.on;
      }
    } catch {
      // A broken record means every bell starts off.
    }
    set({ on: saved, hydrated: true });
  },

  isOn: (username) => Boolean(get().on[username]),

  toggle: (username) => {
    const next = { ...get().on, [username]: !get().on[username] };
    set({ on: next });
    save(next);
    return Boolean(next[username]);
  },
}));

if (typeof window !== 'undefined') {
  void usePostNotificationsStore.getState().hydrate();
}
