/**
 * Reels — /reels (esogram://reels)
 *
 * The Reels tab: the player opens on the first reel. The tab bar comes from
 * `app/(tabs)/_layout.tsx`; this screen only asks for light status-bar icons
 * while it is the focused tab, so Home keeps dark icons on white.
 */
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ReelFeed } from '@/components/reels/ReelFeed';
import { useReelsStore } from '@/store/reelsStore';

export default function ReelsScreen() {
  const [focused, setFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void useReelsStore.getState().load();
      return () => setFocused(false);
    }, [])
  );

  return (
    <>
      {focused ? <StatusBar style="light" /> : null}
      <ReelFeed showTabBar />
    </>
  );
}
