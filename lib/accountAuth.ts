/**
 * Real Firebase sessions for saved accounts.
 *
 * Firebase keeps one active user at a time. To switch accounts without asking
 * for the password again, each saved account keeps its own Firebase user
 * snapshot (including the refresh token) and its own Worker device session in
 * the device keychain. Switching restores both, so the next request carries the
 * token of the account shown on screen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { signOut as firebaseSignOut, updateCurrentUser, type User } from 'firebase/auth';
import { UserImpl } from '@firebase/auth/internal';
import { auth, savedLoginEnabled } from './firebase';
import { secureAuthStorage } from './secureAuthStorage';
import {
  deleteAuthSessionToken,
  getAuthSessionToken,
  setAuthSessionToken,
} from './secureTokens';

const FIREBASE_PREFIX = 'account.firebase.';
const SERVER_PREFIX = 'account.session.';
const WEB_PREFIX = 'instaclone.';
const ACCOUNT_LIST_KEY = 'instaclone.accounts.v1';
const CREDENTIAL_INDEX_KEY = 'esogram.account-credential-keys.v1';
const sessionCredentials = new Map<string, string>();
let storageQueue: Promise<void> = Promise.resolve();

function serializeStorage<T>(work: () => Promise<T>): Promise<T> {
  const result = storageQueue.then(work, work);
  storageQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function credentialKeys(): Promise<string[]> {
  const [indexRaw, accountsRaw] = await Promise.all([
    AsyncStorage.getItem(CREDENTIAL_INDEX_KEY), AsyncStorage.getItem(ACCOUNT_LIST_KEY),
  ]);
  const index: unknown = indexRaw ? JSON.parse(indexRaw) : [];
  const accounts: unknown = accountsRaw ? JSON.parse(accountsRaw) : { accounts: [] };
  if (!Array.isArray(index) || index.some((key) => typeof key !== 'string' || !/^(account\.firebase\.|account\.session\.)[A-Za-z0-9._-]+$/.test(key)) ||
      !accounts || typeof accounts !== 'object' || !Array.isArray((accounts as { accounts?: unknown }).accounts)) {
    throw new Error('Could not read saved account credentials.');
  }
  const keys = new Set<string>(index as string[]);
  for (const account of (accounts as { accounts: { id?: unknown }[] }).accounts) {
    if (typeof account?.id !== 'string' || !account.id) throw new Error('Could not read saved account credentials.');
    keys.add(storageKey(FIREBASE_PREFIX, account.id));
    keys.add(storageKey(SERVER_PREFIX, account.id));
  }
  return [...keys];
}

async function rememberCredentialKey(key: string): Promise<void> {
  const keys = await credentialKeys();
  if (!keys.includes(key)) await AsyncStorage.setItem(CREDENTIAL_INDEX_KEY, JSON.stringify([...keys, key]));
}


type StoredFirebaseUser = {
  uid: string;
  user: Record<string, unknown>;
};

function safeId(accountId: string): string {
  return accountId.replace(/[^A-Za-z0-9._-]/g, '_');
}

function storageKey(prefix: string, accountId: string): string {
  return `${prefix}${safeId(accountId)}`;
}

async function keychainAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

async function writePersistentSecret(key: string, value: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(`${WEB_PREFIX}${key}`, value);
    } else {
      if (!(await keychainAvailable())) return false;
      // Chunked protected storage avoids falling back to plaintext for large Firebase users.
      await secureAuthStorage.setItem(key, value);
      await SecureStore.deleteItemAsync(key);
      await AsyncStorage.removeItem(`${WEB_PREFIX}${key}`);
    }
    return true;
  } catch { return false; }
}

async function readPersistentSecret(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(`${WEB_PREFIX}${key}`);
  if (!(await keychainAvailable())) throw new Error('Secure account storage is unavailable.');
  const protectedValue = await secureAuthStorage.getItem(key);
  if (protectedValue !== null) return protectedValue;
  const legacy = await SecureStore.getItemAsync(key) ?? await AsyncStorage.getItem(`${WEB_PREFIX}${key}`);
  if (legacy !== null) {
    if (!(await writePersistentSecret(key, legacy))) throw new Error('Could not secure saved account credentials.');
  }
  return legacy;
}

async function deletePersistentSecret(key: string): Promise<void> {
  if (Platform.OS !== 'web') {
    if (!(await keychainAvailable())) throw new Error('Secure account storage is unavailable.');
    await secureAuthStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  }
  await AsyncStorage.removeItem(`${WEB_PREFIX}${key}`);
}

async function writeSecret(key: string, value: string): Promise<boolean> {
  return serializeStorage(async () => {
    if (!(await savedLoginEnabled())) { sessionCredentials.set(key, value); return true; }
    await rememberCredentialKey(key);
    return writePersistentSecret(key, value);
  });
}

async function readSecret(key: string): Promise<string | null> {
  return serializeStorage(async () => {
    if (!(await savedLoginEnabled())) return sessionCredentials.get(key) ?? null;
    try { return await readPersistentSecret(key); } catch { return null; }
  });
}

async function deleteSecret(key: string): Promise<void> {
  await serializeStorage(async () => {
    sessionCredentials.delete(key);
    await deletePersistentSecret(key).catch(() => {});
  });
}

/** Serialize account snapshots with the device saved-login preference. */
export async function transitionAccountPersistence(enabled: boolean, commit: () => Promise<void>): Promise<void> {
  await serializeStorage(async () => {
    const keys = await credentialKeys();
    if (!enabled) {
      const previous = await Promise.all(keys.map(async (key) => [key, await readPersistentSecret(key)] as const));
      await commit();
      for (const [key, value] of previous) if (value !== null) sessionCredentials.set(key, value);
      for (const key of keys) await deletePersistentSecret(key);
      return;
    }
    // A failed/interrupted disable can leave stale disk entries. Remove them before enabling.
    for (const key of keys) await deletePersistentSecret(key);
    const entries = [...sessionCredentials.entries()];
    await AsyncStorage.setItem(CREDENTIAL_INDEX_KEY, JSON.stringify([...new Set([...keys, ...entries.map(([key]) => key)])]));
    try {
      for (const [key, value] of entries) {
        if (!(await writePersistentSecret(key, value))) throw new Error('Could not save account credentials.');
      }
      await commit();
      sessionCredentials.clear();
    } catch (error) {
      for (const [key] of entries) await deletePersistentSecret(key).catch(() => {});
      throw error;
    }
  });
}

