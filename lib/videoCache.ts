/**
 * Reel video disk cache.
 *
 * A reel video is downloaded once to the app cache directory. The next time the
 * same URL is needed, the local file plays instead of the network. A small
 * AsyncStorage map remembers url -> local file, and the oldest files are removed
 * when the cache grows past MAX_ENTRIES.
 *
 * `preloadVideos(urls)` keeps only the current preload window downloading:
 * URLs that leave the window have their in-flight downloads cancelled.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { getMediaAuthHeaders } from '@/lib/media-auth';

const MAP_KEY = 'esogram.videoCache.v1';
const MAX_ENTRIES = 40;
const CACHE_DIR = `${FileSystem.cacheDirectory ?? ''}reels/`;

let memory: Record<string, string> = {};
let hydrated: Promise<void> | null = null;
const inFlight = new Map<string, Promise<string | null>>();
const preloadTasks = new Map<string, ReturnType<typeof FileSystem.createDownloadResumable>>();
const allTasks = new Map<string, ReturnType<typeof FileSystem.createDownloadResumable>>();

function isRemote(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function keyFor(url: string): string {
  // Small, stable hash: enough to name a file, no crypto needed.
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
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

async function writeMap(map: Record<string, string>): Promise<void> {
  try {
    await AsyncStorage.setItem(MAP_KEY, JSON.stringify(map));
  } catch {
    // The cache is best effort; a failed write only means a later download.
  }
}

/** Loads the saved url -> file map into memory once per launch. */
export function hydrateVideoCache(): Promise<void> {
  if (hydrated) return hydrated;
  hydrated = readMap().then((map) => {
    memory = { ...map, ...memory };
  });
  return hydrated;
}

/** A cached local file for this URL, if one is already known. */
export function getCachedVideoUriSync(url: string): string | null {
  if (Platform.OS === 'web' || !url || !isRemote(url)) return null;
  return memory[url] ?? null;
}

/** Checks the disk and returns the local file for this URL, if it exists. */
export async function getCachedVideoUri(url: string): Promise<string | null> {
  if (Platform.OS === 'web' || !url || !isRemote(url)) return null;
  await hydrateVideoCache();
  const local = memory[url];
  if (!local) return null;
  try {
    const info = await FileSystem.getInfoAsync(local);
    if (info.exists) return local;
  } catch {
    // Fall through and forget the missing file.
  }
  delete memory[url];
  void writeMap(memory);
  return null;
}

async function rememberCached(url: string, target: string): Promise<string> {
  memory = { ...memory, [url]: target };
  const keys = Object.keys(memory);
  if (keys.length > MAX_ENTRIES) {
    const stale = keys.slice(0, keys.length - MAX_ENTRIES);
    for (const key of stale) {
      const file = memory[key];
      delete memory[key];
      if (file) void FileSystem.deleteAsync(file, { idempotent: true }).catch(() => undefined);
    }
  }
  await writeMap(memory);
  return target;
}

function startCacheDownload(url: string, cancellable: boolean): Promise<string | null> {
  const running = inFlight.get(url);
  if (running) return running;
  const task = (async () => {
    await hydrateVideoCache();
    const known = await getCachedVideoUri(url);
    if (known) return known;
    let download: ReturnType<typeof FileSystem.createDownloadResumable> | null = null;
    try {
      await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true }).catch(() => undefined);
      const target = `${CACHE_DIR}${keyFor(url)}.mp4`;
      const headers = getMediaAuthHeaders();
      download = FileSystem.createDownloadResumable(
        url,
        target,
        headers ? { headers } : undefined
      );
      allTasks.set(url, download);
      if (cancellable) preloadTasks.set(url, download);
      const result = await download.downloadAsync();
      if (!result || result.status < 200 || result.status >= 300) return null;
      return await rememberCached(url, target);
    } catch {
      return null;
    } finally {
      inFlight.delete(url);
      if (preloadTasks.get(url) === download) preloadTasks.delete(url);
      if (allTasks.get(url) === download) allTasks.delete(url);
    }
  })();
  inFlight.set(url, task);
  return task;
}

/**
 * Downloads a video for later playback. A cached URL returns at once, and two
 * calls for the same URL share one download.
 */
export function cacheVideo(url: string): Promise<string | null> {
  if (Platform.OS === 'web' || !url || !isRemote(url)) return Promise.resolve(null);
  return startCacheDownload(url, false);
}

/**
 * Starts complete background downloads for exactly this window of URLs and
 * cancels any preload download that left it. Far reels stop using bandwidth.
 */
export function preloadVideos(urls: string[]): void {
  if (Platform.OS === 'web') return;
  const wanted = new Set(urls.filter((url) => typeof url === 'string' && url && isRemote(url)));
  const wantedUrls = Array.from(wanted);
  for (const [url, task] of Array.from(preloadTasks.entries())) {
    if (wanted.has(url)) continue;
    preloadTasks.delete(url);
    void task.cancelAsync().catch(() => undefined);
  }
  for (const url of wantedUrls) {
    if (getCachedVideoUriSync(url) || inFlight.has(url)) continue;
    void startCacheDownload(url, true);
  }
}

/** Stops all background preload downloads (screen closed or app in background). */
export function stopVideoPreloads(): void {
  preloadVideos([]);
}

/** Cancels one in-flight cache download (used when a reel leaves the window). */
export function cancelCacheVideo(url: string): void {
  const task = allTasks.get(url);
  if (!task) return;
  allTasks.delete(url);
  preloadTasks.delete(url);
  void task.cancelAsync().catch(() => undefined);
}

/** Cancels every in-flight cache download, including the current 720p upgrade. */
export function cancelAllVideoDownloads(): void {
  for (const url of Array.from(allTasks.keys())) cancelCacheVideo(url);
}
