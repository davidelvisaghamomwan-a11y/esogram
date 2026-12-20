/**
 * Blocked accounts (Zustand + AsyncStorage).
 *
 * One source of truth, again: `profileStore.blocked` is the list of usernames
 * that the feed, Explore, comments, notifications and profile read. This store
 * adds the row facts (time, reason, block-and-unfollow) and the two safety
 * preferences, and writes through to that list.
 *
 * Block flow:
 *   1. profileStore.blockUser(username)       hide their content everywhere
 *   2. if alsoUnfollow: remove both follow edges (mine and theirs)
 *   3. add a BlockedUser record               for /settings/blocked
 *   4. POST /block/:username                  best effort
 *
 * Unblock flow:
 *   1. DELETE /block/:username
 *   2. remove the record and the username
 *   3. do NOT restore the follow. They must follow again (Instagram's rule).
 *
 * Blocking is silent. The other person gets no notification, and their view of
 * your profile becomes "User not found".
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { isApiConfigured } from '@/lib/api';
import { deleteBlock, fetchBlocked, postBlock } from '@/lib/blockedApi';
import {
  clearProfileGridQueries,
  invalidateProfileGridQueries,
  invalidateProfileQueries,
  optimisticallyUpdateBlock,
  peekProfileQuery,
} from '@/lib/profileQueries';
import {
  syncEntries,
  type BlockedUser,
  type BlockReason,
} from '@/lib/mockBlocked';
import { useProfileStore } from '@/store/profileStore';
import { useDmStore } from '@/store/dmStore';
import { useFeedStore } from '@/store/feedStore';

const storageKey = () => `esogram.blocked.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

type BlockedPrefs = {
  /** The checkbox in the Block alert starts checked. */
  blockAndUnfollowByDefault: boolean;
  /** Hide every comment from a blocked account on my posts. */
  hideBlockedComments: boolean;
};

type BlockedState = {
  entries: BlockedUser[];
  /** Demo/remote flag: accounts that blocked me. */
  hasBlockedMe: string[];
  blockAndUnfollowByDefault: boolean;
  hideBlockedComments: boolean;
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  /** POST /block/:username, then hide the account everywhere. */
  blockUser: (
    username: string,
    options?: { reason?: BlockReason; alsoUnfollow?: boolean }
  ) => void;
  /** DELETE /block/:username. The follow is not restored. */
  unblockUser: (username: string) => void;
  isBlocked: (username: string) => boolean;
  /** True when the other account blocked me (or the demo says so). */
  hasBlocked: (username: string) => boolean;
  /** Newly reported account that also blocked: used by the Report flow. */
  blockAfterReport: (username: string, reason?: BlockReason) => void;
  setBlockAndUnfollowDefault: (value: boolean) => void;
  setHideBlockedComments: (value: boolean) => void;
  reset: () => void;
};

const DEFAULT_PREFS: BlockedPrefs = {
  blockAndUnfollowByDefault: true,
  hideBlockedComments: true,
};

function recordFor(username: string, reason: BlockReason, alsoUnfollow: boolean): BlockedUser {
  const profile = useProfileStore.getState();
  const user = profile.users[username];
  return {
    id: `block-${username}`,
    username,
    name: user?.displayName ?? username.replace(/[._]/g, ' '),
    avatarUrl: user?.avatar ?? `https://i.pravatar.cc/120?u=${encodeURIComponent(username)}`,
    blockedAt: new Date().toISOString(),
    reason,
    blockAndUnfollow: alsoUnfollow,
  };
}

/**
 * A block removes the account's comments and its direct thread. The follow
 * edges are removed by `blockUser` below. Nothing here is restored on unblock.
 */
