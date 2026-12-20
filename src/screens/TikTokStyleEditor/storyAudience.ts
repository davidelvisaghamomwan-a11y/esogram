import type { PostAudience } from '@/lib/api';

/** Story privacy has its own server contract. Unknown post audiences cannot become public Stories. */
export function storyAudienceForPost(audience: PostAudience): 'EVERYONE' | 'CLOSE_FRIENDS' | null {
  return audience === 'EVERYONE' || audience === 'CLOSE_FRIENDS' ? audience : null;
}
