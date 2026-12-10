/**
 * Reel player — /reel/:reelId
 *
 * Deep link: instaclone://reel/456
 *            https://instaclone.app/reel/456
 *
 * Opens full screen on that reel and plays it. `?source=explore&order=a,b,c`
 * arrives from the Explore wall: the player then swipes through those reels in
 * that order, not through the main Reels feed.
 */
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ReelFeed } from '@/components/reels/ReelFeed';

export default function ReelScreen() {
  const { reelId: raw, order } = useLocalSearchParams<{ reelId?: string; order?: string }>();
  const reelId = typeof raw === 'string' ? raw : undefined;
  const reelOrder =
    typeof order === 'string' && order.length ? order.split(',').filter(Boolean) : undefined;

  // Only the video player can rotate. The feed and profile lock portrait in
  // app/_layout, and this screen unlocks, then locks back when it closes.
  useEffect(() => {
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <ReelFeed initialReelId={reelId} reelOrder={reelOrder} />
    </>
  );
}