function purgeBlockedContent(username: string) {
  const profile = useProfileStore.getState();
  const comments: typeof profile.comments = {};
  for (const [postId, rows] of Object.entries(profile.comments)) {
    comments[postId] = rows.filter((row) => row.username !== username);
  }
  useProfileStore.setState({ comments });

  useFeedStore.setState((state) => ({
    comments: Object.fromEntries(
      Object.entries(state.comments).map(([postId, rows]) => [
        postId,
        rows.filter((row) => row.username !== username),
      ])
    ),
    posts: state.posts.map((post) => ({
      ...post,
      comments: post.comments.filter((row) => row.username !== username),
    })),
  }));

  const dm = useDmStore.getState();
  const me = profile.me;
  const thread = dm.threads.find(
    (item) =>
      item.kind === 'direct' &&
      item.members.includes(me) &&
      item.members.includes(username)
  );
  if (thread) dm.deleteThread(thread.id);
}

function save(state: BlockedState) {
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(
    storageKey(),
    JSON.stringify({
      entries: state.entries,
      hasBlockedMe: state.hasBlockedMe,
      blockAndUnfollowByDefault: state.blockAndUnfollowByDefault,
      hideBlockedComments: state.hideBlockedComments,
    })
  ).catch(() => {});
  void saveSetting('blockedPreferences', {
    blockAndUnfollowByDefault: state.blockAndUnfollowByDefault,
    hideBlockedComments: state.hideBlockedComments,
  }).catch(() => {});
}

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

