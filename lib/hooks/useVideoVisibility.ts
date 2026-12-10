import { useEffect, useRef, useState } from 'react';
import { AppState, type ViewToken } from 'react-native';
import { useFeedVideoStore } from '@/store/feedVideoStore';

/**
 * Tells the feed which post is on screen, so only that post plays its video.
 *
 * A post counts as visible when at least half of it shows for 300ms. The id
 * goes into `feedVideoStore.currentPlayingId`, which every video card reads.
 * On Android and iOS the app going to the background clears the id, so no
 * video keeps playing behind another app.
 */
export function useVideoVisibility() {
  const [visibleId, setVisibleId] = useState<string | null>(null);
  const setPlaying = useFeedVideoStore((state) => state.setPlaying);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.length > 0 ? viewableItems[0].item?.id : null;
      const next = typeof first === 'string' ? first : null;
      setVisibleId(next);
      setPlaying(next);
    }
  ).current;

  // Viewability: half the card, for long enough that a fast flick plays nothing.
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
    minimumViewTime: 300,
  }).current;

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
