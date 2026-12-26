/**
 * Google/auth callback deep link helpers.
 *
 * The app accepts OAuth results on `esogram://auth/callback` and also rewrites
 * older/misconfigured root returns such as `esogram:///?code=...` to that route.
 */
export const AUTH_CALLBACK_PATH = '/auth/callback';
export const RESET_PASSWORD_PATH = '/reset-password';
export const EMAIL_VERIFIED_PATH = '/email-verified';

export type AuthCallbackParams = Record<string, string>;

const AUTH_PARAM_KEYS = ['code', 'access_token', 'id_token', 'error', 'error_description'];
const ES0GRAM_SCHEMES = new Set([
  'esogram',
  'com.esogram.app',
  'fb1898082017853289',
]);

function decodePart(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function parseKeyValues(raw: string): AuthCallbackParams {
  const params: AuthCallbackParams = {};
  for (const pair of raw.replace(/^[?#]/, '').split('&')) {
    if (!pair) continue;
    const index = pair.indexOf('=');
    const key = decodePart(index >= 0 ? pair.slice(0, index) : pair);
    const value = decodePart(index >= 0 ? pair.slice(index + 1) : '');
    if (key) params[key] = value;
  }
  return params;
}

/** Reads query and hash parameters from a callback URL or path. */
export function parseAuthCallbackParams(url: string | null | undefined): AuthCallbackParams {
  if (!url) return {};
  const raw = String(url);
  const hashIndex = raw.indexOf('#');
  const beforeHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
  const hash = hashIndex >= 0 ? raw.slice(hashIndex + 1) : '';
  const queryIndex = beforeHash.indexOf('?');
  const query = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '';
  return {
    ...parseKeyValues(query),
    ...parseKeyValues(hash),
  };
}

/** True when the parameters contain an OAuth result or provider error. */
export function isAuthCallbackParams(params: AuthCallbackParams | null | undefined): boolean {
  if (!params) return false;
  return AUTH_PARAM_KEYS.some((key) => typeof params[key] === 'string' && params[key].trim().length > 0);
}

/** A user-facing message for provider errors, or empty when there is no error. */
export function callbackErrorMessage(params: AuthCallbackParams | null | undefined): string {
  if (!params) return '';
  const error = String(params.error ?? '').trim();
  const description = String(params.error_description ?? '').trim();
  if (!error && !description) return '';
  const combined = `${error} ${description}`.toLowerCase();
  if (combined.includes('access_denied') || combined.includes('cancel') || combined.includes('closed')) {
    return 'Google sign-in was cancelled.';
  }
  if (description) return description;
  if (error === 'server_error' || error === 'temporarily_unavailable') {
    return 'Google sign-in could not be completed. Please try again.';
  }
  return 'Google sign-in failed. Please try again.';
}

/** Finds mode/oobCode even when Firebase wraps the action link in a redirect URL. */
function findActionParams(raw: string): { mode: string; oobCode: string } {
  const queue: AuthCallbackParams[] = [parseAuthCallbackParams(raw)];
  const seen = new Set<string>();
  let mode = '';
  let oobCode = '';
  while (queue.length && seen.size < 8) {
    const current = queue.shift()!;
    const key = Object.entries(current).sort().map(([k, v]) => `${k}=${v}`).join('&');
    if (seen.has(key)) continue;
    seen.add(key);
    if (!mode && current.mode) mode = current.mode.trim();
    if (!oobCode) oobCode = String(current.oobCode ?? current.code ?? '').trim();
    if (mode && oobCode) break;
    for (const nestedKey of ['link', 'deep_link_id', 'continueUrl']) {
      const nested = current[nestedKey];
      if (nested) queue.push(parseAuthCallbackParams(nested));
    }
  }
  return { mode, oobCode };
}

/**
 * Normalizes native intent URLs before Expo Router routes them.
 *
 * - `esogram://`, `esogram:///` -> `/` (normal session/login flow)
 * - root callback returns with OAuth params -> `/auth/callback?...`
 * - `esogram://auth/callback` and Firebase's `__/auth/handler` -> callback route
 * - Firebase `__/auth/action` -> reset-password or email-verified route
 * - other app URLs keep their path so normal deep links still work
 */
export function rewriteAuthDeepLink(rawPath: string): string {
  const raw = String(rawPath ?? '').trim();
  if (!raw) return '/';

  const hashIndex = raw.indexOf('#');
  const beforeHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
  const hash = hashIndex >= 0 ? raw.slice(hashIndex) : '';
  const queryIndex = beforeHash.indexOf('?');
  const beforeQuery = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  const query = queryIndex >= 0 ? beforeHash.slice(queryIndex) : '';
  const tail = `${query}${hash}`;

  let pathPart = beforeQuery;
  const schemeMatch = pathPart.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    const isHttp = scheme === 'http' || scheme === 'https';
    const isOurScheme = ES0GRAM_SCHEMES.has(scheme) || scheme.startsWith('com.googleusercontent.apps.');
    // Leave Expo Go and unrelated schemes to their own handler.
    if (!isHttp && !isOurScheme) return raw;
    pathPart = pathPart.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    if (isHttp) {
      // App Links include the host; keep only the path.
      pathPart = pathPart.replace(/^[^/]+/, '');
    }
  }

  const clean = pathPart.replace(/^\/+/, '');
  if (!clean) {
    return isAuthCallbackParams(parseAuthCallbackParams(raw))
      ? `${AUTH_CALLBACK_PATH}${tail}`
      : '/';
  }

  const lower = clean.toLowerCase();
  if (lower === 'auth/callback' || lower === '__/auth/handler' || lower === 'auth/handler') {
    return `${AUTH_CALLBACK_PATH}${tail}`;
  }
  if (lower === '__/auth/action' || lower === 'auth/action') {
    const action = findActionParams(raw);
    if (action.mode === 'resetPassword' || (!action.mode && action.oobCode)) {
      return `${RESET_PASSWORD_PATH}${tail}`;
    }
    if (action.mode === 'verifyEmail') {
      return `${EMAIL_VERIFIED_PATH}${tail}`;
    }
    return '/';
  }

  return `/${clean}${tail}`;
}
