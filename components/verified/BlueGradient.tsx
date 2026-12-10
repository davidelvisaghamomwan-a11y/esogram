/**
 * The blue-to-purple verified card, without a gradient library.
 *
 * The project has no `expo-linear-gradient`, so the panel paints 18 thin
 * stripes whose colours are interpolated between the two stops. A slow white
 * sheen moves across the card (`shimmer`) to make it feel premium, like Meta
 * Verified. No layout change and no extra package.
 */
import { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { ReactNode } from 'react';

function toRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((char) => char + char)
          .join('')
      : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function mix(from: string, to: string, ratio: number): string {
  const a = toRgb(from);
  const b = toRgb(to);
  const channels = a.map((value, index) => Math.round(value + (b[index] - value) * ratio));
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

const STEPS = 18;

export function BlueGradient({
  children,
  style,
  from = '#0095F6',
  to = '#7C3AED',
  shimmer = true,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Top colour. */
  from?: string;
  /** Bottom colour. */
  to?: string;
  /** Slow white sweep across the card. */
  shimmer?: boolean;
}) {
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!shimmer) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, {
          toValue: 1,
          duration: 2200,
          useNativeDriver: true,
        }),
        Animated.delay(1600),
        Animated.timing(sweep, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer, sweep]);

  return (
    <View style={[styles.panel, style]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {Array.from({ length: STEPS }, (_, index) => (
          <View
            key={index}
            style={{
              flex: 1,
              backgroundColor: mix(from, to, index / (STEPS - 1)),
            }}
          />
        ))}
      </View>
      {shimmer ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sheen,
            {
              transform: [
                { translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-180, 620] }) },
                { rotate: '18deg' },
              ],
            },
          ]}
        />
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { overflow: 'hidden', borderRadius: 16 },
  sheen: {
    position: 'absolute',
    top: -80,
    bottom: -80,
    width: 70,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
});
