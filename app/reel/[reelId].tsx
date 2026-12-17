/**
 * Reel player — /reel/:reelId
 *
 * Deep link: esogram://reel/456
 *            https://esogram.app/reel/456
 *
 * Opens full screen on that reel and plays it. `?source=explore&order=a,b,c`
 * arrives from the Explore wall: the player then swipes through those reels in
 * that order, not through the main Reels feed.
 */
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';
import { ReelFeed } from '@/components/reels/ReelFeed';

export default function ReelScreen() {
  const { reelId: raw, order, from } = useLocalSearchParams<{
    reelId?: string;
    order?: string;
    /** `create` when the reel was just published: Back goes to the profile. */
    from?: string;
  }>();
  const reelId = typeof raw === 'string' ? raw : undefined;
  const reelOrder =
    typeof order === 'string' && order.length ? order.split(',').filter(Boolean) : undefined;
  const fromCreate = from === 'create';

  // Only the video player can rotate. The feed and profile lock portrait in
  // app/_layout, and this screen unlocks, then locks back when it closes.
  const { width } = useWindowDimensions();
  const allowLandscape = width >= 600;
  useEffect(() => {
    if (allowLandscape) ScreenOrientation.unlockAsync().catch(() => {});
    return () => {
      if (allowLandscape) ScreenOrientation.unlockAsync().catch(() => {});
      else ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [allowLandscape]);

  return (
    <>
      <StatusBar style="light" />
      <ReelFeed initialReelId={reelId} reelOrder={reelOrder} fromCreate={fromCreate} />
    </>
  );
}
