/**
 * Quick reaction picker for one chat.
 *
 * Route: /direct/t/:threadId/emoji
 * Deep links:
 *   instaclone://direct/t/123/emoji
 *   https://instaclone.app/direct/t/123/emoji
 *   instaclone://direct/emoji   (opens on the latest chat)
 */
import { useLocalSearchParams } from 'expo-router';
import { EmojiScreen } from '@/components/dm/theme/EmojiScreen';

export default function EmojiRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <EmojiScreen threadId={String(threadId)} />;
}
