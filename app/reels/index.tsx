/**
 * Reels — /reels (instaclone://reels)
 *
 * The Reels tab: the player opens on the first reel and the translucent tab bar
 * stays visible, so Feed and Profile are one tap away without leaving Reels.
 */
import { StatusBar } from 'expo-status-bar';
import { ReelFeed } from '@/components/reels/ReelFeed';

export default function ReelsScreen() {
  return (
    <>
      <StatusBar style="light" />
      <ReelFeed showTabBar />
    </>
  );
}
