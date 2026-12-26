/**
 * Small secrets: the two-factor key and the saved-login flag.
 *
 * Native keeps them in expo-secure-store (Keychain / Keystore). The web build
 * has no Keychain, so it falls back to AsyncStorage, the same store Firebase
 * uses for its own session on the web. Nothing secret is written to logs.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type SecureTokenKey = 'twoFactorSecret' | 'twoFactorDevice' | 'twoFactorDevices' | 'savedLoginToken' | 'authSession';

const WEB_PREFIX = 'instaclone.secure.';

function webKey(key: SecureTokenKey) {
  return `${WEB_PREFIX}${key}`;
}

async function available(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function setSecureToken(key: SecureTokenKey, value: string): Promise<boolean> {
  if (await available()) {
    try {
      await SecureStore.setItemAsync(key, value);
      return true;
    } catch {
      // Fall through to AsyncStorage instead of losing the value.
    }
  }
  try {
    await AsyncStorage.setItem(webKey(key), value);
    return true;
  } catch {
    return false;
  }
}

export async function getSecureToken(key: SecureTokenKey): Promise<string | null> {
  if (await available()) {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value !== null) return value;
    } catch {
      // Fall through.
    }
  }
  try {
    return await AsyncStorage.getItem(webKey(key));
  } catch {
    return null;
  }
}

export async function deleteSecureToken(key: SecureTokenKey): Promise<void> {
  if (await available()) {
    await SecureStore.deleteItemAsync(key).catch(() => {});
  }
  await AsyncStorage.removeItem(webKey(key)).catch(() => {});
}

/** Auth session credentials must stay in Keychain/Android Keystore on native. */
export async function setAuthSessionToken(value: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    try { await AsyncStorage.setItem(webKey('authSession'), value); return true; } catch { return false; }
  }
  if (!(await available())) return false;
  try { await SecureStore.setItemAsync('authSession', value); return true; } catch { return false; }
}

export async function getAuthSessionToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return await AsyncStorage.getItem(webKey('authSession')); } catch { return null; }
  }
  if (!(await available())) return null;
  try { return await SecureStore.getItemAsync('authSession'); } catch { return null; }
}

export async function deleteAuthSessionToken(): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(webKey('authSession')).catch(() => {});
    return;
  }
  if (await available()) await SecureStore.deleteItemAsync('authSession').catch(() => {});
}

/** Clear active session secrets; the optional biometric credential is managed separately. */
export async function clearSecureTokens(): Promise<void> {
  await Promise.all([
    deleteSecureToken('twoFactorSecret'),
    deleteSecureToken('twoFactorDevice'),
    deleteSecureToken('twoFactorDevices'),
    deleteSecureToken('savedLoginToken'),
    deleteAuthSessionToken(),
  ]);
}
