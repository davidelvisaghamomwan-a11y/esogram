import {
  API_BASE_URL,
  FACEBOOK_APP_ID,
  FIREBASE_CONFIG,
  isFacebookConfigured,
  isFirebaseConfigured,
} from './config';

export type WebAuthSession = {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  idToken: string;
  refreshToken: string;
  sessionToken: string | null;
  expiresAt: number;
};

export type UsernameCheck = {
  available: boolean;
  suggestions: string[];
};

export type RegisterProfileInput = {
  username: string;
  displayName: string;
  birthday: string;
  gender: string;
};

const STORAGE_KEY = 'esogram-web-auth';
const IDENTITY_BASE = 'https://identitytoolkit.googleapis.com/v1';
const SECURE_TOKEN_BASE = 'https://securetoken.googleapis.com/v1';

const FIREBASE_ERROR_MESSAGES: Record<string, string> = {
  INVALID_LOGIN_CREDENTIALS: 'Incorrect email or password.',
  EMAIL_NOT_FOUND: 'No account found with that email.',
  INVALID_PASSWORD: 'Incorrect email or password.',
  USER_DISABLED: 'This account has been disabled.',
  EMAIL_EXISTS: 'An account with this email already exists.',
  INVALID_EMAIL: 'Please enter a valid email address.',
  MISSING_PASSWORD: 'Please enter your password.',
  WEAK_PASSWORD: 'Password must be at least 6 characters.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Please try again later.',
  OPERATION_NOT_ALLOWED: 'This sign-in method is not enabled for this project.',
  FEDERATED_USER_ID_ALREADY_LINKED:
    'This Facebook account is already linked to another Esogram account.',
  INVALID_IDP_RESPONSE:
    'Firebase rejected the Facebook credential. Check the Facebook App ID and App Secret in Firebase Console.',
  INVALID_OAUTH_CLIENT_ID:
    'Firebase rejected the Facebook App ID. Check the Facebook sign-in settings in Firebase Console.',
};

const FB_OAUTH_STATE_KEY = 'esogram-fb-oauth-state';
const FB_OAUTH_URL = 'https://www.facebook.com/v22.0/dialog/oauth';
const FB_AUTH_PARAMS = [
  'access_token',
  'data_access_expiration_time',
  'expires_in',
  'long_lived_token',
  'state',
  'error',
  'error_code',
  'error_description',
  'error_reason',
  'error_message',
];

type AuthListener = (session: WebAuthSession | null) => void;
const listeners = new Set<AuthListener>();

export function subscribeWebAuth(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(session: WebAuthSession | null): void {
  for (const listener of listeners) {
    try {
      listener(session);
    } catch {
      // ignore subscriber errors
    }
  }
}

function friendlyError(raw?: string): string {
  if (!raw) return 'Authentication failed. Please try again.';
  const code = raw.split(' ')[0].replace(/:$/, '').trim();
  return FIREBASE_ERROR_MESSAGES[code] || raw.replace(/_/g, ' ');
}

function getApiKey(): string {
  if (!isFirebaseConfigured || !FIREBASE_CONFIG.apiKey) {
    throw new Error('Firebase web configuration (VITE_FIREBASE_*) is missing.');
  }
  return FIREBASE_CONFIG.apiKey;
}

export function loadStoredSession(): WebAuthSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WebAuthSession>;
    if (!parsed.idToken || !parsed.refreshToken || !parsed.uid || typeof parsed.email !== 'string') return null;
    return {
      uid: parsed.uid,
      email: parsed.email,
      emailVerified: Boolean(parsed.emailVerified),
      displayName: parsed.displayName ?? null,
      username: parsed.username ?? null,
      avatarUrl: parsed.avatarUrl ?? null,
      idToken: parsed.idToken,
      refreshToken: parsed.refreshToken,
      sessionToken: parsed.sessionToken ?? null,
      expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0,
    };
  } catch {
    return null;
  }
}

export function saveStoredSession(session: WebAuthSession | null): void {
  try {
    if (!session) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors inside restricted contexts
  }
  notify(session);
}

