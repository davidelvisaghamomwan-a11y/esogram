import * as AuthSession from 'expo-auth-session';
import { FACEBOOK_APP_ID } from './config';

/**
 * Facebook's native OAuth callback. Meta rejects the app's own scheme
 * (`esogram://`) for the native login dialog, so the app registers and handles
 * `fb<App ID>://authorize` instead. On the web the request uses the page URL.
 */
export const FACEBOOK_NATIVE_REDIRECT_URI = `fb${FACEBOOK_APP_ID}://authorize`;

/** Returns the Facebook OAuth request used by the login and sign-up screens. */
export function useFacebookAuthRequest() {
  return AuthSession.useAuthRequest(
    {
      clientId: FACEBOOK_APP_ID || 'not-configured',
      responseType: AuthSession.ResponseType.Token,
      scopes: ['public_profile', 'email'],
      redirectUri: AuthSession.makeRedirectUri({
        scheme: 'esogram',
        native: FACEBOOK_NATIVE_REDIRECT_URI,
      }),
    },
    {
      authorizationEndpoint: 'https://www.facebook.com/v22.0/dialog/oauth',
    }
  );
}

/** Reads the access token from a successful Facebook auth response. */
export function facebookAccessTokenFromResult(result: AuthSession.AuthSessionResult): string | null {
  if (result.type !== 'success') return null;
  const raw = result.authentication?.accessToken ?? result.params?.access_token ?? '';
  const token = raw.trim();
  return token.length > 0 ? token : null;
}

/** Reads a readable message from a failed Facebook auth response. */
export function facebookAuthErrorMessage(result: AuthSession.AuthSessionResult): string | null {
  if (result.type !== 'error') return null;
  const params = result.params as Record<string, string | undefined> | undefined;
  return (
    params?.error_description ??
    params?.error_message ??
    result.error?.message ??
    (params?.error_reason ? `Facebook sign-in failed (${params.error_reason}).` : null) ??
    'Facebook sign-in failed.'
  );
}
