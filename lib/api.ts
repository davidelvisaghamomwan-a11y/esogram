/**
 * Worker API client (Cloudflare D1 rows + R2 media).
 *
 * Screens never call `fetch` directly: they call the functions here, which
 * either hit the Worker (`EXPO_PUBLIC_API_URL`) or return the fixtures in
 * `lib/mocks.ts`. Every endpoint is documented in docs/api-contract.md.
 */
import { abortable } from './abortable';
import { profileGridThumbnail } from '@/lib/profileGrid';
import type { FeedComment, FeedPost, FeedUser, MediaSource, PostRow } from './feed';
import { feedPostFromRow } from './feed';
import { useStaffStore } from '@/store/staffStore';
import type { LiveGift } from '../store/liveUpgradeStore';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInWithCredential,
  signInWithRedirect,
  getRedirectResult,
  sendEmailVerification,
  sendPasswordResetEmail as firebaseSendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import { auth, authPersistenceReady, prepareAuthForSignIn } from './firebase';
import { openGooglePopup } from './googlePopup';
import { signOutGoogleNative } from './googleSignIn';
import { loadSession } from './session';
import { getAuthSessionToken, setAuthSessionToken, deleteAuthSessionToken, getSecureToken, setSecureToken, deleteSecureToken } from './secureTokens';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { setMediaAuthToken } from './media-auth';
import {
  MOCK_COMMENTS,
  MOCK_EXPLORE,
  MOCK_ME,
  MOCK_PROFILE,
  MOCK_SUGGESTED_USERS,
  MOCK_TRENDING_TAGS,
  MOCK_USER_POSTS,
  mockSearch,
} from './mocks';

import { API_BASE_URL as API_BASE, MEDIA_CDN_URL, isApiConfigured } from './config';

export { isApiConfigured };

/**
 * Proof that this account passed the two-factor step on this device. Each
 * Firebase uid keeps its own token, so switching accounts never reuses
 * another account's trusted device. The Worker still checks the token owner.
 */
let twoFactorDeviceTokens: Record<string, string> = {};
let twoFactorTokensHydrated: Promise<void> | null = null;

function twoFactorUid(): string | null {
  return auth?.currentUser?.uid ?? null;
}

function twoFactorTokenForCurrentUser(): string | null {
  const uid = twoFactorUid();
  return uid ? twoFactorDeviceTokens[uid] ?? null : null;
}

async function persistTwoFactorDeviceTokens(): Promise<void> {
  await setSecureToken('twoFactorDevices', JSON.stringify(twoFactorDeviceTokens));
}

/** Reads the per-account trusted device tokens once after a restart. */
async function ensureTwoFactorTokensLoaded(): Promise<void> {
  if (twoFactorTokensHydrated) {
    await twoFactorTokensHydrated;
    return;
  }
  twoFactorTokensHydrated = getSecureToken('twoFactorDevices')
    .then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const stored: Record<string, string> = {};
        for (const [uid, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof value === 'string' && value) stored[uid] = value;
        }
        twoFactorDeviceTokens = { ...stored, ...twoFactorDeviceTokens };
      } catch {
        // A corrupt cache means this device must prove the code again.
      }
    })
    .catch(() => {});
  await twoFactorTokensHydrated;
}

export function setTwoFactorDeviceToken(token: string | null): void {
  const uid = twoFactorUid();
  if (!uid) return;
  if (token) twoFactorDeviceTokens[uid] = token;
  else delete twoFactorDeviceTokens[uid];
  void persistTwoFactorDeviceTokens().catch(() => {});
}

export function getTwoFactorDeviceToken(): string | null {
  return twoFactorTokenForCurrentUser();
}

/** Logout or removing an account forgets its trusted devices on this phone. */
export async function forgetTwoFactorDevice(uid?: string): Promise<void> {
  const target = uid ?? twoFactorUid();
  if (target) delete twoFactorDeviceTokens[target];
  // Old builds kept one account-agnostic token under this key.
  await deleteSecureToken('twoFactorDevice').catch(() => {});
  await persistTwoFactorDeviceTokens().catch(() => {});
}

/** What a username check answers: may I use it, and what else is free. */
export type UsernameCheck = {
  available: boolean;
  /** Free handles offered when this one is taken. Empty when it is free. */
  suggestions: string[];
};

/** Live case-insensitive username availability check (the Worker enforces it again on insert). */
export async function checkUsernameAvailability(username: string): Promise<UsernameCheck> {
  const handle = username.trim().toLowerCase();
  const result = await apiRequest<{ available: boolean; suggestions?: string[] }>(
    `/api/auth/username-available?username=${encodeURIComponent(handle)}`
  );
  return {
    available: Boolean(result.available),
    suggestions: Array.isArray(result.suggestions) ? result.suggestions : [],
  };
}

