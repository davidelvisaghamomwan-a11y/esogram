/**
 * Google Sign-In on the web.
 *
 * The native module has no web build, so the browser uses the
 * expo-auth-session flow in `app/index.tsx`. This file keeps the import safe.
 */
import type { GoogleSignInResult } from './googleSignIn';

export async function signInWithGoogleNative(): Promise<GoogleSignInResult> {
  return { status: 'failed', message: 'Google sign-in on the web opens in the browser.' };
}

export async function signOutGoogleNative(): Promise<void> {
  // No native Google session in the browser.
}
