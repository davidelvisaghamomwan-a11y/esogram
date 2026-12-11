/**
 * Emojis tab, as a route.
 *
 * Route: /direct/t/:threadId/emojis
 * Deep links:
 *   esogram://direct/t/123/emojis
 *   https://esogram.app/direct/t/123/emojis
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function EmojisRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <Redirect href={`/direct/t/${String(threadId)}?picker=emojis`} />;
}
