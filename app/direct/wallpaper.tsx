/**
 * Wallpaper catalogue without a chat in the path. It opens on your most recent chat.
 *
 * Route: /direct/wallpaper
 * Deep links: instaclone://direct/wallpaper, https://instaclone.app/direct/wallpaper
 */
import { Redirect } from 'expo-router';
import { useDmStore } from '@/store/dmStore';

export default function WallpaperListRoute() {
  const threadId = useDmStore((state) => state.threads[0]?.id);
  if (!threadId) return <Redirect href="/direct/inbox" />;
  return <Redirect href={`/direct/t/${threadId}/wallpaper`} />;
}
