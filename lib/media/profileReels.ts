import { fetchProfilePostsPage } from '@/lib/api';
import { reelFromFeedPost, type Reel } from '@/lib/reels';

/** Read the profile's own post pages, independent of the global Reels feed. */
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
    const page = await fetchProfilePostsPage(username, cursor, 60);
    if (!isCurrent()) return;
    for (const post of page.posts) {
      const reel = reelFromFeedPost(post);
      if (reel && !ids.has(reel.id)) {
        ids.add(reel.id);
        reels.push(reel);
      }
    }
    onPage([...reels]);
    cursor = page.cursor;
    if (cursor && cursors.has(cursor)) throw new Error('Profile page cursor repeated');
    if (cursor) cursors.add(cursor);
  } while (cursor && isCurrent());
}
