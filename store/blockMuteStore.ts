/**
 * Blocked + Muted store (Zustand + AsyncStorage).
 *
 * One action layer for the two lists:
 *   - `blocked` mirrors `blockedStore.entries`, which owns the block facts and
 *     writes through to `profileStore.blocked` (the list every screen reads).
 *   - `muted` is the canonical mute list for this feature. Every switch is
 *     written through to the older stores that already filter content:
 *       safetyStore.mutedPosts / mutedStories / mutedNotes
 *       notesStore.muted
 *       notificationStore.mutedUsers (messages)
 *       dmStore thread.muted (messages)
 *
 * That keeps one membership list without duplicating the filters that already
 * exist. A mute is silent: no notification, no follow change, no profile hint.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  EMPTY_MUTE_FLAGS,
  hasAnyMute,
  muteFlagsOf,
  type BlockedUser,
  type BlockReason,
  type MuteFlags,
  type MuteKind,
  type MutedUser,
} from '@/data/mockBlockedMuted';
import { deleteMute, fetchMuted, patchMute, postMute } from '@/lib/blockMuteApi';
import { useBlockedStore } from '@/store/blockedStore';
import { useDmStore } from '@/store/dmStore';
import { useNotesStore } from '@/store/notesStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { useSafetyStore } from '@/store/safetyStore';

const storageKey = () => `esogram.blockMute.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

type BlockMuteState = {
  /** Read-only mirror of `blockedStore.entries`, for the requested API shape. */
  blocked: BlockedUser[];
  muted: MutedUser[];
  status: 'idle' | 'ready';
  refreshing: boolean;

  hydrate: () => Promise<void>;
  refresh: () => Promise<void>;

  blockUser: (
    username: string,
    options?: { reason?: BlockReason; alsoUnfollow?: boolean }
  ) => void;
  unblockUser: (username: string) => void;

  /** No patch means "mute stories, posts and notes", Instagram's default. */
  muteUser: (username: string, patch?: Partial<MuteFlags>) => void;
  setMuteFlags: (username: string, patch: Partial<MuteFlags>) => void;
  unmuteKind: (username: string, kind: MuteKind) => void;
  unmuteUser: (username: string) => void;

  isMuted: (username: string) => boolean;
  mutedFor: (username: string) => MutedUser | undefined;
  reset: () => void;
};

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

function persist(state: Pick<BlockMuteState, 'muted'>) {
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(storageKey(), JSON.stringify({ muted: state.muted })).catch(() => {});
}

function recordFor(username: string, flags: MuteFlags): MutedUser {
  const profile = useProfileStore.getState();
  const user = profile.users[username];
  const existing = useBlockMuteStore.getState().muted.find((item) => item.username === username);
  return {
    id: existing?.id ?? `mute-${username}`,
    username,
    name: user?.displayName ?? existing?.name ?? username.replace(/[._]/g, ' '),
    avatarUrl: user?.avatar ?? existing?.avatarUrl ?? `https://i.pravatar.cc/120?u=${encodeURIComponent(username)}`,
    mutedAt: existing?.mutedAt ?? new Date().toISOString(),
    ...flags,
  };
}

/** Writes one switch through to the store that already filters that content. */
function syncLegacy(username: string, flags: MuteFlags) {
  const safety = useSafetyStore.getState();
  if (safety.mutedStories.includes(username) !== flags.muteStory) {
    safety.toggleMute('stories', username);
  }
  if (safety.mutedPosts.includes(username) !== flags.mutePosts) {
    safety.toggleMute('posts', username);
  }
  if (safety.mutedNotes.includes(username) !== flags.muteNotes) {
    safety.toggleMute('notes', username);
  }

  const notes = useNotesStore.getState();
  if (notes.muted.includes(username) !== flags.muteNotes) {
    notes.toggleMuted(username);
  }

  const notifications = useNotificationStore.getState();
  if (notifications.mutedUsers.includes(username) !== flags.muteMessages) {
    if (flags.muteMessages) notifications.muteUser(username);
    else notifications.unmuteUser(username);
  }

  const dm = useDmStore.getState();
  const me = useProfileStore.getState().me;
  const thread = dm.threads.find(
    (item) =>
      item.kind === 'direct' &&
      item.members.includes(me) &&
      item.members.includes(username)
  );
  if (thread && thread.muted !== flags.muteMessages) {
    dm.toggleMuteThread(thread.id);
  }
}

function mergeMuted(rows: MutedUser[], extra: MutedUser[]): MutedUser[] {
  const byName = new Map(rows.map((row) => [row.username, row]));
  for (const row of extra) {
    const current = byName.get(row.username);
    byName.set(row.username, current ? { ...current, ...row, mutedAt: current.mutedAt } : row);
  }
  return [...byName.values()].filter(hasAnyMute);
}

