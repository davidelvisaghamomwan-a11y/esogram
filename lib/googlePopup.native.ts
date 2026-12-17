import type { Auth, UserCredential } from 'firebase/auth';

/** Native sign-in uses the Google SDK, not the browser popup. */
export async function openGooglePopup(_auth: Auth): Promise<UserCredential> {
  throw new Error('Google web sign-in is unavailable on this device.');
}
