import type { VideoSource } from 'expo-video';
import { API_BASE_URL } from '@/lib/config';
import { isWorkerVideo } from '@/lib/media/feedPlayback';
import { getMediaAuthHeaders } from '@/lib/media-auth';
import { forgetCachedVideoUri, getCachedVideoUriSync } from '@/lib/videoCache';
import { hasDistinctHighReel, reelQualityUrl, type ReelSourceShape } from '@/lib/media/reelPlayback';

export function workerHeadersFor(url: string): Record<string, string> | undefined {
  if (!API_BASE_URL || !isWorkerVideo(url, API_BASE_URL)) return undefined;
  return getMediaAuthHeaders();
}

// Do not select a failed local file again during this session, including files
// supplied by the background content snapshot rather than the video cache.
const failedLocalSources = new Set<string>();
export function markReelSourceFailed(uri: string | null): void {
  if (!uri || !/^file:/i.test(uri)) return;
  if (failedLocalSources.size >= 100) failedLocalSources.delete(failedLocalSources.values().next().value!);
  failedLocalSources.add(uri);
  void forgetCachedVideoUri(uri);
}

/** Build an expo-video source. Remote files use the on-disk expo-video cache. */
export function reelVideoSourceFromUrl(
  value: string | number | undefined,
  options: { useCaching?: boolean } = {},
): VideoSource | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') {
    return { assetId: value } as VideoSource;
  }
  const remote = /^https?:\/\//i.test(value);
  if (!remote) return { uri: value } as VideoSource;
  const headers = workerHeadersFor(value);
  return {
    uri: value,
    ...(headers ? { headers } : {}),
    useCaching: options.useCaching !== false,
  } as VideoSource;
}

/** The first source for a pooled reel: disk cache for the main file, else cached 360p, else remote 360p. */
export function reelPlayerSource(reel: ReelSourceShape | undefined): VideoSource | null {
  if (!reel) return null;
  const high = reelQualityUrl(reel, 'high');
  const low = reelQualityUrl(reel, 'low');
  const highCached = typeof high === 'string' ? getCachedVideoUriSync(high) : null;
  const lowCached = typeof low === 'string' ? getCachedVideoUriSync(low) : null;
  const background = typeof reel.cachedVideo === 'string' && reel.cachedVideo ? reel.cachedVideo : null;
  const cached = [highCached, lowCached, background].find((uri) => uri && !failedLocalSources.has(uri));
  if (cached) return { uri: cached } as VideoSource;
  return reelVideoSourceFromUrl(low, { useCaching: true });
}

/** Retry without the player cache and switch quality if the low stream failed. */
export function reelRecoverySource(reel: ReelSourceShape | undefined, failedUri?: string | null): VideoSource | null {
  if (!reel) return null;
  const low = reelQualityUrl(reel, 'low');
  const next = hasDistinctHighReel(reel) && failedUri === low ? reelQualityUrl(reel, 'high') : low;
  return reelVideoSourceFromUrl(next, { useCaching: false });
}