async function identityPost<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const key = getApiKey();
  const res = await fetch(`${IDENTITY_BASE}/${endpoint}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
  } & T;
  if (!res.ok) {
    throw new Error(friendlyError(data.error?.message));
  }
  return data;
}

async function ensureServerSession(idToken: string, existing?: string | null): Promise<string | null> {
  if (existing) return existing;
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/sessions`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        device_name: 'Web browser',
        platform: 'laptop',
        client: 'Esogram web',
        system: typeof navigator !== 'undefined' ? navigator.platform || 'Web' : 'Web',
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { session_token?: string };
    return data.session_token ?? null;
  } catch {
    return null;
  }
}

type MePayload = {
  user?: {
    username?: string | null;
    display_name?: string | null;
    name?: string | null;
    avatar_url?: string | null;
  };
};

async function fetchEsogramProfile(
  idToken: string,
  sessionToken?: string | null
): Promise<{
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  notFound: boolean;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/me`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
        ...(sessionToken ? { 'x-esogram-session': sessionToken } : {}),
      },
    });
    if (res.status === 404) {
      return { username: null, displayName: null, avatarUrl: null, notFound: true };
    }
    if (!res.ok) {
      return { username: null, displayName: null, avatarUrl: null, notFound: false };
    }
    const data = (await res.json()) as MePayload;
    return {
      username: data.user?.username ?? null,
      displayName: data.user?.display_name ?? data.user?.name ?? null,
      avatarUrl: data.user?.avatar_url ?? null,
      notFound: false,
    };
  } catch {
    return { username: null, displayName: null, avatarUrl: null, notFound: false };
  }
}

async function lookupAccount(idToken: string): Promise<{ emailVerified: boolean; displayName: string | null }> {
  try {
    const data = await identityPost<{
      users?: Array<{ emailVerified?: boolean; displayName?: string }>;
    }>('accounts:lookup', { idToken });
    const user = data.users?.[0];
    return {
      emailVerified: Boolean(user?.emailVerified),
      displayName: user?.displayName ?? null,
    };
  } catch {
    return { emailVerified: false, displayName: null };
  }
}

let inFlightRefresh: Promise<WebAuthSession> | null = null;

export async function refreshWebSession(session: WebAuthSession): Promise<WebAuthSession> {
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = (async () => {
    const key = getApiKey();
    const res = await fetch(`${SECURE_TOKEN_BASE}/token?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
      }),
    });
    if (!res.ok) {
      saveStoredSession(null);
      throw new Error('Your session expired. Please sign in again.');
    }
    const data = (await res.json()) as {
      id_token: string;
      refresh_token: string;
      expires_in: string;
      user_id: string;
    };
    const sessionToken = await ensureServerSession(data.id_token, session.sessionToken);
    const [info, profile] = await Promise.all([
      lookupAccount(data.id_token),
      fetchEsogramProfile(data.id_token, sessionToken),
    ]);
    const updated: WebAuthSession = {
      uid: data.user_id || session.uid,
      email: session.email,
      emailVerified: info.emailVerified,
      displayName: profile.displayName ?? info.displayName ?? session.displayName,
      username: profile.username ?? (profile.notFound ? null : session.username),
      avatarUrl: profile.avatarUrl ?? session.avatarUrl,
      idToken: data.id_token,
      refreshToken: data.refresh_token,
      sessionToken,
      expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
    };
    saveStoredSession(updated);
    return updated;
  })().finally(() => {
    inFlightRefresh = null;
  });
  return inFlightRefresh;
}

/**
 * Returns Bearer + server session headers for authenticated Worker requests.
 * Silently refreshes the Firebase ID token when close to expiry or when forced.
 */
