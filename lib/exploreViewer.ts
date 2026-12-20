/**
 * Search/Explore tap rules.
 *
 * The grid mixes photos and videos from different profiles. A tap keeps the
 * grid order so the viewer can swipe through it:
 *   - a photo tile opens the photo viewer at that post and pages through the
 *     grid's photo tiles only;
 *   - a video tile opens the Reels player at that reel and pages through the
 *     grid's video tiles only. A video never opens as a normal post.
 */
import type { FeedPost } from './feed';
import type { ExplorePost } from '../types/ExplorePost';

function uniqueIds(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

/** Photo tiles in grid order, as post ids. Video tiles are left out. */
export function explorePhotoOrder(tiles: ExplorePost[]): string[] {
  return uniqueIds(tiles.filter((tile) => !tile.isReel).map((tile) => tile.id));
}

/** Video tiles in grid order, as reel ids. Photo tiles are left out. */
export function exploreReelOrder(tiles: ExplorePost[]): string[] {
  return uniqueIds(tiles.filter((tile) => tile.isReel).map((tile) => tile.id));
}

function orderQuery(ids: string[]): string {
  return ids.length ? `&order=${ids.map(encodeURIComponent).join(',')}` : '';
}

/**
 * Route for a grid tap. Photo -> `/post/:id?from=explore&order=...`,
 * video -> `/reel/:id?source=explore&order=...`. The tapped tile is always in
 * the order, even when the caller has no full grid list.
 */
export function exploreOpenPath(tile: ExplorePost, tiles: ExplorePost[] = []): string {
  const id = encodeURIComponent(tile.id);
  const list = tiles.length ? tiles : [tile];
  if (tile.isReel) {
    const reels = exploreReelOrder(list);
    const order = reels.includes(tile.id) ? reels : [tile.id, ...reels];
    return `/reel/${id}?source=explore${orderQuery(order)}`;
  }
  const photos = explorePhotoOrder(list);
  const order = photos.includes(tile.id) ? photos : [tile.id, ...photos];
  return `/post/${id}?from=explore${orderQuery(order)}`;
}

/**
 * The photo viewer pages, in grid order. Missing or video entries are skipped,
 * so a video can never open inside the photo viewer. `index` is the page of
 * the tapped post, or -1 when the tapped post is not a cached photo.
 */
export function orderPhotoPosts(
  cachedPosts: Record<string, FeedPost>,
  order: string[] | undefined,
  tappedId: string
): { posts: FeedPost[]; index: number } {
  if (!order?.length) return { posts: [], index: -1 };
  const posts: FeedPost[] = [];
  const seen = new Set<string>();
  for (const id of order) {
    if (seen.has(id)) continue;
    const post = cachedPosts[id];
    if (!post) continue;
    if (post.media[0]?.type === 'video') continue;
    seen.add(id);
    posts.push(post);
  }
  return { posts, index: posts.findIndex((post) => post.id === tappedId) };
}

type OrderReelsInput<T> = {
  /** Reels the store already shows, in display order. */
  visible: T[];
  /** Reel ids in Search/Explore grid order. */
  order: string[] | undefined;
  /** Video posts remembered from the grid, by post id. */
  cachedPosts: Record<string, FeedPost>;
  getId: (reel: T) => string;
  toReel: (post: FeedPost) => T | null;
  /** False hides a blocked or private cached post. */
  canShow?: (post: FeedPost) => boolean;
};

/**
 * Reels for the player in the Explore grid order. Grid videos that are not in
 * the main Reels store are built from the cached grid posts. Unknown ids are
 * skipped; when the order gives no reel, the normal feed is kept.
 */
export function orderReels<T>({ visible, order, cachedPosts, getId, toReel, canShow }: OrderReelsInput<T>): T[] {
  if (!order?.length) return visible;
  const known = new Map(visible.map((reel) => [getId(reel), reel]));
  const result: T[] = [];
  const seen = new Set<string>();
  for (const id of order) {
    if (seen.has(id)) continue;
    const existing = known.get(id);
    if (existing) {
      seen.add(id);
      result.push(existing);
      continue;
    }
    const cached = cachedPosts[id];
    if (!cached || !cached.media.some((media) => media.type === 'video')) continue;
    if (canShow && !canShow(cached)) continue;
    const reel = toReel(cached);
    if (!reel) continue;
    seen.add(id);
    result.push(reel);
  }
  return result.length ? result : visible;
}
