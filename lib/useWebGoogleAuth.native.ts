import type { useIdTokenAuthRequest } from 'expo-auth-session/providers/google';

/** Native sign-in does not need a browser OAuth request at app launch. */
export function useWebGoogleAuth(): ReturnType<typeof useIdTokenAuthRequest> {
  return [null, null, async () => ({ type: 'dismiss' })];
}
