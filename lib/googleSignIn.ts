/**
 * Google Sign-In entry point.
 *
 * The phone uses the native module (`googleSignIn.native.ts`); the browser
 * keeps the expo-auth-session flow inside `app/index.tsx` (`googleSignIn.web.ts`
 * never starts a native call). Metro picks the platform file at build time,
 * and this file gives TypeScript the shared shape.
 */
export type GoogleSignInResult =
  | { status: 'success'; idToken: string }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

export async function signInWithGoogleNative(): Promise<GoogleSignInResult> {
  return { status: 'failed', message: 'Google sign-in is not available on this platform.' };
}
