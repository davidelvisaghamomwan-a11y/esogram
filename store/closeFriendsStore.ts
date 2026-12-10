/**
 * Close Friends actions.
 *
 * There is one membership list, `settingsStore.closeFriends`, so Settings, the
 * story audience picker, notes and every green badge agree. This store is the
 * action layer: it checks the follow rule, records when someone was added,
 * writes the API and keeps the haptic feedback.
 *
 * Close Friends membership is silent. Add and Remove send no notification.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useMemo } from 'react';
import { create } from 'zustand';
import {
  CLOSE_FRIEND_ADDED_AT,
  buildCloseFriends,
  isSeededCloseFriendOf,
  type CloseFriend,
} from '@/data/mockCloseFriends';
import { addCloseFriendRemote, removeCloseFriendRemote } from '@/lib/closeFriendsApi';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';

const STORAGE_KEY = 'instaclone.closeFriends.v1';

type CloseFriendsState = {
  /** username -> ISO time this device added them. */
  addedAt: Record<string, string>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  addCloseFriend: (username: string) => 'added' | 'already' | 'not_following' | 'blocked' | 'none';
  removeCloseFriend: (username: string) => boolean;
  isCloseFriend: (username: string) => boolean;
  addedAtFor: (username: string) => string | undefined;
  reset: () => void;
};

function haptic(style = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

function save(addedAt: Record<string, string>) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ addedAt })).catch(() => {});
}

export const useCloseFriendsStore = create<CloseFriendsState>((set, get) => ({
  addedAt: { ...CLOSE_FRIEND_ADDED_AT },
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    let saved: Record<string, string> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { addedAt?: Record<string, string> };
        if (parsed.addedAt && typeof parsed.addedAt === 'object') saved = parsed.addedAt;
      }
    } catch {
      // A broken record keeps the seeded dates.
    }
    set({ addedAt: { ...CLOSE_FRIEND_ADDED_AT, ...saved }, hydrated: true });
  },

  addCloseFriend: (username) => {
    const profile = useProfileStore.getState();
    const settings = useSettingsStore.getState();
    if (!profile.users[username] || username === profile.me) return 'none';
    if (profile.blocked.includes(username)) return 'blocked';
    if (settings.closeFriends.includes(username)) return 'already';
    // Only an account you follow can join the list.
    if (!(profile.following[profile.me] ?? []).includes(username)) return 'not_following';

    const addedAt = { ...get().addedAt, [username]: new Date().toISOString() };
    set({ addedAt });
    save(addedAt);
    if (!settings.closeFriends.includes(username)) {
      settings.toggleInList('closeFriends', username);
    }
    void addCloseFriendRemote(username);
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    return 'added';
  },

  removeCloseFriend: (username) => {
    const settings = useSettingsStore.getState();
    if (!settings.closeFriends.includes(username)) return false;
    settings.toggleInList('closeFriends', username);
    const addedAt = { ...get().addedAt };
    delete addedAt[username];
    set({ addedAt });
    save(addedAt);
    void removeCloseFriendRemote(username);
    haptic();
    return true;
  },

  isCloseFriend: (username) => useSettingsStore.getState().closeFriends.includes(username),

  addedAtFor: (username) => get().addedAt[username],

  reset: () => {
    const seeded = { ...CLOSE_FRIEND_ADDED_AT };
    set({ addedAt: seeded, hydrated: true });
    save(seeded);
  },
}));

/** Reactive Close Friend rows for the signed-in account. */
export function useCloseFriendRows(): CloseFriend[] {
  const usernames = useSettingsStore((state) => state.closeFriends);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const me = useProfileStore((state) => state.me);
  const addedAt = useCloseFriendsStore((state) => state.addedAt);
  return useMemo(
    () => buildCloseFriends({ usernames, users, following, me, addedAt }),
    [addedAt, following, me, users, usernames]
  );
}

/**
 * True when `viewer` may see `owner`'s Close Friends content.
 *
 * The signed-in owner is checked against the real list. Any other owner uses
 * the small demo map; their private list is never shown to this device.
 */
export function canSeeCloseFriendsContent(owner: string, viewer: string): boolean {
  if (owner === viewer) return true;
  const me = useProfileStore.getState().me;
  if (owner === me) {
    return useSettingsStore.getState().closeFriends.includes(viewer);
  }
  return isSeededCloseFriendOf(owner, viewer);
}

/** Badge and green ring rule: is the viewer on the owner's list? */
export function isCloseFriendOf(owner: string, viewer: string): boolean {
  if (owner === viewer) return false;
  const me = useProfileStore.getState().me;
  if (owner === me) {
    return useSettingsStore.getState().closeFriends.includes(viewer);
  }
  return isSeededCloseFriendOf(owner, viewer);
}

/** Story rings are green only when the viewer can see a close story. */
export function hasGreenCloseFriendsRing(owner: string, viewer: string): boolean {
  return isCloseFriendOf(owner, viewer);
}
