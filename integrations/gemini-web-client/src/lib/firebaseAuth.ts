import { API_BASE_URL, FIREBASE_CONFIG, isFirebaseConfigured } from './config';

export type WebAuthSession = {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string | null;
  username: string | null;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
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
  OPERATION_NOT_ALLOWED: 'Email/password sign-in is not enabled for this project.',
};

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
    if (!parsed.idToken || !parsed.refreshToken || !parsed.email || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      email: parsed.email,
      emailVerified: Boolean(parsed.emailVerified),
      displayName: parsed.displayName ?? null,
      username: parsed.username ?? null,
      idToken: parsed.idToken,
      refreshToken: parsed.refreshToken,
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

async function fetchEsogramUsername(idToken: string): Promise<{
  username: string | null;
  displayName: string | null;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/me`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return { username: null, displayName: null };
    const data = (await res.json()) as {
      user?: { username?: string | null; display_name?: string | null; name?: string | null };
    };
    return {
      username: data.user?.username ?? null,
      displayName: data.user?.display_name ?? data.user?.name ?? null,
    };
  } catch {
    return { username: null, displayName: null };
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

export async function refreshWebSession(session: WebAuthSession): Promise<WebAuthSession> {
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
  const info = await lookupAccount(data.id_token);
  const profile = await fetchEsogramUsername(data.id_token);
  const updated: WebAuthSession = {
    uid: data.user_id || session.uid,
    email: session.email,
    emailVerified: info.emailVerified,
    displayName: profile.displayName ?? info.displayName ?? session.displayName,
    username: profile.username ?? session.username,
    idToken: data.id_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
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

  const [info, profile] = await Promise.all([
    lookupAccount(authRes.idToken),
    fetchEsogramUsername(authRes.idToken),
  ]);

  const session: WebAuthSession = {
    uid: authRes.localId,
    email: authRes.email || cleanEmail,
    emailVerified: info.emailVerified,
    displayName: profile.displayName ?? info.displayName ?? authRes.displayName ?? null,
    username: profile.username,
    idToken: authRes.idToken,
    refreshToken: authRes.refreshToken,
    expiresAt: Date.now() + Number(authRes.expiresIn || 3600) * 1000,
  };
  saveStoredSession(session);
  return session;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<WebAuthSession> {
  const cleanEmail = email.trim();
  const cleanName = displayName.trim();
  const authRes = await identityPost<{
    localId: string;
    email: string;
    idToken: string;
    refreshToken: string;
    expiresIn: string;
  }>('accounts:signUp', {
    email: cleanEmail,
    password,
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

  const session: WebAuthSession = {
    uid: authRes.localId,
    email: authRes.email || cleanEmail,
    emailVerified: false,
    displayName: cleanName || null,
    username: null,
    idToken: authRes.idToken,
    refreshToken: authRes.refreshToken,
    expiresAt: Date.now() + Number(authRes.expiresIn || 3600) * 1000,
  };
  saveStoredSession(session);
  return session;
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

export function signOutWebSession(): void {
  saveStoredSession(null);
}
