/**
 * Firebase email/password sign-in for the scripts, over the public REST API.
 * Needs `FIREBASE_API_KEY` (the Firebase web API key) and the Email/Password
 * provider switched on. Creates the account when it does not exist yet.
 */

const API_KEY = process.env.FIREBASE_API_KEY ?? '';

/** Firebase ID token for this address, or an Error that says what went wrong. */
export async function firebaseToken(email, password) {
  if (!API_KEY) throw new Error('Set FIREBASE_API_KEY (Firebase web API key) first');

  const endpoint = (method) =>
    `https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${API_KEY}`;
  const post = (url, body) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, returnSecureToken: true }),
    });

  let response = await post(endpoint('signUp'), { email, password });
  let data = await response.json().catch(() => ({}));
  if (!response.ok && data?.error?.message === 'EMAIL_EXISTS') {
    response = await post(endpoint('signInWithPassword'), { email, password });
    data = await response.json().catch(() => ({}));
  }
  if (!response.ok) {
    throw new Error(`firebase ${response.status} ${data?.error?.message ?? ''}`.trim());
  }
  return data.idToken;
}

/** Asks Firebase to send the "verify your email" message for this ID token. */
export async function sendVerifyEmail(idToken) {
  if (!API_KEY) throw new Error('Set FIREBASE_API_KEY (Firebase web API key) first');
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken }),
    }
  );
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(`firebase ${response.status} ${data?.error?.message ?? ''}`.trim());
  }
}
