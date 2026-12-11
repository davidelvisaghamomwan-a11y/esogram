/**
 * Story likes deep link: esogram://story/:storyId/likes
 * and https://esogram.app/story/:storyId/likes
 * Owner only — a 403 shows "Only owner can see viewers".
 */
import { StorySheetRoute } from '@/components/story/StorySheetRoute';

export default function StoryLikesScreen() {
  return <StorySheetRoute tab="likes" />;
}
