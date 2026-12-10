/**
 * Wallpaper picker for one chat.
 *
 * Route: /direct/t/:threadId/wallpaper
 * Deep links:
 *   instaclone://direct/t/123/wallpaper
 *   https://instaclone.app/direct/t/123/wallpaper
 *   instaclone://direct/wallpaper   (opens on the latest chat)
 */
import { useLocalSearchParams } from 'expo-router';
import { WallpaperScreen } from '@/components/dm/theme/WallpaperScreen';

export default function WallpaperRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <WallpaperScreen threadId={String(threadId)} />;
}
