/**
 * Story likes deep link: instaclone://story/:storyId/likes
 * and https://instaclone.app/story/:storyId/likes
 * Owner only — a 403 shows "Only owner can see viewers".
 */
import { StorySheetRoute } from '@/components/story/StorySheetRoute';

export default function StoryLikesScreen() {
  return <StorySheetRoute tab="likes" />;
}
