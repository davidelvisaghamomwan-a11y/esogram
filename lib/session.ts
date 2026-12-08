/**
 * Session token store.
 *
 * The Worker issues opaque bearer tokens (see `POST /api/auth/login`). They are
 * kept in AsyncStorage so a reload keeps the user signed in, and read here by
 * every networking module so there is a single source of truth for auth.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'esogram.session';

let token: string | null = null;

/** Synchronous read of the in-memory token (null until loadSession resolves). */
export function getSessionToken(): string | null {
  return token;
}

/** Loads the stored token once; safe to call on every request. */
export async function loadSession(): Promise<string | null> {
  if (token) return token;
  try {
    token = await AsyncStorage.getItem(STORAGE_KEY);
  } catch {
    token = null;
  }
  return token;
}

/** Stores a new token, or clears it when passed `null`. */
export async function saveSession(next: string | null): Promise<void> {
  token = next;
  try {
    if (next) {
      await AsyncStorage.setItem(STORAGE_KEY, next);
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage is best-effort; the in-memory token still drives this session.
  }
}
