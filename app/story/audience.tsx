/**
 * Story audience — /story/audience (new Story flow, MAIN).
 *
 * Who Can See Your Story. Opened after Share to Your Story, or from
 * Settings → Story controls → Who can see your story. The old audience
 * screens are replaced by StoryAudienceEveryone.
 */
import StoryAudienceEveryone from '@/src/screens/StoryAudienceEveryone';

export default function StoryAudienceRoute() {
  return <StoryAudienceEveryone />;
}
