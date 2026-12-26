import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { deleteApp, getApps, initializeApp } from 'firebase/app';
import { initializeAuth, updateCurrentUser, type Auth, type User } from 'firebase/auth';
import { Platform } from 'react-native';
import { FIREBASE_CONFIG } from '@/lib/config';
import { auth, authPersistenceReady, nativePersistenceFor, useTemporaryLoginPersistence } from '@/lib/firebase';

const VAULT_KEY = 'esogram.biometric.credential.v1';
const ENABLED_KEY = 'esogram.device.biometric-login.v1';
const OWNER_KEY = 'esogram.device.biometric-owner.v1';
const APP_NAME = 'esogram-biometric-v1';
const vaultOptions: SecureStore.SecureStoreOptions = {
  requireAuthentication: true,
  authenticationPrompt: 'Authenticate to use your Esogram login',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
let active = false;

type Snapshot = { uid: string; entries: Record<string, string> };

/** A temporary Firebase app uses memory only; its serialized state never reaches AsyncStorage. */
async function withTemporaryAuth<T>(entries: Record<string, string>, work: (instance: Auth, data: Map<string, string>) => Promise<T>): Promise<T> {
  const existing = getApps().find((app) => app.name === APP_NAME);
  if (existing) await deleteApp(existing);
  const app = initializeApp(FIREBASE_CONFIG, APP_NAME);
  const data = new Map(Object.entries(entries));
  const storage = {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => { data.set(key, value); },
    removeItem: async (key: string) => { data.delete(key); },
  };
  try {
    const instance = initializeAuth(app, { persistence: nativePersistenceFor(storage) });
    await instance.authStateReady();
    return await work(instance, data);
  } finally {
    await deleteApp(app);
  }
}

async function capture(user: User): Promise<Snapshot> {
  return withTemporaryAuth({}, async (instance, data) => {
    await updateCurrentUser(instance, user);
    return { uid: user.uid, entries: Object.fromEntries(data) };
  });
}

export async function biometricLoginEnabled(): Promise<boolean> {
  return Platform.OS !== 'web' && (await AsyncStorage.getItem(ENABLED_KEY)) === 'true';
}

/** Store the Firebase session only in OS-protected storage; never store the password. */
export async function enableBiometricLogin(): Promise<void> {
  if (active) throw new Error('Please wait for the current biometric action.');
  if (Platform.OS === 'web') throw new Error('Biometric login is available on a supported phone.');
  active = true;
  try {
    await authPersistenceReady;
    const user = auth?.currentUser;
    if (!user) throw new Error('Sign in before enabling biometric login.');
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync()) || !SecureStore.canUseBiometricAuthentication()) {
      throw new Error('Set up a supported fingerprint or Face ID on this device first.');
    }
    const confirmed = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on biometric login', disableDeviceFallback: true });
    if (!confirmed.success) throw new Error('Biometric verification was not completed.');
    const snapshot = await capture(user);
    if (auth?.currentUser?.uid !== user.uid) throw new Error('Account changed. Try again.');
    try {
      await SecureStore.setItemAsync(VAULT_KEY, JSON.stringify(snapshot), vaultOptions);
    } catch {
      throw new Error('Could not save biometric login securely on this device.');
    }
    if (auth?.currentUser?.uid !== user.uid) {
      await SecureStore.deleteItemAsync(VAULT_KEY, vaultOptions);
      throw new Error('Account changed. Try again.');
    }
    try {
      await AsyncStorage.setItem(OWNER_KEY, user.uid);
      await AsyncStorage.setItem(ENABLED_KEY, 'true');
    } catch (error) {
      await AsyncStorage.removeItem(OWNER_KEY).catch(() => {});
      await SecureStore.deleteItemAsync(VAULT_KEY, vaultOptions).catch(() => {});
      throw error;
    }
  } finally {
    active = false;
  }
}

export async function disableBiometricLogin(): Promise<void> {
  if (active) throw new Error('Please wait for the current biometric action.');
  active = true;
  try {
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(VAULT_KEY, vaultOptions);
    await AsyncStorage.removeItem(ENABLED_KEY);
    await AsyncStorage.removeItem(OWNER_KEY);
  } finally {
    active = false;
  }
}

/** Account removal must not leave a biometric sign-in entry on this device. */
export async function clearBiometricLoginAfterAccountRemoval(uid?: string): Promise<void> {
  const owner = await AsyncStorage.getItem(OWNER_KEY);
  if (uid && owner && owner !== uid) return;
  const results = await Promise.allSettled([
    AsyncStorage.removeItem(ENABLED_KEY),
    AsyncStorage.removeItem(OWNER_KEY),
    Platform.OS === 'web' ? Promise.resolve() : SecureStore.deleteItemAsync(VAULT_KEY, vaultOptions),
  ]);
  if (results.some((result) => result.status === 'rejected')) throw new Error('Could not remove biometric login from this device.');
}

/** Unlock the retained credential, then restore Firebase; the Worker still checks the session and 2FA. */
export async function signInWithBiometrics(): Promise<void> {
  if (active) throw new Error('Please wait for the current biometric action.');
  active = true;
  try {
    if (Platform.OS === 'web' || !(await biometricLoginEnabled())) throw new Error('Biometric login is not enabled on this device.');
    await authPersistenceReady;
    const primaryAuth = auth;
    if (!primaryAuth || primaryAuth.currentUser) throw new Error('Sign out before using biometric login.');
    let raw: string | null;
    try {
      raw = await SecureStore.getItemAsync(VAULT_KEY, vaultOptions);
    } catch {
      throw new Error('Biometric verification failed or was cancelled.');
    }
    if (!raw) throw new Error('The saved biometric login is unavailable. Sign in and set it up again.');
    let snapshot: Snapshot;
    try {
      snapshot = JSON.parse(raw) as Snapshot;
    } catch {
      throw new Error('The saved biometric login is unavailable. Sign in and set it up again.');
    }
    if (!snapshot || typeof snapshot.uid !== 'string' || !snapshot.entries || typeof snapshot.entries !== 'object' ||
        Object.values(snapshot.entries).some((value) => typeof value !== 'string')) {
      throw new Error('The saved biometric login is unavailable. Sign in and set it up again.');
    }
    await withTemporaryAuth(snapshot.entries, async (instance) => {
      const user = instance.currentUser;
      if (!user || user.uid !== snapshot.uid) throw new Error('The saved biometric login is unavailable. Sign in and set it up again.');
      // Refresh before attaching the credential so a revoked Firebase login is not accepted locally.
      await user.getIdToken(true);
      if (primaryAuth.currentUser) throw new Error('Account changed. Try again.');
      await useTemporaryLoginPersistence();
      if (primaryAuth.currentUser) throw new Error('Account changed. Try again.');
      await updateCurrentUser(primaryAuth, user);
    });
  } finally {
    active = false;
  }
}
