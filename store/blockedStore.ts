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
import { deleteBlock, fetchBlocked, postBlock } from '@/lib/blockedApi';
import {
  DEMO_BLOCKED_USERS,
  DEMO_HAS_BLOCKED_ME,
  syncEntries,
  type BlockedUser,
  type BlockReason,
} from '@/lib/mockBlocked';
import { useProfileStore } from '@/store/profileStore';
import { useDmStore } from '@/store/dmStore';
import { useFeedStore } from '@/store/feedStore';

const STORAGE_KEY = 'instaclone.blocked.v1';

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
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      entries: state.entries,
      hasBlockedMe: state.hasBlockedMe,
      blockAndUnfollowByDefault: state.blockAndUnfollowByDefault,
      hideBlockedComments: state.hideBlockedComments,
    })
  ).catch(() => {});
}

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

export const useBlockedStore = create<BlockedState>((set, get) => ({
  entries: DEMO_BLOCKED_USERS,
  hasBlockedMe: DEMO_HAS_BLOCKED_ME,
  ...DEFAULT_PREFS,
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    let entries = DEMO_BLOCKED_USERS;
    let hasBlockedMe = DEMO_HAS_BLOCKED_ME;
    let prefs = DEFAULT_PREFS;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{
          entries: BlockedUser[];
          hasBlockedMe: string[];
          blockAndUnfollowByDefault: boolean;
          hideBlockedComments: boolean;
        }>;
        if (Array.isArray(saved.entries)) entries = saved.entries;
        if (Array.isArray(saved.hasBlockedMe)) hasBlockedMe = saved.hasBlockedMe;
        prefs = {
          blockAndUnfollowByDefault:
            saved.blockAndUnfollowByDefault ?? DEFAULT_PREFS.blockAndUnfollowByDefault,
          hideBlockedComments: saved.hideBlockedComments ?? DEFAULT_PREFS.hideBlockedComments,
        };
      }
    } catch {
      // Broken storage keeps the demo records.
    }

    // The profile list wins for membership; missing rows get a plain record.
    const names = useProfileStore.getState().blocked;
    const merged = names.map(
      (username) =>
        entries.find((entry) => entry.username === username) ??
        recordFor(username, 'Other', prefs.blockAndUnfollowByDefault)
    );
    set({ entries: merged, hasBlockedMe, ...prefs, status: 'ready' });

    // GET /blocked refreshes times and reasons when the Worker has the route.
    void fetchBlocked().then((result) => {
      if (result.ok && Array.isArray(result.data)) {
        set({ entries: result.data });
        save(get());
      }
    });
  },

  blockUser: (username, options = {}) => {
    const profile = useProfileStore.getState();
    if (!username || username === profile.me) return;
    const alsoUnfollow = options.alsoUnfollow ?? get().blockAndUnfollowByDefault;
    const reason = options.reason ?? 'Other';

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

    // 4. POST /block/:username. A 404 is offline mode, not a failure.
    void postBlock(username, { reason, blockAndUnfollow: alsoUnfollow }).catch(() => {});
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  unblockUser: (username) => {
    useProfileStore.getState().unblock(username);
    set((state) => ({ entries: state.entries.filter((entry) => entry.username !== username) }));
    save(get());
    void deleteBlock(username).catch(() => {});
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
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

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
