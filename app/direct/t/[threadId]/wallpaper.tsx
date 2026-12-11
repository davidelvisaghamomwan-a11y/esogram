/**
 * Wallpaper picker for one chat.
 *
 * Route: /direct/t/:threadId/wallpaper
 * Deep links:
 *   esogram://direct/t/123/wallpaper
 *   https://esogram.app/direct/t/123/wallpaper
 *   esogram://direct/wallpaper   (opens on the latest chat)
 */
import { useLocalSearchParams } from 'expo-router';
import { WallpaperScreen } from '@/components/dm/theme/WallpaperScreen';

export default function WallpaperRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <WallpaperScreen threadId={String(threadId)} />;
}
