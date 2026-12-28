/** Save only an ordinary route, scoped to the signed-in Firebase account. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';

export const BACKGROUND_RESUME_KEY = 'esogram.background.resume.v1';
export const BACKGROUND_RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type BackgroundResume = { owner: string; path: string; savedAt: number };

const BLOCKED_PATH =
  /^(?:\/(?:login|signup|createaccount|forgot-password|reset-password|finish-signup|verify-email|email-verified|auth\/callback|account|create|create-flow|live|call|camera|editor)(?:\/|\?|$)|\/direct\/t\/[^/]+\/call(?:\/|\?|$)|\/settings\/(?:account\/delete|security\/2fa|data\/download)(?:\/|\?|$)|\/story\/create(?:\/|\?|$))/i;

export function isRestorableBackgroundPath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const path = value.trim();
  if (!path || path === '/' || path.length > 500 || !path.startsWith('/') || path.startsWith('//')) return false;
  if (/data:(?:image|video|audio|application)\//i.test(path) || /base64,/i.test(path)) return false;
  if (/[?#].*(?:data:|base64,)/i.test(path) || BLOCKED_PATH.test(path)) return false;
  return true;
}

function normalize(raw: unknown): BackgroundResume | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.owner !== 'string' || !record.owner || !isRestorableBackgroundPath(record.path)) return null;
  const savedAt = Number(record.savedAt);
  return Number.isFinite(savedAt) ? { owner: record.owner, path: record.path, savedAt } : null;
}

export async function saveBackgroundResume(path: string, owner: string): Promise<boolean> {
  if (!owner || !isRestorableBackgroundPath(path)) return false;
  try {
    await AsyncStorage.setItem(BACKGROUND_RESUME_KEY, JSON.stringify({ owner, path, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export async function readBackgroundResume(owner: string): Promise<string | null> {
  if (!owner) return null;
  try {
    const raw = await AsyncStorage.getItem(BACKGROUND_RESUME_KEY);
    if (!raw || raw.length > 800) return null;
    const snapshot = normalize(JSON.parse(raw));
    if (!snapshot) return null;
    const age = Date.now() - snapshot.savedAt;
    if (snapshot.owner !== owner || age < 0 || age > BACKGROUND_RESUME_MAX_AGE_MS) {
      await AsyncStorage.removeItem(BACKGROUND_RESUME_KEY).catch(() => {});
      return null;
    }
    return snapshot.path;
  } catch {
    return null;
  }
}

export async function launchedFromDeepLink(): Promise<boolean> {
  try {
    const url = await Linking.getInitialURL();
    if (!url) return false;
    const parsed = Linking.parse(url);
    const parts = [parsed.scheme === 'esogram' ? parsed.hostname : '', parsed.path ?? ''].filter(Boolean).join('/');
    const normalizedParts = parts.split('/').filter(Boolean);
    const path = normalizedParts.length ? `/${normalizedParts.join('/')}` : '/';
    return path !== '/' && path !== '/index';
  } catch {
    return false;
  }
}
