import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { AppState, type ViewToken } from 'react-native';
import { useFeedVideoStore } from '@/store/feedVideoStore';

/**
 * Tells the feed which post is on screen, so only that post plays its video.
 *
 * A post counts as visible when it covers at least 60% of the feed viewport
 * for 100ms. Feed video cards are taller than the screen, so a share of the
 * viewport (not a share of the item) decides which card is on screen. The id
 * goes into `feedVideoStore.currentPlayingId`, which every video card reads.
 *
 * The id is cleared when the screen loses focus, so leaving Home (another tab,
 * Search, a profile) stops its video. It is cleared in the background too, so
 * no video keeps playing behind another app. When the screen comes back, the
 * last visible post owns the video again.
 */
export function useVideoVisibility() {
  const [visibleId, setVisibleId] = useState<string | null>(null);
  const setPlaying = useFeedVideoStore((state) => state.setPlaying);
  const isFocused = useIsFocused();
  const lastVisible = useRef<string | null>(null);
  const focused = useRef(isFocused);
  focused.current = isFocused;
  const appActive = useRef(AppState.currentState == null || AppState.currentState === 'active');

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.length > 0 ? viewableItems[0].item?.id : null;
      const next = typeof first === 'string' ? first : null;
      lastVisible.current = next;
      const playing = focused.current && appActive.current ? next : null;
      setVisibleId(playing);
      setPlaying(playing);
    }
  ).current;

  // Viewability: most of the viewport, for long enough that a fast flick plays nothing.
  const viewabilityConfig = useRef({
    viewAreaCoveragePercentThreshold: 60,
    minimumViewTime: 100,
  }).current;

  // The screen is no longer on top: nothing on it may keep playing.
  useEffect(() => {
    if (isFocused && appActive.current) {
      if (lastVisible.current) {
        setVisibleId(lastVisible.current);
        setPlaying(lastVisible.current);
      }
      return;
    }
    setVisibleId(null);
    setPlaying(null);
  }, [isFocused, setPlaying]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      appActive.current = state === 'active';
      const next = appActive.current && focused.current ? lastVisible.current : null;
      setVisibleId(next);
      setPlaying(next);
    });
    return () => subscription.remove();
  }, [setPlaying]);

  return { visibleId, onViewableItemsChanged, viewabilityConfig };
}