export const useBlockedStore = create<BlockedState>((set, get) => ({
  entries: [] as BlockedUser[],
  hasBlockedMe: [] as string[],
  ...DEFAULT_PREFS,
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) {
      set({ entries: [], hasBlockedMe: [], ...DEFAULT_PREFS, status: 'ready' });
      return;
    }
    let entries: BlockedUser[] = [];
    let hasBlockedMe: string[] = [];
    let localPrefs = DEFAULT_PREFS;
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{
          entries: BlockedUser[];
          hasBlockedMe: string[];
          blockAndUnfollowByDefault: boolean;
          hideBlockedComments: boolean;
        }>;
        if (Array.isArray(saved.entries)) entries = saved.entries;
        if (Array.isArray(saved.hasBlockedMe)) hasBlockedMe = saved.hasBlockedMe;
        localPrefs = {
          blockAndUnfollowByDefault: saved.blockAndUnfollowByDefault ?? DEFAULT_PREFS.blockAndUnfollowByDefault,
          hideBlockedComments: saved.hideBlockedComments ?? DEFAULT_PREFS.hideBlockedComments,
        };
      }
    } catch {
      // Ignore a corrupt device cache; D1 is queried below.
    }
    const [remotePrefs, remoteBlocks] = await Promise.all([loadRemoteSettings(), fetchBlocked()]);
    if (auth?.currentUser?.uid !== uid) return;
    const savedPrefs = remotePrefs?.blockedPreferences as Partial<BlockedPrefs> | undefined;
    const prefs = savedPrefs && typeof savedPrefs === 'object'
      ? { ...DEFAULT_PREFS, ...savedPrefs }
      : localPrefs;
    const names = useProfileStore.getState().blocked;
    const merged = names.map(
      (username) => entries.find((entry) => entry.username === username) ??
        recordFor(username, 'Other', prefs.blockAndUnfollowByDefault)
    );
    const serverEntries = remoteBlocks.ok && Array.isArray(remoteBlocks.data) ? remoteBlocks.data : merged;
    set({ entries: serverEntries, hasBlockedMe, ...prefs, status: 'ready' });
    if (remoteBlocks.ok && Array.isArray(remoteBlocks.data)) {
      const serverNames = remoteBlocks.data.map((entry) => entry.username);
      useProfileStore.setState({ blocked: serverNames });
    }
    if (!savedPrefs) void saveSetting('blockedPreferences', prefs).catch(() => {});
    save(get());
  },

  blockUser: (username, options = {}) => {
    const profile = useProfileStore.getState();
    if (!username || username === profile.me) return;
    const alsoUnfollow = options.alsoUnfollow ?? get().blockAndUnfollowByDefault;
    const reason = options.reason ?? 'Other';
    const target = { username, userId: profile.users[username]?.id };
    // Optimistically update cached headers (isFollowing + followersCount) and
    // keep the rollback for a failed Worker call.
    const rollbackQuery = optimisticallyUpdateBlock(target, true, peekProfileQuery(target));

    // 1. Hide the account everywhere. The blocked list is idempotent.
    profile.blockUser(username);
    purgeBlockedContent(username);

    // 2. A block removes the follow in both directions. My follow goes, and
    //    they stop following me, so neither side keeps a stale edge.
    if (alsoUnfollow) {
      if ((profile.following[profile.me] ?? []).includes(username)) {
        profile.toggleFollow(username);
      }
      profile.removeFollower(username);
    }

    // 3. Row facts for the Blocked accounts screen.
    set((state) => ({
      entries: [
        recordFor(username, reason, alsoUnfollow),
        ...state.entries.filter((entry) => entry.username !== username),
      ],
    }));
    save(get());

    // 4. POST /block/:username. Roll back the cached profile on a configured
    //    Worker error; mock/offline mode keeps the local-first result.
    void postBlock(username, { reason, blockAndUnfollow: alsoUnfollow }).then((result) => {
      if (!isApiConfigured) return;
      if (result.ok) {
        clearProfileGridQueries(target);
        invalidateProfileQueries();
        invalidateProfileGridQueries();
      } else {
        rollbackQuery();
        invalidateProfileQueries();
      }
    });
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  unblockUser: (username) => {
    const profile = useProfileStore.getState();
    const target = { username, userId: profile.users[username]?.id };
    const rollbackQuery = optimisticallyUpdateBlock(target, false, peekProfileQuery(target));
    profile.unblock(username);
    set((state) => ({ entries: state.entries.filter((entry) => entry.username !== username) }));
    save(get());
    void deleteBlock(username).then((result) => {
      if (!isApiConfigured) return;
      if (result.ok) {
        invalidateProfileQueries();
      } else {
        rollbackQuery();
        invalidateProfileQueries();
      }
    });
    haptic(Haptics.ImpactFeedbackStyle.Light);
    // No follow is restored here on purpose.
  },

  isBlocked: (username) =>
    get().entries.some((entry) => entry.username === username) ||
    useProfileStore.getState().blocked.includes(username),

  hasBlocked: (username) => get().hasBlockedMe.includes(username),

  blockAfterReport: (username, reason = 'Other') => {
    get().blockUser(username, { reason, alsoUnfollow: true });
    // POST /report already ran in the report flow. This is the block half.
  },

  setBlockAndUnfollowDefault: (value) => {
    set({ blockAndUnfollowByDefault: value });
    save(get());
  },

  setHideBlockedComments: (value) => {
    set({ hideBlockedComments: value });
    save(get());
  },

  reset: () => {
    set({
      entries: [],
      hasBlockedMe: [],
      ...DEFAULT_PREFS,
      status: 'idle',
    });
    AsyncStorage.removeItem(storageKey()).catch(() => {});
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useBlockedStore.setState({ entries: [], hasBlockedMe: [], ...DEFAULT_PREFS, status: 'idle' });
    if (user) void useBlockedStore.getState().hydrate();
  });
}

/*
 * An outside caller (Safety Center, a DM request, a report sheet) can write
 * `profileStore.blocked` directly. Keep the rows in step: add a plain record
 * for a new name, drop a record after an outside unblock.
 */
useProfileStore.subscribe((state, previous) => {
  if (state.blocked === previous.blocked) return;
  const store = useBlockedStore.getState();
  if (store.status === 'idle') return;
  const merged = state.blocked.map(
    (username) =>
      store.entries.find((entry) => entry.username === username) ??
      recordFor(username, 'Other', store.blockAndUnfollowByDefault)
  );
  const next = syncEntries(merged, state.blocked);
  if (next.length === store.entries.length && next.every((entry, i) => entry.username === store.entries[i]?.username)) {
    return;
  }
  useBlockedStore.setState({ entries: next });
  save({ ...useBlockedStore.getState(), entries: next });
});