export async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  let session = loadStoredSession();
  if (!session) return {};
  const needsRefresh = forceRefresh || !session.expiresAt || session.expiresAt - Date.now() < 60_000;
  if (needsRefresh && isFirebaseConfigured) {
    try {
      session = await refreshWebSession(session);
    } catch {
      return {};
    }
  } else if (!session.sessionToken && isFirebaseConfigured) {
    const serverToken = await ensureServerSession(session.idToken, null);
    if (serverToken) {
      session = { ...session, sessionToken: serverToken };
      saveStoredSession(session);
    }
  }
  return {
    Authorization: `Bearer ${session.idToken}`,
    ...(session.sessionToken ? { 'x-esogram-session': session.sessionToken } : {}),
  };
}

export async function checkUsernameAvailability(username: string): Promise<UsernameCheck> {
  const handle = username.trim().replace(/^@/, '').toLowerCase();
  const res = await fetch(
    `${API_BASE_URL}/api/auth/username-available?username=${encodeURIComponent(handle)}`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) {
    throw new Error('Could not check username right now.');
  }
  const data = (await res.json()) as { available?: boolean; suggestions?: string[] };
  return {
    available: Boolean(data.available),
    suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
  };
}

export async function registerEsogramProfile(
  session: WebAuthSession,
  input: RegisterProfileInput
): Promise<WebAuthSession> {
  const handle = input.username.trim().replace(/^@/, '').toLowerCase();
  const cleanName = input.displayName.trim();
  const sessionToken = await ensureServerSession(session.idToken, session.sessionToken);
  const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.idToken}`,
      ...(sessionToken ? { 'x-esogram-session': sessionToken } : {}),
    },
    body: JSON.stringify({
      username: handle,
      display_name: cleanName,
      birthday: input.birthday,
      gender: input.gender,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    user?: {
      username?: string | null;
      display_name?: string | null;
      avatar_url?: string | null;
    };
    error?: { message?: string; code?: string };
  };
  if (!res.ok) {
    if (body.error?.code === 'already_registered') {
      const profile = await fetchEsogramProfile(session.idToken, sessionToken);
      const updated: WebAuthSession = {
        ...session,
        username: profile.username ?? session.username,
        displayName: profile.displayName ?? cleanName,
        avatarUrl: profile.avatarUrl ?? session.avatarUrl,
        sessionToken,
      };
      saveStoredSession(updated);
      return updated;
    }
    throw new Error(body.error?.message || 'Could not create your Esogram profile.');
  }
  const updated: WebAuthSession = {
    ...session,
    username: body.user?.username ?? handle,
    displayName: body.user?.display_name ?? cleanName,
    avatarUrl: body.user?.avatar_url ?? session.avatarUrl,
    sessionToken,
  };
  saveStoredSession(updated);
  return updated;
}

export async function signInWithEmail(email: string, password: string): Promise<WebAuthSession> {
  const cleanEmail = email.trim();
  const authRes = await identityPost<{
    localId: string;
    email: string;
    displayName?: string;
    idToken: string;
    refreshToken: string;
    expiresIn: string;
  }>('accounts:signInWithPassword', {
    email: cleanEmail,
    password,
    returnSecureToken: true,
  });

  const sessionToken = await ensureServerSession(authRes.idToken, null);
  const [info, profile] = await Promise.all([
    lookupAccount(authRes.idToken),
    fetchEsogramProfile(authRes.idToken, sessionToken),
  ]);

  const session: WebAuthSession = {
    uid: authRes.localId,
    email: authRes.email || cleanEmail,
    emailVerified: info.emailVerified,
    displayName: profile.displayName ?? info.displayName ?? authRes.displayName ?? null,
    username: profile.username,
    avatarUrl: profile.avatarUrl,
    idToken: authRes.idToken,
    refreshToken: authRes.refreshToken,
    sessionToken,
    expiresAt: Date.now() + Number(authRes.expiresIn || 3600) * 1000,
  };
  saveStoredSession(session);
  return session;
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
  username?: string;
  birthday?: string;
  gender?: string;
}): Promise<{ session: WebAuthSession; profileError: string | null }> {
  const cleanEmail = params.email.trim();
  const cleanName = params.displayName.trim();
  const authRes = await identityPost<{
    localId: string;
    email: string;
    idToken: string;
    refreshToken: string;
    expiresIn: string;
  }>('accounts:signUp', {
    email: cleanEmail,
    password: params.password,
    returnSecureToken: true,
  });

  if (cleanName) {
    await identityPost('accounts:update', {
      idToken: authRes.idToken,
      displayName: cleanName,
      returnSecureToken: false,
    }).catch(() => {});
  }

  await sendVerificationEmail(authRes.idToken).catch(() => {});
  const sessionToken = await ensureServerSession(authRes.idToken, null);

  let session: WebAuthSession = {
    uid: authRes.localId,
    email: authRes.email || cleanEmail,
    emailVerified: false,
    displayName: cleanName || null,
    username: null,
    avatarUrl: null,
    idToken: authRes.idToken,
    refreshToken: authRes.refreshToken,
    sessionToken,
    expiresAt: Date.now() + Number(authRes.expiresIn || 3600) * 1000,
  };
  saveStoredSession(session);

  let profileError: string | null = null;
  if (params.username && params.birthday) {
    try {
      session = await registerEsogramProfile(session, {
        username: params.username,
        displayName: cleanName,
        birthday: params.birthday,
        gender: params.gender || 'Prefer not to say',
      });
    } catch (err) {
      profileError = err instanceof Error ? err.message : 'Could not finish creating your profile.';
    }
  }

  return { session, profileError };
}

export async function sendVerificationEmail(idToken: string): Promise<void> {
  await identityPost('accounts:sendOobCode', {
    requestType: 'VERIFY_EMAIL',
    idToken,
  });
}

export async function sendPasswordReset(email: string): Promise<void> {
  await identityPost('accounts:sendOobCode', {
    requestType: 'PASSWORD_RESET',
    email: email.trim(),
  });
}

function generateOAuthState(): string {
  const bytes = new Uint8Array(16);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Starts a full-page Facebook OAuth redirect with a one-time CSRF state token. */
export function beginFacebookRedirectSignIn(): void {
  if (!isFacebookConfigured) {
    throw new Error('Facebook sign-in is not configured (missing VITE_FACEBOOK_APP_ID).');
  }
  if (!isFirebaseConfigured) {
    throw new Error('Firebase web configuration (VITE_FIREBASE_*) is missing.');
  }
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  if (inIframe) {
    throw new Error(
      'Facebook sign-in cannot open inside an embedded preview. Open Esogram in a full browser tab, or sign in with email here.'
    );
  }
  const state = generateOAuthState();
  try {
    window.sessionStorage.setItem(FB_OAUTH_STATE_KEY, state);
  } catch {
    throw new Error('Browser storage is blocked. Allow cookies/storage to sign in with Facebook.');
  }
  const redirectUri = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams({
    client_id: FACEBOOK_APP_ID,
    redirect_uri: redirectUri,
    response_type: 'token',
    scope: 'public_profile,email',
    state,
  });
  window.location.assign(`${FB_OAUTH_URL}?${params.toString()}`);
}

type IdpSignInResponse = {
  localId?: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  photoUrl?: string;
  idToken?: string;
  refreshToken?: string;
  expiresIn?: string;
  needConfirmation?: boolean;
};

/** Completes a Facebook OAuth redirect, verifies CSRF state, and exchanges the token with Firebase. */
export async function completeFacebookRedirectSignIn(): Promise<{
  session: WebAuthSession;
  needsProfile: boolean;
} | null> {
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);
  const searchParams = new URLSearchParams(window.location.search);

  let storedState: string | null = null;
  try {
    storedState = window.sessionStorage.getItem(FB_OAUTH_STATE_KEY);
  } catch {
    storedState = null;
  }

  const hasAccessToken = hashParams.has('access_token');
  const hasError =
    hashParams.has('error') ||
    searchParams.has('error') ||
    hashParams.has('error_code') ||
    searchParams.has('error_code');

  if (!hasAccessToken && !(hasError && storedState)) {
    return null;
  }

  // Consume one-time state and scrub OAuth parameters from the URL immediately.
  try {
    window.sessionStorage.removeItem(FB_OAUTH_STATE_KEY);
  } catch {
    // ignore storage cleanup errors
  }

  const returnedState = hashParams.get('state') ?? searchParams.get('state') ?? '';
  const accessToken = (hashParams.get('access_token') ?? '').trim();
  const errorCode = (hashParams.get('error') ?? searchParams.get('error') ?? '').trim();
  const errorReason = (
    hashParams.get('error_reason') ??
    searchParams.get('error_reason') ??
    ''
  ).trim();
  const errorDescription = (
    hashParams.get('error_description') ??
    searchParams.get('error_description') ??
    hashParams.get('error_message') ??
    searchParams.get('error_message') ??
    ''
  ).trim();

  try {
    for (const key of FB_AUTH_PARAMS) {
      hashParams.delete(key);
      searchParams.delete(key);
    }
    const nextSearch = searchParams.toString();
    const nextHash = hashParams.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${nextHash ? `#${nextHash}` : ''}`;
    window.history.replaceState(null, '', cleanUrl);
  } catch {
    // ignore history errors inside restricted frames
  }

  if (errorCode) {
    if (errorCode === 'access_denied' || errorReason === 'user_denied') {
      return null;
    }
    throw new Error(errorDescription || 'Facebook sign-in failed.');
  }

  if (!storedState || !returnedState || !safeEqual(storedState, returnedState)) {
    throw new Error('Facebook sign-in session could not be verified. Please try again.');
  }
  if (!accessToken) {
    throw new Error('Facebook did not return an access token.');
  }

  const requestUri = `${window.location.origin}${window.location.pathname}`;
  const authRes = await identityPost<IdpSignInResponse>('accounts:signInWithIdp', {
    postBody: `access_token=${encodeURIComponent(accessToken)}&providerId=facebook.com`,
    requestUri,
    returnSecureToken: true,
    returnIdpCredential: true,
  });

  if (authRes.needConfirmation) {
    throw new Error(
      'An account already exists with this email using a different sign-in method. Sign in with your email and password instead.'
    );
  }
  if (!authRes.idToken || !authRes.refreshToken || !authRes.localId) {
    throw new Error('Facebook sign-in did not return a valid Firebase session.');
  }

  const sessionToken = await ensureServerSession(authRes.idToken, null);
  let profile = await fetchEsogramProfile(authRes.idToken, sessionToken);

  // Best-effort copy of the Facebook profile photo when the Esogram profile has none yet.
  if (!profile.notFound && profile.username && !profile.avatarUrl && authRes.photoUrl) {
    try {
      const patchRes = await fetch(`${API_BASE_URL}/api/me`, {
        method: 'PATCH',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authRes.idToken}`,
          ...(sessionToken ? { 'x-esogram-session': sessionToken } : {}),
        },
        body: JSON.stringify({ photo_url: authRes.photoUrl }),
      });
      if (patchRes.ok) {
        profile = await fetchEsogramProfile(authRes.idToken, sessionToken);
      }
    } catch {
      // Missing avatar must never block sign-in.
    }
  }

  const session: WebAuthSession = {
    uid: authRes.localId,
    email: authRes.email ?? '',
    emailVerified: Boolean(authRes.emailVerified),
    displayName: profile.displayName ?? authRes.displayName ?? null,
    username: profile.username,
    avatarUrl: profile.avatarUrl ?? authRes.photoUrl ?? null,
    idToken: authRes.idToken,
    refreshToken: authRes.refreshToken,
    sessionToken,
    expiresAt: Date.now() + Number(authRes.expiresIn || 3600) * 1000,
  };
  saveStoredSession(session);
  return { session, needsProfile: !session.username };
}

export async function signOutWebSession(): Promise<void> {
  const session = loadStoredSession();
  if (session?.idToken && session?.sessionToken) {
    await fetch(`${API_BASE_URL}/api/auth/sessions/current`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${session.idToken}`,
        'x-esogram-session': session.sessionToken,
      },
    }).catch(() => {});
  }
  saveStoredSession(null);
}
