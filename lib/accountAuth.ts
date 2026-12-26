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
import { auth } from './firebase';
import {
  deleteAuthSessionToken,
  getAuthSessionToken,
  setAuthSessionToken,
} from './secureTokens';

const FIREBASE_PREFIX = 'account.firebase.';
const SERVER_PREFIX = 'account.session.';
const WEB_PREFIX = 'instaclone.';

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

async function writeSecret(key: string, value: string): Promise<boolean> {
  if (await keychainAvailable()) {
    try {
      await SecureStore.setItemAsync(key, value);
      return true;
    } catch {
      // Fall through instead of losing the secret.
    }
  }
  try {
    await AsyncStorage.setItem(`${WEB_PREFIX}${key}`, value);
    return true;
  } catch {
    return false;
  }
}

async function readSecret(key: string): Promise<string | null> {
  if (await keychainAvailable()) {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value !== null) return value;
    } catch {
      // Fall through.
    }
  }
  try {
    return await AsyncStorage.getItem(`${WEB_PREFIX}${key}`);
  } catch {
    return null;
  }
}

async function deleteSecret(key: string): Promise<void> {
  if (await keychainAvailable()) {
    await SecureStore.deleteItemAsync(key).catch(() => {});
  }
  await AsyncStorage.removeItem(`${WEB_PREFIX}${key}`).catch(() => {});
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
