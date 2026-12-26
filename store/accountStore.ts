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
import {
  activateAccountAuth,
  captureActiveAuthIfMissing,
  clearFirebaseAuthState,
  deleteAccountAuth,
  findAccountForCurrentFirebaseUid,
  readFirebaseSnapshot,
  saveCurrentAuthForAccount,
} from '@/lib/accountAuth';
import { forgetTwoFactorDevice } from '@/lib/api';
import { useProfileStore } from '@/store/profileStore';

const STORAGE_KEY = 'instaclone.accounts.v1';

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
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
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

    // Every account needs a keychain token and its own real login snapshot.
    await Promise.all(data.accounts.map((account) => ensureAccountToken(account.id)));
    const activeBeforeReady = data.accounts.find((account) => account.id === data.activeId);
    if (activeBeforeReady) await captureActiveAuthIfMissing(activeBeforeReady.id).catch(() => false);

    set({ ...data, status: 'ready' });
    // Persist the migration so legacy demo accounts do not return on next launch.
    save(data);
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
      avatar: input.avatar || `https://picsum.photos/seed/${encodeURIComponent(username)}/200/200`,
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
    // The login that just finished is this new account's own real session.
    await saveCurrentAuthForAccount(account.id).catch(() => false);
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
    const previousId = state.activeId;
    if (previousId && previousId !== id) {
      // Keep the latest tokens of the account we are leaving.
      const ownerId = await findAccountForCurrentFirebaseUid(
        state.accounts.map((item) => item.id),
        previousId
      );
      if (ownerId) await saveCurrentAuthForAccount(ownerId).catch(() => false);
    }
    // Change the real Firebase login and its Worker session first. If the
    // saved account has no usable login, do not pretend the switch worked.
    const activated = await activateAccountAuth(account.id);
    if (!activated) {
      if (previousId && previousId !== id) {
        await activateAccountAuth(previousId).catch(() => false);
      }
      return false;
    }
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
    const removedUid = (await readFirebaseSnapshot(id).catch(() => null))?.uid;
    if (removedUid || state.activeId === id) {
      await forgetTwoFactorDevice(removedUid).catch(() => {});
    }
    await deleteAccountToken(id);
    await deleteAccountAuth(id);

    if (remaining.length === 0) {
      set({ accounts: [], activeId: '' });
      save({ accounts: [], activeId: '' });
      await clearFirebaseAuthState();
      return;
    }

    if (state.activeId === id) {
      let next: AccountRecord | undefined;
      for (const candidate of remaining) {
        if (await activateAccountAuth(candidate.id)) {
          next = candidate;
          break;
        }
      }
      set({ accounts: remaining, activeId: next?.id ?? '' });
      save({ accounts: remaining, activeId: next?.id ?? '' });
      if (next) {
        if (useProfileStore.getState().users[next.username]) {
          useProfileStore.getState().replaceMe(next.username);
        }
      } else {
        await clearFirebaseAuthState();
      }
      return;
    }

    set({ accounts: remaining });
    save({ accounts: remaining, activeId: state.activeId });
  },

  deactivateActive: async () => {
    await get().logout();
  },

  logout: async () => {
    const state = get();
    const active = state.active();
    if (!active) return;
    const remaining = state.accounts.filter((account) => account.id !== active.id);
    // A logout forgets this account's trusted device, so the next sign-in
    // asks for its authenticator code again. Read the uid before deleting auth.
    const leavingUid = (await readFirebaseSnapshot(active.id).catch(() => null))?.uid;
    await forgetTwoFactorDevice(leavingUid).catch(() => {});
    await deleteAccountToken(active.id);
    await deleteAccountAuth(active.id);
    let next: AccountRecord | undefined;
    for (const candidate of remaining) {
      if (await activateAccountAuth(candidate.id)) {
        next = candidate;
        break;
      }
    }
    if (next) {
      set({ accounts: remaining, activeId: next.id });
      save({ accounts: remaining, activeId: next.id });
      if (useProfileStore.getState().users[next.username]) {
        useProfileStore.getState().replaceMe(next.username);
      }
      return;
    }
    set({ accounts: remaining, activeId: '' });
    save({ accounts: remaining, activeId: '' });
    await clearFirebaseAuthState();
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
    await Promise.all(ids.map(async (id) => {
      const uid = (await readFirebaseSnapshot(id).catch(() => null))?.uid;
      await deleteAccountToken(id);
      await deleteAccountAuth(id);
      await forgetTwoFactorDevice(uid).catch(() => {});
    }));
    set({ accounts: [], activeId: '' });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    await clearFirebaseAuthState();
  },
}));

/** Saves the active account's latest Firebase tokens before a new login starts. */
export async function captureActiveAccountAuth(): Promise<void> {
  const active = useAccountStore.getState().active();
  if (active) await saveCurrentAuthForAccount(active.id).catch(() => false);
}

/** Adds the current real login to the saved account list, or switches to it. */
export async function rememberAccountProfile(profile: {
  username: string;
  displayName?: string | null;
  avatar?: unknown;
  email?: string | null;
}): Promise<boolean> {
  const username = String(profile.username ?? '').trim().toLowerCase();
  if (!username) return false;
  const store = useAccountStore.getState();
  const existing = store.accounts.find(
    (account) => account.username.toLowerCase() === username
  );
  if (existing) {
    // A fresh login for an existing saved account replaces its old snapshot.
    await saveCurrentAuthForAccount(existing.id).catch(() => false);
    return store.switchAccount(existing.id);
  }
  return store.addAccount({
    username,
    name: profile.displayName || username,
    avatar: typeof profile.avatar === 'string' ? profile.avatar : '',
    email: profile.email ?? '',
  });
}

/* Hydrate once on the client. A server render has no AsyncStorage. */
if (typeof window !== 'undefined') {
  void useAccountStore.getState().hydrate();
}
