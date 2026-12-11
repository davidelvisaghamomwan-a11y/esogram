/**
 * Chat theme picker for one chat.
 *
 * Route: /direct/t/:threadId/theme
 * Deep links:
 *   esogram://direct/t/123/theme
 *   https://esogram.app/direct/t/123/theme
 *   esogram://direct/theme   (opens on the latest chat)
 */
import { useLocalSearchParams } from 'expo-router';
import { ThemeScreen } from '@/components/dm/theme/ThemeScreen';

export default function ChatThemeRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <ThemeScreen threadId={String(threadId)} />;
}
