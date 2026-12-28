import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { STORY } from '@/lib/storyTheme';

type Props = {
  count: number;
  index: number;
  /** 0 to 1 for the active bar. */
  progress: number;
  paused?: boolean;
};

/**
 * The thin bars at the top. One per story: filled bars are watched, the active
 * bar fills as the story plays, the rest stay at 35% white.
 */
export function StoryProgress({ count, index, progress }: Props) {
  // TikTok-style sleek progress bars: 2.5px on small phones, 3px otherwise.
  const { width } = useWindowDimensions();
  const barHeight = width < 380 ? 2.5 : 3;
  return (
    <View style={styles.row}>
      {Array.from({ length: Math.max(count, 1) }).map((_, i) => {
        const fill = i < index ? 1 : i === index ? Math.min(1, Math.max(0, progress)) : 0;
        return (
          <View key={i} style={[styles.track, { height: barHeight, borderRadius: barHeight / 2 }]}>
            <View
              style={[
                styles.fill,
                { width: `${fill * 100}%`, height: barHeight, borderRadius: barHeight / 2 },
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 4,
    paddingTop: 8,
  },
  track: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: STORY.progressTrack,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: STORY.progressFill,
  },
});
