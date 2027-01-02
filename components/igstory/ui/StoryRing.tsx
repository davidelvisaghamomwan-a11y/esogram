/**
 * Story ring: the round border around a person's avatar.
 *  - Unseen: a colourful gradient ring (Instagram's warm gradient).
 *  - Seen: a plain grey ring.
 *  - Close friends: a green ring, the same as Instagram's close-friends ring.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type ViewStyle } from 'react-native';

const UNSEEN_COLORS = ['#F58529', '#DD2A7B', '#8134AF', '#515BD4'] as const;
const CLOSE_FRIENDS_COLOR = '#22C55E';
const SEEN_COLOR = '#6B7280';

export type StoryRingState = 'unseen' | 'seen' | 'close_friends';

export type StoryRingProps = {
  state: StoryRingState;
  /** Outer size of the ring, in pixels. */
  size?: number;
  /** Space between the ring and the avatar. */
  gap?: number;
  children: React.ReactNode;
  style?: ViewStyle;
};

export function StoryRing({ state, size = 68, gap = 3, children, style }: StoryRingProps) {
  const ringWidth = 2.5;
  const inner = size - (ringWidth + gap) * 2;
  const innerStyle = { width: inner, height: inner, borderRadius: inner / 2 };

  const inside = (
    <View style={[styles.inner, innerStyle]}>{children}</View>
  );

  if (state === 'unseen') {
    return (
      <LinearGradient
        colors={UNSEEN_COLORS}
        start={{ x: 0, y: 1 }}
        end={{ x: 1, y: 0 }}
        style={[styles.ring, { width: size, height: size, borderRadius: size / 2, padding: ringWidth }, style]}
      >
        <View style={[styles.gapRing, { borderRadius: size / 2, padding: gap }]}>{inside}</View>
      </LinearGradient>
    );
  }

  const color = state === 'close_friends' ? CLOSE_FRIENDS_COLOR : SEEN_COLOR;
  return (
    <View
      style={[
        styles.ring,
        { width: size, height: size, borderRadius: size / 2, borderWidth: ringWidth, borderColor: color, padding: gap },
        style,
      ]}
    >
      {inside}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  gapRing: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
