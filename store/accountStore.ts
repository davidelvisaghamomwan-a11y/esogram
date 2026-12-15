/**
 * Account state (Zustand + AsyncStorage + SecureStore).
 *
 * Owns the multi-account list, the active account and one login token per
 * account:
 *   1. Zustand  — every screen reacts at once to a switch or a profile edit;
 *   2. AsyncStorage — the list survives a restart (no token is written here);
 *   3. SecureStore — the per-account token (`lib/accountTokens.ts`).
 *
 * `switchAccount` also moves `profileStore.me`, because the feed, profile and
 * messages read that one field. Logging out removes one token only; the other
 * accounts stay signed in, as on a phone with several Instagram accounts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { MAX_ACCOUNTS, type AccountRecord } from '@/lib/mockAccount';
import {
  deleteAccountToken,
  ensureAccountToken,
  readAccountToken,
} from '@/lib/accountTokens';
import { useProfileStore } from '@/store/profileStore';

const STORAGE_KEY = 'esogram.accounts.v2';
const LEGACY_STORAGE_KEY = 'instaclone.accounts.v1';

type Persisted = {
  accounts: AccountRecord[];
  activeId: string;
};

export type AddAccountInput = {
  username: string;
  name: string;
  avatar: string;
  email?: string;
  phone?: string;
  birthday?: string;
};

type AccountState = {
  accounts: AccountRecord[];
  activeId: string;
  status: 'idle' | 'ready';
  /** The signed-in account, or undefined before hydrate. */
  active: () => AccountRecord | undefined;
  /** Reads the keychain token for the active account. */
  token: () => Promise<string | null>;
  hydrate: () => Promise<void>;
  /** Adds an account and makes it active. False when the limit is reached. */
  addAccount: (input: AddAccountInput) => Promise<boolean>;
  /** Changes the active account and the profile store `me`. */
  switchAccount: (id: string) => Promise<boolean>;
  /** Removes one account. Switches to the next one, or signs out. */
  removeAccount: (id: string) => Promise<void>;
  /** Removes the active account and its token. */
  deactivateActive: () => Promise<void>;
  /** Signs out the active account; other accounts stay. */
  logout: () => Promise<void>;
  /** Profile edits write both stores, so the card and profile agree. */
  updateActive: (patch: Partial<AccountRecord>) => void;
  /** Wipes the list after Delete account. */
  clearAll: () => Promise<void>;
};

/**
 * Old builds shipped three demo accounts. A saved list can still hold them, so
 * hydrate drops these ids: the app now shows only accounts that logged in.
 */
const LEGACY_DEMO_IDS = new Set([
  'alex_travels',
  'jordan_hikes',
  'theo_wanders',
  'lina_bakes',
  'sam_surfs',
  'nora_shoots',
  'kai_eats',
  'maya.films',
]);

/** No account is signed in until a real login adds one. */
function seedState(): Persisted {
  return { accounts: [], activeId: '' };
}

function save(data: Persisted) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

