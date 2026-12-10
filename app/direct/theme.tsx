/**
 * Theme catalogue without a chat in the path. It opens on your most recent chat.
 *
 * Route: /direct/theme
 * Deep links: instaclone://direct/theme, https://instaclone.app/direct/theme
 */
import { Redirect } from 'expo-router';
import { useDmStore } from '@/store/dmStore';

export default function ThemeListRoute() {
  const threadId = useDmStore((state) => state.threads[0]?.id);
  if (!threadId) return <Redirect href="/direct/inbox" />;
  return <Redirect href={`/direct/t/${threadId}/theme`} />;
}
