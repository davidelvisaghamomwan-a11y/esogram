/**
 * Emoji catalogue without a chat in the path. It opens on your most recent chat.
 *
 * Route: /direct/emoji
 * Deep links: instaclone://direct/emoji, https://instaclone.app/direct/emoji
 */
import { Redirect } from 'expo-router';
import { useDmStore } from '@/store/dmStore';

export default function EmojiListRoute() {
  const threadId = useDmStore((state) => state.threads[0]?.id);
  if (!threadId) return <Redirect href="/direct/inbox" />;
  return <Redirect href={`/direct/t/${threadId}/emoji`} />;
}
