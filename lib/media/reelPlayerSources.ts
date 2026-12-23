import type { VideoSource } from 'expo-video';
import { API_BASE_URL } from '@/lib/config';
import { isWorkerVideo } from '@/lib/media/feedPlayback';
import { getMediaAuthHeaders } from '@/lib/media-auth';
import { getCachedVideoUriSync } from '@/lib/videoCache';
import { hasDistinctHighReel, reelQualityUrl, type ReelSourceShape } from '@/lib/media/reelPlayback';

export function workerHeadersFor(url: string): Record<string, string> | undefined {
  if (!API_BASE_URL || !isWorkerVideo(url, API_BASE_URL)) return undefined;
  return getMediaAuthHeaders();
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
  const cached = highCached || lowCached || background;
  if (cached) return { uri: cached } as VideoSource;
  return reelVideoSourceFromUrl(low, { useCaching: true });
}

/** A fresh remote source for Retry/error recovery. Tries the start quality first. */
export function reelRecoverySource(reel: ReelSourceShape | undefined): VideoSource | null {
  if (!reel) return null;
  if (hasDistinctHighReel(reel)) return reelVideoSourceFromUrl(reelQualityUrl(reel, 'low'), { useCaching: true });
  return reelVideoSourceFromUrl(reelQualityUrl(reel, 'high'), { useCaching: true });
}