export const useAccountStore = create<AccountState>((set, get) => ({
  ...seedState(),
  status: 'idle',

  active: () => get().accounts.find((account) => account.id === get().activeId),

  token: async () => {
    const id = get().activeId;
    if (!id) return null;
    return readAccountToken(id);
  },

  hydrate: async () => {
    if (get().status !== 'idle') return;
    let data = seedState();
    try {
      const raw = (await AsyncStorage.getItem(STORAGE_KEY)) ?? await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        const kept = (Array.isArray(saved.accounts) ? saved.accounts : []).filter(
          (account) => !LEGACY_DEMO_IDS.has(account.id)
        );
        if (kept.length) {
          data = {
            accounts: kept,
            activeId:
              saved.activeId && kept.some((account) => account.id === saved.activeId)
                ? saved.activeId
                : kept[0].id,
          };
        }
      }
    } catch {
      // A corrupt blob starts with no account.
    }

    // Every account needs a keychain token.
    await Promise.all(data.accounts.map((account) => ensureAccountToken(account.id)));

    set({ ...data, status: 'ready' });
    // Persist the migration so legacy demo accounts do not return on next launch.
    save(data);
    AsyncStorage.removeItem(LEGACY_STORAGE_KEY).catch(() => {});
    // The active account is the profile the app shows after a restart.
    const active = data.accounts.find((account) => account.id === data.activeId);
    if (active && useProfileStore.getState().users[active.username]) {
      useProfileStore.getState().replaceMe(active.username);
    }
  },

  addAccount: async (input) => {
    const state = get();
    const username = input.username.trim().toLowerCase();
    if (!username) return false;
    if (state.accounts.length >= MAX_ACCOUNTS) return false;
    if (state.accounts.some((account) => account.username === username)) return false;

    const account: AccountRecord = {
      id: username,
      username,
      name: input.name.trim() || username,
      avatar: input.avatar || '',
      email: input.email ?? '',
      phone: input.phone ?? '',
      birthday: input.birthday ?? '',
      gender: 'Prefer not to say',
      pronouns: '',
      showPronouns: true,
      category: 'personal',
      verifiedEmail: false,
      verifiedPhone: false,
      addedAt: new Date().toISOString(),
    };

    await ensureAccountToken(account.id);
    const accounts = [...state.accounts, account];
    set({ accounts, activeId: account.id });
    save({ accounts, activeId: account.id });
    // The new account becomes the profile the app shows.
    if (useProfileStore.getState().users[username]) {
      useProfileStore.getState().replaceMe(username);
    }
    return true;
  },

  switchAccount: async (id) => {
    const state = get();
    const account = state.accounts.find((item) => item.id === id);
    if (!account) return false;
    // Reading the token here proves the keychain entry exists for this account.
    await ensureAccountToken(account.id);
    set({ activeId: id });
    save({ accounts: state.accounts, activeId: id });
    // One write updates the feed, profile, saved items and messages.
    useProfileStore.getState().replaceMe(account.username);
    return true;
  },

  removeAccount: async (id) => {
    const state = get();
    const remaining = state.accounts.filter((account) => account.id !== id);
    await deleteAccountToken(id);

    if (remaining.length === 0) {
      set({ accounts: [], activeId: '' });
      save({ accounts: [], activeId: '' });
      return;
    }

    if (state.activeId === id) {
      const next = remaining[0];
      set({ accounts: remaining, activeId: next.id });
      save({ accounts: remaining, activeId: next.id });
      if (useProfileStore.getState().users[next.username]) {
        useProfileStore.getState().replaceMe(next.username);
      }
      return;
    }

    set({ accounts: remaining });
    save({ accounts: remaining, activeId: state.activeId });
  },

  deactivateActive: async () => {
    const state = get();
    const active = state.active();
    if (!active) return;
    const remaining = state.accounts.filter((account) => account.id !== active.id);
    await deleteAccountToken(active.id);
    const next = remaining[0];
    set({ accounts: remaining, activeId: next?.id ?? '' });
    save({ accounts: remaining, activeId: next?.id ?? '' });
    if (next && useProfileStore.getState().users[next.username]) {
      useProfileStore.getState().replaceMe(next.username);
    }
  },

  logout: async () => {
    const state = get();
    const active = state.active();
    if (!active) return;
    const remaining = state.accounts.filter((account) => account.id !== active.id);
    await deleteAccountToken(active.id);
    const next = remaining[0];
    set({ accounts: remaining, activeId: next?.id ?? '' });
    save({ accounts: remaining, activeId: next?.id ?? '' });
    if (next && useProfileStore.getState().users[next.username]) {
      useProfileStore.getState().replaceMe(next.username);
    }
  },

  updateActive: (patch) => {
    const state = get();
    const active = state.active();
    if (!active) return;
    const accounts = state.accounts.map((account) =>
      account.id === active.id ? { ...account, ...patch } : account
    );
    set({ accounts });
    save({ accounts, activeId: state.activeId });
    // Name and photo are profile fields too, so the profile card matches.
    const profilePatch: { displayName?: string; avatar?: string; pronouns?: string } = {};
    if (patch.name) profilePatch.displayName = patch.name;
    if (patch.avatar) profilePatch.avatar = patch.avatar;
    if (patch.pronouns) profilePatch.pronouns = patch.pronouns;
    if (Object.keys(profilePatch).length) {
      useProfileStore.getState().updateUser(profilePatch);
    }
  },

  clearAll: async () => {
    const ids = get().accounts.map((account) => account.id);
    await Promise.all(ids.map((id) => deleteAccountToken(id)));
    set({ accounts: [], activeId: '' });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

/* Hydrate once on the client. A server render has no AsyncStorage. */
if (typeof window !== 'undefined') {
  void useAccountStore.getState().hydrate();
}
