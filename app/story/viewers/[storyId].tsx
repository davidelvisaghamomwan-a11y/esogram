/**
 * Legacy viewers path: /story/viewers/:storyId.
 *
 * The sheet now lives under the story, so an old link (or an older build's
 * share) redirects to /story/:storyId/viewers. The privacy check happens in
 * the new route; this file never renders a name.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function LegacyStoryViewersScreen() {
  const params = useLocalSearchParams<{ storyId?: string }>();
  const storyId = typeof params.storyId === 'string' ? params.storyId : '';
  return <Redirect href={`/story/${storyId}/viewers`} />;
}
