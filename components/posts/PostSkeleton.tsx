import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '@/lib/theme';

/**
 * Grey blocks in the shape of a post, shown while the first page loads.
 *
 * The blocks pulse between two shades, so the screen reads as "loading" rather
 * than "empty". Three of these fill a phone screen above the fold.
 */
export function PostSkeleton() {
  const theme = useTheme();
  const shimmer = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(shimmer, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer]);

  const block = { backgroundColor: theme.skeleton };

  return (
    <Animated.View
      style={[
        styles.card,
        { backgroundColor: theme.background, borderBottomColor: theme.border, opacity: shimmer },
      ]}>
      <View style={styles.header}>
        <View style={[styles.avatar, block]} />
        <View style={styles.lines}>
          <View style={[styles.line, block, { width: '46%' }]} />
          <View style={[styles.line, block, { width: '32%', marginTop: 6 }]} />
        </View>
      </View>
      <View style={[styles.media, block]} />
      <View style={styles.actions}>
        <View style={[styles.actionDot, block]} />
        <View style={[styles.actionDot, block]} />
        <View style={[styles.actionDot, block]} />
      </View>
      <View style={[styles.line, block, { width: '58%', marginLeft: 12, marginTop: 8 }]} />
      <View style={[styles.line, block, { width: '80%', marginLeft: 12, marginTop: 8 }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  lines: {
    flex: 1,
    marginLeft: 10,
  },
  line: {
    height: 10,
    borderRadius: 5,
  },
  media: {
    width: '100%',
    // The same 4:5 frame the post uses, so the feed does not jump on load.
    aspectRatio: 4 / 5,
  },
  actions: {
    flexDirection: 'row',
    gap: 18,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  actionDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
});
