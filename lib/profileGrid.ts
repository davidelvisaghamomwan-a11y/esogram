import type { FeedPost, MediaSource } from '@/lib/feed';

/** Use a still for video posts and keep bundled assets and authenticated URLs intact. */
export function profileGridThumbnail(post: FeedPost): MediaSource {
  const first = post.media[0];
  return first?.thumbnail ?? (first?.type === 'image' ? first.url : '');
}
