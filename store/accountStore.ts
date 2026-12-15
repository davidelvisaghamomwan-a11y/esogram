/**
 * Device account list and the currently authenticated Firebase identity.
 *
 * The list is device-local (it contains usernames and login hints only).
 * Firebase remains the authority for the active identity. We never switch
 * profiles by changing a local username while keeping another user's Firebase
 * token active: selecting a different account signs out and asks for a fresh
 * sign-in. D1 remains authoritative for each account's profile and settings.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { MAX_ACCOUNTS, type AccountRecord } from '@/lib/mockAccount';
import { deleteAccountToken } from '@/lib/accountTokens';
import { auth } from '@/lib/firebase';
import { signOut } from '@/lib/api';
import { profileStoreReady, useProfileStore } from '@/store/profileStore';

const STORAGE_KEY = 'esogram.accounts.v2';
const LEGACY_STORAGE_KEY = 'instaclone.accounts.v1';

type Persisted = {
  accounts: AccountRecord[];
  activeId: string;
};

export type AddAccountInput = {
  /** Firebase UID. Required when the account is being activated. */
  id?: string;
  username: string;
  name: string;
  avatar: string;
  email?: string;
  phone?: string;
  birthday?: string;
};

type AuthenticatedAccountInput = AddAccountInput & { id: string };

type AccountState = {
  accounts: AccountRecord[];
  /** Firebase UID of the account whose Firebase session is currently active. */
  activeId: string;
  status: 'idle' | 'ready';
  active: () => AccountRecord | undefined;
  hydrate: () => Promise<void>;
  /** Adds or refreshes the account only after Firebase authentication succeeded. */
  addAccount: (input: AddAccountInput) => Promise<boolean>;
  /** Binds the active device account to the authenticated Firebase UID/profile. */
  activateAuthenticatedAccount: (input: AuthenticatedAccountInput) => boolean;
  /** Securely starts a switch: sign out first, then the user re-authenticates. */
  switchAccount: (id: string) => Promise<boolean>;
  removeAccount: (id: string) => Promise<void>;
  deactivateActive: () => Promise<void>;
  /** Signs out but keeps the account listed so it can be signed in again. */
  logout: () => Promise<void>;
  updateActive: (patch: Partial<AccountRecord>) => void;
  clearAll: () => Promise<void>;
};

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

function seedState(): Persisted {
  return { accounts: [], activeId: '' };
}

function save(data: Persisted) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

function normalizeEmail(value?: string | null) {
  return (value ?? '').trim().toLowerCase();
}

