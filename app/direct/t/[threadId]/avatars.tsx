/**
 * Avatars tab, as a route.
 *
 * Route: /direct/t/:threadId/avatars
 * Deep links:
 *   instaclone://direct/t/123/avatars
 *   https://instaclone.app/direct/t/123/avatars
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function AvatarsRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <Redirect href={`/direct/t/${String(threadId)}?picker=avatars`} />;
}
