/**
 * Open the caption page in edit mode for one of your own posts.
 *
 * The caption page normally comes after the photo picker. An edit starts from a
 * post that already exists, so the link carries the post id and its words: the
 * page skips the picker and saves with PATCH /api/posts/:id instead of making a
 * new post. The words travel in the link because the home feed keeps its posts
 * in the screen, not in a store the caption page can read.
 */
import type { FeedPost } from '@/lib/feed';
import { go } from '@/utils/navigation';

/** The first picture of the post, so the editor can show it. */
function firstPicture(post: Pick<FeedPost, 'media'>): string {
  const url = post.media?.[0]?.url;
  if (typeof url === 'string') return url;
  if (url && typeof url === 'object' && typeof url.uri === 'string') return url.uri;
  return '';
}

export function openPostEditor(
  post: Pick<FeedPost, 'id' | 'caption' | 'media' | 'location' | 'locationId'>
) {
  const query = [
    `postId=${encodeURIComponent(post.id)}`,
    `caption=${encodeURIComponent(post.caption ?? '')}`,
    `thumb=${encodeURIComponent(firstPicture(post))}`,
    `location=${encodeURIComponent(post.location ?? '')}`,
    `locationId=${encodeURIComponent(post.locationId ?? '')}`,
  ].join('&');
  go(`/create/reel/caption?${query}`);
}
