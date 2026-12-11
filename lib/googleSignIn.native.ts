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
import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from './config';
import type { GoogleSignInResult } from './googleSignIn';

let configured = false;

function configure() {
  if (configured || !GOOGLE_WEB_CLIENT_ID) return;
  GoogleSignin.configure({
    // The Web client ID is the server client: it sets the token audience and
    // turns on `idToken` in the response.
    webClientId: GOOGLE_WEB_CLIENT_ID,
    // iOS needs its own client: the native sheet refuses to open without it.
    iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
    offlineAccess: false,
  });
  configured = true;
}

/** Opens the Google account sheet and returns an ID token for Firebase. */
export async function signInWithGoogleNative(): Promise<GoogleSignInResult> {
  if (!GOOGLE_WEB_CLIENT_ID) {
    return { status: 'failed', message: 'Google sign-in needs the Web client ID in this build.' };
  }
  configure();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (response.type !== 'success') return { status: 'cancelled' };

    // `data.idToken` needs `webClientId`; `getTokens` is the fallback.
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
      // "NEED_NATIVE_MODULE" lets the login screen try the browser flow, which
      // works in Expo Go and in any build without the Google native module.
      message: /native module|not linked|RNGoogleSignin|MissingModule/i.test(String((error as Error)?.message ?? ''))
        ? 'NEED_NATIVE_BROWSER'
        : error instanceof Error ? error.message : 'Google sign-in failed.',
    };
  }
}

/** Drops the cached Google session, so the next sign-in asks again. */
export async function signOutGoogleNative(): Promise<void> {
  try {
    await GoogleSignin.signOut();
  } catch {
    // No Google session on this device: nothing to clear.
  }
}
