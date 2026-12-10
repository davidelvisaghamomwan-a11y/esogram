/**
 * Attachment URIs for a disabled-account appeal.
 *
 * The front and back of a government ID are personal. Keep their URIs in
 * expo-secure-store on a phone and never in AsyncStorage. The web build has no
 * Keychain, so it uses a clearly named AsyncStorage key, the same fallback as
 * `lib/verifiedVault.ts`.
 *
 * The upload endpoint is not part of this demo. Only local file URIs are kept;
 * a real POST /account/appeal would upload the files before sending the JSON.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type AppealAttachments = {
  idFront?: string;
  idBack?: string;
  proof?: string;
};

const KEY = 'instaclone.disabled.appeal.attachments.v1';

async function keychainAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function saveAppealAttachments(attachments: AppealAttachments): Promise<void> {
  const value = JSON.stringify(attachments);
  try {
    if (await keychainAvailable()) {
      await SecureStore.setItemAsync(KEY, value);
      return;
    }
    await AsyncStorage.setItem(KEY, value);
  } catch {
    // The form keeps the thumbnails in memory when the device refuses to save.
  }
}

export async function loadAppealAttachments(): Promise<AppealAttachments> {
  try {
    const raw = (await keychainAvailable())
      ? await SecureStore.getItemAsync(KEY)
      : await AsyncStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as AppealAttachments;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function clearAppealAttachments(): Promise<void> {
  try {
    if (await keychainAvailable()) await SecureStore.deleteItemAsync(KEY);
    else await AsyncStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
