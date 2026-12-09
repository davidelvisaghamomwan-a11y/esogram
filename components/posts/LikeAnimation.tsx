import { useEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { Icon } from '@/components/Icon';

type Props = {
  /** Bump this value to replay the burst. */
  trigger: number;
};

/** The big white heart on a double tap. It fades in and out over 1 second. */
export function LikeAnimation({ trigger }: Props) {
  const scale = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!trigger) return;
    scale.setValue(0.4);
    opacity.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.12, duration: 170, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 120, useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }),
        Animated.delay(380),
        Animated.timing(opacity, { toValue: 0, duration: 420, useNativeDriver: true }),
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
