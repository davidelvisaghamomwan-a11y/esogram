import { useIdTokenAuthRequest } from 'expo-auth-session/providers/google';
import { GOOGLE_WEB_CLIENT_ID } from '@/lib/config';

/** Google OAuth in a browser; native builds use the native sign-in sheet. */
export function useWebGoogleAuth() {
  return useIdTokenAuthRequest({
    webClientId: GOOGLE_WEB_CLIENT_ID || 'not-configured.apps.googleusercontent.com',
    selectAccount: true,
  });
}
