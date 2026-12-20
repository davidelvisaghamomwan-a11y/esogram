/**
 * Profile page prefetch.
 *
 * After a page lands, the next page is fetched before the user reaches the
 * bottom of the grid. Its thumbnails are preloaded into the image cache, so a
 * scroll shows pixels at once instead of a spinner. Full photos and videos are
 * never prefetched here: the viewer loads them only when a tile is tapped.
 */
import { Image } from 'expo-image';
import { fetchProfilePostsPage, type UserPostTile } from '@/lib/api';
import { PROFILE_PAGE_SIZE } from '@/lib/profileFast';
import {
  peekPrefetchedProfilePage,
  rememberPrefetchedProfilePage,
  takePrefetchedProfilePage,
} from '@/lib/profileCache';

export type PrefetchedProfilePage = Awaited<ReturnType<typeof fetchProfilePostsPage>>;

const inFlight = new Map<string, Promise<PrefetchedProfilePage | null>>();
const inflightKey = (username: string, cursor: string) => `${username.trim().toLowerCase()}|${cursor}`;

/** Thumbnail URLs only (320 px copies or posters). */
export function profileThumbnailUrls(tiles: UserPostTile[]): string[] {
  const urls: string[] = [];
  for (const tile of tiles ?? []) {
    const image = tile?.image;
    if (typeof image === 'string') {
      if (/^https?:\/\//i.test(image) && !urls.includes(image)) urls.push(image);
    } else if (image && typeof image === 'object' && typeof image.uri === 'string' && /^https?:\/\//i.test(image.uri)) {
      if (!urls.includes(image.uri)) urls.push(image.uri);
    }
  }
  return urls;
}

/** Puts the next page's thumbnails in the memory-disk image cache. */
export function prefetchProfileThumbnails(tiles: UserPostTile[]): void {
  const urls = profileThumbnailUrls(tiles);
  if (!urls.length) return;
  try {
    void Promise.resolve(Image.prefetch(urls)).catch(() => {});
  } catch {
    // Prefetch is an optimisation; a failure never blocks the grid.
  }
}

/** Fetch the page after `cursor` once, for every caller at the same time. */
export function prefetchNextProfilePage(username: string, cursor: string | null | undefined): Promise<PrefetchedProfilePage | null> {
  if (!username || !cursor) return Promise.resolve(null);
  const ready = peekPrefetchedProfilePage(username, cursor);
  if (ready) return Promise.resolve(ready as PrefetchedProfilePage);
  const key = inflightKey(username, cursor);
  const running = inFlight.get(key);
  if (running) return running;
  const task = fetchProfilePostsPage(username, cursor, PROFILE_PAGE_SIZE)
    .then((page) => {
      rememberPrefetchedProfilePage(username, cursor, { ...page, savedAt: Date.now() });
      prefetchProfileThumbnails(page.tiles);
      return page;
    })
    .catch(() => null)
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, task);
  return task;
}

/** Consume a prefetched page, or fetch it now when it is not ready. */
export function takeOrPrefetchProfilePage(username: string, cursor: string): Promise<PrefetchedProfilePage | null> {
  const ready = takePrefetchedProfilePage(username, cursor);
  if (ready) return Promise.resolve(ready as PrefetchedProfilePage);
  return prefetchNextProfilePage(username, cursor);
}
