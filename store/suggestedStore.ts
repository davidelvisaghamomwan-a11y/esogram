/**
 * Suggested / Discover People store.
 *
 * The one place that owns suggestion rows, the 30-day dismissal window, Undo,
 * the four settings and the mock API calls. It never owns a second follow
 * graph: every follow goes through `store/followStore.ts`, so a Follow here
 * changes the profile, the feed and the follower lists at the same time.
 *
 * Dismiss:
 *   dismissUser(username)  -> row leaves now, username is stored with a date.
 *   undoDismiss()          -> the row returns and the date is removed.
 *   After 30 days the date stops matching, so the account can be suggested
 *   again. Blocking wins over both and is handled by profileStore.blocked.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import {
  SUGGESTED_DISMISS_DAYS,
  SUGGESTED_SEEDS,
  shuffleSuggested,
  toProfileUser,
  type SuggestedUser,
} from '@/data/mockSuggested';
import {
  dismissSuggestedRemote,
  fetchSuggested,
  undoDismissSuggestedRemote,
} from '@/lib/suggestedApi';
import { useFollowStore } from '@/store/followStore';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';

const STORAGE_KEY = 'instaclone.suggested.v1';
const DAY_MS = 86_400_000;

export type SuggestedPreferences = {
  showInFeed: boolean;
  showInProfile: boolean;
  useContacts: boolean;
  useLocation: boolean;
};

export const DEFAULT_SUGGESTED_PREFERENCES: SuggestedPreferences = {
  showInFeed: true,
  showInProfile: true,
  useContacts: true,
  useLocation: true,
};

type Persisted = {
  dismissedAt: Record<string, string>;
  preferences: SuggestedPreferences;
};

export type LastDismissed = {
  user: SuggestedUser;
  at: number;
};

type SuggestedState = {
  suggested: SuggestedUser[];
  dismissedAt: Record<string, string>;
  preferences: SuggestedPreferences;
  lastDismissed: LastDismissed | null;
  hydrated: boolean;
  refreshing: boolean;

  hydrate: () => Promise<void>;
  refreshSuggested: () => Promise<void>;
  dismissUser: (username: string) => void;
  undoDismiss: () => void;
  clearLastDismissed: () => void;
  followUser: (username: string) => 'following' | 'requested' | 'none';
  unfollowUser: (username: string) => void;
  setPreference: <K extends keyof SuggestedPreferences>(
    key: K,
    value: SuggestedPreferences[K]
  ) => void;
  clearHistory: () => void;
  reset: () => void;
};

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

function save(state: Pick<SuggestedState, 'dismissedAt' | 'preferences'>) {
  const data: Persisted = {
    dismissedAt: state.dismissedAt,
    preferences: state.preferences,
  };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

/** Drops rows whose 30-day window has ended. */
function activeDismissals(input: Record<string, string>): Record<string, string> {
  const now = Date.now();
  const next: Record<string, string> = {};
  for (const [username, at] of Object.entries(input)) {
    if (now - new Date(at).getTime() < SUGGESTED_DISMISS_DAYS * DAY_MS) next[username] = at;
  }
  return next;
}

/**
 * Adds the seed accounts to profileStore, so Follow and the row tap open a real
 * profile. Existing demo profiles win; only a missing handle is added.
 */
function ensureSuggestedProfileUsers() {
  const state = useProfileStore.getState();
  const missing: Record<string, ReturnType<typeof toProfileUser>> = {};
  for (const row of SUGGESTED_SEEDS) {
    if (!state.users[row.username]) missing[row.username] = toProfileUser(row);
  }
  if (!Object.keys(missing).length) return;
  useProfileStore.setState({ users: { ...state.users, ...missing } });
}

function currentFlags(user: SuggestedUser) {
  const profile = useProfileStore.getState();
  const me = profile.me;
  const following = (profile.following[me] ?? []).includes(user.username);
  const requested = usePrivateStore.getState().requested.includes(user.username);
  return { isFollowing: following, isRequested: !following && requested };
}

function withFlags(user: SuggestedUser): SuggestedUser {
  const flags = currentFlags(user);
  return { ...user, isFollowing: flags.isFollowing, isRequested: flags.isRequested };
}

/** Seeds that are not blocked, not dismissed and not already followed. */
function availableSeeds(dismissedAt: Record<string, string>): SuggestedUser[] {
  const profile = useProfileStore.getState();
  const me = profile.me;
  const following = new Set(profile.following[me] ?? []);
  const requested = new Set(usePrivateStore.getState().requested);
  const blocked = new Set(profile.blocked);
  return SUGGESTED_SEEDS.filter(
    (user) =>
      !dismissedAt[user.username] &&
      !blocked.has(user.username) &&
      !following.has(user.username) &&
      !requested.has(user.username)
  ).map(withFlags);
}

