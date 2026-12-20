/**
 * Profile cache: memory first (instant open), AsyncStorage second (instant
 * second visit after a restart), then a background refresh from the Worker.
 *
 * Cache entries are scoped to the viewer account. The AI character directory
 * is public and kept once for all accounts, so opening an AI profile after
 * Home has loaded its characters shows the avatar, name and bio at once.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usableAge } from '@/lib/backgroundSyncPolicy';
import { profileHandleKey, profileUserFromCharacter, type CachedProfilePage } from '@/lib/profileFast';
import type { ProfileUser } from '@/lib/profileData';

const PAGE_PREFIX = 'esogram.profile.page.v1';
const SUMMARY_PREFIX = 'esogram.profile.summary.v1';
const DIRECTORY_KEY = 'esogram.ai.profile.v1';
const DIRECTORY_MAX = 200;
const PREFETCH_MAX = 12;

const memoryPages = new Map<string, CachedProfilePage>();
const memorySummaries = new Map<string, ProfileUser>();
const characterDirectory = new Map<string, ProfileUser>();
const prefetchedPages = new Map<string, CachedProfilePage>();
let directoryLoaded = false;
let directoryLoading: Promise<void> | null = null;

const viewerKey = (viewer?: string | null) => (viewer || 'guest').trim().toLowerCase();
const pageKey = (viewer: string | null | undefined, username: string) =>
  `${PAGE_PREFIX}:${viewerKey(viewer)}:${profileHandleKey(username)}`;
const summaryKey = (viewer: string | null | undefined, username: string) =>
  `${SUMMARY_PREFIX}:${viewerKey(viewer)}:${profileHandleKey(username)}`;
const memKey = (viewer: string | null | undefined, username: string) =>
  `${viewerKey(viewer)}:${profileHandleKey(username)}`;

/** Synchronous memory read: the data is there on the first frame. */
export function peekCachedProfile(viewer: string | null | undefined, username: string): CachedProfilePage | null {
  return memoryPages.get(memKey(viewer, username)) ?? null;
}

export function rememberCachedProfile(
  viewer: string | null | undefined,
  username: string,
  page: Partial<CachedProfilePage> & Pick<CachedProfilePage, 'tiles' | 'posts'>
): CachedProfilePage {
  const existing = peekCachedProfile(viewer, username);
  const snapshot: CachedProfilePage = {
    tiles: Array.isArray(page.tiles) ? page.tiles : [],
    posts: Array.isArray(page.posts) ? page.posts : [],
    cursor: page.cursor ?? null,
    total: page.total ?? null,
    profile: page.profile ?? existing?.profile ?? null,
    savedAt: page.savedAt ?? Date.now(),
  };
  memoryPages.set(memKey(viewer, username), snapshot);
  return snapshot;
}

/** Warm cache from memory, then from disk. Stale disk entries are dropped. */
export async function readCachedProfile(viewer: string | null | undefined, username: string): Promise<CachedProfilePage | null> {
  const hit = peekCachedProfile(viewer, username);
  if (hit) return hit;
  try {
    const raw = await AsyncStorage.getItem(pageKey(viewer, username));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedProfilePage;
    if (
      !parsed ||
      !Array.isArray(parsed.tiles) ||
      !Array.isArray(parsed.posts) ||
      !usableAge(Number(parsed.savedAt))
    ) {
      void AsyncStorage.removeItem(pageKey(viewer, username)).catch(() => {});
      return null;
    }
    return rememberCachedProfile(viewer, username, {
      tiles: parsed.tiles,
      posts: parsed.posts,
      cursor: parsed.cursor ?? null,
      total: parsed.total ?? null,
      profile: parsed.profile ?? null,
      savedAt: Number(parsed.savedAt),
    });
  } catch {
    return null;
  }
}

/** Writes memory at once and the disk copy in the background. */
export async function writeCachedProfile(
  viewer: string | null | undefined,
  username: string,
  page: Partial<CachedProfilePage> & Pick<CachedProfilePage, 'tiles' | 'posts'>
): Promise<void> {
  const snapshot = rememberCachedProfile(viewer, username, page);
  try {
    await AsyncStorage.setItem(pageKey(viewer, username), JSON.stringify(snapshot));
  } catch {
    // A full disk keeps the memory copy for this session.
  }
}

/** Header profile row cached per viewer (name, avatar, bio). */
export function peekCachedSummary(viewer: string | null | undefined, username: string): ProfileUser | null {
  return memorySummaries.get(memKey(viewer, username)) ?? null;
}

