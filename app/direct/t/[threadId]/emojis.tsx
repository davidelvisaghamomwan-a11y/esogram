/**
 * Emojis tab, as a route.
 *
 * Route: /direct/t/:threadId/emojis
 * Deep links:
 *   instaclone://direct/t/123/emojis
 *   https://instaclone.app/direct/t/123/emojis
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function EmojisRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <Redirect href={`/direct/t/${String(threadId)}?picker=emojis`} />;
}
