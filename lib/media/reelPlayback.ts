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
