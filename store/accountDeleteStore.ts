/**
 * Account deletion state (Zustand + AsyncStorage).
 *
 * One store owns:
 *   - the current blocking status: active | deactivated | pending_deletion | deleted
 *   - the dates that drive both countdowns
 *   - the data-download request
 *   - a small `gone` map, so another account on this device can see a
 *     deactivated profile, or "User not found" after deletion
 *
 * Flow:
 *   Settings -> deactivate() -> POST /account/deactivate -> /account/deactivated
 *   Settings -> deleteAccount() -> POST /account/delete -> /account/deleted
 *   Log in -> reactivate() -> POST /account/reactivate -> /feed
 *   After 30 days -> expireIfDue() -> permanent deleted page
 *
 * The store keeps profileStore untouched during the 30-day window, so posts,
 * followers, saved posts and archive come back after a reactivation. Only when
 * the window ends does it purge that account's rows for good.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  countdownParts,
  demoDeletedInfo,
  downloadExpiryFrom,
  isBlockingAccountStatus,
  routeForAccountStatus,
  type AccountGoneStatus,
  type AccountStatus,
  type DeletedInfo,
} from '@/data/mockDeleted';
import {
  deactivateDeletedAccountRemote,
  deleteDeletedAccountRemote,
  fetchDeletedAccountStatusRemote,
  reactivateDeletedAccountRemote,
  requestDeletedDataDownloadRemote,
} from '@/lib/deletedApi';
import { useProfileStore } from '@/store/profileStore';

const STORAGE_KEY = 'instaclone.account.deleted.v1';
const DAY_MS = 86_400_000;

/** An offline action starts its window now, not on the demo fixture date. */
function withFreshWindow(info: DeletedInfo): DeletedInfo {
  const now = Date.now();
  return {
    ...info,
    deactivatedAt: new Date(now).toISOString(),
    deletedAt: info.status === 'pending_deletion' ? new Date(now).toISOString() : null,
    deleteAt: new Date(now + 30 * DAY_MS).toISOString(),
    updatedAt: new Date(now).toISOString(),
    preview: false,
  };
}

export type GoneAccountRecord = {
  username: string;
  status: AccountGoneStatus;
  deleteAt: string;
  updatedAt: string;
};

type GoneAccounts = Record<string, GoneAccountRecord>;

type Persisted = {
  info: DeletedInfo | null;
  gone: GoneAccounts;
};

export type DeletedActionResult =
  | { ok: true; info?: DeletedInfo }
  | { ok: false; message: string };

type AccountDeleteState = {
  info: DeletedInfo | null;
  accountStatus: AccountStatus;
  gone: GoneAccounts;
  hydrated: boolean;
  busy: boolean;
  error: string | null;

  hydrate: () => Promise<void>;
  /** A direct deep link on a fresh install opens the matching demo page. */
  seedPreview: (status: AccountGoneStatus, username?: string) => void;
  deactivate: (input: {
    username: string;
    email: string;
    reason: string;
    otherReason?: string;
  }) => Promise<DeletedActionResult>;
  deleteAccount: (input: {
    username: string;
    email: string;
    reason: string;
    otherReason?: string;
    typedConfirmation: string;
  }) => Promise<DeletedActionResult>;
  reactivate: (username: string, password: string) => Promise<DeletedActionResult>;
  /** Alias used by the Cancel Deletion alert. */
  cancelDeletion: (username: string, password: string) => Promise<DeletedActionResult>;
  /** Applies the end of the 30-day window. Safe to call on a timer. */
  expireIfDue: () => Promise<boolean>;
  markPermanentlyDeleted: () => Promise<void>;
  refreshStatus: (username?: string) => Promise<void>;
  requestDownload: (email?: string) => Promise<DeletedActionResult>;
  clearError: () => void;
  /** Drop the blocking state after a new account is created. */
  reset: () => Promise<void>;
  /** Full local reset, including the known-gone map, for tests. */
  clearAll: () => Promise<void>;
};

function persist(data: Persisted) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

function goneFrom(info: DeletedInfo): GoneAccountRecord {
  return {
    username: info.username,
    status: info.status,
    deleteAt: info.deleteAt,
    updatedAt: new Date().toISOString(),
  };
}

function withGone(info: DeletedInfo, gone: GoneAccounts): GoneAccounts {
  return { ...gone, [info.username]: goneFrom(info) };
}

