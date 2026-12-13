/**
 * Native Google Sign-In for Android (and iOS).
 *
 * The Google Sign-In SDK signs in on the device. `webClientId` makes Google put
 * the WEB client in the token's audience, and that is the audience Firebase
 * accepts. A token minted for the Android client is rejected by Firebase.
 *
 * The Android OAuth client must list the app package (`com.esogram.app`) and
 * the release signing SHA-1, which `google-services.json` already holds.
 */
import { GOOGLE_WEB_CLIENT_ID } from './config';
import type { GoogleSignInResult } from './googleSignIn';

type GoogleModule = typeof import('@react-native-google-signin/google-signin');
let configured = false;

/** Some installations, including Expo Go, do not have the native module. */
function loadGoogleSignIn(): GoogleModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin') as GoogleModule;
  } catch {
    return null;
  }
}

/** Opens the Google account sheet and returns an ID token for Firebase. */
export async function signInWithGoogleNative(): Promise<GoogleSignInResult> {
  if (!GOOGLE_WEB_CLIENT_ID) {
    return { status: 'failed', message: 'Google sign-in needs the Web client ID in this build.' };
  }
  const module = loadGoogleSignIn();
  if (!module) {
    return { status: 'failed', message: 'Google sign-in is unavailable in this version of the app.' };
  }
  const { GoogleSignin, isErrorWithCode, statusCodes } = module;
  try {
    if (!configured) {
      GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, offlineAccess: false });
      configured = true;
    }
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (response.type !== 'success') return { status: 'cancelled' };

    const idToken = response.data.idToken ?? (await GoogleSignin.getTokens()).idToken;
    if (!idToken) return { status: 'failed', message: 'Google did not return an ID token.' };
    return { status: 'success', idToken };
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) return { status: 'cancelled' };
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        return { status: 'failed', message: 'Google Play Services is missing or out of date.' };
      }
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : 'Google sign-in failed.',
    };
  }
}

/** Drops the cached Google session, so the next sign-in asks again. */
export async function signOutGoogleNative(): Promise<void> {
  try {
    await loadGoogleSignIn()?.GoogleSignin.signOut();
  } catch {
    // No Google session on this device: nothing to clear.
  }
}
