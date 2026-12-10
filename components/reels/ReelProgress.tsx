/**
 * The reel progress line.
 *
 * Two pixels at the bottom of the screen: grey track, white fill. It shows how
 * much of the clip is left without covering the video. A reel opened from a
 * deep link shows the same line, so the position always has one meaning.
 */
import { StyleSheet, View } from 'react-native';

type Props = {
  /** 0 - 1. */
  progress: number;
  /** Paused reels keep the fill and stop moving. */
  paused?: boolean;
};

export function ReelProgress({ progress, paused = false }: Props) {
  const width = `${Math.min(100, Math.max(0, progress * 100))}%` as const;
  return (
    <View style={styles.track} pointerEvents="none" accessibilityRole="progressbar">
      <View style={[styles.fill, { width }, paused ? styles.fillPaused : null]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 2,
    backgroundColor: 'rgba(115,115,115,0.55)',
  },
  fill: {
    height: 2,
    backgroundColor: '#FFFFFF',
  },
  fillPaused: {
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
});
