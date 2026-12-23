import { Platform } from 'react-native';
import { createVideoPlayer, type VideoPlayer, type VideoSource } from 'expo-video';
import { REEL_PLAYER_POOL_SIZE } from '@/lib/media/reelPlayback';

export type ReelPoolEntry = { key: string; source: VideoSource | null };
type Slot = {
  player: VideoPlayer;
  key: string | null;
  sourceUri: string | null;
  epoch: number;
  muted: boolean;
  pending?: Promise<void>;
};
let slots: Slot[] | undefined;
let activeKey: string | null = null;
let activeGeneration = 0;
const soundtracks = new Map<string, () => void>();

export function registerReelSoundtrack(key: string, pause: () => void): () => void {
  soundtracks.set(key, pause);
  return () => { if (soundtracks.get(key) === pause) soundtracks.delete(key); };
}

function ensureSlots() {
  if (slots) return slots;
  slots = Array.from({ length: REEL_PLAYER_POOL_SIZE }, (): Slot => {
    const player = createVideoPlayer(null);
    try {
      player.loop = true;
      player.muted = true;
      if (Platform.OS !== 'web') {
        player.bufferOptions = { preferredForwardBufferDuration: 6, minBufferForPlayback: 0.2 };
      }
    } catch { /* Older native builds use default buffer options. */ }
    return { player, key: null, sourceUri: null, epoch: 0, muted: true };
  });
  return slots;
}

function silence(slot: Slot) {
  try {
    slot.player.muted = true;
    slot.player.pause();
  } catch { /* Native player may have been released. */ }
}

/** Serialize native replacements; a superseded operation cannot run after its successor. */
function replace(slot: Slot, source: VideoSource | null, guard?: () => boolean, position = 0): Promise<boolean> {
  const epoch = ++slot.epoch;
  const key = slot.key;
  let applied = false;
  const run = async () => {
    if (slot.epoch !== epoch || (guard && (!guard() || activeKey !== key))) return;
    try {
      silence(slot);
      await slot.player.replaceAsync(source);
      if (slot.epoch !== epoch) return;
      slot.sourceUri = typeof source === 'string' ? source : typeof source === 'object' && source ? source.uri ?? null : null;
      if (position > 0 && activeKey === key && (!guard || guard())) slot.player.currentTime = position;
      applied = true;
      if (key !== null && activeKey === key && (!guard || guard())) {
        slot.player.muted = slot.muted;
        slot.player.play();
      }
    } catch { /* Keep the existing recovery UI available. */ }
  };
  const pending = slot.pending ? slot.pending.then(run) : run();
  slot.pending = pending;
  return pending.then(() => {
    if (slot.pending === pending) slot.pending = undefined;
    return applied && slot.epoch === epoch && (!guard || (activeKey === key && guard()));
  });
}

export function syncReelPlayerPool(entries: ReelPoolEntry[]): Map<string, VideoPlayer> {
  const pool = ensureSlots();
  const desired = [...new Map(entries.filter(({ key }) => key).map((entry) => [entry.key, entry])).values()].slice(0, pool.length);
  const keys = new Set(desired.map(({ key }) => key));
  for (const slot of pool) {
    if (!slot.key || keys.has(slot.key)) continue;
    silence(slot);
    slot.key = null;
    slot.sourceUri = null;
    void replace(slot, null);
  }
  for (const entry of desired) {
    if (pool.some(({ key }) => key === entry.key)) continue;
    const slot = pool.find(({ key }) => key === null);
    if (!slot) break;
    silence(slot);
    slot.key = entry.key;
    slot.muted = true;
    void replace(slot, entry.source);
  }
  return new Map(pool.flatMap(({ key, player }) => key ? [[key, player] as const] : []));
}

export function getReelPlayer(key: string): VideoPlayer | null {
  return slots?.find((slot) => slot.key === key)?.player ?? null;
}
export function getReelPlayerSourceUri(key: string): string | null {
  return slots?.find((slot) => slot.key === key)?.sourceUri ?? null;
}
export function setReelPlayerSourceUri(key: string, uri: string): void {
  const slot = slots?.find((item) => item.key === key);
  if (slot) slot.sourceUri = uri;
}

export function getReelPlayerEpoch(key: string, player: VideoPlayer): number | undefined {
  return slots?.find((slot) => slot.key === key && slot.player === player)?.epoch;
}
export function isActiveReelPlayer(key: string, player: VideoPlayer): boolean {
  return activeKey === key && getReelPlayer(key) === player;
}
export function setActiveReelMuted(key: string, player: VideoPlayer, muted: boolean): void {
  const slot = slots?.find((item) => item.key === key && item.player === player);
  if (!slot) return;
  slot.muted = muted;
  player.muted = activeKey !== key || muted;
}

export function getActiveReelGeneration(): number {
  return activeGeneration;
}

export function replaceActiveReelSource(
  key: string, player: VideoPlayer, epoch: number, source: VideoSource,
  guard: () => boolean, position = 0,
): Promise<boolean> {
  const slot = slots?.find((item) => item.key === key && item.player === player && item.epoch === epoch);
  const generation = activeGeneration;
  const stillActive = () => activeGeneration === generation && guard();
  return slot && activeKey === key && stillActive() ? replace(slot, source, stillActive, position) : Promise.resolve(false);
}

/** Keep the playback decision synchronized before React updates the page props. */
export function activateReel(key: string | null): void {
  if (activeKey !== key) activeGeneration += 1;
  activeKey = key;
  for (const [id, pause] of soundtracks) if (id !== key) pause();
  for (const slot of slots ?? []) if (slot.key !== key || key === null) silence(slot);
}

/** Prime a neighbour without enabling an additional video decoder by default. */
export function primeOnDragStart(
  items: readonly (string | null)[],
  direction: 1 | -1,
  { allowSilentNext1Decode = false }: { allowSilentNext1Decode?: boolean } = {},
): void {
  const index = items.indexOf(activeKey);
  if (activeKey === null || index < 0) return;
  const key = items[index + direction];
  const slot = key && slots?.find((item) => item.key === key);
  if (!slot || slot.pending) return;
  try {
    slot.player.muted = true;
    if (slot.player.currentTime > 0) slot.player.currentTime = 0;
    if (allowSilentNext1Decode && direction === 1) slot.player.play();
  } catch { /* The source may not support seeking before the first frame. */ }
}

export function stopReelPlayerPool(): void {
  activateReel(null);
  for (const slot of slots ?? []) {
    slot.key = null;
    slot.sourceUri = null;
    void replace(slot, null);
  }
}
