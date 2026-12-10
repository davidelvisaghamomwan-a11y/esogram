/**
 * Reel comments — /reel/:reelId/comments
 *
 * Deep link: instaclone://reel/456/comments
 *
 * Opens the player on the reel with the comment sheet already up, which is what
 * a notification or a shared comment link should show.
 */
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams } from 'expo-router';
import { ReelFeed } from '@/components/reels/ReelFeed';

export default function ReelCommentsScreen() {
  const { reelId: raw } = useLocalSearchParams<{ reelId?: string }>();
  const reelId = typeof raw === 'string' ? raw : undefined;

  return (
    <>
      <StatusBar style="light" />
      <ReelFeed initialReelId={reelId} initialSheet="comments" />
    </>
  );
}
