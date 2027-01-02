/**
 * Segmented progress bars across the top of a story.
 * Finished items are full, the current item fills from `progress` (0 to 1),
 * later items are empty.
 */
import type { ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

export type StoryProgressBarProps = {
  count: number;
  index: number;
  /** Animated value from 0 to 1 for the current item. */
  progress: Animated.Value;
  top?: number;
};

export function StoryProgressBar({ count, index, progress, top = 8 }: StoryProgressBarProps) {
  const segments: ReactNode[] = [];
  for (let i = 0; i < count; i += 1) {
    const width =
      i < index
        ? '100%'
        : i === index
          ? progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] })
          : '0%';
    segments.push(
      <View key={i} style={styles.track}>
        <Animated.View style={[styles.fill, { width }]} />
      </View>
    );
  }
  return <View style={[styles.row, { top }]}>{segments}</View>;
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 8,
    right: 8,
    flexDirection: 'row',
    gap: 4,
    zIndex: 3,
    // Android needs elevation to draw this above the media layer.
    elevation: 3,
  },
  track: {
    flex: 1,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
    overflow: 'hidden',
  },
  fill: {
    height: 2,
    backgroundColor: '#FFFFFF',
  },
});
