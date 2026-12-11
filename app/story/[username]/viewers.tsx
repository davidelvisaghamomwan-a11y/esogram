/**
 * Story viewers deep link: esogram://story/:storyId/viewers
 * and https://esogram.app/story/:storyId/viewers
 * Owner only — a 403 shows "Only owner can see viewers".
 */
import { StorySheetRoute } from '@/components/story/StorySheetRoute';

export default function StoryViewersScreen() {
  return <StorySheetRoute tab="viewers" />;
}