export class ApiError extends Error {
  status: number;
  /** Worker error code (`email_taken`, `invalid_code`, ...) when the server sent one. */
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let sessionRegistration: { uid: string; result: Promise<string> } | undefined;

function ensureServerLoginSession(firebaseToken: string): Promise<string> {
  const uid = auth?.currentUser?.uid;
  if (!uid) return Promise.reject(new ApiError('Sign in to continue.', 401, 'session_required'));
  if (sessionRegistration?.uid === uid) return sessionRegistration.result;
  // Push, Inbox and Activity can all open an authenticated request on login.
  // Reuse the same server session so logout revokes the one that owns push.
  const result = loadOrCreateServerLoginSession(firebaseToken, uid).finally(() => {
    if (sessionRegistration?.result === result) sessionRegistration = undefined;
  });
  sessionRegistration = { uid, result };
  return result;
}

async function loadOrCreateServerLoginSession(firebaseToken: string, uid: string): Promise<string> {
  const existing = await getAuthSessionToken();
  if (auth?.currentUser?.uid !== uid) throw new ApiError('Account changed.', 409, 'account_changed');
  if (existing && uid && existing.startsWith(`${uid}:`)) return existing.slice(uid.length + 1);
  if (existing) await deleteAuthSessionToken();
  const deviceName = Device.deviceName || Device.modelName || (Platform.OS === 'ios' ? 'iPhone or iPad' : Platform.OS === 'android' ? 'Android device' : 'Web browser');
  const platform = Platform.OS === 'web' ? 'laptop' : 'phone';
  const system = [Device.osName, Device.osVersion].filter(Boolean).join(' ') || Platform.OS;
  const sessionController = new AbortController();
  const sessionTimeout = setTimeout(() => sessionController.abort(), 15000);
  let response: Response;
  let data: { session_token?: string };
  try {
    response = await fetch(`${API_BASE}/api/auth/sessions`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${firebaseToken}` },
      body: JSON.stringify({ device_name: deviceName, platform, client: 'Esogram app', system }),
      signal: sessionController.signal,
    });
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({})) as { error?: { message?: string; code?: string } };
      throw new ApiError(errorData.error?.message || 'Could not register this device login', response.status, errorData.error?.code || 'session_registration_failed');
    }
    data = await response.json() as { session_token?: string };
  } finally {
    clearTimeout(sessionTimeout);
  }
  if (!data.session_token) throw new ApiError('The server did not return a secure device session', 502, 'session_token_missing');
  if (auth?.currentUser?.uid !== uid) throw new ApiError('Account changed.', 409, 'account_changed');
  const saved = await setAuthSessionToken(`${uid}:${data.session_token}`);
  if (!saved) {
    await fetch(`${API_BASE}/api/auth/sessions/current`, { method: 'DELETE', headers: { Authorization: `Bearer ${firebaseToken}`, 'x-esogram-session': data.session_token } }).catch(() => {});
    throw new ApiError('Secure storage is unavailable. This device could not be registered safely.', 503, 'secure_storage_unavailable');
  }
  return data.session_token;
}

export async function apiRequest<T>(path: string, init?: RequestInit, timeoutMs = 20000, forceTokenRefresh = false, requireAuth = false): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const caller = init?.signal;
  caller?.addEventListener('abort', cancel, { once: true });
  if (caller?.aborted) cancel();
  // Firebase token verification may need a cold Google JWKS fetch on the Worker.
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const token = await abortable(loadSession(forceTokenRefresh), controller.signal);
    if (requireAuth && !token) throw new ApiError('Sign in to continue.', 401, 'session_required');
    if (token) await ensureTwoFactorTokensLoaded();
    const deviceToken = token ? twoFactorTokenForCurrentUser() : null;
    setMediaAuthToken(token);
    let serverSession: string | null = null;
    if (token && path !== '/api/auth/sessions') {
      try {
        serverSession = await abortable(ensureServerLoginSession(token), controller.signal);
      } catch (error) {
        if (controller.signal.aborted) throw error;
        const status = error instanceof ApiError ? error.status : 0;
        const publicRead = (!init?.method || init.method === 'GET') && (
          /^\/api\/(users|profile)\//.test(path) ||
          /^\/api\/audio\/[^/]+\/editor-templates(?:\?|$)/.test(path)
        );
        // A device-session hiccup must not hide a public profile, its photos or
        // public audio templates. The Firebase token is still sent, so the
        // Worker keeps account checks and blocked-account filtering.
        if (!publicRead || status === 401 || status === 403 || status === 409) throw error;
      }
    }
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init?.body && !(typeof FormData !== 'undefined' && init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : null),
        ...(token ? { Authorization: `Bearer ${token}` } : null),
        ...(deviceToken ? { 'x-2fa-device': deviceToken } : null),
        ...(serverSession ? { 'x-esogram-session': serverSession } : null),
        ...init?.headers,
      },
    });
    // A Firebase ID token can expire while the app sits in the background.
    // Refresh it once and replay the request silently; a multipart upload body
    // cannot be replayed safely, so it keeps the normal error path.
    if (response.status === 401 && !forceTokenRefresh && path !== '/api/auth/sessions') {
      const isMultipart = typeof FormData !== 'undefined' && init?.body instanceof FormData;
      if (!isMultipart) {
        await response.body?.cancel().catch(() => {});
        return await apiRequest<T>(path, { ...init, signal: controller.signal }, timeoutMs, true, requireAuth);
      }
    }
    if (!response.ok) {
      let message = `${path} failed`;
      let code: string | undefined;
      try {
        const data = (await response.json()) as { error?: { message?: string; code?: string } };
        if (data?.error?.message) message = data.error.message;
        if (data?.error?.code) code = data.error.code;
      } catch {
        // Non-JSON error body: keep the generic message.
      }
      if (code === 'session_revoked' || code === 'session_required') {
        await deleteAuthSessionToken();
        setTwoFactorDeviceToken(null);
        await deleteSecureToken('twoFactorDevice');
        if (auth) await firebaseSignOut(auth).catch(() => {});
      }
      throw new ApiError(message, response.status, code);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
    caller?.removeEventListener('abort', cancel);
  }
}

/** R2 object key -> absolute URL served by the CDN or the Worker. */
export function mediaUrl(key: string | null | undefined): string {
  if (!key) return '';
  if (/^https?:\/\//.test(key)) return key;
  return `${MEDIA_CDN_URL || API_BASE}/media/${key.replace(/^\/+/, '')}`;
}

/**
 * Copies the Google or Facebook picture into the account.
 *
 * Firebase keeps `photoURL` for those providers. The Worker downloads it once
 * and stores it in R2 as the avatar, so the feed header, the comment box, the
 * stories row, the search rows and the profile page all show the same photo.
 * A picture the user uploaded in the app is never replaced.
 *
 * Returns true when the account has an avatar after the call.
 */
export async function syncProviderPhoto(): Promise<boolean> {
  if (!isApiConfigured || !auth?.currentUser) return false;
  const photoUrl = auth.currentUser.photoURL;
  if (!photoUrl) return false;
  try {
    const data = await apiRequest<{ user: UserRow }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({ photo_url: photoUrl }),
    });
    return Boolean(mapProfile(data.user).avatar);
  } catch {
    // A missing picture must never block sign-in; the letter circle stays.
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Auth — Firebase Authentication; the Worker verifies the Firebase ID token  */
/* -------------------------------------------------------------------------- */

type AuthResponse = { user: UserRow };

/** Turns a Firebase error into the status/code the screens already handle. */
function firebaseError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-email':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return new ApiError('Wrong email or password', 401, code);
    case 'auth/user-disabled':
      // A Firebase admin disabled this identity. The login screen opens the
      // account-disabled page instead of saying the password is wrong.
      return new ApiError('This account has been disabled', 403, 'account_disabled');
    case 'auth/email-already-in-use':
      return new ApiError('That email address already has an account', 409, code);
    case 'auth/weak-password':
      return new ApiError('Passwords need at least 8 characters', 400, code);
    case 'auth/too-many-requests':
      return new ApiError('Too many tries. Wait a moment.', 429, code);
    case 'auth/network-request-failed':
      return new ApiError('Could not reach Firebase', 503, code);
    case 'auth/account-exists-with-different-credential':
      return new ApiError(
        'An account already exists with this email using a different sign-in method. Sign in with your email and password or Google instead.',
        409,
        code
      );
    case 'auth/operation-not-allowed':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return new ApiError('Email sign-in is off in the Firebase project', 503, code);
    default:
      return new ApiError(
        (err as Error)?.message || 'Sign-in failed',
        502,
        code || 'auth_failed'
      );
  }
}

/** The Firebase auth instance, or a clear error when sign-in is not set up. */
function authInstance() {
  if (!isApiConfigured) throw new ApiError('No API configured', 503, 'no_api');
  if (!auth) throw new ApiError('Firebase is not configured', 503, 'firebase_not_configured');
  return auth;
}

/** Resolve the Esogram profile after Firebase has authenticated an OAuth user (Google or Facebook). */
async function resolveOAuthProfile(user: User): Promise<{ profile: UserProfile | null; displayName: string }> {
  try {
    const data = await apiRequest<AuthResponse>('/api/me');
    const profile = mapProfile(data.user);
    // Keep the provider's picture on the profile when none has been uploaded yet.
    if (!profile.avatar && user.photoURL) {
      if (await syncProviderPhoto()) {
        const fresh = await apiRequest<AuthResponse>('/api/me').catch(() => null);
        if (fresh) return { profile: mapProfile(fresh.user), displayName: user.displayName ?? '' };
      }
    }
    return { profile, displayName: user.displayName ?? '' };
  } catch (err) {
    if (err instanceof ApiError && err.code === 'profile_missing') {
      return { profile: null, displayName: user.displayName ?? '' };
    }
    throw err;
  }
}

/** Exchanges a native Google ID token for a Firebase session and loads its profile. */
export async function signInWithGoogleIdToken(
  idToken: string
): Promise<{ profile: UserProfile | null; displayName: string }> {
  const instance = authInstance();
  try {
    await prepareAuthForSignIn();
    const credential = GoogleAuthProvider.credential(idToken);
    const result = await signInWithCredential(instance, credential);
    return await resolveOAuthProfile(result.user);
  } catch (err) {
    throw firebaseError(err);
  }
}

/** Exchanges Google ID/access tokens from a callback deep link for a Firebase session. */
export async function signInWithGoogleTokens(
  tokens: { idToken?: string; accessToken?: string }
): Promise<{ profile: UserProfile | null; displayName: string }> {
  const instance = authInstance();
  const idToken = tokens.idToken?.trim() || null;
  const accessToken = tokens.accessToken?.trim() || null;
  if (!idToken && !accessToken) {
    throw new ApiError('Google did not return a sign-in token.', 401, 'google_token_missing');
  }
  try {
    const credential = GoogleAuthProvider.credential(idToken, accessToken);
    const result = await signInWithCredential(instance, credential);
    return await resolveOAuthProfile(result.user);
  } catch (err) {
    throw firebaseError(err);
  }
}

/** Starts a full-page Google redirect, which works reliably in mobile browsers. */
export async function beginGoogleRedirectSignIn(): Promise<void> {
  const instance = authInstance();
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('openid');
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await prepareAuthForSignIn();
    await signInWithRedirect(instance, provider);
  } catch (err) {
    throw firebaseError(err);
  }
}

/** Starts a full-page Facebook redirect on web using Firebase's registered OAuth handler. */
export async function beginFacebookRedirectSignIn(): Promise<void> {
  const instance = authInstance();
  const provider = new FacebookAuthProvider();
  provider.addScope('public_profile');
  provider.addScope('email');
  try {
    await signInWithRedirect(instance, provider);
  } catch (err) {
    const firebaseCode = (err as { code?: string })?.code ?? '';
    if (firebaseCode === 'auth/operation-not-allowed') {
      throw new ApiError(
        'Facebook sign-in is disabled in Firebase Authentication. In Firebase Console, open Authentication → Sign-in method → Facebook, enable it, and save the Facebook App ID and App Secret.',
        503,
        'facebook_provider_disabled'
      );
    }
    throw firebaseError(err);
  }
}

/** Completes a Google or Facebook redirect after the browser returns to Esogram. */
export async function completeGoogleRedirectSignIn(): Promise<{ profile: UserProfile | null; displayName: string } | null> {
  const instance = authInstance();
  try {
    await authPersistenceReady;
    const result = await getRedirectResult(instance);
    if (!result) return null;
    return await resolveOAuthProfile(result.user);
  } catch (err) {
    const firebaseCode = (err as { code?: string })?.code ?? '';
    if (firebaseCode === 'auth/operation-not-allowed') {
      throw new ApiError(
        'This sign-in provider is disabled in Firebase Authentication.',
        503,
        'auth/operation-not-allowed'
      );
    }
    if (firebaseCode === 'auth/invalid-credential' || firebaseCode === 'auth/invalid-oauth-client-id') {
      throw new ApiError(
        'Firebase rejected the sign-in credential. Check the provider App ID and App Secret in Firebase Authentication.',
        401,
        'auth/invalid-credential'
      );
    }
    throw firebaseError(err);
  }
}

export const completeOAuthRedirectSignIn = completeGoogleRedirectSignIn;

/** Browser Google sign-in uses Firebase's registered OAuth callback. */
export async function signInWithGooglePopup(): Promise<{ profile: UserProfile | null; displayName: string }> {
  const instance = authInstance();
  try {
    await prepareAuthForSignIn();
    const result = await openGooglePopup(instance);
    return await resolveOAuthProfile(result.user);
  } catch (err) {
    if ((err as { code?: string })?.code === 'auth/operation-not-allowed') {
      throw new ApiError('Google sign-in is not enabled in Firebase.', 503, 'auth/operation-not-allowed');
    }
    throw firebaseError(err);
  }
}

/** Exchanges a Facebook access token for Firebase Auth and loads the Esogram profile. */
export async function signInWithFacebookAccessToken(
  accessToken: string
): Promise<{ profile: UserProfile | null; displayName: string }> {
  const instance = authInstance();
  const cleanToken = accessToken.trim();
  if (!cleanToken) throw new ApiError('Facebook did not return an access token.', 401, 'facebook_token_missing');
  try {
    await prepareAuthForSignIn();
    const credential = FacebookAuthProvider.credential(cleanToken);
    const result = await signInWithCredential(instance, credential);
    return await resolveOAuthProfile(result.user);
  } catch (err) {
    const firebaseCode = (err as { code?: string })?.code ?? '';
    if (firebaseCode === 'auth/operation-not-allowed') {
      throw new ApiError(
        'Facebook sign-in is disabled in Firebase Authentication. In Firebase Console, open Authentication → Sign-in method → Facebook, enable it, and save the Facebook App ID and App Secret.',
        503,
        'facebook_provider_disabled'
      );
    }
    if (firebaseCode === 'auth/invalid-credential' || firebaseCode === 'auth/invalid-oauth-client-id') {
      throw new ApiError(
        'Firebase rejected the Facebook credential. Check that the Facebook App ID and App Secret saved in Firebase Authentication match the Esogram Facebook app.',
        401,
        'facebook_credential_invalid'
      );
    }
    throw firebaseError(err);
  }
}

/**
 * Sends the 6-digit authenticator code (or a spare code) after a Firebase
 * sign-in. Stores the returned per-account device token, so the next calls
 * are accepted.
 */
export async function verifyLoginTwoFactor(code: string): Promise<void> {
  const data = await apiRequest<{ token: string; used_backup_code: boolean }>(
    '/api/auth/two-factor',
    { method: 'POST', body: JSON.stringify({ code, device_name: 'Esogram app' }) },
    20000,
    true
  );
  if (!data?.token) throw new ApiError('The server did not trust this device', 502, 'no_device_token');
  await ensureTwoFactorTokensLoaded();
  setTwoFactorDeviceToken(data.token);
  await persistTwoFactorDeviceTokens();
}

/** Signs in with email and password, then loads the profile from the Worker. */
export async function signIn(email: string, password: string): Promise<UserProfile> {
  const instance = authInstance();
  let credential: Awaited<ReturnType<typeof signInWithEmailAndPassword>>;
  try {
    await prepareAuthForSignIn();
    credential = await signInWithEmailAndPassword(instance, email.trim(), password);
    const authenticatedEmail = credential.user.email?.trim().toLowerCase() ?? '';
    if (authenticatedEmail !== email.trim().toLowerCase()) {
      await firebaseSignOut(instance).catch(() => {});
      throw new ApiError('The signed-in email does not match the email you entered. Please sign out and choose the correct account.', 403, 'identity_mismatch');
    }
  } catch (err) {
    // Login must never create Firebase identities. Account creation belongs
    // exclusively to signUp; otherwise a typo/legacy address can silently
    // create a second identity and route the user into the wrong profile flow.
    throw firebaseError(err);
  }
  const firebaseUnverified =
    credential.user.providerData.some((provider) => provider.providerId === 'password') &&
    !credential.user.emailVerified;
  try {
    const data = await apiRequest<AuthResponse>('/api/me');
    // The Worker sends the confirmation code through Resend. A Firebase token
    // can stay unverified after that code is confirmed, so trust the Worker.
    if (firebaseUnverified && Number(data.user.email_verified ?? 0) !== 1) {
      throw new ApiError('Verify your email address before signing in.', 403, 'email_not_verified');
    }
    return mapProfile(data.user);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'profile_missing') {
      // No profile row for this Firebase account. Keep the Firebase session:
      // `linkAccount` needs its ID token, and the login screen offers that step.
      throw new ApiError('This account has no profile yet', 404, 'profile_missing');
    }
    if (err instanceof ApiError && err.status === 401) {
      // Firebase accepted the password but the Worker refused the token: that is
      // a server setup problem, so do not tell the user the password is wrong.
      throw new ApiError('The server did not accept the sign-in token', 502, 'token_rejected');
    }
    // Network or server fault: keep the Firebase session so a retry works.
    throw err;
  }
}

/**
 * Completes a profile for an already authenticated Firebase account.
 * Used when sign-in succeeds but this account has no D1 profile yet.
 */
export async function createProfileForSignedInAccount(
  username: string,
  displayName: string,
  birthday: string,
  gender: string
): Promise<UserProfile> {
  const instance = authInstance();
  if (!displayName.trim()) throw new ApiError('Enter your full name', 400, 'missing_full_name');
  if (!instance.currentUser) {
    throw new ApiError('Sign in again first', 401, 'sign_in_required');
  }
  const data = await apiRequest<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username,
      display_name: displayName.trim(),
      birthday,
      gender,
      // A Google sign-up carries its picture, so the first profile has a photo.
      photo_url: instance.currentUser.photoURL ?? null,
    }),
  });
  // Never open a profile when the private account fields did not save.
  if (data.user.birthday !== birthday) {
    throw new ApiError('Could not save your date of birth. Try again.', 500, 'profile_save_failed');
  }
  if (data.user.gender !== gender) {
    throw new ApiError('Could not save your gender. Try again.', 500, 'profile_save_failed');
  }
  return mapProfile(data.user);
}

/** Creates the Firebase account, then registers the profile row in D1. */
export async function signUp(
  username: string,
  password: string,
  displayName: string,
  email: string,
  birthday: string,
  gender: string
): Promise<UserProfile> {
  const instance = authInstance();
  if (!displayName.trim()) throw new ApiError('Enter your full name', 400, 'missing_full_name');
  let credential;
  try {
    await prepareAuthForSignIn();
    credential = await createUserWithEmailAndPassword(instance, email.trim(), password);
  } catch (err) {
    throw firebaseError(err);
  }
  try {
    await updateProfile(credential.user, { displayName: displayName.trim() });
    const data = await apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, display_name: displayName ?? username, birthday, gender }),
    });
    // A saved account must carry the date of birth and gender that were sent.
    if (data.user.birthday !== birthday) {
      throw new ApiError('Could not save your date of birth. Try again.', 500, 'profile_save_failed');
    }
    if (data.user.gender !== gender) {
      throw new ApiError('Could not save your gender. Try again.', 500, 'profile_save_failed');
    }
    // The confirm screen sends the 6-digit code when the user taps the button.
    // Sending here too would hit the resend limit on the first tap.
    return mapProfile(data.user);
  } catch (err) {
    // A retry after a lost response finds the row already there: that is success.
    if (err instanceof ApiError && err.code === 'already_registered') {
      const existing = await apiRequest<AuthResponse>('/api/me');
      return mapProfile(existing.user);
    }
    // Free the email address when the Worker clearly refused (4xx, no row written),
    // except `email_taken`: that row belongs to an old account the user can still
    // link, so the Firebase account must stay for the link step. Network and 5xx
    // faults also keep it, because the row may already exist.
    if (
      err instanceof ApiError &&
      err.status >= 400 &&
      err.status < 500 &&
      err.code !== 'email_taken'
    ) {
      await credential.user.delete().catch(async () => {
        await firebaseSignOut(instance).catch(() => {});
      });
    }
    throw err;
  }
}

/**
 * Links an old D1 account to the signed-in Firebase account. Ownership is shown
 * by the verified email on the Firebase account; the row keeps its id.
 */
export async function linkAccount(username: string): Promise<UserProfile> {
  const instance = authInstance();
  const user = instance.currentUser;
  if (!user) {
    throw new ApiError('Sign in again first', 401, 'sign_in_required');
  }

  // Email verification happens in the browser/email app. Refresh the Firebase
  // user record and force a new ID token so the Worker receives the updated
  // email_verified claim rather than a cached, pre-verification token.
  try {
    await user.reload();
    if (!instance.currentUser?.emailVerified) {
      throw new ApiError('Verify your email address first, then tap “I have verified”.', 403, 'email_not_verified');
    }
    await instance.currentUser.getIdToken(true);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw firebaseError(err);
  }

  const data = await apiRequest<AuthResponse>('/api/auth/link', {
    method: 'POST',
    body: JSON.stringify({ username }),
  }, 20000, true);
  return mapProfile(data.user);
}

/** True when the signed-in Firebase account has a verified email address. */
export function isEmailVerified(): boolean {
  return Boolean(auth?.currentUser?.emailVerified);
}

/** Sends the Firebase "verify your email" message to the signed-in account. */
export async function sendVerificationEmail(): Promise<void> {
  const instance = authInstance();
  const user = instance.currentUser;
  if (!user) throw new ApiError('Sign in again first', 401, 'sign_in_required');
  try {
    const actionCodeSettings = {
      url: 'https://esogram.com/verify-email',
      handleCodeInApp: true,
      android: {
        packageName: 'com.esogram.app',
        installApp: true,
        minimumVersion: '1',
      },
      ...(process.env.EXPO_PUBLIC_IOS_BUNDLE_ID
        ? { iOS: { bundleId: process.env.EXPO_PUBLIC_IOS_BUNDLE_ID } }
        : {}),
    };
    await sendEmailVerification(user, actionCodeSettings);
  } catch (err) {
    throw firebaseError(err);
  }
}

/** Sends a 6-digit confirmation code through the Worker mail service. */
export async function sendEmailConfirmationCode(email: string): Promise<void> {
  const target = email.trim().toLowerCase();
  if (!target) throw new ApiError('Enter your email address.', 400, 'missing_email');
  await apiRequest<{ sent: boolean; target: string }>(
    '/api/verify/email/send',
    { method: 'POST', body: JSON.stringify({ email: target }) },
    20000,
    false,
    true
  );
}

/** Confirms the account email with the 6-digit code from the Worker email. */
export async function confirmEmailCode(email: string, code: string): Promise<void> {
  const target = email.trim().toLowerCase();
  await apiRequest<{ verified: boolean; target: string }>(
    '/api/verify/email/check',
    { method: 'POST', body: JSON.stringify({ email: target, code: code.trim() }) },
    20000,
    false,
    true
  );
}

/** Re-reads the Firebase user, so `emailVerified` reflects the clicked link. */
export async function refreshEmailVerified(): Promise<boolean> {
  const user = auth?.currentUser;
  if (!user) return false;
  await user.reload().catch(() => {});
  return isEmailVerified();
}

/**
 * Sends the Firebase verification link for `nextEmail`.
 *
 * The signed-in address gets the normal "verify your email" message. A new
 * address goes through `verifyBeforeUpdateEmail`: Firebase sends the link to the
 * new address and changes it only after the click. The app never sends a code.
 */
export async function sendEmailVerificationLink(nextEmail: string): Promise<{ sentTo: string }> {
  const instance = authInstance();
  const user = instance.currentUser;
  if (!user) throw new ApiError('Sign in again first', 401, 'sign_in_required');
  const target = nextEmail.trim().toLowerCase();
  try {
    if (user.email?.toLowerCase() === target) {
      await sendEmailVerification(user);
    } else {
      await verifyBeforeUpdateEmail(user, target);
    }
  } catch (err) {
    throw firebaseError(err);
  }
  return { sentTo: target };
}

/** Sends the Firebase reset email. Unknown addresses get the same answer. */
export async function sendPasswordReset(email: string): Promise<void> {
  const instance = authInstance();
  try {
    const actionCodeSettings = {
      // Return to the Esogram reset page instead of the default Firebase page.
      url: 'https://esogram.com/reset-password',
      handleCodeInApp: true,
      android: {
        packageName: 'com.esogram.app',
        installApp: true,
        minimumVersion: '1',
      },
      ...(process.env.EXPO_PUBLIC_IOS_BUNDLE_ID
        ? { iOS: { bundleId: process.env.EXPO_PUBLIC_IOS_BUNDLE_ID } }
        : {}),
    };
    await firebaseSendPasswordResetEmail(instance, email.trim(), actionCodeSettings);
  } catch (err) {
    if ((err as { code?: string })?.code === 'auth/user-not-found') return;
    throw firebaseError(err);
  }
}

/** Revokes the current Worker device session and signs out of Firebase and Google. */
export async function signOut(): Promise<void> {
  if (!auth) return;
  const uid = auth.currentUser?.uid ?? null;
  const firebaseToken = await loadSession().catch(() => null);
  const storedSession = await getAuthSessionToken();
  const serverSession = storedSession?.split(':').slice(1).join(':') || null;
  if (firebaseToken && serverSession) {
    await fetch(`${API_BASE}/api/auth/sessions/current`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${firebaseToken}`, 'x-esogram-session': serverSession },
    }).catch(() => {});
  }
  await deleteAuthSessionToken();
  if (uid) await forgetTwoFactorDevice(uid);
  await firebaseSignOut(auth).catch(() => {});
  await signOutGoogleNative().catch(() => {});
  if (Platform.OS === 'android' || Platform.OS === 'ios') {
    void import('./androidHomeBackground').then(({ clearAndroidHomeRefreshOnSignOut }) => clearAndroidHomeRefreshOnSignOut()).catch(() => {});
  }
  setMediaAuthToken(null);
  // The next account must ask the Worker for its own staff rights.
  useStaffStore.getState().reset();
}

