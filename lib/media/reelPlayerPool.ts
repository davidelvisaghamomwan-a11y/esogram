/**
 * A small fixed pool of expo-video players for the Reels pager.
 *
 * Players are created once and reused by `replaceAsync`. The current reel,
 * the next three reels and the previous two reels own a slot. A reel that
 * leaves this window loses its source, which stops its network download.
 */
import { Platform } from 'react-native';
import { createVideoPlayer, setVideoCacheSizeAsync, type VideoPlayer, type VideoSource } from 'expo-video';
import { REEL_PLAYER_POOL_SIZE } from '@/lib/media/reelPlayback';

export type ReelPoolEntry = {
  key: string;
  source: VideoSource | null;
};

type Slot = {
  player: VideoPlayer;
  key: string | null;
  sourceSig: string | null;
  sourceUri: string | null;
};

let slots: Slot[] | null = null;
let cacheConfigured = false;

function configureDiskCache(): void {
  if (cacheConfigured || Platform.OS === 'web') return;
  cacheConfigured = true;
  try {
    // Shared by every player below. 1 GB is expo-video's default; 2 GB keeps
    // more watched reels on disk for instant scroll-back.
    void setVideoCacheSizeAsync(2 * 1024 * 1024 * 1024).catch(() => {});
  } catch {
    // Older native builds keep the default cache size.
  }
}

function preparePlayer(player: VideoPlayer): void {
  try {
    player.loop = true;
    player.muted = true;
    if (Platform.OS !== 'web') {
      // Buffer well ahead for preloaded neighbours, while starting the active
      // reel after a tiny buffer instead of the platform default.
      player.bufferOptions = { preferredForwardBufferDuration: 45, minBufferForPlayback: 0.2 };
    }
  } catch {
    // Older native modules keep their own defaults.
  }
}

function ensureSlots(): Slot[] {
  if (slots) return slots;
  configureDiskCache();
  slots = [];
  for (let index = 0; index < REEL_PLAYER_POOL_SIZE; index += 1) {
    const player = createVideoPlayer(null as VideoSource);
    preparePlayer(player);
    slots.push({ player, key: null, sourceSig: null, sourceUri: null });
  }
  return slots;
}

function sourceSignature(source: VideoSource | null): string {
  if (source === null || source === undefined) return '';
  try {
    return JSON.stringify(source);
  } catch {
    return String(source);
  }
}

/** Assign the visible window to pooled players and stop everything outside it. */
export function syncReelPlayerPool(entries: ReelPoolEntry[]): Map<string, VideoPlayer> {
  const pool = ensureSlots();
  const desired: ReelPoolEntry[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry.key || seen.has(entry.key)) continue;
    seen.add(entry.key);
    desired.push(entry);
    if (desired.length >= pool.length) break;
  }
  const desiredKeys = new Set(desired.map((entry) => entry.key));

  for (const slot of pool) {
    if (!slot.key || desiredKeys.has(slot.key)) continue;
    slot.key = null;
    slot.sourceSig = null;
    slot.sourceUri = null;
    try {
      slot.player.pause();
      void slot.player.replaceAsync(null as VideoSource).catch(() => {});
    } catch {
      // The player was released during a route change.
    }
  }

  for (const entry of desired) {
    let slot = pool.find((item) => item.key === entry.key);
    if (!slot) {
      slot = pool.find((item) => item.key === null);
      if (!slot) continue;
      slot.key = entry.key;
      slot.sourceSig = sourceSignature(entry.source);
      slot.sourceUri = entry.source && typeof entry.source === 'object' && 'uri' in entry.source ? String(entry.source.uri ?? '') || null : null;
      try {
        slot.player.pause();
        slot.player.muted = true;
        slot.player.currentTime = 0;
        void slot.player.replaceAsync(entry.source).catch(() => {});
      } catch {
        // The player was released during a route change.
      }
    }
  }

  const map = new Map<string, VideoPlayer>();
  for (const slot of pool) {
    if (slot.key) map.set(slot.key, slot.player);
  }
  return map;
}

/** The pooled player that currently owns this reel, if any. */
export function getReelPlayer(key: string): VideoPlayer | null {
  if (!slots) return null;
  return slots.find((slot) => slot.key === key)?.player ?? null;
}

/** The URI the pooled player was last given (used to detect an existing 720p cache start). */
export function getReelPlayerSourceUri(key: string): string | null {
  if (!slots) return null;
  return slots.find((slot) => slot.key === key)?.sourceUri ?? null;
}

/** ReelVideo tells the pool after it swaps the active player to the 720p file. */
export function setReelPlayerSourceUri(key: string, uri: string): void {
  if (!slots) return;
  const slot = slots.find((item) => item.key === key);
  if (slot) slot.sourceUri = uri;
}

/** Pause and unload every pooled player without releasing the native objects. */
export function stopReelPlayerPool(): void {
  if (!slots) return;
  for (const slot of slots) {
    slot.key = null;
    slot.sourceSig = null;
    slot.sourceUri = null;
    try {
      slot.player.pause();
      void slot.player.replaceAsync(null as VideoSource).catch(() => {});
    } catch {
      // The player was released during a route change.
    }
  }
}
