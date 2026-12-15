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
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import {
  CLOSE_FRIEND_ADDED_AT,
  buildCloseFriends,
  isSeededCloseFriendOf,
  type CloseFriend,
} from '@/data/mockCloseFriends';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';

const storageKey = () => `esogram.closeFriends.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

type CloseFriendsState = {
  /** username -> ISO time this device added them. */
  addedAt: Record<string, string>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  addCloseFriend: (username: string) => Promise<'added' | 'already' | 'not_following' | 'blocked' | 'none' | 'failed'>;
  removeCloseFriend: (username: string) => Promise<boolean>;
  isCloseFriend: (username: string) => boolean;
  addedAtFor: (username: string) => string | undefined;
  reset: () => void;
};

function haptic(style = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

function save(addedAt: Record<string, string>) {
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(storageKey(), JSON.stringify({ addedAt })).catch(() => {});
  void saveSetting('closeFriendsAddedAt', addedAt).catch(() => {});
}

export const useCloseFriendsStore = create<CloseFriendsState>((set, get) => ({
  addedAt: {},
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) { set({ addedAt: {}, hydrated: true }); return; }
    let local: Record<string, string> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        const parsed = JSON.parse(raw) as { addedAt?: Record<string, string> };
        if (parsed.addedAt && typeof parsed.addedAt === 'object') local = parsed.addedAt;
      }
    } catch {
      // A broken account cache starts with an empty timestamp map.
    }
    const remote = await loadRemoteSettings();
    if (auth?.currentUser?.uid !== uid) return;
    const remoteAddedAt = remote?.closeFriendsAddedAt;
    const addedAt = remoteAddedAt && typeof remoteAddedAt === 'object' && !Array.isArray(remoteAddedAt)
      ? remoteAddedAt as Record<string, string>
      : local;
    set({ addedAt, hydrated: true });
    if (!remoteAddedAt) void saveSetting('closeFriendsAddedAt', addedAt).catch(() => {});
  },

  addCloseFriend: async (username) => {
    const profile = useProfileStore.getState();
    const settings = useSettingsStore.getState();
    if (!profile.users[username] || username === profile.me) return 'none';
    if (profile.blocked.includes(username)) return 'blocked';
    if (settings.closeFriends.includes(username)) return 'already';
    // Only an account you follow can join the list.
    if (!(profile.following[profile.me] ?? []).includes(username)) return 'not_following';

    if (!(await settings.setStoryAudienceMember('closeFriends', username, true))) return 'failed';
    const addedAt = { ...get().addedAt, [username]: new Date().toISOString() };
    set({ addedAt });
    save(addedAt);
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    return 'added';
  },

  removeCloseFriend: async (username) => {
    const settings = useSettingsStore.getState();
    if (!settings.closeFriends.includes(username)) return false;
    if (!(await settings.setStoryAudienceMember('closeFriends', username, false))) return false;
    const addedAt = { ...get().addedAt };
    delete addedAt[username];
    set({ addedAt });
    save(addedAt);
    haptic();
    return true;
  },

  isCloseFriend: (username) => useSettingsStore.getState().closeFriends.includes(username),

  addedAtFor: (username) => get().addedAt[username],

  reset: () => {
    set({ addedAt: {}, hydrated: true });
    AsyncStorage.removeItem(storageKey()).catch(() => {});
    void saveSetting('closeFriendsAddedAt', {}).catch(() => {});
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useCloseFriendsStore.setState({ addedAt: {}, hydrated: false });
    if (user) void useCloseFriendsStore.getState().hydrate();
  });
}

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
