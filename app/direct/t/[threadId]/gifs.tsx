/**
 * GIFs tab, as a route.
 *
 * Route: /direct/t/:threadId/gifs
 * Deep links:
 *   instaclone://direct/t/123/gifs
 *   https://instaclone.app/direct/t/123/gifs
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function GifsRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <Redirect href={`/direct/t/${String(threadId)}?picker=gifs`} />;
}
