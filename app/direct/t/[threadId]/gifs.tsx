/**
 * GIFs tab, as a route.
 *
 * Route: /direct/t/:threadId/gifs
 * Deep links:
 *   esogram://direct/t/123/gifs
 *   https://esogram.app/direct/t/123/gifs
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function GifsRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <Redirect href={`/direct/t/${String(threadId)}?picker=gifs`} />;
}
