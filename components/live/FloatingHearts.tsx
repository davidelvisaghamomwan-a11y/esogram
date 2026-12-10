/**
 * Hearts that float up and fade.
 *
 * A tap on the heart button adds one heart; a double tap on the video adds a
 * big one. Each heart is its own `Animated.View`, so they run in parallel and
 * the list never blocks the video. Scale and sideways drift are random, which
 * is what makes the stream feel busy.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

export type HeartSeed = {
  id: string;
  emoji: string;
  big: boolean;
  /** Left position as a percentage, so it works on every screen width. */
  left: number;
};

/** Adds and removes hearts. Keeps the last 16 so memory stays flat. */
export function useFloatingHearts() {
  const [hearts, setHearts] = useState<HeartSeed[]>([]);

  const push = useCallback((emoji = '❤️', big = false) => {
    const seed: HeartSeed = {
      id: `heart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      big,
      left: 6 + Math.random() * 76,
    };
    setHearts((current) => [...current.slice(-15), seed]);
  }, []);

  const remove = useCallback((id: string) => {
    setHearts((current) => current.filter((heart) => heart.id !== id));
  }, []);

  return { hearts, push, remove };
}

function FloatingHeart({ heart, onDone }: { heart: HeartSeed; onDone: (id: string) => void }) {
  const progress = useRef(new Animated.Value(0)).current;
  const drift = useRef((Math.random() - 0.5) * 60).current;
  const scaleTo = useRef(heart.big ? 2.4 : 0.85 + Math.random() * 0.6).current;

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: heart.big ? 2200 : 1700 + Math.random() * 500,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) onDone(heart.id);
    });
    return () => animation.stop();
  }, [heart.big, heart.id, onDone, progress]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.heart,
        heart.big ? styles.heartBig : null,
        {
          left: `${heart.left}%`,
          opacity: progress.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0, 1, 0] }),
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, heart.big ? -320 : -230] }) },
            { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, drift] }) },
            { scale: progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, scaleTo, scaleTo * 0.9] }) },
          ],
        },
      ]}>
      <Text style={heart.big ? styles.emojiBig : styles.emoji}>{heart.emoji}</Text>
    </Animated.View>
  );
}

/** Sits above the comment bar, on the right, like Instagram's hearts. */
export function FloatingHearts({
  hearts,
  onDone,
}: {
  hearts: HeartSeed[];
  onDone: (id: string) => void;
}) {
  return (
    <View pointerEvents="none" style={styles.layer}>
      {hearts.map((heart) => (
        <FloatingHeart key={heart.id} heart={heart} onDone={onDone} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject },
  heart: { position: 'absolute', bottom: 120, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  heartBig: { bottom: 160, width: 96, height: 96 },
  emoji: { fontSize: 28 },
  emojiBig: { fontSize: 76 },
});
