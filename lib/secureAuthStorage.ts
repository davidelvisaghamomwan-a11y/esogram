import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

// Firebase's user JSON can exceed Keychain's recommended 2 KB item size.
const CHUNK_LENGTH = 500;
const SAVED_LOGIN_KEY = 'esogram.device.saved-login.v1';
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
type Manifest = { version: string; count: number };

async function prefix(key: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, key);
  return `firebase.${digest}`;
}

async function readManifest(base: string): Promise<Manifest | null> {
  const raw = await SecureStore.getItemAsync(`${base}.manifest`, options);
  if (raw === null) return null;
  const value = JSON.parse(raw) as Manifest;
  if (!value || typeof value.version !== 'string' || !/^[a-f0-9-]+$/i.test(value.version) ||
      !Number.isInteger(value.count) || value.count < 0 || value.count > 1000) {
    throw new Error('Saved sign-in data is invalid.');
  }
  return value;
}

async function removeChunks(base: string, manifest: Manifest): Promise<void> {
  for (let i = 0; i < manifest.count; i += 1) {
    await SecureStore.deleteItemAsync(`${base}.${manifest.version}.${i}`, options);
  }
}

/** Firebase's React Native persistence adapter, backed by Keychain/Keystore. */
export const secureAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    // A stale credential from an interrupted switch must not restore a login
    // when this device's saved-login preference is off.
    if (key.startsWith('firebase:authUser:') && (await AsyncStorage.getItem(SAVED_LOGIN_KEY)) === 'false') return null;
    const base = await prefix(key);
    const manifest = await readManifest(base);
    if (!manifest) {
      const legacy = await AsyncStorage.getItem(key);
      if (legacy !== null) await this.setItem(key, legacy);
      return legacy;
    }
    let value = '';
    for (let i = 0; i < manifest.count; i += 1) {
      const chunk = await SecureStore.getItemAsync(`${base}.${manifest.version}.${i}`, options);
      if (chunk === null) throw new Error('Saved sign-in data is incomplete.');
      value += chunk;
    }
    return value;
  },

  async setItem(key: string, value: string): Promise<void> {
    const base = await prefix(key);
    const old = await readManifest(base);
    const characters = Array.from(value);
    const next: Manifest = { version: Crypto.randomUUID(), count: Math.ceil(characters.length / CHUNK_LENGTH) };
    if (next.count > 1000) throw new Error('Saved sign-in data is too large.');
    let committed = false;
    try {
      for (let i = 0; i < next.count; i += 1) {
        await SecureStore.setItemAsync(`${base}.${next.version}.${i}`, characters.slice(i * CHUNK_LENGTH, (i + 1) * CHUNK_LENGTH).join(''), options);
      }
      await SecureStore.setItemAsync(`${base}.manifest`, JSON.stringify(next), options);
      committed = true;
      await AsyncStorage.removeItem(key);
      if (old) await removeChunks(base, old);
    } catch (error) {
      if (!committed) await removeChunks(base, next).catch(() => {});
      throw error;
    }
  },

  async removeItem(key: string): Promise<void> {
    const base = await prefix(key);
    const old = await readManifest(base);
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(`${base}.manifest`, options);
    if (old) await removeChunks(base, old);
  },
};
