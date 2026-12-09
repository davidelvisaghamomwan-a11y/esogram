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
import { getAuth, type Auth } from 'firebase/auth';
import { FIREBASE_CONFIG, isFirebaseConfigured } from './config';

/**
 * firebase@12 keeps `getReactNativePersistence` for React Native builds but
 * leaves it out of its TypeScript declarations, so read it from the module.
 */
const nativePersistence = (
  firebaseAuth as unknown as {
    getReactNativePersistence?: (storage: unknown) => unknown;
  }
).getReactNativePersistence;

function createAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);
  if (nativePersistence) {
    try {
      return firebaseAuth.initializeAuth(app, {
        persistence: nativePersistence(AsyncStorage) as never,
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
