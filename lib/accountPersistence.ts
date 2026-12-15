/**
 * Account-owned state persistence.
 *
 * D1 (through the authenticated Worker settings API) is authoritative across
 * devices. AsyncStorage is only an offline cache and is always namespaced by
 * the Firebase UID. A stale response from a previous account is never applied.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';

export type AccountStateResult<T> = { uid: string | null; value: T };

const cacheKey = (uid: string, key: string) => `esogram.account-state.v1:${uid}:${key}`;

export async function loadAccountState<T>(key: string, fallback: T): Promise<AccountStateResult<T>> {
  if (!auth) return { uid: null, value: fallback };
  await auth.authStateReady().catch(() => {});
  const uid = auth.currentUser?.uid ?? null;
  if (!uid) return { uid: null, value: fallback };

  try {
    const remote = await loadRemoteSettings();
    if (auth.currentUser?.uid !== uid) return { uid: null, value: fallback };
    if (remote && Object.prototype.hasOwnProperty.call(remote, key)) {
      const value = remote[key] as T;
      await AsyncStorage.setItem(cacheKey(uid, key), JSON.stringify(value)).catch(() => {});
      return { uid, value };
    }
  } catch {
    // Use this account's cache while offline; never use another account's cache.
  }

  try {
    const raw = await AsyncStorage.getItem(cacheKey(uid, key));
    if (auth.currentUser?.uid !== uid) return { uid: null, value: fallback };
    if (raw !== null) return { uid, value: JSON.parse(raw) as T };
  } catch {
    await AsyncStorage.removeItem(cacheKey(uid, key)).catch(() => {});
  }
  return { uid, value: fallback };
}

export async function saveAccountState<T>(key: string, value: T, expectedUid?: string | null): Promise<boolean> {
  if (!auth) return false;
  const uid = auth.currentUser?.uid ?? null;
  if (!uid || (expectedUid !== undefined && expectedUid !== uid)) return false;

  // Cache is account-scoped and safe to use offline. The Worker independently
  // verifies the Firebase token and derives the D1 owner from that token.
  await AsyncStorage.setItem(cacheKey(uid, key), JSON.stringify(value)).catch(() => {});
  if (auth.currentUser?.uid !== uid) return false;
  const result = await saveSetting(key, value);
  return result.ok;
}
