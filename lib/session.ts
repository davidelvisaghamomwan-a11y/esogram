/**
 * Session token access.
 *
 * Authentication lives in Firebase (`lib/firebase.ts`). Firebase keeps the
 * signed-in user in device-protected storage on native devices and mints a short-lived ID token; the Worker
 * gets that token and verifies it. No token is stored in this module.
 */
import { auth, authPersistenceReady } from './firebase';

/** Key for an older device token. Firebase keeps the real session itself. */
export const SESSION_STORAGE_KEY = 'esogram.session';

/** Current Firebase ID token, or null when nobody is signed in. */
export async function loadSession(forceRefresh = false): Promise<string | null> {
  const instance = auth;
  if (!instance) return null;
  // Firebase restores the saved user after start-up on its own. Wait for that
  // first, or the first request after a reload goes out without a token.
  await authPersistenceReady;
  const user = instance.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}
