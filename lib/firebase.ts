import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  initializeAuth,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  type User,
} from 'firebase/auth';
import { getReactNativePersistence } from 'firebase/auth/react-native';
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

let auth: ReturnType<typeof getAuth> | null = null;

if (isFirebaseConfigured) {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  try {
    auth =
      Platform.OS === 'web'
        ? getAuth(app)
        : initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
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
  const user = auth?.currentUser;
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
