/**
 * Firebase Authentication.
 *
 * Firebase holds accounts, passwords and password-reset emails. Everything else
 * (users, posts, media) stays in the Cloudflare Worker + D1 + R2. The app sends
 * the Firebase ID token to the Worker as `Authorization: Bearer <idToken>`, and
 * the Worker verifies it before it trusts the caller.
 *
 * Config comes from `EXPO_PUBLIC_FIREBASE_*` (see `lib/config.ts`). These values
 * are public: a Firebase web config is shipped inside every client bundle.
 * With them missing, `auth` is null and the screens say sign-in is not set up.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import * as firebaseAuth from 'firebase/auth';
import { getAuth, type Auth, type Persistence } from 'firebase/auth';
import { Platform } from 'react-native';
import { FIREBASE_CONFIG, isFirebaseConfigured } from './config';
import { secureAuthStorage } from './secureAuthStorage';

/**
 * firebase@12 keeps `getReactNativePersistence` for React Native builds but
 * leaves it out of its TypeScript declarations, so read it from the module.
 */
const nativePersistence = (
  firebaseAuth as unknown as {
    getReactNativePersistence?: (storage: unknown) => unknown;
  }
).getReactNativePersistence;
const localPersistence = Platform.OS === 'web' ? undefined : nativePersistence?.(secureAuthStorage) as Persistence | undefined;
const SAVED_LOGIN_KEY = 'esogram.device.saved-login.v1';

/** Firebase's supported React Native storage adapter, also used for a temporary vault session. */
export function nativePersistenceFor(storage: unknown): Persistence {
  if (!nativePersistence) throw new Error('Biometric login is unavailable in this build.');
  return nativePersistence(storage) as Persistence;
}

function createAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);
  if (localPersistence) {
    try {
      return firebaseAuth.initializeAuth(app, {
        persistence: localPersistence,
      });
    } catch {
      // Already initialized (Fast Refresh): getAuth below returns that instance.
    }
  }
  // Web build: localStorage persistence is the default.
  return getAuth(app);
}

/** Firebase auth instance, or null when the `EXPO_PUBLIC_FIREBASE_*` keys are missing. */
export const auth = createAuth();

/** Device-local: false keeps the current login only for this app/browser session. */
export async function savedLoginEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(SAVED_LOGIN_KEY)) !== 'false';
}

/** Avoid claiming that native saved login works when protected storage is unavailable. */
export async function savedLoginStorageAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  if (!localPersistence) return false;
  const key = 'esogram.saved-login.probe';
  try {
    await secureAuthStorage.setItem(key, '1');
    return (await secureAuthStorage.getItem(key)) === '1';
  } catch {
    return false;
  } finally {
    await secureAuthStorage.removeItem(key).catch(() => {});
  }
}

function persistenceFor(enabled: boolean): Persistence {
  if (enabled) return localPersistence ?? firebaseAuth.browserLocalPersistence;
  return Platform.OS === 'web' ? firebaseAuth.browserSessionPersistence : firebaseAuth.inMemoryPersistence;
}

/** Apply the device preference before accepting a new sign-in or restoring Home. */
export const authPersistenceReady: Promise<void> = (async () => {
  if (!auth) return;
  await auth.authStateReady();
  if (!(await savedLoginEnabled())) {
    // A stale native session can survive an interrupted preference change.
    if (Platform.OS !== 'web' && auth.currentUser) await firebaseAuth.signOut(auth);
    await firebaseAuth.setPersistence(auth, persistenceFor(false));
    const { purgeDisabledAccountCredentials } = await import('./accountAuth');
    await purgeDisabledAccountCredentials();
  }
})();
// Callers still receive the error; this prevents an unhandled rejection during startup.
void authPersistenceReady.catch(() => {});

export async function setSavedLoginEnabled(enabled: boolean): Promise<void> {
  if (!auth) throw new Error('Sign-in is not configured.');
  await authPersistenceReady;
  if (enabled && !(await savedLoginStorageAvailable())) throw new Error('Secure login storage is unavailable on this device.');
  const previous = await savedLoginEnabled();
  if (enabled === previous) return;
  const { transitionAccountPersistence } = await import('./accountAuth');
  await transitionAccountPersistence(enabled, async () => {
    if (enabled) {
      await AsyncStorage.setItem(SAVED_LOGIN_KEY, 'true');
      try {
        await firebaseAuth.setPersistence(auth, persistenceFor(true));
      } catch (error) {
        await AsyncStorage.setItem(SAVED_LOGIN_KEY, 'false').catch(() => {});
        await firebaseAuth.setPersistence(auth, persistenceFor(false)).catch(() => {});
        throw error;
      }
      return;
    }
    await firebaseAuth.setPersistence(auth, persistenceFor(false));
    try {
      await AsyncStorage.setItem(SAVED_LOGIN_KEY, 'false');
    } catch (error) {
      try {
        await firebaseAuth.setPersistence(auth, persistenceFor(true));
      } catch {
        throw new Error('Could not restore the previous login setting. Sign in again.');
      }
      throw error;
    }
  });
}

/** New biometric sessions remain in memory until the Worker accepts the login. */
export async function useTemporaryLoginPersistence(): Promise<void> {
  await authPersistenceReady;
  if (!auth || auth.currentUser) throw new Error('Sign out before using biometric login.');
  await firebaseAuth.setPersistence(auth, firebaseAuth.inMemoryPersistence);
}

export async function restoreSavedLoginPersistence(expectedUid?: string): Promise<void> {
  await authPersistenceReady;
  if (!auth) throw new Error('Sign-in is not configured.');
  if (expectedUid && auth.currentUser?.uid !== expectedUid) throw new Error('Account changed. Sign in again.');
  await firebaseAuth.setPersistence(auth, persistenceFor(await savedLoginEnabled()));
  if (expectedUid && auth.currentUser?.uid !== expectedUid) throw new Error('Account changed. Sign in again.');
}

/** Restore the chosen mode after a cancelled or failed biometric login. */
export async function prepareAuthForSignIn(): Promise<void> {
  await authPersistenceReady;
  if (auth && !auth.currentUser) await restoreSavedLoginPersistence();
}
