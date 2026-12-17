/**
 * Google Sign-In on the web.
 *
 * The native module has no web build, so the browser uses the
 * Firebase popup flow. This file keeps the native import safe on the web.
 */
import type { GoogleSignInResult } from './googleSignIn';

export async function signInWithGoogleNative(): Promise<GoogleSignInResult> {
  return { status: 'failed', message: 'Google sign-in on the web opens in the browser.' };
}

export async function signOutGoogleNative(): Promise<void> {
  // No native Google session in the browser.
}