/** Adds names that only exist in an older store (notification mute, notes mute). */
function legacyMuted(): MutedUser[] {
  const safety = useSafetyStore.getState();
  const notes = useNotesStore.getState();
  const notifications = useNotificationStore.getState();
  const names = new Set([
    ...safety.mutedStories,
    ...safety.mutedPosts,
    ...safety.mutedNotes,
    ...notes.muted,
    ...notifications.mutedUsers,
  ]);
  return [...names].map((username) =>
    recordFor(username, {
      ...EMPTY_MUTE_FLAGS,
      muteStory: safety.mutedStories.includes(username),
      mutePosts: safety.mutedPosts.includes(username),
      muteNotes: safety.mutedNotes.includes(username) || notes.muted.includes(username),
      muteMessages: notifications.mutedUsers.includes(username),
    })
  );
}

export const useBlockMuteStore = create<BlockMuteState>((set, get) => ({
  blocked: useBlockedStore.getState().entries,
  muted: [] as MutedUser[],
  status: 'idle',
  refreshing: false,

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) { set({ muted: [], blocked: [], status: 'ready' }); return; }
    await useBlockedStore.getState().hydrate();

    let muted: MutedUser[] = [];
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        const saved = JSON.parse(raw) as { muted?: MutedUser[] };
        if (Array.isArray(saved.muted)) muted = saved.muted;
      }
    } catch {
      // A broken blob keeps an empty list.
    }

    const remote = await fetchMuted();
    if (auth?.currentUser?.uid !== uid) return;
    const merged = mergeMuted(remote.ok && Array.isArray(remote.data) ? remote.data : muted, legacyMuted());
    set({
      blocked: useBlockedStore.getState().entries,
      muted: merged,
      status: 'ready',
    });
    persist(get());


  },

  refresh: async () => {
    set({ refreshing: true });
    await useBlockedStore.getState().hydrate();
    const result = await fetchMuted();
    if (result.ok && Array.isArray(result.data) && result.data.length > 0) {
      set({ muted: mergeMuted(result.data, get().muted) });
      persist(get());
    }
    set({ refreshing: false, blocked: useBlockedStore.getState().entries });
  },

  blockUser: (username, options = {}) => {
    if (!username || username === useProfileStore.getState().me) return;
    useBlockedStore.getState().blockUser(username, options);
    set((state) => ({
      blocked: useBlockedStore.getState().entries,
      muted: state.muted.filter((row) => row.username !== username),
    }));
    persist(get());
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  unblockUser: (username) => {
    useBlockedStore.getState().unblockUser(username);
    set({ blocked: useBlockedStore.getState().entries });
    haptic(Haptics.ImpactFeedbackStyle.Light);
    // No follow, DM, likes or comments are restored.
  },

  muteUser: (username, patch) => {
    if (!username || username === useProfileStore.getState().me) return;
    if (useProfileStore.getState().blocked.includes(username)) return;
    const existing = get().muted.find((row) => row.username === username);
    const base = existing ? muteFlagsOf(existing) : EMPTY_MUTE_FLAGS;
    const flags: MuteFlags = patch
      ? { ...base, ...patch }
      : { ...base, muteStory: true, mutePosts: true, muteNotes: true };
    if (!hasAnyMute(flags)) {
      get().unmuteUser(username);
      return;
    }
    const record = recordFor(username, flags);
    set((state) => ({
      muted: [record, ...state.muted.filter((row) => row.username !== username)],
    }));
    syncLegacy(username, flags);
    persist(get());
    if (existing) void patchMute(username, flags).catch(() => {});
    else void postMute(username, flags).catch(() => {});
    haptic(Haptics.ImpactFeedbackStyle.Light);
  },

  setMuteFlags: (username, patch) => {
    get().muteUser(username, patch);
  },

  unmuteKind: (username, kind) => {
    const flag: keyof MuteFlags =
      kind === 'stories'
        ? 'muteStory'
        : kind === 'posts'
          ? 'mutePosts'
          : kind === 'notes'
            ? 'muteNotes'
            : kind === 'messages'
              ? 'muteMessages'
              : 'muteBroadcast';
    get().setMuteFlags(username, { [flag]: false } as Partial<MuteFlags>);
  },

  unmuteUser: (username) => {
    const existing = get().muted.find((row) => row.username === username);
    if (!existing) return;
    set((state) => ({ muted: state.muted.filter((row) => row.username !== username) }));
    syncLegacy(username, EMPTY_MUTE_FLAGS);
    persist(get());
    void deleteMute(username).catch(() => {});
    haptic(Haptics.ImpactFeedbackStyle.Light);
  },

  isMuted: (username) => get().muted.some((row) => row.username === username && hasAnyMute(row)),

  mutedFor: (username) => get().muted.find((row) => row.username === username),

  reset: () => {
    set({ muted: [], blocked: [], status: 'idle', refreshing: false });
    AsyncStorage.removeItem(storageKey()).catch(() => {});
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useBlockMuteStore.setState({ muted: [], blocked: [], status: 'idle', refreshing: false });
    if (user) void useBlockMuteStore.getState().hydrate();
  });
}

/* Keep the read-only blocked mirror in step with the canonical block store. */
useBlockedStore.subscribe((state) => {
  useBlockMuteStore.setState({ blocked: state.entries });
});
