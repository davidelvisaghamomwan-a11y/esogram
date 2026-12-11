/**
 * Quick reaction picker for one chat.
 *
 * Route: /direct/t/:threadId/emoji
 * Deep links:
 *   esogram://direct/t/123/emoji
 *   https://esogram.app/direct/t/123/emoji
 *   esogram://direct/emoji   (opens on the latest chat)
 */
import { useLocalSearchParams } from 'expo-router';
import { EmojiScreen } from '@/components/dm/theme/EmojiScreen';

export default function EmojiRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <EmojiScreen threadId={String(threadId)} />;
}
