import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  initializeAuth,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  type User,
} from 'firebase/auth';
import { Platform } from 'react-native';

const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'esogram-fa6c6';
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  projectId,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

// Firebase's React Native persistence adapter uses this same AsyncStorage
// contract. Keeping the small adapter local avoids relying on an export that
// is missing from the installed Firebase 13 public type declarations.
const nativeAsyncStoragePersistence = class {
  static type: 'LOCAL' = 'LOCAL';
  readonly type = 'LOCAL' as const;

  async _isAvailable(): Promise<boolean> {
    const key = 'esogram.firebase.auth.storage-check';
    try {
      await AsyncStorage.setItem(key, '1');
      await AsyncStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  _set(key: string, value: unknown): Promise<void> {
    return AsyncStorage.setItem(key, JSON.stringify(value) as string);
  }

  async _get<T>(key: string): Promise<T | null> {
    const value = await AsyncStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : null;
  }

  _remove(key: string): Promise<void> {
    return AsyncStorage.removeItem(key);
  }

  _addListener(_key: string, _listener: () => void): void {}

  _removeListener(_key: string, _listener: () => void): void {}
};

let auth: ReturnType<typeof getAuth> | null = null;

if (isFirebaseConfigured) {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  try {
    auth =
      Platform.OS === 'web'
        ? getAuth(app)
        : initializeAuth(app, { persistence: nativeAsyncStoragePersistence as never });
  } catch {
    // Fast refresh can initialise Auth before this module is evaluated again.
    auth = getAuth(app);
  }
}

function requireAuth() {
  if (!auth) {
    throw new Error(
      'Firebase is not configured. Set EXPO_PUBLIC_FIREBASE_API_KEY and EXPO_PUBLIC_FIREBASE_APP_ID.'
    );
  }
  return auth;
}

export function getFirebaseUser(): User | null {
  return auth?.currentUser ?? null;
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const instance = auth;
  if (!instance) return null;
  await instance.authStateReady();
  const user = instance.currentUser;
  return user ? user.getIdToken(forceRefresh) : null;
}

export async function signInFirebase(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(requireAuth(), email, password);
  return credential.user;
}

/**
 * Keep the Firebase account if Worker profile creation fails. A retry with the
 * same email/password resumes that Firebase identity instead of deleting it.
 */
export async function createOrResumeFirebaseUser(email: string, password: string): Promise<User> {
  const instance = requireAuth();
  const current = instance.currentUser;
  if (current?.email?.toLowerCase() === email.toLowerCase()) return current;

  try {
    return (await createUserWithEmailAndPassword(instance, email, password)).user;
  } catch (error) {
    if ((error as { code?: string })?.code !== 'auth/email-already-in-use') throw error;
    return (await signInWithEmailAndPassword(instance, email, password)).user;
  }
}

export async function signOutFirebase(): Promise<void> {
  if (auth?.currentUser) await signOut(auth);
}

export async function sendFirebasePasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(requireAuth(), email.trim().toLowerCase());
}

/** True when the current Firebase account has verified its email address. */
export function isFirebaseEmailVerified(): boolean {
  return Boolean(auth?.currentUser?.emailVerified);
}

/** Send the verification email required before linking an existing D1 account. */
export async function sendFirebaseVerificationEmail(): Promise<void> {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sign in first');
  await sendEmailVerification(user);
}

/** Refresh the Firebase user and ID token so email_verified reaches the Worker. */
export async function refreshFirebaseEmailVerified(): Promise<boolean> {
  const user = auth?.currentUser;
  if (!user) return false;
  await user.reload();
  await user.getIdToken(true);
  return Boolean(user.emailVerified);
}
