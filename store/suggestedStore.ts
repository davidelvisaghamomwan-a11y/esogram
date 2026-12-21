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
import { followRemote } from '@/lib/followApi';
import { isApiConfigured } from '@/lib/config';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';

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
  loadedFor: string | null;
  loadedForId: string | null;

  hydrate: () => Promise<void>;
  refreshSuggested: (silent?: boolean) => Promise<void>;
  dismissUser: (username: string) => void;
  undoDismiss: () => void;
  clearLastDismissed: () => void;
  followUser: (username: string) => 'following' | 'requested' | 'none';
  followFromFeed: (username: string) => Promise<'following' | 'requested' | 'failed'>;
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

const handle = (value: string) => value.trim().toLowerCase();
let requestVersion = 0;
let hydration: Promise<void> | null = null;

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
  loadedFor: null,
  loadedForId: null,

  hydrate: async () => {
    if (get().hydrated) return;
    if (hydration) return hydration;
    hydration = (async () => {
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
    const remote = await loadRemoteSettings();
    const savedPreferences = remote?.suggestedPreferences;
    if (savedPreferences && typeof savedPreferences === 'object') {
      preferences = { ...DEFAULT_SUGGESTED_PREFERENCES, ...(savedPreferences as Partial<SuggestedPreferences>) };
    }
    ensureSuggestedProfileUsers();
    set({
      dismissedAt,
      preferences,
      suggested: availableSeeds(dismissedAt),
      hydrated: true,
    });
    save(get());
    })();
    try { await hydration; } finally { hydration = null; }
  },

  refreshSuggested: async (silent = false) => {
    const initial = useProfileStore.getState();
    const viewer = initial.me;
    const viewerId = initial.users[viewer]?.id;
    if (!viewer || !viewerId) {
      requestVersion += 1;
      set({ suggested: [], loadedFor: null, loadedForId: null, refreshing: false });
      return;
    }
    if (get().refreshing && get().loadedFor === viewer && get().loadedForId === viewerId) return;
    const version = ++requestVersion;
    set((state) => ({ refreshing: true, loadedFor: viewer, loadedForId: viewerId, suggested: state.loadedFor === viewer && state.loadedForId === viewerId ? state.suggested : [] }));
    const { users } = await fetchSuggested({ limit: 20, page: 1, requireSession: true })
      .catch(() => ({ users: [] as SuggestedUser[] }));
    const profile = useProfileStore.getState();
    if (version !== requestVersion) return;
    if (profile.me !== viewer || profile.users[viewer]?.id !== viewerId) {
      set({ suggested: [], loadedFor: null, loadedForId: null, refreshing: false });
      return;
    }
    const me = profile.me;
    const following = new Set((profile.following[me] ?? []).map(handle));
    const requested = new Set(usePrivateStore.getState().requested.map(handle));
    const blocked = new Set(profile.blocked.map(handle));
    const dismissedAt = get().dismissedAt;
    const eligible = users.filter(
      (user) =>
        user && typeof user.id === 'string' && typeof user.username === 'string' && Boolean(user.username) &&
        handle(user.username) !== handle(me) && user.id !== viewerId &&
        !user.isFollowing && !user.isRequested && !dismissedAt[user.username] &&
        !blocked.has(handle(user.username)) &&
        !following.has(handle(user.username)) &&
        !requested.has(handle(user.username))
    );
    // People who follow the viewer come first so the feed shows Follow back cards.
    const followsYou = eligible.filter((user) => user.followsYou);
    const others = eligible.filter((user) => !user.followsYou);
    const next = [...followsYou, ...shuffleSuggested(others)].map(withFlags);
    set({ suggested: next, refreshing: false });
    if (!silent) haptic();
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

  followFromFeed: async (username) => {
    const before = useProfileStore.getState();
    const viewer = before.me;
    const viewerId = before.users[viewer]?.id;
    const user = get().suggested.find((row) => row.username === username);
    if (!viewer || !viewerId || !user || get().loadedFor !== viewer || get().loadedForId !== viewerId || handle(username) === handle(viewer)) return 'failed';
    if (!isApiConfigured) {
      const result = get().followUser(username);
      return result === 'none' ? 'failed' : result;
    }
    const result = await followRemote(username);
    const profile = useProfileStore.getState();
    if (!result || (!result.following && !result.requested) || profile.me !== viewer || profile.users[viewer]?.id !== viewerId) return 'failed';
    useProfileStore.setState((state) => ({
      users: state.users[username] ? state.users : { ...state.users, [username]: toProfileUser(user) },
      following: result.following && !(state.following[viewer] ?? []).includes(username)
        ? { ...state.following, [viewer]: [...(state.following[viewer] ?? []), username] }
        : state.following,
    }));
    if (result.requested) usePrivateStore.getState().markRequested(username);
    set((state) => ({ suggested: state.suggested.filter((row) => row.username !== username) }));
    return result.following ? 'following' : 'requested';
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
    void saveSetting('suggestedPreferences', preferences).catch(() => {});
    haptic();
  },

  clearHistory: () => {
    set({ dismissedAt: {}, lastDismissed: null });
    save(get());
    void get().refreshSuggested();
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  reset: () => {
    requestVersion += 1;
    set({
      suggested: [],
      dismissedAt: {},
      preferences: DEFAULT_SUGGESTED_PREFERENCES,
      lastDismissed: null,
      hydrated: false,
      refreshing: false,
      loadedFor: null,
      loadedForId: null,
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

if (typeof window !== 'undefined') {
  useProfileStore.subscribe(() => syncSuggestedRows());
  usePrivateStore.subscribe(() => syncSuggestedRows());
}
