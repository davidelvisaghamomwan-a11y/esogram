import { fetchPostById, fetchProfileGridPage } from '@/lib/api';
import { reelFromFeedPost, type Reel } from '@/lib/reels';

/**
 * Read the profile's own video posts.
 *
 * The grid endpoint is slim (id + thumbUrl + type), so only video tiles fetch
 * their full post before becoming a reel. Full posts and video files for
 * photo tiles are never requested.
 */
export async function loadProfileReels(
  username: string,
  isCurrent: () => boolean,
  onPage: (reels: Reel[]) => void
): Promise<void> {
  let cursor: string | null = null;
  const cursors = new Set<string>();
  const reels: Reel[] = [];
  const ids = new Set<string>();
  do {
    const page = await fetchProfileGridPage(username, cursor, 60, 'reels');
    if (!isCurrent()) return;
    for (const item of page.items) {
      if (item.type !== 'video' || ids.has(item.id)) continue;
      const post = await fetchPostById(item.id);
      if (!isCurrent()) return;
      const reel = post ? reelFromFeedPost(post) : null;
      if (reel && !ids.has(reel.id)) {
        if (typeof item.duration === 'number' && item.duration > 0) {
          reel.duration = Math.max(1, Math.round(item.duration / 1000));
        }
        // The profile grid decides pinned order and the badge, not the feed.
        reel.pinned = Boolean(item.pinned);
        reel.pinnedAt = item.pinnedAt ?? null;
        ids.add(reel.id);
        reels.push(reel);
      }
    }
    onPage([...reels]);
    cursor = page.nextCursor;
    if (cursor && cursors.has(cursor)) throw new Error('Profile page cursor repeated');
    if (cursor) cursors.add(cursor);
  } while (cursor && isCurrent());
}