export const useAccountStore = create<AccountState>((set, get) => ({
  ...seedState(),
  status: 'idle',

  active: () => get().accounts.find((account) => account.id === get().activeId),

  hydrate: async () => {
    if (get().status !== 'idle') return;
    await auth?.authStateReady().catch(() => {});
    let data = seedState();
    try {
      const raw = (await AsyncStorage.getItem(STORAGE_KEY)) ?? await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        const kept = (Array.isArray(saved.accounts) ? saved.accounts : []).filter(
          (account) => !LEGACY_DEMO_IDS.has(account.id) && !LEGACY_DEMO_IDS.has(account.username)
        );
        const user = auth?.currentUser;
        const matching = user
          ? kept.find((account) => account.id === user.uid)
            ?? kept.find((account) => normalizeEmail(account.email) === normalizeEmail(user.email))
          : undefined;
        const accounts = matching && user && matching.id !== user.uid
          ? kept.map((account) => account === matching ? { ...account, id: user.uid } : account)
          : kept;
        data = {
          accounts,
          // A saved local account is not proof of a Firebase session. Only
          // restore activeId when its UID matches the restored Firebase user.
          activeId: matching && user ? user.uid : '',
        };
        if (matching && user && matching.id !== user.uid) {
          void deleteAccountToken(matching.id);
        }
      }
    } catch {
      data = seedState();
    }

    // Remove legacy pseudo-tokens. Firebase Auth is the only credential source.
    await Promise.all(data.accounts.map((account) => deleteAccountToken(account.id).catch(() => {})));
    set({ ...data, status: 'ready' });
    save(data);
    AsyncStorage.removeItem(LEGACY_STORAGE_KEY).catch(() => {});
  },

  addAccount: async (input) => {
    const user = auth?.currentUser;
    const id = input.id ?? user?.uid;
    if (!id || !user || user.uid !== id) return false;
    return get().activateAuthenticatedAccount({ ...input, id });
  },

  activateAuthenticatedAccount: (input) => {
    const state = get();
    const user = auth?.currentUser;
    const id = input.id.trim();
    const username = input.username.trim().toLowerCase();
    if (!id || !username || !user || user.uid !== id) return false;

    const email = normalizeEmail(input.email ?? user.email);
    const existing = state.accounts.find((account) =>
      account.id === id
      || account.username === username
      || (email.length > 0 && normalizeEmail(account.email) === email)
    );

    const account: AccountRecord = {
      id,
      username,
      name: input.name.trim() || existing?.name || username,
      avatar: input.avatar || existing?.avatar || '',
      email: input.email ?? existing?.email ?? user.email ?? '',
      phone: input.phone ?? existing?.phone ?? user.phoneNumber ?? '',
      birthday: input.birthday ?? existing?.birthday ?? '',
      gender: existing?.gender ?? 'Prefer not to say',
      pronouns: existing?.pronouns ?? '',
      showPronouns: existing?.showPronouns ?? true,
      category: existing?.category ?? 'personal',
      verifiedEmail: existing?.verifiedEmail ?? false,
      verifiedPhone: existing?.verifiedPhone ?? false,
      addedAt: existing?.addedAt ?? new Date().toISOString(),
    };

    let accounts = state.accounts.filter((item) => item !== existing);
    accounts = [...accounts, account];
    if (accounts.length > MAX_ACCOUNTS) {
      const oldestInactive = accounts
        .filter((item) => item.id !== id && item.id !== state.activeId)
        .sort((a, b) => (a.addedAt ?? '').localeCompare(b.addedAt ?? ''))[0];
      if (!oldestInactive) return false;
      accounts = accounts.filter((item) => item.id !== oldestInactive.id);
      void deleteAccountToken(oldestInactive.id);
    }
    if (existing && existing.id !== id) void deleteAccountToken(existing.id);
    set({ accounts, activeId: id });
    save({ accounts, activeId: id });
    return true;
  },

  switchAccount: async (id) => {
    const state = get();
    if (!state.accounts.some((account) => account.id === id)) return false;
    if (state.activeId === id && auth?.currentUser?.uid === id) return true;

    // Firebase Auth has one active user in this app instance. Do not merely
    // change profileStore.me: that would keep sending the previous user's token.
    try {
      await signOut();
    } catch {
      return false;
    }
    set({ activeId: '' });
    save({ accounts: state.accounts, activeId: '' });
    return true;
  },

  removeAccount: async (id) => {
    const state = get();
    const removingActive = state.activeId === id || auth?.currentUser?.uid === id;
    if (removingActive) {
      try {
        await signOut();
      } catch {
        return;
      }
    }
    await deleteAccountToken(id).catch(() => {});
    const accounts = state.accounts.filter((account) => account.id !== id);
    const activeId = removingActive ? '' : state.activeId;
    set({ accounts, activeId });
    save({ accounts, activeId });
  },

  deactivateActive: async () => {
    const state = get();
    const active = state.active();
    if (!active) {
      try { await signOut(); } catch { return; }
      set({ activeId: '' });
      save({ accounts: state.accounts, activeId: '' });
      return;
    }
    try { await signOut(); } catch { return; }
    await deleteAccountToken(active.id).catch(() => {});
    const accounts = state.accounts.filter((account) => account.id !== active.id);
    set({ accounts, activeId: '' });
    save({ accounts, activeId: '' });
  },

  logout: async () => {
    const state = get();
    await signOut();
    set({ activeId: '' });
    save({ accounts: state.accounts, activeId: '' });
  },

  updateActive: (patch) => {
    const state = get();
    const active = state.active();
    if (!active || auth?.currentUser?.uid !== active.id) return;
    const accounts = state.accounts.map((account) =>
      account.id === active.id ? { ...account, ...patch } : account
    );
    set({ accounts });
    save({ accounts, activeId: state.activeId });
    const profilePatch: { displayName?: string; avatar?: string; pronouns?: string } = {};
    if (patch.name !== undefined) profilePatch.displayName = patch.name;
    if (patch.avatar !== undefined) profilePatch.avatar = patch.avatar;
    if (patch.pronouns !== undefined) profilePatch.pronouns = patch.pronouns;
    if (Object.keys(profilePatch).length) useProfileStore.getState().updateUser(profilePatch);
  },

  clearAll: async () => {
    const ids = get().accounts.map((account) => account.id);
    try { await signOut(); } catch { return; }
    await Promise.all(ids.map((id) => deleteAccountToken(id).catch(() => {})));
    set({ accounts: [], activeId: '' });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    await AsyncStorage.removeItem(LEGACY_STORAGE_KEY).catch(() => {});
  },
}));

// Wait for Firebase and the UID-scoped profile cache before restoring the
// device account list. Then bind only a profile whose D1 id matches Firebase.
if (typeof window !== 'undefined') {
  void (async () => {
    await profileStoreReady.catch(() => {});
    await useAccountStore.getState().hydrate();

    const bindAuthenticatedProfile = (profileState: ReturnType<typeof useProfileStore.getState>) => {
      const user = auth?.currentUser;
      const profile = profileState.me ? profileState.users[profileState.me] : undefined;
      if (!user || !profile || profile.id !== user.uid) return;
      const state = useAccountStore.getState();
      if (state.activeId === user.uid && state.accounts.some((account) => account.id === user.uid)) return;
      state.activateAuthenticatedAccount({
        id: user.uid,
        username: profile.username,
        name: profile.displayName,
        avatar: profile.avatar,
        email: user.email ?? '',
        phone: user.phoneNumber ?? '',
      });
    };

    bindAuthenticatedProfile(useProfileStore.getState());
    useProfileStore.subscribe(bindAuthenticatedProfile);

    if (auth) {
      onAuthStateChanged(auth, (user) => {
        if (user) return; // profileStore binds the next authenticated profile.
        const state = useAccountStore.getState();
        if (!state.activeId) return;
        useAccountStore.setState({ activeId: '' });
        save({ accounts: state.accounts, activeId: '' });
      });
    }
  })();
}
