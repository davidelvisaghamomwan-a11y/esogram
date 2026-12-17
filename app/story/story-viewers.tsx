/**
 * Viewers — /story/story-viewers (new Story flow, MAIN).
 *
 * Owner-only Viewers page. Opened by swiping up on your live story in
 * StoryViewer, or by tapping the eye / viewers count. The old viewers sheet
 * routes remain for legacy deep links.
 */
import StoryViewers from '@/src/screens/StoryViewers';

export default function StoryViewersRoute() {
  return <StoryViewers />;
}