/** The signed-in profile, or null when nobody is signed in. */
export async function fetchSessionUser(): Promise<UserProfile | null> {
  if (!isApiConfigured) return null;
  // Wait for Firebase to finish restoring its AsyncStorage-backed session
  // before checking currentUser. On a cold app launch it is initially null.
  if (!auth) return null;
  await authPersistenceReady;
  if (!auth.currentUser) return null;
  try {
    const data = await apiRequest<{ user: UserRow }>('/api/me');
    const profile = mapProfile(data.user);
    // A Google account signed in on an older build has no stored picture yet.
    if (!profile.avatar && auth.currentUser.photoURL) {
      if (await syncProviderPhoto()) {
        const fresh = await apiRequest<{ user: UserRow }>('/api/me').catch(() => null);
        if (fresh) return mapProfile(fresh.user);
      }
    }
    return profile;
  } catch (err) {
    // Only "nobody usable is signed in" means null: no accepted token (401) or
    // no profile row (404 profile_missing). Network and server faults are real
    // errors, so the caller can tell the user instead of hiding it.
    if (err instanceof ApiError && (err.status === 401 || err.code === 'profile_missing')) {
      return null;
    }
    throw err;
  }
}


/* -------------------------------------------------------------------------- */
/* Account restrictions and appeals                                           */
/* -------------------------------------------------------------------------- */
export type AccountStatus = {
  disabled: boolean;
  status: 'active' | 'temporary' | 'permanent';
  reason?: string;
  created_at?: string;
  expires_at?: string | null;
  enforcement_id?: string;
  appeal?: { id: string; status: 'pending' | 'approved' | 'rejected'; created_at: string; updated_at: string; reviewed_at?: string | null; review_note?: string | null } | null;
};
type AppealImage = { uri: string; name: string; type: string };
export async function fetchAccountStatus(): Promise<AccountStatus> {
  return apiRequest<AccountStatus>('/api/account/status');
}
export async function submitAccountAppeal(input: { reason: string; front: AppealImage; back: AppealImage; evidence?: AppealImage | null }) {
  const form = new FormData();
  form.append('reason', input.reason.trim());
  form.append('id_front', { uri: input.front.uri, name: input.front.name, type: input.front.type } as any);
  form.append('id_back', { uri: input.back.uri, name: input.back.name, type: input.back.type } as any);
  if (input.evidence) form.append('evidence', { uri: input.evidence.uri, name: input.evidence.name, type: input.evidence.type } as any);
  return apiRequest<{ success: boolean; appeal: { id: string; status: string; created_at: string } }>('/api/account/appeals', { method: 'POST', body: form });
}
/** Credentials for private media served by this app's API. */
export async function getAuthenticatedMediaHeaders(): Promise<Record<string, string>> {
  const token = await loadSession();
  const serverSession = token ? await ensureServerLoginSession(token) : null;
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(token && twoFactorTokenForCurrentUser() ? { 'x-2fa-device': twoFactorTokenForCurrentUser() as string } : {}),
    ...(serverSession ? { 'x-esogram-session': serverSession } : {}),
  };
}

