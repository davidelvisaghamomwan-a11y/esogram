import type { VideoSource } from 'expo-video';

type FeedRow = { id: string; type: string; post?: { sensitive?: boolean; media?: { type: string }[] } };

/** Prepare at most one nearby feed video after the visible video has started. */
export function nextFeedVideoToPrepare(
  rows: FeedRow[], visibleId: string | null, startedId: string | null,
  dataSaver: boolean, autoplay: boolean
): string | null {
  if (!visibleId || dataSaver || !autoplay) return null;
  const index = rows.findIndex((row) => row.id === visibleId);
  if (index < 0) return null;
  const current = rows[index];
  if (current.type === 'post' && current.post?.media?.[0]?.type === 'video' && startedId !== visibleId) return null;
  for (const row of rows.slice(index + 1, index + 3)) {
    if (row.type === 'post' && !row.post?.sensitive && row.post?.media?.[0]?.type === 'video') return row.id;
  }
  return null;
}
import type { FeedPost } from '@/lib/feed';
import { withQuality } from '@/lib/mockFeedVideo';

/** Select the requested quality before creating the player. */
export function feedVideoSource(source: VideoSource, dataSaver: boolean): VideoSource {
  if (typeof source === 'string') return withQuality(source, dataSaver);
  if (!source || typeof source === 'number' || !source.uri) return source;
  const uri = withQuality(source.uri, dataSaver);
  return uri === source.uri ? source : { ...source, uri };
}

/** Only reuse the URL-only disk cache for uncredentialed, non-Worker media. */
export function canReuseFeedVideoCache(source: VideoSource, dataSaver: boolean, workerOrigin: string): boolean {
  if (dataSaver || !source || typeof source === 'number') return false;
  const uri = typeof source === 'string' ? source : source.uri;
  if (!uri || !/^https?:\/\//i.test(uri)) return false;
  if (typeof source === 'object' && (source.drm || (source.headers && Object.keys(source.headers).length))) return false;
  try {
    const parsed = new URL(uri);
    if (parsed.search || parsed.hash) return false;
    if (workerOrigin && uri.startsWith(`${workerOrigin.replace(/\/+$/, '')}/media/`)) return false;
    return true;
  } catch {
    return false;
  }
}

/** Prefetch pictures and video posters, never the video file as an image. */
export function nextFeedImageUris(posts: FeedPost[], visibleId: string): string[] {
  const index = posts.findIndex((post) => post.id === visibleId);
  if (index < 0) return [];
  return posts.slice(index + 1, index + 3).flatMap((post) => {
    if (post.sensitive) return [];
    const media = post.media?.[0];
    const image = media?.type === 'video' ? media.thumbnail : media?.url;
    const uri = typeof image === 'string' ? image : typeof image === 'object' ? image?.uri : undefined;
    const video = media?.type === 'video' ? media.url : undefined;
    const videoUri = typeof video === 'string' ? video : typeof video === 'object' ? video?.uri : undefined;
    return uri && uri !== videoUri ? [uri] : [];
  });
}

/** Protected Worker media can outlive the Firebase token captured when a row mounted. */
export function isWorkerVideo(source: VideoSource, workerOrigin: string): boolean {
  const uri = typeof source === 'string' ? source : typeof source === 'object' ? source?.uri : null;
  return Boolean(workerOrigin && uri?.startsWith(`${workerOrigin.replace(/\/+$/, '')}/media/`));
}