export async function readCachedSummary(viewer: string | null | undefined, username: string): Promise<ProfileUser | null> {
  const hit = peekCachedSummary(viewer, username);
  if (hit) return hit;
  try {
    const raw = await AsyncStorage.getItem(summaryKey(viewer, username));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { profile?: ProfileUser; savedAt?: number };
    if (!parsed?.profile || !usableAge(Number(parsed.savedAt))) return null;
    memorySummaries.set(memKey(viewer, username), parsed.profile);
    return parsed.profile;
  } catch {
    return null;
  }
}

export async function writeCachedSummary(
  viewer: string | null | undefined,
  username: string,
  profile: ProfileUser
): Promise<void> {
  memorySummaries.set(memKey(viewer, username), profile);
  try {
    await AsyncStorage.setItem(summaryKey(viewer, username), JSON.stringify({ profile, savedAt: Date.now() }));
  } catch {
    // Keep the memory copy.
  }
}

/** AI character profile header from the public directory (synchronous). */
export function peekCachedCharacterProfile(handle: string): ProfileUser | null {
  return characterDirectory.get(profileHandleKey(handle)) ?? null;
}

let directorySaveTimer: ReturnType<typeof setTimeout> | null = null;
async function persistCharacterDirectory(): Promise<void> {
  try {
    const payload: Record<string, ProfileUser> = {};
    for (const [key, user] of characterDirectory) payload[key] = user;
    await AsyncStorage.setItem(DIRECTORY_KEY, JSON.stringify(payload));
  } catch {
    // Keep the memory directory.
  }
}

/** Called by aiCharacters.list(): fills memory now and saves after the burst. */
export function rememberCharacterDirectory(
  characters: Array<{ id: string; handle: string; name: string; bio?: string | null; avatar_url?: string | null }>
): void {
  if (!Array.isArray(characters) || !characters.length) return;
  for (const character of characters) {
    if (!character?.handle) continue;
    characterDirectory.set(profileHandleKey(character.handle), profileUserFromCharacter(character));
  }
  while (characterDirectory.size > DIRECTORY_MAX) {
    const oldest = characterDirectory.keys().next().value;
    if (oldest === undefined) break;
    characterDirectory.delete(oldest);
  }
  if (directorySaveTimer) return;
  directorySaveTimer = setTimeout(() => {
    directorySaveTimer = null;
    void persistCharacterDirectory();
  }, 0);
}

export function hydrateCharacterDirectory(): Promise<void> {
  if (directoryLoaded) return Promise.resolve();
  if (directoryLoading) return directoryLoading;
  directoryLoading = (async () => {
    try {
      const raw = await AsyncStorage.getItem(DIRECTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, ProfileUser>;
        for (const [key, user] of Object.entries(parsed ?? {})) {
          if (user && typeof user.username === 'string' && !characterDirectory.has(key)) characterDirectory.set(key, user);
        }
      }
    } catch {
      // An unreadable directory only costs the first paint.
    } finally {
      directoryLoaded = true;
    }
  })();
  return directoryLoading;
}

/** Disk fallback for an AI profile header on a cold start. */
export async function readCachedCharacterProfile(handle: string): Promise<ProfileUser | null> {
  const hit = peekCachedCharacterProfile(handle);
  if (hit) return hit;
  await hydrateCharacterDirectory();
  return peekCachedCharacterProfile(handle);
}

/** In-memory next pages fetched ahead of the scroll. */
const prefetchKey = (username: string, cursor: string) => `${profileHandleKey(username)}|${cursor}`;

export function peekPrefetchedProfilePage(username: string, cursor: string): CachedProfilePage | null {
  return prefetchedPages.get(prefetchKey(username, cursor)) ?? null;
}

export function rememberPrefetchedProfilePage(username: string, cursor: string, page: CachedProfilePage): void {
  if (prefetchedPages.size >= PREFETCH_MAX) prefetchedPages.clear();
  prefetchedPages.set(prefetchKey(username, cursor), page);
}

export function takePrefetchedProfilePage(username: string, cursor: string): CachedProfilePage | null {
  const key = prefetchKey(username, cursor);
  const page = prefetchedPages.get(key) ?? null;
  if (page) prefetchedPages.delete(key);
  return page;
}

/** Test hook: forget every in-memory cache entry. */
export function clearProfileMemoryCache(): void {
  memoryPages.clear();
  memorySummaries.clear();
  characterDirectory.clear();
  prefetchedPages.clear();
  directoryLoaded = false;
  directoryLoading = null;
  if (directorySaveTimer) {
    clearTimeout(directorySaveTimer);
    directorySaveTimer = null;
  }
}
