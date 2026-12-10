/**
 * One login token per account, kept in the device keychain.
 *
 * Native uses expo-secure-store (Keychain / Keystore). The web build has no
 * Keychain, so it falls back to AsyncStorage, like Firebase does for its own
 * session on the web.
 *
 * The token is a stand-in for the real credential: Firebase owns the signed-in
 * user (`lib/firebase.ts`). The demo still gives each account its own keyed
 * token, so switching an account reads a different secret and Log Out wipes the
 * right one. Nothing secret is ever logged.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const WEB_PREFIX = 'instaclone.account.token.';

/** SecureStore keys accept letters, numbers, dot, dash and underscore. */
function storeKey(accountId: string): string {
  return `account.token.${accountId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

function webKey(accountId: string): string {
  return `${WEB_PREFIX}${accountId}`;
}

async function keychainAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Creates the token the first time an account is added or restored. */
export function newAccountToken(accountId: string): string {
  return `ig-${accountId}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function saveAccountToken(accountId: string, token: string): Promise<boolean> {
  if (await keychainAvailable()) {
    try {
      await SecureStore.setItemAsync(storeKey(accountId), token);
      return true;
    } catch {
      // Fall through instead of losing the token.
    }
  }
  try {
    await AsyncStorage.setItem(webKey(accountId), token);
    return true;
  } catch {
    return false;
  }
}

export async function readAccountToken(accountId: string): Promise<string | null> {
  if (await keychainAvailable()) {
    try {
      const value = await SecureStore.getItemAsync(storeKey(accountId));
      if (value !== null) return value;
    } catch {
      // Fall through.
    }
  }
  try {
    return await AsyncStorage.getItem(webKey(accountId));
  } catch {
    return null;
  }
}

export async function deleteAccountToken(accountId: string): Promise<void> {
  if (await keychainAvailable()) {
    await SecureStore.deleteItemAsync(storeKey(accountId)).catch(() => {});
  }
  await AsyncStorage.removeItem(webKey(accountId)).catch(() => {});
}

/** Returns the stored token, or makes and stores one when the key is missing. */
export async function ensureAccountToken(accountId: string): Promise<string> {
  const existing = await readAccountToken(accountId);
  if (existing) return existing;
  const token = newAccountToken(accountId);
  await saveAccountToken(accountId, token);
  return token;
}

/** Wipes every account token. Log out of the last account and Delete use it. */
export async function clearAccountTokens(accountIds: string[]): Promise<void> {
  await Promise.all(accountIds.map((id) => deleteAccountToken(id)));
}
