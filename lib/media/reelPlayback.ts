/** Reel playback helpers: preload window, quality URLs and old behaviour checks. */

/** Keep this many reels ahead of the current one buffered. */
export const REEL_PRELOAD_AHEAD = 3;
/** Keep this many reels behind the current one buffered for an instant scroll back. */
export const REEL_KEEP_BEHIND = 2;
/** One player per reel in the window: current + next 3 + previous 2. */
export const REEL_PLAYER_POOL_SIZE = REEL_PRELOAD_AHEAD + REEL_KEEP_BEHIND + 1;

export type ReelSourceShape = {
  video?: string | number;
  cachedVideo?: string;
  lowVideo?: string | number;
};

/** The URL to play for a quality tier. Old reels without a low copy use the main file. */
export function reelQualityUrl(
  reel: ReelSourceShape | undefined,
  quality: 'low' | 'high',
): string | number | undefined {
  if (!reel) return undefined;
  if (quality === 'low') return reel.lowVideo === '' ? reel.video : (reel.lowVideo ?? reel.video);
  return reel.video;
}

/** True when a separate 720p main file exists beside the 360p start file. */
export function hasDistinctHighReel(reel: ReelSourceShape | undefined): boolean {
  return Boolean(
    reel &&
      typeof reel.video === 'string' &&
      reel.video.length > 0 &&
      typeof reel.lowVideo === 'string' &&
      reel.lowVideo.length > 0 &&
      reel.video !== reel.lowVideo,
  );
}

/**
 * The reels to keep in the player pool around the current index, highest
 * priority first: current, next 3, previous 2. Ads and blocked pages are
 * already removed before this is called.
 */
export function reelWindowIndices(
  length: number,
  currentIndex: number,
  size = REEL_PLAYER_POOL_SIZE,
): number[] {
  if (length <= 0 || currentIndex < 0 || currentIndex >= length) return [];
  const out: number[] = [currentIndex];
  for (let step = 1; step <= REEL_PRELOAD_AHEAD; step += 1) {
    if (currentIndex + step < length) out.push(currentIndex + step);
  }
  for (let step = 1; step <= REEL_KEEP_BEHIND; step += 1) {
    if (currentIndex - step >= 0) out.push(currentIndex - step);
  }
  return out.slice(0, Math.max(1, size));
}

/** Keep the visible reel and, after playback starts, only its immediate neighbours buffered. */
export function shouldPrepareReel(pageDelta: number, currentId: string | undefined, startedId: string | null, dataSaver: boolean): boolean {
  return pageDelta === 0 || (!dataSaver && Math.abs(pageDelta) === 1 && startedId !== null && Boolean(currentId));
}

/** A mostly watched reel can be saved for reuse without fetching a whole grid. */
export function watchedReelCacheUrl(
  reel: { id: string; video?: string | number } | undefined,
  cacheReadyId: string | null,
  dataSaver: boolean,
  focused: boolean,
): string | null {
  return focused && !dataSaver && reel?.id === cacheReadyId && typeof reel.video === 'string' ? reel.video : null;
}

/** Leave paused music loaded; only fetch a new soundtrack for the active reel. */
export function nextReelAudioSource(url: string | null, active: boolean, loaded: string | null): string | null | undefined {
  if (!url) return loaded ? null : undefined;
  return active && loaded !== url ? url : undefined;
}
