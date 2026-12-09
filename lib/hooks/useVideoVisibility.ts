import { useRef, useState } from 'react';
import type { ViewToken } from 'react-native';

/**
 * Tells the feed which post is on screen, so only that post plays its video.
 * A post counts as visible when at least half of it shows.
 */
export function useVideoVisibility() {
  const [visibleId, setVisibleId] = useState<string | null>(null);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.length > 0 ? viewableItems[0].item?.id : null;
      setVisibleId(typeof first === 'string' ? first : null);
    }
  ).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  return { visibleId, onViewableItemsChanged, viewabilityConfig };
}