function withoutGone(username: string, gone: GoneAccounts): GoneAccounts {
  const next = { ...gone };
  delete next[username];
  return next;
}

function validInfo(value: unknown): DeletedInfo | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<DeletedInfo>;
  if (!row.username || !row.status) return null;
  if (row.status !== 'deactivated' && row.status !== 'pending_deletion' && row.status !== 'deleted') {
    return null;
  }
  return row as DeletedInfo;
}

/** The guard uses this, like `isAccountBlocked` for disabled accounts. */
export function isAccountDeletionBlocking(info: DeletedInfo | null): boolean {
  // A `?preview` state opened by a deep link is only a demonstration; it must
  // not lock a signed-in reviewer out of the rest of the app.
  return Boolean(info && !info.preview && isBlockingAccountStatus(info.status));
}

export function accountStatusRoute(info: DeletedInfo | null): string {
  return routeForAccountStatus(info?.status ?? 'active');
}

/** Surfaces can read one username without subscribing to the whole store. */
export function goneStatusFor(username: string): GoneAccountRecord | null {
  return useAccountDeleteStore.getState().gone[username] ?? null;
}

export const useAccountDeleteStore = create<AccountDeleteState>((set, get) => ({
  info: null,
  accountStatus: 'active',
  gone: {},
  hydrated: false,
  busy: false,
  error: null,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        const info = validInfo(saved.info);
        const gone =
          saved.gone && typeof saved.gone === 'object' ? (saved.gone as GoneAccounts) : {};
        set({ info, accountStatus: info?.status ?? 'active', gone });
      }
    } catch {
      // A corrupt blob starts with no restriction.
    }
    set({ hydrated: true });
    await get().expireIfDue();
  },

  seedPreview: (status, username = 'alex_travels') => {
    if (get().info) return;
    const info: DeletedInfo = { ...demoDeletedInfo(status, username), preview: true };
    // A preview must not hide a real account from the feed or search.
    const gone = get().gone;
    set({ info, accountStatus: info.status, gone, error: null });
    persist({ info, gone });
  },

  deactivate: async (input) => {
    if (get().busy) return { ok: false, message: 'Please wait a moment.' };
    const username = input.username.trim().replace(/^@/, '').toLowerCase();
    if (!username) return { ok: false, message: 'No account is signed in.' };
    if (!input.reason) return { ok: false, message: 'Choose a reason first.' };
    set({ busy: true, error: null });
    const result = await deactivateDeletedAccountRemote({ ...input, username });
    if (!result.ok) {
      set({ busy: false, error: result.message });
      return { ok: false, message: result.message };
    }
    const info = result.offline ? withFreshWindow(result.data.info) : result.data.info;
    const gone = withGone(info, get().gone);
    set({ info, accountStatus: info.status, gone, busy: false, error: null });
    persist({ info, gone });
    return { ok: true, info };
  },

  deleteAccount: async (input) => {
    if (get().busy) return { ok: false, message: 'Please wait a moment.' };
    const username = input.username.trim().replace(/^@/, '').toLowerCase();
    if (!username) return { ok: false, message: 'No account is signed in.' };
    if (input.typedConfirmation !== 'DELETE') {
      return { ok: false, message: 'Type DELETE to confirm.' };
    }
    if (!input.reason) return { ok: false, message: 'Choose a reason first.' };
    set({ busy: true, error: null });
    const result = await deleteDeletedAccountRemote({ ...input, username });
    if (!result.ok) {
      set({ busy: false, error: result.message });
      return { ok: false, message: result.message };
    }
    const info = result.offline ? withFreshWindow(result.data.info) : result.data.info;
    const gone = withGone(info, get().gone);
    set({ info, accountStatus: info.status, gone, busy: false, error: null });
    persist({ info, gone });
    return { ok: true, info };
  },

  reactivate: async (username, password) => {
    if (get().busy) return { ok: false, message: 'Please wait a moment.' };
    const info = get().info;
    if (!info) return { ok: false, message: 'There is no account to reactivate.' };
    if (info.username.toLowerCase() !== username.trim().replace(/^@/, '').toLowerCase()) {
      return { ok: false, message: 'That is not the account on this device.' };
    }
    if (info.status === 'deleted' || countdownParts(info.deleteAt).expired) {
      await get().expireIfDue();
      return {
        ok: false,
        message: 'This account was permanently deleted. Create a new account instead.',
      };
    }
    if (!password || password.length < 4) {
      return { ok: false, message: 'Enter your password to continue.' };
    }
    set({ busy: true, error: null });
    const result = await reactivateDeletedAccountRemote({
      username: info.username,
      password,
      mode: info.status,
    });
    if (!result.ok) {
      set({ busy: false, error: result.message });
      return { ok: false, message: result.message };
    }
    const gone = withoutGone(info.username, get().gone);
    set({ info: null, accountStatus: 'active', gone, busy: false, error: null });
    persist({ info: null, gone });
    return { ok: true };
  },

  cancelDeletion: async (username, password) => get().reactivate(username, password),

  expireIfDue: async () => {
    const info = get().info;
    if (!info || info.status === 'deleted') return false;
    const parts = countdownParts(info.deleteAt);
    if (!parts.expired) return false;
    const next: DeletedInfo = {
      ...info,
      status: 'deleted',
      // The date shown is when the 30-day window ended, for both flows.
      deletedAt: info.deleteAt,
      updatedAt: new Date().toISOString(),
    };
    const gone = withGone(next, get().gone);
    set({ info: next, accountStatus: 'deleted', gone, error: null });
    persist({ info: next, gone });
    // The 30-day window is over: remove the profile and its rows for real.
    useProfileStore.getState().purgeDeletedUser(next.username);
    return true;
  },

  markPermanentlyDeleted: async () => {
    const info = get().info;
    if (!info) return;
    const next: DeletedInfo = {
      ...info,
      status: 'deleted',
      deletedAt: info.deletedAt ?? info.deleteAt,
      updatedAt: new Date().toISOString(),
    };
    const gone = withGone(next, get().gone);
    set({ info: next, accountStatus: 'deleted', gone });
    persist({ info: next, gone });
    useProfileStore.getState().purgeDeletedUser(next.username);
  },

  refreshStatus: async (username) => {
    const current = get().info;
    const handle = username ?? current?.username;
    if (!handle) return;
    const result = await fetchDeletedAccountStatusRemote(handle);
    if (!result.ok) {
      set({ error: result.message });
      return;
    }
    if (result.data.status === 'active') {
      const gone = withoutGone(handle, get().gone);
      set({ info: null, accountStatus: 'active', gone, error: null });
      persist({ info: null, gone });
      return;
    }
    if (!result.data.info) return;
    const info = result.data.info;
    const gone = withGone(info, get().gone);
    set({ info, accountStatus: info.status, gone, error: null });
    persist({ info, gone });
    if (info.status === 'deleted') useProfileStore.getState().purgeDeletedUser(info.username);
  },

  requestDownload: async (email) => {
    const info = get().info;
    if (!info) return { ok: false, message: 'There is no account to download.' };
    if (info.status === 'deleted') {
      return { ok: false, message: 'This account has already been deleted.' };
    }
    const address = (email ?? info.downloadEmail ?? info.email).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) {
      return { ok: false, message: 'Enter a valid email address.' };
    }
    set({ busy: true, error: null });
    const result = await requestDeletedDataDownloadRemote({
      username: info.username,
      email: address,
    });
    if (!result.ok) {
      set({ busy: false, error: result.message });
      return { ok: false, message: result.message };
    }
    const next: DeletedInfo = {
      ...info,
      downloadEmail: result.data.email,
      downloadRequestedAt: result.data.requestedAt,
      downloadExpiresAt: result.data.expiresAt ?? downloadExpiryFrom(result.data.requestedAt),
      downloadUrl: result.data.url,
      updatedAt: new Date().toISOString(),
    };
    set({ info: next, busy: false, error: null });
    persist({ info: next, gone: get().gone });
    return { ok: true, info: next };
  },

  clearError: () => set({ error: null }),

  reset: async () => {
    const info = get().info;
    const gone = info ? withoutGone(info.username, get().gone) : get().gone;
    set({ info: null, accountStatus: 'active', gone, busy: false, error: null });
    persist({ info: null, gone });
  },

  clearAll: async () => {
    set({
      info: null,
      accountStatus: 'active',
      gone: {},
      busy: false,
      error: null,
      hydrated: true,
    });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
