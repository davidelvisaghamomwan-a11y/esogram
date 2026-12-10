/**
 * A feed post that contains a photo.
 *
 * The photo and video cards share one layout: same header, action row, caption
 * and timestamp. This wrapper marks the photo case and keeps a stable import
 * path for screens that show photos only. It renders nothing for a video-only
 * post.
 */
import type { FeedPost } from '@/lib/feed';
import type { PostLabels } from './posts/types';
import { PostCard } from './posts/PostCard';

export function PhotoPostCard({
  post,
  isVisible,
  labels,
}: {
  post: FeedPost;
  /** The card is on screen. A photo does not play, but videos nearby pause. */
  isVisible: boolean;
  labels?: Partial<PostLabels>;
}) {
  if (!post.media.some((item) => item.type === 'image')) return null;
  return <PostCard post={post} isVisible={isVisible} labels={labels} />;
}
