/**
 * Stickers tab, as a route.
 *
 * Route: /direct/t/:threadId/stickers
 * Deep links:
 *   instaclone://direct/t/123/stickers
 *   https://instaclone.app/direct/t/123/stickers
 *
 * It opens the chat with `?picker=stickers`; the picker is a sheet over the
 * conversation, never a screen of its own.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function StickersRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <Redirect href={`/direct/t/${String(threadId)}?picker=stickers`} />;
}
