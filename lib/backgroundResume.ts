/**
 * Save a small route snapshot when the app goes to the background and use it
 * only after the next cold start has verified the same signed-in account.
 * This keeps the user on the screen they were viewing after Android or iOS
 * kills the process while another app is open.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';

export const BACKGROUND_RESUME_KEY = 'esogram.background.resume.v1';
export const BACKGROUND_RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type BackgroundResume = {
  owner: string;
  path: string;
  savedAt: number;
};

const BLOCKED_PATH =
  /^(?:\/login|\/signup|\/createaccount|\/forgot-password|\/finish-signup|\/verify-email|\/email-verified|\/account|\/create-flow|\/create|\/live|\/call|\/redirect)(?:\/|\?|$)|^\/direct\/t\/[^/]+\/call(?:\/|\?|$)/i;

/** Only ordinary app screens are safe to reopen from the saved snapshot. */
export function isRestorableBackgroundPath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const path = value.trim();
  if (!path || path === '/' || path.length > 500 || !path.startsWith('/') || path.startsWith('//')) return false;
  if (/data:(?:image|video|audio|application)\//i.test(path) || /base64,/i.test(path)) return false;
  if (/[?#].*(?:data:|base64,)/i.test(path)) return false;
  if (BLOCKED_PATH.test(path)) return false;
  return true;
}

function normalize(raw: unknown): BackgroundResume | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const owner = typeof record.owner === 'string' ? record.owner : '';
  const savedAt = Number(record.savedAt);
  if (!owner || !isRestorableBackgroundPath(record.path) || !Number.isFinite(savedAt)) return null;
  return { owner, path: record.path, savedAt };
}

/** Saves the screen on a background transition. Invalid routes are ignored. */
export async function saveBackgroundResume(path: string, owner: string): Promise<boolean> {
  if (!owner || !isRestorableBackgroundPath(path)) return false;
  try {
    const snapshot: BackgroundResume = { owner, path, savedAt: Date.now() };
    await AsyncStorage.setItem(BACKGROUND_RESUME_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

/** Returns the saved screen only for the same account and a recent pause. */
export async function readBackgroundResume(owner: string): Promise<string | null> {
  if (!owner) return null;
  try {
    const raw = await AsyncStorage.getItem(BACKGROUND_RESUME_KEY);
    if (!raw || raw.length > 800) return null;
    const snapshot = normalize(JSON.parse(raw));
    if (!snapshot || snapshot.owner !== owner) return null;
    const age = Date.now() - snapshot.savedAt;
    if (!Number.isFinite(age) || age < 0 || age > BACKGROUND_RESUME_MAX_AGE_MS) return null;
    return snapshot.path;
  } catch {
    return null;
  }
}

/** A link or notification intent must win over the saved screen. */
export async function launchedFromDeepLink(): Promise<boolean> {
  try {
    const url = await Linking.getInitialURL();
    if (!url) return false;
    const parsed = Linking.parse(url);
    const path = `/${parsed.path ?? ''}`.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
    if (path === '/') return false;
    return path !== '/index';
  } catch {
    return false;
  }
}
