/**
 * Session token access.
 *
 * Authentication lives in Firebase (`lib/firebase.ts`). Firebase keeps the
 * signed-in user in AsyncStorage and mints a short-lived ID token; the Worker
 * gets that token and verifies it. No token is stored in this module.
 */
import { auth } from './firebase';

/** Current Firebase ID token, or null when nobody is signed in. */
export async function loadSession(): Promise<string | null> {
  const user = auth?.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}
