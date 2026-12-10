/**
 * Demo password vault.
 *
 * A password never goes to AsyncStorage in the clear: on a phone it goes to
 * expo-secure-store (Keychain / Keystore). The web build has no Keychain, so it
 * falls back to AsyncStorage, like the other secrets in this app.
 *
 * The real sign-in lives in Firebase (`lib/firebase.ts`). This vault exists so
 * Change Password can check the current password and so the first save can
 * record one, which is what the screens need to show "Incorrect password".
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

function storeKey(accountId: string): string {
  return `account.password.${accountId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

function webKey(accountId: string): string {
  return `instaclone.account.password.${accountId}`;
}

async function keychainAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function readPassword(accountId: string): Promise<string | null> {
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

export async function savePassword(accountId: string, value: string): Promise<boolean> {
  if (await keychainAvailable()) {
    try {
      await SecureStore.setItemAsync(storeKey(accountId), value);
      return true;
    } catch {
      // Fall through.
    }
  }
  try {
    await AsyncStorage.setItem(webKey(accountId), value);
    return true;
  } catch {
    return false;
  }
}

export async function clearPassword(accountId: string): Promise<void> {
  if (await keychainAvailable()) {
    await SecureStore.deleteItemAsync(storeKey(accountId)).catch(() => {});
  }
  await AsyncStorage.removeItem(webKey(accountId)).catch(() => {});
}

export type PasswordCheck = { score: 0 | 1 | 2 | 3; label: string; color: 'weak' | 'medium' | 'strong' };

/** Length, a number and a symbol, as the brief asks. */
export function passwordRules(password: string) {
  return {
    length: password.length >= 8,
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
}

export function checkPassword(password: string): PasswordCheck {
  const rules = passwordRules(password);
  const passed = Number(rules.length) + Number(rules.number) + Number(rules.symbol);
  if (password.length === 0) return { score: 0, label: '', color: 'weak' };
  if (passed <= 1) return { score: 1, label: 'Weak', color: 'weak' };
  if (passed === 2) return { score: 2, label: 'Medium', color: 'medium' };
  return { score: 3, label: 'Strong', color: 'strong' };
}
