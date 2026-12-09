/**
 * Live authentication smoke test.
 *
 * Uses a deliberately nonexistent address and signInWithPassword only: it
 * never creates a Firebase account or changes production data. A normal
 * INVALID_LOGIN_CREDENTIALS response proves that the public API key and the
 * Email/Password provider are active. Also checks the deployed Worker health.
 */
const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
const workerUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\\/+$/, '');

if (!apiKey || !projectId || !workerUrl) {
  throw new Error('Missing Firebase API key/project ID or Worker URL');
}

const healthResponse = await fetch(`${workerUrl}/api/health`);
const health = await healthResponse.json().catch(() => ({}));
if (!healthResponse.ok || health?.ok !== true) {
  throw new Error(`Worker health check failed (${healthResponse.status})`);
}
if (!health?.keys?.db || !health?.keys?.files || !health?.keys?.firebase_project) {
  throw new Error('Live Worker is missing DB, FILES, or FIREBASE_PROJECT_ID');
}
console.log('PASS: live Worker health and authentication bindings');

const email = `esogram-auth-smoke-${Date.now()}@example.invalid`;
const response = await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
  {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      password: `SmokeTest-${Date.now()}-NotARealAccount`,
      returnSecureToken: true,
    }),
  }
);
const result = await response.json().catch(() => ({}));
const code = result?.error?.message ?? '';

if (response.ok) {
  throw new Error('Unexpectedly authenticated a synthetic smoke-test identity');
}
if (['INVALID_LOGIN_CREDENTIALS', 'EMAIL_NOT_FOUND', 'INVALID_PASSWORD'].includes(code)) {
  console.log(`PASS: Firebase Email/Password provider is enabled for ${projectId}`);
} else if (code === 'OPERATION_NOT_ALLOWED') {
  throw new Error('Firebase Email/Password sign-in is DISABLED. Enable Email/Password in Firebase Console → Authentication → Sign-in method.');
} else if (code === 'API_KEY_INVALID' || code === 'API_KEY_SERVICE_BLOCKED') {
  throw new Error(`Firebase API key is invalid or blocked: ${code}`);
} else {
  throw new Error(`Firebase auth smoke test could not verify provider status: ${code || response.status}`);
}
