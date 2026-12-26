/**
 * Google Sign-In entry point.
 *
 * The phone uses the native module (`googleSignIn.native.ts`); the browser
 * uses Firebase's popup flow. Metro picks the platform file at build time,
 * and this file gives TypeScript the shared native result shape.
 */
export type GoogleSignInResult =
  | { status: 'success'; idToken: string }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

export async function signInWithGoogleNative(): Promise<GoogleSignInResult> {
  return { status: 'failed', message: 'Google sign-in is not available on this platform.' };
}

export async function signOutGoogleNative(): Promise<void> {}
