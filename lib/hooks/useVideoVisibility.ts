import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { AppState, type ViewToken } from 'react-native';
import { useFeedVideoStore } from '@/store/feedVideoStore';

/**
 * Tells the feed which post is on screen, so only that post plays its video.
 *
 * A post counts as visible when at least half of it shows for 300ms. The id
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

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.length > 0 ? viewableItems[0].item?.id : null;
      const next = typeof first === 'string' ? first : null;
      lastVisible.current = next;
      setVisibleId(next);
      setPlaying(next);
    }
  ).current;

  // Viewability: half the card, for long enough that a fast flick plays nothing.
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
    minimumViewTime: 300,
  }).current;

  // The screen is no longer on top: nothing on it may keep playing.
  useEffect(() => {
    if (isFocused) {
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
      if (state !== 'active') {
        setVisibleId(null);
        setPlaying(null);
      }
    });
    return () => subscription.remove();
  }, [setPlaying]);

  return { visibleId, onViewableItemsChanged, viewabilityConfig };
}
