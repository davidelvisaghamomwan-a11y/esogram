import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Image } from 'expo-image';
import { Platform } from 'react-native';
import { API_BASE_URL } from './config';
import { loadPublicHomePreviewRows } from './feed';
import { auth } from './firebase';
import { SYNC_INTERVAL_MINUTES, type BackgroundSyncMode } from './backgroundSyncPolicy';
import { clearBackgroundContent } from './backgroundContentCache';
import { getAuthSessionToken } from './secureTokens';

export const HOME_REFRESH_TASK = 'esogram.android.home-preview.v1';
const ENABLED_KEY = 'esogram.home-background-refresh.v1';
const CACHE_KEY = 'esogram.home-background-preview.v1';
const MAX_AGE_MS = 60 * 60 * 1000;
const MAX_PHOTOS = 3;

type PreviewPhoto = { id: string; username: string; thumbnail: string };
type Snapshot = { owner: string; savedAt: number; photos: PreviewPhoto[] };

function isPreviewPhoto(photo: PreviewPhoto) {
  if (!photo || typeof photo.id !== 'string' || typeof photo.username !== 'string') return false;
  try {
    const url = new URL(photo.thumbnail);
    // Only the Worker's own thumbnail URLs are eligible, never uploads or remote originals.
    return url.protocol === 'https:' && url.origin === new URL(API_BASE_URL).origin && url.pathname.startsWith('/media/');
  } catch {
    return false;
  }
}

function isNativePlatform() {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

export async function getAndroidHomeRefreshEnabled() {
  return isNativePlatform() && await AsyncStorage.getItem(ENABLED_KEY) !== 'off';
}

async function sessionOwner() {
  const owner = auth?.currentUser?.uid;
  if (!owner) return null;
  const session = await getAuthSessionToken();
  return auth?.currentUser?.uid === owner && session?.startsWith(`${owner}:`) ? owner : null;
}

export async function syncAndroidHomePreview() {
  if (!API_BASE_URL || !await getAndroidHomeRefreshEnabled()) return;
  await auth?.authStateReady();
  const owner = await sessionOwner();
  if (!owner) return;

  // This request sends no Firebase token, so the Worker excludes private
  // accounts and restricted audiences. Never keep captions, comments or stories.
  const rows = await loadPublicHomePreviewRows();
  const candidates = rows
    .filter((row) => row?.media_type === 'image' && row.sensitive === false)
    .map((row) => ({ id: row.id, username: row.username, thumbnail: row.thumb_url ?? '' }))
    .filter(isPreviewPhoto)
    .slice(0, MAX_PHOTOS);
  if (auth?.currentUser?.uid !== owner || !await getAndroidHomeRefreshEnabled()) return;
  const results = await Promise.all(candidates.map(async (photo) => {
    const cached = await Image.getCachePathAsync(photo.thumbnail).catch(() => null);
    if (cached) return photo;
    const downloaded = await Image.prefetch(photo.thumbnail, 'disk').catch(() => false);
    return downloaded ? photo : null;
  }));
  const photos = results.filter((photo): photo is PreviewPhoto => photo !== null);
  if (!await getAndroidHomeRefreshEnabled() || await sessionOwner() !== owner) return;
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ owner, savedAt: Date.now(), photos } satisfies Snapshot));
}

/** Only display thumbnails already on disk. Reading the preview never starts a download. */
export async function readAndroidHomePreview() {
  const owner = auth?.currentUser?.uid;
  if (!owner || !await getAndroidHomeRefreshEnabled()) return [];
  const raw = await AsyncStorage.getItem(CACHE_KEY);
  if (!raw) return [];
  let snapshot: Snapshot;
  try {
    snapshot = JSON.parse(raw);
    const age = Date.now() - snapshot.savedAt;
    if (snapshot.owner !== owner || !Number.isFinite(age) || age < 0 || age > MAX_AGE_MS ||
      !Array.isArray(snapshot.photos)) return [];
  } catch {
    return [];
  }
  const results = await Promise.all(snapshot.photos.slice(0, MAX_PHOTOS).filter(isPreviewPhoto).map(async (photo) => {
    const path = await Image.getCachePathAsync(photo.thumbnail).catch(() => null);
    // Expo Image returns a filesystem path for hits on Android.
    return path ? { ...photo, localUri: path.startsWith('file://') ? path : `file://${path}` } : null;
  }));
  if (auth?.currentUser?.uid !== owner || !await getAndroidHomeRefreshEnabled()) return [];
  return results.filter((photo): photo is NonNullable<typeof photo> => photo !== null);
}

// Register/clear in order when the user changes the setting or signs out.
let queue: Promise<void> = Promise.resolve();
function enqueue(work: () => Promise<void>) {
  const next = queue.then(work);
  queue = next.catch(() => {});
  return next;
}

export function registerAndroidHomeRefresh() {
  if (!isNativePlatform()) return Promise.resolve();
  return enqueue(async () => {
    if (!await getAndroidHomeRefreshEnabled() || !await sessionOwner()) return;
    if (await BackgroundTask.getStatusAsync() !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(HOME_REFRESH_TASK)) {
      const options = await TaskManager.getTaskOptionsAsync<{ minimumInterval?: number }>(HOME_REFRESH_TASK);
      if (options?.minimumInterval === SYNC_INTERVAL_MINUTES) return;
      await BackgroundTask.unregisterTaskAsync(HOME_REFRESH_TASK);
    }
    await BackgroundTask.registerTaskAsync(HOME_REFRESH_TASK, { minimumInterval: SYNC_INTERVAL_MINUTES });
  });
}

async function clearAndUnregister() {
  await AsyncStorage.removeItem(CACHE_KEY);
  await clearBackgroundContent();
  if (await TaskManager.isTaskRegisteredAsync(HOME_REFRESH_TASK)) {
    await BackgroundTask.unregisterTaskAsync(HOME_REFRESH_TASK);
  }
}

export function clearAndroidHomeRefreshOnSignOut() {
  if (!isNativePlatform()) return Promise.resolve();
  return enqueue(clearAndUnregister);
}

export async function setBackgroundSyncMode(mode: BackgroundSyncMode) {
  if (!isNativePlatform()) return;
  await AsyncStorage.setItem(ENABLED_KEY, mode);
  if (mode !== 'off') await registerAndroidHomeRefresh();
  else await enqueue(clearAndUnregister);
}

export function setAndroidHomeRefreshEnabled(enabled: boolean) {
  return setBackgroundSyncMode(enabled ? 'wifi' : 'off');
}