export async function fetchAccountAppealAttachment(appealId: string, kind: 'front' | 'back' | 'evidence'): Promise<{ uri: string; contentType: string }> {
  const token = await loadSession();
  const serverSession = token ? await ensureServerLoginSession(token) : null;
  const response = await fetch(`${API_BASE}/api/moderation/account-appeals/${encodeURIComponent(appealId)}/attachments/${kind}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(serverSession ? { 'x-esogram-session': serverSession } : {}) },
  });
  if (!response.ok) throw new ApiError('Could not load appeal attachment', response.status, 'attachment_unavailable');
  const contentType = response.headers.get('content-type') || 'application/octet-stream';
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return { uri: `data:${contentType};base64,${btoa(binary)}`, contentType };
}

/* -------------------------------------------------------------------------- */
/* Models                                                                     */
/* -------------------------------------------------------------------------- */

export type UserProfile = FeedUser & {
  displayName: string;
  bio: string;
  website: string | null;
  location?: string | null;
  isPrivate?: boolean;
  posts: number;
  followers: number;
  following: number;
  isFollowing: boolean;
  isMe: boolean;
  email?: string | null;
  phone?: string | null;
  /** Private ISO date of birth, YYYY-MM-DD. */
  birthday?: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  verifiedEmail?: string | null;
  /** Chosen in Edit profile; null when the account never set one. */
  gender?: string | null;
  pronouns?: string | null;
  /** The handle breaks the username rule, so the app must ask for a new one. */
  usernameNeedsChange?: boolean;
  /** Blue tick. The Worker sets it for the administrator and for moderators. */
  isVerified?: boolean;
};

/** What the profile grid needs: a post id and one image. */
export type UserPostTile = {
  id: string;
  image: MediaSource;
  mediaType?: string;
};

/** Slim profile header returned by GET /api/users/:username. */
export type ProfileMetadata = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  isVerified: boolean;
  isPrivate: boolean;
  isFollowing: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
};

/** Slim grid tile returned by GET /api/users/:username/posts. */
export type ProfileGridItem = {
  id: string;
  thumbUrl: string;
  /** Server classification: image = Grid photo tile, video = Reel tile. */
  type: 'image' | 'video';
  /** True for a post with more than one slide (mixed carousels live in Grid). */
  carousel?: boolean;
  /** Owner-only private posts show a lock icon on the profile grid. */
  audience?: string;
  privacyLabels?: string[];
  /** True when the owner pinned this post to the top of their profile grid. */
  pinned?: boolean;
  /** When the post was pinned, newest first. Null when not pinned. */
  pinnedAt?: string | null;
  /** Server creation time, used to restore chronological order after unpin. */
  createdAt?: string;
  /** Reels only. Grid tiles never show a duration. */
  duration: number | null;
};

export type ProfileGridPage = {
  items: ProfileGridItem[];
  nextCursor: string | null;
};

type ProfileMetadataRow = {
  id?: string;
  username?: string;
  displayName?: string;
  display_name?: string | null;
  avatarUrl?: string | null;
  avatar_url?: string | null;
  avatar_key?: string | null;
  bio?: string | null;
  isVerified?: boolean | number | null;
  is_verified?: boolean | number | null;
  isPrivate?: boolean | number | null;
  is_private?: boolean | number | null;
  isFollowing?: boolean | number | null;
  is_following?: boolean | number | null;
  followersCount?: number | null;
  followers_count?: number | null;
  follower_count?: number | null;
  followingCount?: number | null;
  following_count?: number | null;
  postsCount?: number | null;
  posts_count?: number | null;
  post_count?: number | null;
};

type UserRow = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  website: string | null;
  avatar_key: string | null;
  avatar_url?: string | null;
  post_count: number;
  follower_count: number;
  following_count: number;
  is_following: number;
  is_me: number;
  is_private?: number | boolean | null;
  is_verified?: number | boolean | null;
  email?: string | null;
  phone?: string | null;
  birthday?: string | null;
  email_verified?: number | boolean | null;
  phone_verified?: number | boolean | null;
  verified_email?: string | null;
  location?: string | null;
  gender?: string | null;
  pronouns?: string | null;
  username_needs_change?: number | boolean | null;
};

type PostTileRow = {
  id: string;
  image_key: string;
  /** Present on newer Worker answers; preferred over the stored key. */
  image_url?: string | null;
  media_type?: string | null;
  poster_url?: string | null;
};

type ProfileGridRow = {
  id?: string;
  thumbUrl?: string | null;
  thumb_url?: string | null;
  type?: string | null;
  carousel?: boolean | number | null;
  audience?: string | null;
  privacyLabels?: string[] | null;
  pinned?: boolean | number | null;
  pinnedAt?: string | null;
  pinned_at?: string | null;
  createdAt?: string | null;
  created_at?: string | null;
  duration?: number | null;
  image_key?: string | null;
  image_url?: string | null;
  media_type?: string | null;
  poster_url?: string | null;
};

type CommentRow = {
  id: string;
  post_id?: string;
  user_id: string;
  author_id?: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  body: string;
  text?: string;
  parent_id?: string | null;
  created_at: string;
};

/* -------------------------------------------------------------------------- */
/* Profile                                                                    */
/* -------------------------------------------------------------------------- */

function mapProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    username: row.username,
    avatar: row.avatar_url || mediaUrl(row.avatar_key),
    displayName: row.display_name ?? row.username,
    bio: row.bio ?? '',
    website: row.website,
    isPrivate: Boolean(row.is_private),
    posts: Number(row.post_count ?? 0),
    followers: Number(row.follower_count ?? 0),
    following: Number(row.following_count ?? 0),
    isFollowing: Boolean(row.is_following),
    isMe: Boolean(row.is_me),
    isVerified: Boolean(row.is_verified),
    email: row.email ?? null,
    phone: row.phone ?? null,
    birthday: row.birthday ?? null,
    emailVerified: Boolean(row.email_verified),
    phoneVerified: Boolean(row.phone_verified),
    verifiedEmail: row.verified_email ?? null,
    location: row.location ?? null,
    gender: row.gender ?? null,
    pronouns: row.pronouns ?? null,
    usernameNeedsChange: Boolean(row.username_needs_change),
  };
}

function mapProfileMetadata(row: ProfileMetadataRow): ProfileMetadata {
  return {
    id: String(row.id ?? ''),
    username: String(row.username ?? ''),
    displayName: String(row.displayName ?? row.display_name ?? row.username ?? ''),
    avatarUrl: String(row.avatarUrl ?? row.avatar_url ?? mediaUrl(row.avatar_key) ?? ''),
    bio: String(row.bio ?? ''),
    isVerified: Boolean(row.isVerified ?? row.is_verified ?? false),
    isPrivate: Boolean(row.isPrivate ?? row.is_private ?? false),
    isFollowing: Boolean(row.isFollowing ?? row.is_following ?? false),
    followersCount: Number(row.followersCount ?? row.followers_count ?? row.follower_count ?? 0),
    followingCount: Number(row.followingCount ?? row.following_count ?? 0),
    postsCount: Number(row.postsCount ?? row.posts_count ?? row.post_count ?? 0),
  };
}

function profileUserFromMetadata(metadata: ProfileMetadata, existing?: UserProfile): UserProfile {
  const base: UserProfile = existing ?? {
    id: metadata.id || metadata.username,
    username: metadata.username,
    avatar: '',
    displayName: metadata.username,
    bio: '',
    website: null,
    posts: 0,
    followers: 0,
    following: 0,
    isFollowing: false,
    isMe: false,
  };
  return {
    ...base,
    id: metadata.id || existing?.id || metadata.username,
    username: metadata.username,
    avatar: metadata.avatarUrl || '',
    displayName: metadata.displayName || metadata.username,
    bio: metadata.bio,
    isPrivate: metadata.isPrivate,
    posts: metadata.postsCount,
    followers: metadata.followersCount,
    following: metadata.followingCount,
    isFollowing: metadata.isFollowing,
    isVerified: metadata.isVerified,
  };
}

/** Slim profile header for `lookup` (username or user id). */
export async function fetchProfileMetadata(lookup: string): Promise<ProfileMetadata> {
  if (!isApiConfigured) {
    return mapProfileMetadata({
      id: MOCK_PROFILE.id,
      username: MOCK_PROFILE.username,
      displayName: MOCK_PROFILE.displayName,
      avatarUrl: typeof MOCK_PROFILE.avatar === 'string' ? MOCK_PROFILE.avatar : '',
      bio: MOCK_PROFILE.bio,
      isVerified: MOCK_PROFILE.isVerified,
      isPrivate: false,
      isFollowing: MOCK_PROFILE.isFollowing,
      followersCount: MOCK_PROFILE.followers,
      followingCount: MOCK_PROFILE.following,
      postsCount: MOCK_PROFILE.posts,
    });
  }
  const data = await apiRequest<{ user: ProfileMetadataRow }>(`/api/users/${encodeURIComponent(lookup)}`);
  return mapProfileMetadata(data.user);
}

/** Profile for `username`, or the signed-in user when omitted. */
export async function fetchProfile(username?: string): Promise<UserProfile> {
  if (!isApiConfigured) return MOCK_PROFILE;
  if (!username) {
    const data = await apiRequest<{ user: UserRow }>('/api/me');
    return mapProfile(data.user);
  }
  return profileUserFromMetadata(await fetchProfileMetadata(username));
}

/**
 * One slim page of a profile's grid, newest first (12 tiles by default).
 * The server returns only id, thumbUrl, type and duration; full posts are
 * loaded lazily when a tile is opened. Legacy full-post answers are adapted.
 */
export async function fetchProfileGridPage(
  lookup: string,
  cursor: string | null = null,
  limit = 12,
  tab?: 'posts' | 'reels'
): Promise<ProfileGridPage> {
  if (!isApiConfigured) return { items: [], nextCursor: null };
  const query = `limit=${limit}${tab ? `&tab=${tab}` : ''}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
  const data = await apiRequest<
    { items?: ProfileGridRow[]; posts?: PostRow[]; nextCursor?: string | null; next_cursor?: string | null } | PostRow[]
  >(`/api/users/${encodeURIComponent(lookup)}/posts?${query}`);
  if (Array.isArray(data)) {
    const posts = data.map(feedPostFromRow);
    return {
      items: posts.map((post) => {
        const thumb = profileGridThumbnail(post);
        const thumbUrl = typeof thumb === 'string' ? thumb : (thumb && typeof thumb === 'object' ? thumb.uri ?? '' : '');
        return { id: post.id, thumbUrl, type: post.media.some((slide) => slide.type === 'video') && !post.media.some((slide) => slide.type === 'image') ? 'video' : 'image', carousel: post.media.length > 1, duration: null };
      }),
      nextCursor: null,
    };
  }
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items: ProfileGridItem[] = rawItems.map((item): ProfileGridItem => ({
    id: String(item.id ?? ''),
    thumbUrl: String(item.thumbUrl ?? item.thumb_url ?? item.image_url ?? item.poster_url ?? mediaUrl(item.image_key ?? '') ?? ''),
    type: (item.type ?? item.media_type) === 'video' ? 'video' : 'image',
    carousel: Boolean(item.carousel),
    audience: typeof item.audience === 'string' ? item.audience : undefined,
    privacyLabels: Array.isArray(item.privacyLabels) ? item.privacyLabels.map(String) : undefined,
    pinned: Boolean(item.pinned),
    pinnedAt: typeof (item.pinnedAt ?? item.pinned_at) === 'string' ? String(item.pinnedAt ?? item.pinned_at) : null,
    createdAt: typeof (item.createdAt ?? item.created_at) === 'string' ? String(item.createdAt ?? item.created_at) : undefined,
    duration: item.duration === null || item.duration === undefined ? null : Number(item.duration),
  })).filter((item) => item.id);
  if (!rawItems.length && Array.isArray(data.posts)) {
    const posts = data.posts.map(feedPostFromRow);
    for (const post of posts) {
      const thumb = profileGridThumbnail(post);
      const thumbUrl = typeof thumb === 'string' ? thumb : (thumb && typeof thumb === 'object' ? thumb.uri ?? '' : '');
      items.push({ id: post.id, thumbUrl, type: post.media.some((slide) => slide.type === 'video') && !post.media.some((slide) => slide.type === 'image') ? 'video' : 'image', carousel: post.media.length > 1, duration: null });
    }
  }
  return {
    items,
    nextCursor: data.nextCursor ?? data.next_cursor ?? null,
  };
}

/** Full post details, fetched only when a grid tile is opened or a reel needs the file. */
export async function fetchPostById(id: string): Promise<FeedPost | null> {
  if (!isApiConfigured) return null;
  const data = await apiRequest<{ post: PostRow }>(`/api/posts/${encodeURIComponent(id)}`);
  return data?.post ? feedPostFromRow(data.post) : null;
}

/** Pin or unpin your own public post on your profile. The Worker keeps the 3-pin limit. */
export async function setPostPinned(
  postId: string,
  pinned: boolean
): Promise<{ pinned: boolean; pinnedAt: string | null }> {
  if (!isApiConfigured) return { pinned, pinnedAt: pinned ? new Date().toISOString() : null };
  const data = await apiRequest<{ pinned?: boolean; pinned_at?: string | null; pinnedAt?: string | null }>(
    `/api/posts/${encodeURIComponent(postId)}/pin`,
    { method: 'POST', body: JSON.stringify({ pinned }) }
  );
  return {
    pinned: data?.pinned === undefined ? pinned : Boolean(data.pinned),
    pinnedAt: data?.pinnedAt ?? data?.pinned_at ?? null,
  };
}

/** Grid tiles for a profile. */
export async function fetchUserPosts(username: string): Promise<UserPostTile[]> {
  const page = await fetchProfilePostsPage(username, null, 60);
  return page.tiles;
}

/**
 * Compatibility wrapper over the slim grid endpoint. `posts` stays empty:
 * callers that need full posts fetch them by id only when opened.
 */
export async function fetchProfilePostsPage(
  username: string,
  cursor: string | null,
  limit = 12
): Promise<{ tiles: UserPostTile[]; posts: FeedPost[]; cursor: string | null; total: number | null }> {
  const page = await fetchProfileGridPage(username, cursor, limit);
  return {
    tiles: page.items.map((item) => ({
      id: item.id,
      image: item.thumbUrl,
      mediaType: item.type,
    })),
    posts: [],
    cursor: page.nextCursor,
    total: null,
  };
}

/* -------------------------------------------------------------------------- */
/* Explore + search                                                           */
/* -------------------------------------------------------------------------- */

export type SearchUser = FeedUser & {
  displayName: string;
};

export type SearchResults = {
  users: SearchUser[];
  hashtags: string[];
  posts: UserPostTile[];
};

export type SearchSuggestions = {
  users: SearchUser[];
  hashtags: string[];
};

function toTiles(rows: PostTileRow[] | undefined | null): UserPostTile[] {
  return (rows ?? []).map((row) => ({ id: row.id, image: row.poster_url || row.image_url || mediaUrl(row.image_key), mediaType: row.media_type ?? undefined }));
}

/** Posts for the explore grid: public posts the viewer does not follow. */
export async function fetchExplore(limit = 30): Promise<UserPostTile[]> {
  if (!isApiConfigured) {
    return MOCK_EXPLORE.map(({ id, image }) => ({ id, image }));
  }
  const rows = await apiRequest<PostTileRow[]>(`/api/explore?limit=${limit}`);
  return toTiles(rows);
}

/** People, hashtags and posts matching `query`. */
export async function searchAll(query: string): Promise<SearchResults> {
  const trimmed = query.trim();
  if (!trimmed) return { users: [], hashtags: [], posts: [] };

  if (!isApiConfigured) {
    const local = mockSearch(trimmed);
    return {
      users: local.users,
      hashtags: local.hashtags,
      posts: local.posts.map(({ id, image }) => ({ id, image })),
    };
  }

  const data = await apiRequest<{
    users?: UserRow[];
    hashtags?: string[];
    posts?: PostTileRow[];
  }>(`/api/search?q=${encodeURIComponent(trimmed)}`);

  return {
    users: (data.users ?? []).map(mapProfile),
    hashtags: data.hashtags ?? [],
    posts: toTiles(data.posts),
  };
}

/** Discovery pages use the Worker as the single source of posts and counts. */
export async function fetchDiscoveryExplore(): Promise<PostRow[]> {
  if (!isApiConfigured) return [];
  const data = await apiRequest<{ posts: PostRow[] }>('/api/discover/explore');
  return Array.isArray(data.posts) ? data.posts : [];
}

export async function searchDiscovery(query: string): Promise<{
  users: UserProfile[];
  hashtags: import('@/types/HashtagSearchResult').HashtagSearchResult[];
}> {
  if (!isApiConfigured || !query.trim()) return { users: [], hashtags: [] };
  const data = await apiRequest<{
    users?: UserRow[];
    hashtags?: import('@/types/HashtagSearchResult').HashtagSearchResult[];
  }>(`/api/discover/search?q=${encodeURIComponent(query.trim())}`);
  return {
    users: (data.users ?? []).map(mapProfile),
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
  };
}

export async function fetchDiscoveryHashtag(tag: string, tab: 'top' | 'recent' | 'reels'): Promise<PostRow[]> {
  if (!isApiConfigured) return [];
  const data = await apiRequest<{ posts: PostRow[] }>(
    `/api/discover/hashtags/${encodeURIComponent(tag)}?tab=${tab}`
  );
  return Array.isArray(data.posts) ? data.posts : [];
}

export async function fetchDiscoveryLocation(id: string): Promise<PostRow[]> {
  if (!isApiConfigured) return [];
  const data = await apiRequest<{ posts: PostRow[] }>(`/api/discover/locations/${encodeURIComponent(id)}`);
  return Array.isArray(data.posts) ? data.posts : [];
}

/** Suggestions shown before the viewer types: people to follow, trending tags. */
export async function fetchSearchSuggestions(): Promise<SearchSuggestions> {
  if (!isApiConfigured) {
    return { users: MOCK_SUGGESTED_USERS, hashtags: MOCK_TRENDING_TAGS };
  }
  const data = await apiRequest<{ users?: UserRow[]; hashtags?: string[] }>(
    '/api/search/suggestions'
  );
  return {
    users: (data.users ?? []).map(mapProfile),
    hashtags: data.hashtags ?? [],
  };
}

/** A video that can be linked inside another Esogram post. */
export type LinkableVideo = {
  id: string;
  title: string;
  username: string;
  thumbUrl: string;
  /** Seconds. Zero when the server did not measure it. */
  duration: number;
  views: number;
};

function mediaSourceUri(source: import('./feed').MediaSource | undefined): string {
  if (!source) return '';
  if (typeof source === 'string') return source;
  if (typeof source === 'number') return '';
  return source.uri ?? '';
}

/**
 * Videos for the internal link picker. An empty query lists the user's own
 * reels; a query searches all public Esogram posts and keeps only videos.
 */
export async function fetchLinkableVideos(input: { query?: string; username?: string }): Promise<LinkableVideo[]> {
  if (!isApiConfigured) return [];
  const query = input.query?.trim() ?? '';
  const tiles: { id: string; thumbUrl: string; duration: number | null }[] = [];
  if (query) {
    const results = await searchAll(query);
    for (const tile of results.posts) {
      if (tile.mediaType !== 'video') continue;
      tiles.push({ id: tile.id, thumbUrl: mediaSourceUri(tile.image), duration: null });
    }
  } else if (input.username) {
    const page = await fetchProfileGridPage(input.username, null, 30, 'reels');
    for (const item of page.items) {
      if (item.type === 'video') tiles.push({ id: item.id, thumbUrl: item.thumbUrl, duration: item.duration });
    }
  } else return [];
  const rows = await Promise.all(tiles.slice(0, 15).map(async (tile): Promise<LinkableVideo | null> => {
    try {
      const post = await fetchPostById(tile.id);
      if (!post) return null;
      const video = post.media.find((item) => item.type === 'video');
      if (!video) return null;
      const title = (post.title || post.caption || '')
        .split('\n').map((line) => line.trim()).find(Boolean) || 'Esogram video';
      return {
        id: post.id,
        title: title.slice(0, 80),
        username: post.author.username,
        thumbUrl: tile.thumbUrl || mediaSourceUri(video.thumbnail) || mediaSourceUri(video.url),
        duration: video.duration ?? (tile.duration ? tile.duration / 1000 : 0),
        views: post.views ?? 0,
      };
    } catch {
      return null;
    }
  }));
  return rows.filter((row): row is LinkableVideo => Boolean(row));
}

/* -------------------------------------------------------------------------- */
/* Follow                                                                     */
/* -------------------------------------------------------------------------- */

/** The accounts in the Favourites view of the home feed. */
export async function fetchFavoriteAccounts(): Promise<{ username: string; name: string }[]> {
  if (!isApiConfigured) return [];
  const data = await apiRequest<{ accounts?: { username?: string; name?: string }[] }>(
    '/api/favorites'
  );
  return (data.accounts ?? [])
    .filter((row) => Boolean(row.username))
    .map((row) => ({ username: row.username as string, name: row.name ?? (row.username as string) }));
}

/** Adds or removes one account from Favourites. */
export async function setFavoriteAccount(username: string, favorite: boolean): Promise<void> {
  if (!isApiConfigured) return;
  await apiRequest(`/api/favorites/${encodeURIComponent(username)}`, {
    method: favorite ? 'POST' : 'DELETE',
  });
}

/** Follows or unfollows `userId`. The profile screen updates optimistically. */
export async function setFollowing(userId: string, following: boolean): Promise<void> {
  if (!isApiConfigured) return;
  await apiRequest(`/api/users/${encodeURIComponent(userId)}/follow`, {
    method: 'POST',
    body: JSON.stringify({ following }),
  });
}

/* -------------------------------------------------------------------------- */
/* Profile editing                                                            */
/* -------------------------------------------------------------------------- */

export type ProfileChanges = {
  displayName?: string;
  bio?: string;
  website?: string;
  location?: string;
  /** A new handle. The Worker checks that no other account holds it. */
  username?: string;
  gender?: string;
  pronouns?: string;
};

/** Saves the signed-in user's name, bio, website and optional declared location (PATCH /api/me). */
export async function updateMyProfile(changes: ProfileChanges): Promise<UserProfile> {
  if (!isApiConfigured) {
    return {
      ...MOCK_PROFILE,
      displayName: changes.displayName ?? MOCK_PROFILE.displayName,
      bio: changes.bio ?? MOCK_PROFILE.bio,
      website: changes.website ?? MOCK_PROFILE.website,
    };
  }
  const data = await apiRequest<{ user: UserRow }>('/api/me', {
    method: 'PATCH',
    body: JSON.stringify({
      display_name: changes.displayName,
      bio: changes.bio,
      website: changes.website,
      location: changes.location,
      username: changes.username,
      gender: changes.gender,
      pronouns: changes.pronouns,
    }),
  });
  return mapProfile(data.user);
}

/* -------------------------------------------------------------------------- */
/* Posts                                                                      */
/* -------------------------------------------------------------------------- */

export type NewPostInput = {
  /** Key returned by `uploadMedia` (R2 key, or `local/...` offline). */
  imageKey: string;
  /** URL to render immediately; replaced by the R2 URL once reloaded. */
  mediaUrl: string;
  mediaType: 'image' | 'video';
  /** R2 key of the poster frame; required for a video. */
  posterKey?: string | null;
  /** URL of the poster frame, for the offline feed. */
  posterUrl?: string | null;
  /** 320 px thumbnail key from the Smart Media Engine. */
  thumbKey?: string | null;
  thumbUrl?: string | null;
  /** 1080 px feed preview key. */
  previewKey?: string | null;
  previewUrl?: string | null;
  /** Smaller H.264 video copy key (Data Saver, multiple qualities). */
  lowKey?: string | null;
  lowUrl?: string | null;
  /** Sizes, dimensions, duration and format the device measured. */
  mediaMetadata?: import('./media/optimize').MediaMetadata | null;
  /**
   * The other photos of a multi-photo post, in order. The Worker keeps them in
   * `post_media`, so one upload becomes one album post and not many posts.
   */
  title?: string;
  linkUrl?: string | null;
  /** An Esogram video to link inside this post. */
  linkedPostId?: string | null;
  carousel?: Array<{
    imageKey: string;
    mediaType: 'image' | 'video';
    posterKey?: string | null;
    thumbKey?: string | null;
    previewKey?: string | null;
  }>;
  caption: string;
  tags: string[];
  taggedUsers?: {
    username?: string;
    userId?: string;
    user_id?: string;
    x: number;
    y: number;
    time?: number;
    track?: { t: number; x: number; y: number }[];
  }[];
  locationId?: string;
  /** 0 to 1: how loud the clip's own sound is under the added music. */
  videoVolume?: number;
  /** 0 to 1: how loud the added soundtrack is. */
  musicVolume?: number;
  /** True when the Sound button is off: no added music is heard, but its label stays. */
  musicMuted?: boolean;
  audio?: {
    id: string;
    name: string;
    artist: string;
    artworkUrl?: string | null;
    /** Where the selected clip starts in the song, in seconds. */
    startTime?: number;
    /** Selected clip length in seconds (15 s at most for a photo). */
    duration?: number;
    /** Explicit trim range echoed in the published audio payload. */
    trimStart?: number;
    trimDuration?: number;
  } | null;
  /** Who can see the post. Defaults to everyone. */
  audience?: PostAudience;
  /** False hides comments and blocks new comments. */
  allowComments?: boolean;
  /** True enables duet, stitch, sticker and add-to-Story reuse. */
  allowReuse?: boolean;
  /** Content disclosure for promoted brand content. */
  contentDisclosure?: 'none' | 'own_brand' | 'third_party';
  /** Adds the AI-generated label to the post. */
  aiGenerated?: boolean;
  /** Preview length in seconds for non-subscribers. */
  subscriberPreviewSeconds?: number;
  /** A reel with `hideFromFeed` stays on Reels and off the home feed. */
  hideFromFeed?: boolean;
  /** A reel with `allowDownloads` false hides the Download button for viewers. */
  allowDownloads?: boolean;
  /** Server profile kind: Reel even when the editor mixed photos and video. */
  postKind?: 'post' | 'reel';
  /**
   * Editor settings the post was made with (filter, strokes, cover text, overlays).
   * Stored as JSON on the post and returned with it. See docs/api-contract.md.
   */
  editorData?: Record<string, unknown> | null;
  /** Stable for every retry of the same editor draft. */
  publishKey?: string;
  /** ISO time in the future. The post stays hidden until this time. */
  scheduledAt?: string | null;
};

/** Who may see a post. Legacy values stay accepted for older rows. */
export type PostAudience =
  | 'EVERYONE'
  | 'FRIENDS'
  | 'SUBSCRIBERS'
  | 'ONLY_ME'
  | 'FOLLOWERS_ONLY'
  | 'CLOSE_FRIENDS';

/**
 * Creates a post from an uploaded media key.
 *
 * Returns a local post in mock mode or the stored PostRow from the Worker.
 */
export async function createPost(
  input: NewPostInput
): Promise<{
  post: FeedPost | null;
  /** The stored row, when the Worker returned it. */
  row?: import('./feed').PostRow | null;
  mocked: boolean;
  /** `sensitive` means the post is live, behind a tap-to-view cover. */
  moderation?: { id: string | null; status: 'review' | 'blocked' | 'sensitive'; category: string; score: number };
  /** True when the Worker saved the post for a later publish time. */
  scheduled?: boolean;
  scheduledPost?: { id: string; scheduled_at: string; caption?: string; media_type?: string; post_kind?: string } | null;
}> {
  if (!isApiConfigured) {
    return {
      mocked: true,
      post: {
        id: `local-${Date.now()}`,
        author: MOCK_ME,
        media: [
          {
            id: `local-${Date.now()}-m0`,
            type: input.mediaType === 'video' ? 'video' : 'image',
            url: input.mediaUrl,
            thumbnail: input.posterUrl ?? input.thumbUrl ?? undefined,
          },
        ],
        image: input.mediaUrl,
        caption: input.caption,
        title: input.title,
        linkUrl: input.linkUrl,
        linkedPostId: input.linkedPostId ?? null,
        tags: input.tags,
        createdAt: new Date().toISOString(),
        likes: 0,
        likedByMe: false,
        savedByMe: false,
        comments: [],
        audio: input.audio
          ? {
              ...input.audio,
              videoVolume: input.videoVolume ?? 1,
              musicVolume: input.musicVolume ?? 1,
              musicMuted: input.musicMuted ?? false,
            }
          : undefined,
      },
    };
  }

  const result = await apiRequest<
    (PostRow | { post?: PostRow | null }) & {
      moderation?: { id: string | null; status: 'review' | 'blocked' | 'sensitive'; category: string; score: number };
      scheduled?: boolean;
      scheduled_post?: { id: string; scheduled_at: string; caption?: string; media_type?: string; post_kind?: string } | null;
    }
  >('/api/posts', {
    method: 'POST',
    body: JSON.stringify({
      image_key: input.imageKey,
      poster_key: input.posterKey ?? null,
      thumb_key: input.thumbKey ?? null,
      preview_key: input.previewKey ?? null,
      low_key: input.lowKey ?? null,
      media_metadata: input.mediaMetadata ?? null,
      media_type: input.mediaType,
      caption: input.caption,
      title: input.title,
      link_url: input.linkUrl,
      linked_post_id: input.linkedPostId ?? null,
      tags: input.tags,
      tagged_users: input.taggedUsers ?? [],
      location_id: input.locationId ?? null,
      video_volume: input.videoVolume ?? 1,
      music_volume: input.musicVolume ?? 1,
      music_muted: input.musicMuted ?? false,
      audio: input.audio ?? null,
      audience: input.audience ?? 'EVERYONE',
      allow_comments: input.allowComments ?? true,
      allow_reuse: input.allowReuse ?? false,
      content_disclosure: input.contentDisclosure ?? 'none',
      ai_generated: input.aiGenerated ?? false,
      subscriber_preview_seconds: input.subscriberPreviewSeconds ?? 0,
      hide_from_feed: input.hideFromFeed ?? false,
      allow_downloads: input.allowDownloads ?? true,
      post_kind: input.postKind === 'reel' ? 'reel' : 'post',
      editor_data: input.editorData ?? null,
      publish_key: input.publishKey,
      scheduled_at: input.scheduledAt ?? null,
      // Extra slides of a carousel post, in the order they were picked.
      media: (input.carousel ?? []).map((slide) => ({
        image_key: slide.imageKey,
        media_type: slide.mediaType,
        poster_key: slide.posterKey ?? null,
        thumb_key: slide.thumbKey ?? null,
        preview_key: slide.previewKey ?? null,
      })),
    }),
  }, 90000);
  return {
    post: null,
    /** The row the Worker stored, so the caller can show it at once. */
    row: result.scheduled ? null : ('id' in result ? result : (result.post ?? null)),
    mocked: false,
    moderation: result.moderation,
    scheduled: result.scheduled === true,
    scheduledPost: result.scheduled_post ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Comments                                                                   */
/* -------------------------------------------------------------------------- */

function mapComment(row: CommentRow): FeedComment {
  return {
    id: row.id,
    userId: row.user_id ?? row.author_id ?? row.username,
    username: row.username,
    text: row.body ?? row.text ?? '',
    createdAt: row.created_at,
    isVerified: Boolean(row.is_verified),
    parentId: row.parent_id ?? null,
    ...(row.display_name ? { displayName: row.display_name } : {}),
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
  };
}

export async function fetchComments(postId: string): Promise<FeedComment[]> {
  if (!isApiConfigured) return MOCK_COMMENTS;
  const rows = await apiRequest<CommentRow[]>(
    `/api/posts/${encodeURIComponent(postId)}/comments`
  );
  return (rows ?? []).map(mapComment);
}

/**
 * Permanently deletes a post and its media. The Worker can retain a hidden
 * row for retry if storage cleanup fails; a successful response confirms removal.
 */
export async function deletePost(postId: string, reason?: string, note?: string): Promise<void> {
  if (!isApiConfigured) return;
  const result = await apiRequest<{ deleted: boolean; permanent: boolean; media_deleted: boolean; id: string }>(
    `/api/posts/${encodeURIComponent(postId)}`, { method: 'DELETE', ...(reason ? { body: JSON.stringify({ reason, ...(note ? { note } : {}) }) } : {}) }, 120000
  );
  if (result?.deleted !== true || result.permanent !== true || result.media_deleted !== true || result.id !== postId) {
    throw new ApiError('The server did not confirm permanent deletion.', 502, 'delete_unconfirmed');
  }
}

/** PATCH /api/posts/:id — edit caption, tagged people or location of your own post. */
export async function updatePostCaption(
  postId: string,
  caption: string,
  edits?: {
    locationId?: string | null;
    taggedUsers?: {
      username?: string;
      userId?: string;
      user_id?: string;
      x: number;
      y: number;
      time?: number;
      track?: { t: number; x: number; y: number }[];
    }[]
  }
): Promise<void> {
  if (!isApiConfigured) return;
  const body: Record<string, unknown> = { caption };
  if (edits && Object.prototype.hasOwnProperty.call(edits, 'locationId')) {
    body.location_id = edits.locationId ?? null;
  }
  if (edits?.taggedUsers) body.tagged_users = edits.taggedUsers;
  await apiRequest(`/api/posts/${encodeURIComponent(postId)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

/** Saves privacy choices on your own post. Each choice applies at once. */
export async function updatePostPrivacy(
  postId: string,
  patch: {
    audience?: PostAudience;
    allowComments?: boolean;
    allowReuse?: boolean;
    contentDisclosure?: 'none' | 'own_brand' | 'third_party';
    aiGenerated?: boolean;
    subscriberPreviewSeconds?: number;
  }
): Promise<void> {
  if (!isApiConfigured) return;
  const body: Record<string, unknown> = {};
  if (patch.audience !== undefined) body.audience = patch.audience;
  if (patch.allowComments !== undefined) body.allow_comments = patch.allowComments;
  if (patch.allowReuse !== undefined) body.allow_reuse = patch.allowReuse;
  if (patch.contentDisclosure !== undefined) body.content_disclosure = patch.contentDisclosure;
  if (patch.aiGenerated !== undefined) body.ai_generated = patch.aiGenerated;
  if (patch.subscriberPreviewSeconds !== undefined) body.subscriber_preview_seconds = patch.subscriberPreviewSeconds;
  await apiRequest(`/api/posts/${encodeURIComponent(postId)}/privacy`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

/** Permanently delete every post and its R2 media owned by the authenticated account. */
export async function deleteAllMyPosts(): Promise<number> {
  if (!isApiConfigured) return 0;
  const result = await apiRequest<{ success: boolean; deleted: number }>('/api/me/posts', {
    method: 'DELETE',
  });
  if (!result.success || !Number.isFinite(result.deleted) || result.deleted < 0) {
    throw new ApiError('The server did not confirm post deletion.', 502, 'delete_unconfirmed');
  }
  return result.deleted;
}

export async function createComment(postId: string, text: string): Promise<FeedComment> {
  if (!isApiConfigured) {
    return {
      id: `local-${Date.now()}`,
      userId: 'me',
      username: 'you',
      text,
      createdAt: new Date().toISOString(),
    };
  }
  const row = await apiRequest<CommentRow>(
    `/api/posts/${encodeURIComponent(postId)}/comments`,
    { method: 'POST', body: JSON.stringify({ body: text }) }
  );
  return mapComment(row);
}


/* -------------------------------------------------------------------------- */
/* Live video — Cloudflare Stream Live                                        */
/* -------------------------------------------------------------------------- */

export type LiveSession = {
  id: string;
  title: string;
  stream_uid: string;
  status: 'created' | 'live' | 'reconnecting' | 'ended';
  created_at: string;
  ended_at?: string | null;
  playback_url?: string | null;
  playback_whep?: string | null;
  creator?: { id: string; username: string | null; avatar_url: string | null };
};

export async function fetchLiveSessions(): Promise<LiveSession[]> {
  const result = await apiRequest<{ live: LiveSession[] }>('/api/live');
  return result.live ?? [];
}

export async function createLiveSession(title: string): Promise<{
  live: LiveSession;
  publish_url: string;
}> {
  return apiRequest('/api/live', {
    method: 'POST',
    body: JSON.stringify({ title }),
  });
}

export async function fetchLiveSession(id: string): Promise<{
  live: LiveSession;
  publish_url?: string | null;
}> {
  return apiRequest(`/api/live/${encodeURIComponent(id)}`);
}

export async function endLiveSession(id: string): Promise<void> {
  await apiRequest(`/api/live/${encodeURIComponent(id)}/end`, { method: 'POST', body: '{}' });
}

export type LiveComment = {
  id: string;
  live_id: string;
  user_id: string;
  username: string;
  avatar_url: string | null;
  text: string;
  created_at: string;
};

export async function fetchLiveComments(id: string): Promise<LiveComment[]> {
  const result = await apiRequest<{ comments: LiveComment[] }>(`/api/live/${encodeURIComponent(id)}/comments`);
  return result.comments ?? [];
}

export async function sendLiveComment(id: string, text: string): Promise<LiveComment> {
  const result = await apiRequest<{ comment: LiveComment }>(
    `/api/live/${encodeURIComponent(id)}/comments`,
    { method: 'POST', body: JSON.stringify({ text }) }
  );
  return result.comment;
}

export async function joinLiveSession(id: string): Promise<{ joined: boolean; viewer_count: number }> {
  return apiRequest(`/api/live/${encodeURIComponent(id)}/join`, { method: 'POST', body: '{}' });
}

export async function leaveLiveSession(id: string): Promise<{ left: boolean; viewer_count: number }> {
  return apiRequest(`/api/live/${encodeURIComponent(id)}/leave`, { method: 'POST', body: '{}' });
}


export type LiveGiftLeaderboardEntry = {
  user_id: string;
  username: string;
  avatar_url: string | null;
  gifts_count: number;
  coins_sent: number;
};

export type LiveGuestInvite = {
  id: string;
  live_id: string;
  host_id: string;
  guest_id: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'left';
  username?: string;
  avatar_url?: string | null;
  can_respond?: boolean;
  created_at: string;
};

export type LiveReplay = {
  id: string;
  live_id: string;
  title: string;
  video_url: string;
  thumbnail_url: string | null;
  duration_seconds: number;
  created_at: string;
  expires_at: string | null;
  comments: Array<{ id: string; username: string; avatar_url: string | null; text: string; timestamp: number; created_at: string; is_pinned: boolean }>;
};

export type LiveHistoryEntry = {
  id: string;
  live_id: string;
  title: string;
  duration_seconds: number;
  viewers_count: number;
  peak_viewers: number;
  comments_count: number;
  gifts_count: number;
  gifts_coins: number;
  created_at: string;
  replay_url: string | null;
};

export async function sendLiveHeart(id: string): Promise<{ total_hearts: number }> {
  return apiRequest(`/api/live/${encodeURIComponent(id)}/hearts`, { method: 'POST', body: '{}' });
}

export async function sendLiveGift(id: string, giftId: string): Promise<{ gift: LiveGift; wallet_balance: number }> {
  const result = await apiRequest<{ gift: {
    id: string; live_id: string; sender_id: string; sender_username: string;
    gift_id: string; gift_name: string; gift_emoji: string; coins: number; created_at: string;
  }; wallet_balance: number }>(`/api/live/${encodeURIComponent(id)}/gifts`, {
    method: 'POST',
    body: JSON.stringify({ gift_id: giftId }),
  });
  return {
    wallet_balance: result.wallet_balance,
    gift: {
      id: result.gift.id, liveId: result.gift.live_id, senderId: result.gift.sender_id,
      senderUsername: result.gift.sender_username, giftId: result.gift.gift_id,
      giftName: result.gift.gift_name, giftEmoji: result.gift.gift_emoji,
      coins: result.gift.coins, createdAt: result.gift.created_at,
      isCombo: false, comboCount: 1,
    },
  };
}

export async function fetchLiveGiftLeaderboard(id: string): Promise<LiveGiftLeaderboardEntry[]> {
  const result = await apiRequest<{ leaderboard: LiveGiftLeaderboardEntry[] }>(
    `/api/live/${encodeURIComponent(id)}/gifts/leaderboard`,
  );
  return result.leaderboard ?? [];
}

export async function moderateLiveUser(
  id: string,
  action: 'block' | 'unblock' | 'mute' | 'unmute' | 'make_moderator' | 'remove_moderator' | 'pin_comment' | 'unpin_comment' | 'delete_comment',
  targetUserId?: string,
  commentId?: string,
): Promise<{ success: boolean }> {
  return apiRequest(`/api/live/${encodeURIComponent(id)}/moderation`, {
    method: 'POST',
    body: JSON.stringify({ action, target_user_id: targetUserId, comment_id: commentId }),
  });
}

export async function inviteLiveGuest(id: string, userId: string): Promise<LiveGuestInvite> {
  const result = await apiRequest<{ invite: LiveGuestInvite }>(
    `/api/live/${encodeURIComponent(id)}/invites`,
    { method: 'POST', body: JSON.stringify({ user_id: userId }) },
  );
  return result.invite;
}

export async function respondToLiveGuestInvite(
  id: string,
  inviteId: string,
  response: 'accept' | 'decline' | 'cancel' | 'leave',
): Promise<LiveGuestInvite> {
  const result = await apiRequest<{ invite: LiveGuestInvite }>(
    `/api/live/${encodeURIComponent(id)}/invites/${encodeURIComponent(inviteId)}`,
    { method: 'POST', body: JSON.stringify({ response }) },
  );
  return result.invite;
}

export async function fetchLiveReplay(id: string): Promise<LiveReplay | null> {
  const result = await apiRequest<{ replay: LiveReplay | null }>(
    `/api/live/${encodeURIComponent(id)}/replay`,
  );
  return result.replay;
}

export async function saveLiveReplay(id: string): Promise<LiveReplay> {
  const result = await apiRequest<{ replay: LiveReplay }>(
    `/api/live/${encodeURIComponent(id)}/replay`,
    { method: 'POST', body: '{}' },
  );
  return result.replay;
}

export type CreatorInsights = {
  period: '30d'; since: string;
  metrics: { followers: number; posts: number; likes: number; comments: number; live_sessions: number; live_viewers: number; gifts: number; gift_coins: number };
  recent_lives: Array<{ id: string; title: string; duration_seconds: number; viewers_count: number; peak_viewers: number; comments_count: number; gifts_count: number; gifts_coins: number; created_at: string }>;
};
export type CreatorPayoutStatus = {
  connected: boolean;
  onboarding_required?: boolean;
  country?: string;
  details_submitted?: boolean;
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  requirements_due?: string[];
  onboarding_complete?: boolean;
};

export async function fetchCreatorPayoutStatus(): Promise<CreatorPayoutStatus> {
  return apiRequest<CreatorPayoutStatus>('/api/creator/payouts');
}

export async function startCreatorPayoutOnboarding(country: string): Promise<{ connected: boolean; onboarding_url: string; expires_at: number }> {
  return apiRequest<{ connected: boolean; onboarding_url: string; expires_at: number }>('/api/creator/payouts/onboarding', {
    method: 'POST',
    body: JSON.stringify({ country: country.trim().toUpperCase() }),
  });
}

export async function fetchCreatorInsights(): Promise<CreatorInsights> {
  return apiRequest<CreatorInsights>('/api/creator/insights');
}

export async function fetchLiveHistory(): Promise<LiveHistoryEntry[]> {
  const result = await apiRequest<{ history: LiveHistoryEntry[] }>('/api/live/history');
  return result.history ?? [];
}

export async function deleteLiveHistory(id: string): Promise<void> {
  await apiRequest(`/api/live/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export type PlatformReportInput = {
  content_type: 'user' | 'post' | 'reel' | 'comment' | 'message' | 'live' | 'story' | 'hashtag';
  content_id?: string;
  target_user_id?: string;
  reason: 'spam' | 'harassment' | 'bullying' | 'threats' | 'hate' | 'nudity' | 'violence' | 'scam' | 'impersonation' | 'self_harm' | 'false_info' | 'intellectual_property' | 'other';
  details?: string;
};

export async function submitPlatformReport(input: PlatformReportInput): Promise<{ report: { id: string; status: string; created_at: string } }> {
  return apiRequest('/api/reports', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function reportLive(id: string, reason: 'spam' | 'harassment' | 'nudity' | 'violence' | 'other', details?: string): Promise<void> {
  await submitPlatformReport({ content_type: 'live', content_id: id, reason, details });
}

export async function fetchLiveInvites(id: string): Promise<LiveGuestInvite[]> {
  const result = await apiRequest<{ invites: LiveGuestInvite[] }>(`/api/live/${encodeURIComponent(id)}/invites`);
  return result.invites ?? [];
}

export async function fetchLiveBlockedUsers(id: string): Promise<Array<{ user_id: string; username: string; avatar_url: string | null; created_at: string }>> {
  const result = await apiRequest<{ blocked: Array<{ user_id: string; username: string; avatar_url: string | null; created_at: string }> }>(
    `/api/live/${encodeURIComponent(id)}/moderation/blocked`,
  );
  return result.blocked ?? [];
}

export async function fetchLiveHeartStats(id: string): Promise<{ total_hearts: number; top_senders: Array<{ user_id: string; username: string; hearts: number }> }> {
  return apiRequest(`/api/live/${encodeURIComponent(id)}/hearts`);
}

export type LiveModerationLogEntry = {
  id: string;
  action: string;
  created_at: string;
  moderator_username: string;
  target_username: string | null;
};

export async function fetchLiveModerationLog(id: string): Promise<LiveModerationLogEntry[]> {
  const result = await apiRequest<{ actions: LiveModerationLogEntry[] }>(`/api/live/${encodeURIComponent(id)}/moderation/log`);
  return result.actions ?? [];
}

export type LiveSettings = {
  allow_gifts: boolean;
  allow_hearts: boolean;
  allow_comments: boolean;
  allow_guests: boolean;
  guest_approval_required: boolean;
  save_replay_by_default: boolean;
  show_gift_banner: boolean;
  heart_sound: boolean;
  auto_delete_replay_days: number;
};

export async function fetchLiveSettings(): Promise<LiveSettings> {
  const result = await apiRequest<{ settings: LiveSettings }>('/api/live/settings');
  return result.settings;
}

export async function updateLiveSettings(patch: Partial<LiveSettings>): Promise<LiveSettings> {
  const result = await apiRequest<{ settings: LiveSettings }>('/api/live/settings', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return result.settings;
}

export async function fetchLivePresence(id: string): Promise<{ viewer_count: number }> {
  return apiRequest(`/api/live/${encodeURIComponent(id)}/presence`);
}


export type AdCampaignInput = {
  title: string; description?: string; mediaUrl: string; mediaType: 'IMAGE' | 'VIDEO';
  ctaType: 'LEARN_MORE' | 'SHOP_NOW' | 'INSTALL_APP' | 'SIGN_UP' | 'WATCH_MORE';
  ctaUrl: string; targetAudience?: Record<string, unknown>; budgetCents: number;
  bidCents: number; pricing: 'CPM' | 'CPC'; placement: 'FEED' | 'REELS' | 'STORY' | 'EXPLORE';
};
export async function createAdCampaign(input: AdCampaignInput) {
  return apiRequest<{ ad: { id: string; status: string; title: string; placement: string; budgetCents: number } }>(
    '/api/ads', { method: 'POST', body: JSON.stringify(input) }
  );
}
export async function fetchMyAdCampaigns() {
  return apiRequest<{ ads: Array<Record<string, unknown>> }>('/api/ads');
}
export async function createPostBoost(input: { postId: string; goal: 'PROFILE_VISITS' | 'WEBSITE_CLICKS' | 'MESSAGES'; dailyBudgetCents: number; days: number }) {
  const result=await apiRequest<{ boost: { id: string; adId: string; status: string; dailyBudgetCents: number; totalBudgetCents: number } }>(
    '/api/boosts', { method: 'POST', body: JSON.stringify(input) }
  );
  const payment=await createAdvertiserCheckout(result.boost.adId);
  return {...result,checkout_url:payment.checkout_url};
}
export async function translateText(input: { text: string; targetLanguage: string; sourceLanguage?: string }) {
  return apiRequest<{ translatedText: string; sourceLanguage: string; targetLanguage: string; cached: boolean }>(
    '/api/translate', { method: 'POST', body: JSON.stringify(input) }
  );
}


export type DeliveredAd = { id:string; title:string; description:string|null; media_url:string; media_type:'IMAGE'|'VIDEO'; cta_type:string; cta_url:string; placement:string; sponsored:true; advertiser_label:string; advertiser_username?:string|null; advertiser_avatar_url?:string|null; advertiser_logo_url?:string|null };
export async function fetchDeliveredAds(placement:'FEED'|'REELS'|'STORY'|'EXPLORE'='FEED') {
  return apiRequest<{ads:DeliveredAd[]}>(`/api/ads/delivery?placement=${placement}`, { cache: 'no-store' });
}
export async function recordAdEvent(adId:string,event:'impression'|'click'|'hide'|'report',placement:string) {
  const idempotencyKey=`${adId}:${event}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  return apiRequest(`/api/ads/${encodeURIComponent(adId)}/${event}`,{method:'POST',headers:{'idempotency-key':idempotencyKey},body:JSON.stringify({idempotencyKey,placement})});
}
export async function createAdvertiserCheckout(adId:string) {
  return apiRequest<{checkout_url:string;session_id:string;amount_cents:number;currency:'eur'}>('/api/billing/advertiser-checkout',{method:'POST',body:JSON.stringify({ad_id:adId})});
}

export async function fetchLiveTranslationToken(liveId:string) {
  return apiRequest<{token:string;expiresIn:number;liveId:string;languageModel:string}>(`/api/live/${encodeURIComponent(liveId)}/translation-token`,{method:'POST'});
}
