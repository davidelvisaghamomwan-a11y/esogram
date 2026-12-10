/**
 * A blue gradient panel without a gradient library.
 *
 * The brief asks for a blue gradient card. The project has no
 * `expo-linear-gradient`, and adding a dependency for one card is not worth it,
 * so the panel paints 18 thin stripes whose colours are interpolated between
 * the two stops. At this size the seams are invisible and the result is a
 * normal linear gradient.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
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
  from = '#1877F2',
  to = '#0095F6',
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Top colour. */
  from?: string;
  /** Bottom colour. */
  to?: string;
}) {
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
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { overflow: 'hidden', borderRadius: 16 },
});
