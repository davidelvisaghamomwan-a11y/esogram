/**
 * Reel video disk cache.
 *
 * Downloads are serialized so background prefetches cannot compete with the
 * currently playing stream. The cache is bounded by both entry count and disk
 * size, and evicts the oldest entries first.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { getMediaAuthHeaders } from '@/lib/media-auth';

const MAP_KEY = 'esogram.videoCache.v1';
const MAX_ENTRIES = 20;
const MAX_CACHE_BYTES = 512 * 1024 * 1024;
const CACHE_DIR = `${FileSystem.cacheDirectory ?? ''}reels/`;

let memory: Record<string, string> = {};
let hydrated: Promise<void> | null = null;
const inFlight = new Map<string, Promise<string | null>>();
let downloadQueue: Promise<void> = Promise.resolve();

function isRemote(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function keyFor(url: string): string {
  let hash = 5381;
  for (let index = 0; index < url.length; index += 1) {
    hash = ((hash << 5) + hash + url.charCodeAt(index)) | 0;
  }
  return `${(hash >>> 0).toString(36)}-${url.length.toString(36)}`;
}

async function readMap(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(MAP_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

async function writeMap(map: Record<string, string>): Promise<void> {
  try {
    await AsyncStorage.setItem(MAP_KEY, JSON.stringify(map));
  } catch {
    // Cache persistence is best effort.
  }
}

export function hydrateVideoCache(): Promise<void> {
  if (hydrated) return hydrated;
  hydrated = readMap().then(async (map) => {
    memory = map;
    // Enforce limits on entries restored from a previous app session too.
    await trimCache();
  });
  return hydrated;
}

export function getCachedVideoUriSync(url: string): string | null {
  if (Platform.OS === 'web' || !url || !isRemote(url)) return null;
  return memory[url] ?? null;
}

export async function getCachedVideoUri(url: string): Promise<string | null> {
  if (Platform.OS === 'web' || !url || !isRemote(url)) return null;
  await hydrateVideoCache();
  const local = memory[url];
  if (!local) return null;
  try {
    const info = await FileSystem.getInfoAsync(local);
    if (info.exists) return local;
  } catch {
    // Treat inaccessible files as cache misses.
  }
  delete memory[url];
  void writeMap(memory);
  return null;
}

async function trimCache(): Promise<void> {
  const entries = Object.entries(memory);
  const sizes = await Promise.all(entries.map(async ([url, file]) => {
    try {
      const info = await FileSystem.getInfoAsync(file);
      if (!info.exists) return { url, file, size: 0 };
      return { url, file, size: typeof info.size === 'number' ? info.size : 0 };
    } catch {
      return { url, file, size: 0 };
    }
  }));

  let total = sizes.reduce((sum, item) => sum + item.size, 0);
  let count = sizes.length;
  for (const item of sizes) {
    if (count <= MAX_ENTRIES && total <= MAX_CACHE_BYTES) break;
    delete memory[item.url];
    count -= 1;
    total -= item.size;
    void FileSystem.deleteAsync(item.file, { idempotent: true }).catch(() => undefined);
  }
  await writeMap(memory);
}

/**
 * Downloads one file at a time. This prevents three adjacent reels from
 * launching simultaneous full-file downloads while the visible reel streams.
 */
export function cacheVideo(url: string): Promise<string | null> {
  if (Platform.OS === 'web' || !url || !isRemote(url)) return Promise.resolve(null);
  const running = inFlight.get(url);
  if (running) return running;

  // Bind queued work to the session that requested it. Never let a queued
  // prefetch pick up a different user's bearer token after an account switch.
  const requestHeaders = getMediaAuthHeaders();
  const requestAuthorization = requestHeaders?.Authorization ?? null;
  const sessionIsCurrent = () =>
    (getMediaAuthHeaders()?.Authorization ?? null) === requestAuthorization;

  const task = downloadQueue.then(async () => {
    await hydrateVideoCache();
    if (!sessionIsCurrent()) return null;

    const known = await getCachedVideoUri(url);
    if (!sessionIsCurrent()) return null;
    if (known) return known;

    try {
      await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true }).catch(() => undefined);
      if (!sessionIsCurrent()) return null;

      const target = `${CACHE_DIR}${keyFor(url)}.mp4`;
      const result = await FileSystem.downloadAsync(
        url,
        target,
        requestHeaders ? { headers: requestHeaders } : undefined,
      );
      // A sign-out/account switch during the request must not publish the
      // result into the shared cache, even if the old request succeeded.
      if (!sessionIsCurrent() || result.status < 200 || result.status >= 300) {
        await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
        return null;
      }

      const next = { ...memory };
      delete next[url];
      next[url] = target;
      memory = next;
      await trimCache();
      return sessionIsCurrent() && memory[url] === target ? target : null;
    } catch {
      return null;
    }
  });

  downloadQueue = task.then(() => undefined, () => undefined);
  inFlight.set(url, task);
  void task.finally(() => inFlight.delete(url));
  return task;
}
