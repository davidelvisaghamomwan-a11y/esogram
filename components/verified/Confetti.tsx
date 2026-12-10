/**
 * A short confetti burst for a successful subscription.
 *
 * It uses one Animated value for every piece and the native driver, so no extra
 * package is needed and the JS thread stays free during the navigation.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';

const COLORS = ['#0095F6', '#7C3AED', '#FFD166', '#FF3040', '#22C55E', '#FFFFFF'];

export function Confetti({ visible }: { visible: boolean }) {
  const { height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;

  const pieces = useMemo(
    () =>
      Array.from({ length: 30 }, (_, index) => ({
        id: index,
        left: (index * 37) % 100,
        drift: ((index * 53) % 120) - 60,
        delay: (index % 6) * 30,
        rotate: 360 + (index % 5) * 140,
        color: COLORS[index % COLORS.length],
        width: 5 + (index % 3) * 2,
        height: 8 + (index % 4) * 3,
      })),
    []
  );

  useEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 1500,
      useNativeDriver: true,
    }).start();
  }, [progress, visible]);

  if (!visible) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((piece) => (
        <Animated.View
          key={piece.id}
          style={[
            styles.piece,
            {
              left: `${piece.left}%`,
              top: -24,
              width: piece.width,
              height: piece.height,
              backgroundColor: piece.color,
              opacity: progress.interpolate({
                inputRange: [0, 0.78, 1],
                outputRange: [1, 1, 0],
              }),
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-24 - piece.delay, height * 0.75],
                  }),
                },
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, piece.drift],
                  }),
                },
                {
                  rotate: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0deg', `${piece.rotate}deg`],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  piece: { position: 'absolute', borderRadius: 2 },
});
