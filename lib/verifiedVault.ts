/**
 * The ID photos of a verification request.
 *
 * These files are personal, so the app keeps them in the device keychain
 * (`expo-secure-store`) and never in AsyncStorage. Only the local file URI is
 * stored; the demo does not upload the image anywhere. The web build has no
 * keychain, so it falls back to AsyncStorage with a clear key — the files are
 * still only on this device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { IdDocuments } from '@/data/mockVerified';

const KEY = 'instaclone.verified.ids.v1';

async function keychainAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function saveIdDocuments(documents: IdDocuments): Promise<void> {
  const value = JSON.stringify(documents);
  try {
    if (await keychainAvailable()) {
      await SecureStore.setItemAsync(KEY, value);
      return;
    }
    await AsyncStorage.setItem(KEY, value);
  } catch {
    // A storage failure must not block the form; the thumbnails stay in state.
  }
}

export async function loadIdDocuments(): Promise<IdDocuments> {
  try {
    const raw = (await keychainAvailable())
      ? await SecureStore.getItemAsync(KEY)
      : await AsyncStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as IdDocuments;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function clearIdDocuments(): Promise<void> {
  try {
    if (await keychainAvailable()) await SecureStore.deleteItemAsync(KEY);
    else await AsyncStorage.removeItem(KEY);
  } catch {
    // Nothing to clean.
  }
}
