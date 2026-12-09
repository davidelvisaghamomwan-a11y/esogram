/**
 * Links an old D1 account to a Firebase account, so it can sign in again.
 * Use it once per old account after the move to Firebase Authentication.
 *
 *   FIREBASE_API_KEY=... node scripts/link-account.mjs \
 *     <api-base-url> <email> <password> <old-username>
 *
 * Example:
 *   FIREBASE_API_KEY=xxx node scripts/link-account.mjs \
 *     https://esogram-api.davidelvisaghamomwan.workers.dev \
 *     demo@esogram.test demo12345 demo
 *
 * There is no old password any more. The old row is linked by its email address,
 * and the Firebase account must have that address verified. The Firebase account
 * is created if it does not exist yet. The row keeps its id, so its posts,
 * follows, likes and messages stay attached.
 */
import { firebaseToken, sendVerifyEmail } from './firebase-auth.mjs';

const [baseArg, email, password, username] = process.argv.slice(2);
const BASE = (baseArg ?? process.env.API_BASE ?? '').replace(/\/+$/, '');

if (!BASE || !email || !password || !username) {
  console.error(
    'usage: node scripts/link-account.mjs <api-base-url> <email> <password> <old-username>'
  );
  process.exit(1);
}

async function main() {
  const token = await firebaseToken(email, password);
  const response = await fetch(`${BASE}/api/auth/link`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ username }),
  });
  const data = await response.json().catch(() => ({}));
  const code = data?.error?.code;

  if (!response.ok) {
    if (code === 'email_not_verified') {
      // Ask Firebase for the verification message, so the next run can link.
      await sendVerifyEmail(token);
      console.error(
        `Email not verified yet. Firebase sent a verification link to ${email}: open it, then run this command again.`
      );
      process.exit(1);
    }
    throw new Error(`${response.status} ${data?.error?.message ?? ''}`.trim());
  }

  console.log(`linked @${data.user.username} (id ${data.user.id}) to ${email}`);
  console.log('Now sign in in the app with that email address and password.');
}

main().catch((err) => {
  console.error('LINK_FAILED', err.message);
  process.exit(1);
});