/** On restart, discard any disk entries left by an interrupted disable. */
export async function purgeDisabledAccountCredentials(): Promise<void> {
  await serializeStorage(async () => {
    if (await savedLoginEnabled()) return;
    for (const key of await credentialKeys()) await deletePersistentSecret(key);
  });
}

/** Returns the saved Firebase user snapshot for one account, or null. */
export async function readFirebaseSnapshot(accountId: string): Promise<StoredFirebaseUser | null> {
  if (!accountId) return null;
  const raw = await readSecret(storageKey(FIREBASE_PREFIX, accountId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredFirebaseUser>;
    if (parsed && typeof parsed.uid === 'string' && parsed.user && typeof parsed.user === 'object') {
      return { uid: parsed.uid, user: parsed.user as Record<string, unknown> };
    }
  } catch {
    // A broke snapshot is the same as no snapshot.
  }
  return null;
}

/** Saves the active Firebase user and Worker session under one account. */
export async function saveCurrentAuthForAccount(accountId: string): Promise<boolean> {
  const user = auth?.currentUser as (User & { toJSON?: () => Record<string, unknown> }) | null | undefined;
  if (!accountId || !user || typeof user.toJSON !== 'function') return false;
  const saved = await writeSecret(
    storageKey(FIREBASE_PREFIX, accountId),
    JSON.stringify({ uid: user.uid, user: user.toJSON() })
  );
  if (!saved) return false;
  const serverSession = await getAuthSessionToken();
  if (serverSession && serverSession.startsWith(`${user.uid}:`)) {
    await writeSecret(storageKey(SERVER_PREFIX, accountId), serverSession);
  }
  return true;
}

/** Saves the active login only when this account has no snapshot yet. */
export async function captureActiveAuthIfMissing(accountId: string): Promise<boolean> {
  if (!accountId || !auth?.currentUser) return false;
  if (await readFirebaseSnapshot(accountId)) return false;
  return saveCurrentAuthForAccount(accountId);
}

/** Deletes the saved Firebase snapshot and Worker session for one account. */
export async function deleteAccountAuth(accountId: string): Promise<void> {
  if (!accountId) return;
  await deleteSecret(storageKey(FIREBASE_PREFIX, accountId));
  await deleteSecret(storageKey(SERVER_PREFIX, accountId));
}

/**
 * Finds the saved account that owns the current Firebase user. When no saved
 * snapshot exists yet (older app version), the active account is the fallback.
 */
export async function findAccountForCurrentFirebaseUid(
  accountIds: string[],
  activeId: string
): Promise<string | null> {
  const uid = auth?.currentUser?.uid;
  if (!uid) return null;
  for (const id of accountIds) {
    const snapshot = await readFirebaseSnapshot(id);
    if (snapshot?.uid === uid) return id;
  }
  if (activeId) {
    const activeSnapshot = await readFirebaseSnapshot(activeId);
    if (!activeSnapshot) return activeId;
  }
  return null;
}

/**
 * Makes a saved account the real Firebase user again and restores its Worker
 * device session. Returns false when no usable login is stored for it.
 */
export async function activateAccountAuth(accountId: string): Promise<boolean> {
  const instance = auth;
  if (!instance || !accountId) return false;
  const snapshot = await readFirebaseSnapshot(accountId);
  if (!snapshot) return false;
  try {
    const impl = UserImpl as unknown as {
      _fromJSON: (authInstance: unknown, object: unknown) => User;
    };
    const user = impl._fromJSON(instance, snapshot.user);
    await updateCurrentUser(instance, user);
    if (instance.currentUser?.uid !== snapshot.uid) return false;
    const serverSession = await readSecret(storageKey(SERVER_PREFIX, accountId));
    if (serverSession && serverSession.startsWith(`${snapshot.uid}:`)) {
      await setAuthSessionToken(serverSession);
    } else {
      // The next request asks the Worker for a fresh device session.
      await deleteAuthSessionToken();
    }
    return true;
  } catch {
    return false;
  }
}

/** Clears the active Firebase login and its Worker device session. */
export async function clearFirebaseAuthState(): Promise<void> {
  if (auth) await firebaseSignOut(auth).catch(() => {});
  await deleteAuthSessionToken();
}
