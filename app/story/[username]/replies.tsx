/**
 * Story replies deep link: esogram://story/:storyId/replies
 * and https://esogram.app/story/:storyId/replies
 * Owner only — a 403 shows "Only owner can see viewers".
 */
import { StorySheetRoute } from '@/components/story/StorySheetRoute';

export default function StoryRepliesScreen() {
  return <StorySheetRoute tab="replies" />;
}