/** Keeps every open row in step with a follow made somewhere else in the app. */
function syncSuggestedRows() {
  ensureSuggestedProfileUsers();
  const profile = useProfileStore.getState();
  const blocked = new Set(profile.blocked);
  useSuggestedStore.setState((state) => {
    let changed = false;
    const next: SuggestedUser[] = [];
    for (const row of state.suggested) {
      if (blocked.has(row.username)) {
        changed = true;
        continue;
      }
      const flags = currentFlags(row);
      if (flags.isFollowing !== row.isFollowing || flags.isRequested !== row.isRequested) {
        changed = true;
        next.push({
          ...row,
          isFollowing: flags.isFollowing,
          isRequested: flags.isRequested,
        });
      } else {
        next.push(row);
      }
    }
    return changed ? { suggested: next } : {};
  });
}

export const useSuggestedStore = create<SuggestedState>((set, get) => ({
  suggested: [],
  dismissedAt: {},
  preferences: DEFAULT_SUGGESTED_PREFERENCES,
  lastDismissed: null,
  hydrated: false,
  refreshing: false,

  hydrate: async () => {
    if (get().hydrated) return;
    let dismissedAt: Record<string, string> = {};
    let preferences = DEFAULT_SUGGESTED_PREFERENCES;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        dismissedAt = activeDismissals(saved.dismissedAt ?? {});
        preferences = { ...DEFAULT_SUGGESTED_PREFERENCES, ...(saved.preferences ?? {}) };
      }
    } catch {
      // A broken record keeps the defaults.
    }
    ensureSuggestedProfileUsers();
    set({
      dismissedAt,
      preferences,
      suggested: availableSeeds(dismissedAt),
      hydrated: true,
    });
    save(get());
  },

  refreshSuggested: async () => {
    if (get().refreshing) return;
    set({ refreshing: true });
    const { users } = await fetchSuggested({ limit: 20, page: 1 });
    const profile = useProfileStore.getState();
    const me = profile.me;
    const following = new Set(profile.following[me] ?? []);
    const requested = new Set(usePrivateStore.getState().requested);
    const blocked = new Set(profile.blocked);
    const dismissedAt = get().dismissedAt;
    const next = shuffleSuggested(
      users.filter(
        (user) =>
          !dismissedAt[user.username] &&
          !blocked.has(user.username) &&
          !following.has(user.username) &&
          !requested.has(user.username)
      )
    ).map(withFlags);
    set({ suggested: next, refreshing: false });
    haptic();
  },

  dismissUser: (username) => {
    const user = get().suggested.find((row) => row.username === username);
    if (!user) return;
    const dismissedAt = { ...get().dismissedAt, [username]: new Date().toISOString() };
    set({
      dismissedAt,
      suggested: get().suggested.filter((row) => row.username !== username),
      lastDismissed: { user, at: Date.now() },
    });
    save(get());
    void dismissSuggestedRemote(username);
    haptic();
  },

  undoDismiss: () => {
    const last = get().lastDismissed;
    if (!last) return;
    const dismissedAt = { ...get().dismissedAt };
    delete dismissedAt[last.user.username];
    const exists = get().suggested.some((row) => row.username === last.user.username);
    set({
      dismissedAt,
      suggested: exists ? get().suggested : [withFlags(last.user), ...get().suggested],
      lastDismissed: null,
    });
    save(get());
    void undoDismissSuggestedRemote(last.user.username);
    haptic();
  },

  clearLastDismissed: () => set({ lastDismissed: null }),

  followUser: (username) => {
    const result = useFollowStore.getState().followUser(username);
    if (result === 'none') return 'none';
    set((state) => ({
      suggested: state.suggested.map((row) =>
        row.username === username
          ? {
              ...row,
              isFollowing: result === 'following',
              isRequested: result === 'requested',
            }
          : row
      ),
    }));
    return result;
  },

  unfollowUser: (username) => {
    if (usePrivateStore.getState().requested.includes(username)) {
      void usePrivateStore.getState().cancelRequest(username);
    }
    useFollowStore.getState().unfollowUser(username);
    set((state) => ({
      suggested: state.suggested.map((row) =>
        row.username === username ? { ...row, isFollowing: false, isRequested: false } : row
      ),
    }));
  },

  setPreference: (key, value) => {
    const preferences = { ...get().preferences, [key]: value };
    set({ preferences });
    save(get());
    haptic();
  },

  clearHistory: () => {
    set({ dismissedAt: {}, lastDismissed: null });
    save(get());
    void get().refreshSuggested();
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  reset: () => {
    set({
      suggested: [],
      dismissedAt: {},
      preferences: DEFAULT_SUGGESTED_PREFERENCES,
      lastDismissed: null,
      hydrated: false,
      refreshing: false,
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

if (typeof window !== 'undefined') {
  useProfileStore.subscribe(() => syncSuggestedRows());
  usePrivateStore.subscribe(() => syncSuggestedRows());
}
