/**
 * A feed post that contains a video.
 *
 * The photo card and the video card share one layout on purpose: same header,
 * same action row, same caption. This wrapper marks the video case and keeps
 * the old import path (`@/components/VideoPostCard`) available for screens that
 * want a video-only card. It renders nothing for a photo-only post.
 */
import type { FeedPost } from '@/lib/feed';
import type { PostLabels } from './posts/types';
import { PostCard } from './posts/PostCard';

export function VideoPostCard({
  post,
  isVisible,
  labels,
}: {
  post: FeedPost;
  /** True when this card is the visible one; only then does the video play. */
  isVisible: boolean;
  labels?: Partial<PostLabels>;
}) {
  if (!post.media.some((item) => item.type === 'video')) return null;
  return <PostCard post={post} isVisible={isVisible} labels={labels} />;
}
