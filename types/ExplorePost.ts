import type { FeedPost } from '@/lib/feed';

export type ExplorePost = {
  id: string;
  post?: FeedPost;
  mediaUrl: string;
  isReel: boolean;
  isCarousel: boolean;
  likesCount: number;
  createdAt: string | number | Date;
};
