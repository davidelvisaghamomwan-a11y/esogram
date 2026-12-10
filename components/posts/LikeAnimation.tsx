import { useEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { Icon } from '@/components/Icon';

type Props = {
  /** Bump this value to replay the burst. */
  trigger: number;
};

/**
 * The big white heart on a double tap.
 *
 * Scale goes 0 -> 1.2 -> 1 and the whole heart fades out, so the burst reads
 * as one quick beat: it is centred on the photo, never on the whole card.
 */
export function LikeAnimation({ trigger }: Props) {
  const scale = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!trigger) return;
    scale.setValue(0);
    opacity.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.spring(scale, {
          toValue: 1.2,
          speed: 50,
          bounciness: 0,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          speed: 20,
          bounciness: 10,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.delay(420),
        Animated.timing(opacity, { toValue: 0, duration: 320, useNativeDriver: true }),
      ]),
    ]).start();
  }, [trigger, scale, opacity]);

  if (!trigger) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.burst, { opacity, transform: [{ scale }] }]}>
      <Icon name="heart-filled" size={96} color="#FFFFFF" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  burst: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
