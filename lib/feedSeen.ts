/**
 * Local seen-video cache and 1-second impression batching for the Following
 * feed. Impressions merge into AsyncStorage at once so a re-entry or offline
 * start already skips those videos; the network batch is debounced by 1 second.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { markPostsSeen } from './feed';

const STORAGE_PREFIX = 'esogram.feed.seen.v1:';
const MAX_LOCAL_IDS = 2000;
const IMPRESSION_DEBOUNCE_MS = 1000;

const memory = new Map<string, Set<string>>();
const pendingIds = new Set<string>();
let pendingUser = '';
let flushTimer: ReturnType<typeof setTimeout> | null = null;

const storageKey = (userId: string) => `${STORAGE_PREFIX}${userId}`;

function memorySet(userId: string): Set<string> {
  let set = memory.get(userId);
  if (!set) {
    set = new Set<string>();
    memory.set(userId, set);
  }
  return set;
}

/** Cached ids without touching storage (empty until the first read/write). */
export function getLocalSeenFeedIds(userId: string): string[] {
  if (!userId) return [];
  return Array.from(memory.get(userId) ?? []);
}

async function persistSeenIds(userId: string): Promise<void> {
  if (!userId) return;
  const set = memorySet(userId);
  const ids = Array.from(set);
  if (ids.length > MAX_LOCAL_IDS) {
    const trimmed = ids.slice(ids.length - MAX_LOCAL_IDS);
    memory.set(userId, new Set(trimmed));
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(trimmed)).catch(() => {});
    return;
  }
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(ids)).catch(() => {});
}

/** Reads the local seen cache for one account and warms the in-memory copy. */
export async function readLocalSeenFeedIds(userId: string): Promise<string[]> {
  if (!userId) return [];
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    const stored = raw ? JSON.parse(raw) : [];
    if (Array.isArray(stored)) {
      const set = memorySet(userId);
      for (const id of stored) {
        if (typeof id === 'string' && id.length > 0) set.add(id);
      }
    }
  } catch {
    // A corrupt or missing cache is just an empty cache.
  }
  return Array.from(memorySet(userId));
}

/**
 * Merges impressions into the local cache immediately and schedules one
 * network batch after a 1-second quiet period.
 */
export function recordFeedImpressions(userId: string, postIds: string[]): void {
  if (!userId) return;
  const ids = postIds.filter((id) => typeof id === 'string' && id.length > 0);
  if (!ids.length) return;
  if (pendingUser && pendingUser !== userId) {
    void flushFeedImpressions();
  }
  pendingUser = userId;
  const set = memorySet(userId);
  for (const id of ids) {
    set.add(id);
    pendingIds.add(id);
  }
  void persistSeenIds(userId);
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushFeedImpressions();
  }, IMPRESSION_DEBOUNCE_MS);
}

/** Sends pending impression ids now. Failed batches stay queued for retry. */
export async function flushFeedImpressions(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const userId = pendingUser;
  if (!userId || pendingIds.size === 0) return;
  const ids = Array.from(pendingIds);
  pendingIds.clear();
  try {
    await markPostsSeen(ids);
  } catch {
    // Keep the local cache (already persisted); retry with the next batch.
    if (pendingUser === userId) {
      for (const id of ids) pendingIds.add(id);
    }
  }
}
