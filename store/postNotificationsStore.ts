/**
 * Post notifications for another profile.
 *
 * The bell in the profile bar turns "notify me when this account posts" on and
 * off. The choice belongs to this device, so it lives in AsyncStorage and not
 * in the profile row: no other screen has to load it, and a reinstall starts
 * with the bell off, like a fresh follow.
 */
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';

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
  void saveAccountState('postNotifications', on);
}

export const usePostNotificationsStore = create<PostNotificationsState>((set, get) => ({
  on: {},
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    const result = await loadAccountState<Record<string, boolean>>('postNotifications', {});
    if (result.uid && auth?.currentUser?.uid !== result.uid) return;
    set({ on: result.value ?? {}, hydrated: true });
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


if (auth) {
  onAuthStateChanged(auth, () => {
    usePostNotificationsStore.setState({ on: {}, hydrated: false });
    void usePostNotificationsStore.getState().hydrate();
  });
}
