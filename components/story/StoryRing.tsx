/**
 * The story ring: a thin multi-colour circle around a profile photo.
 *
 * The project has no `expo-linear-gradient` (see `components/verified/
 * BlueGradient.tsx`), so the ring paints 60 short arcs whose colours are
 * interpolated around the circle: yellow, orange, red, pink, purple and back
 * to yellow. Overlapping arcs make the colour flow, so no library is needed
 * and the ring stays one view per segment.
 *
 * A Close Friends story passes `color`, which draws a plain ring instead.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ReactNode } from 'react';

/** The Instagram colours of the ring, in order, ending where they start. */
const STOPS = ['#F9CE34', '#F58529', '#EE2A7B', '#C13584', '#6228D7', '#F9CE34'];

const SEGMENTS = 60;

function toRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mix(from: string, to: string, ratio: number): string {
  const a = toRgb(from);
  const b = toRgb(to);
  const channels = a.map((value, index) => Math.round(value + (b[index] - value) * ratio));
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

/** Colour at `ratio` (0–1) around the closed loop of stops. */
function colourAt(ratio: number): string {
  const span = STOPS.length - 1;
  const scaled = Math.min(0.9999, Math.max(0, ratio)) * span;
  const index = Math.floor(scaled);
  return mix(STOPS[index], STOPS[index + 1], scaled - index);
}

type Props = {
  /** Outer size of the ring, photo included. */
  size: number;
  /** Width of the coloured band. */
  thickness?: number;
  /** Space between the band and the photo. */
  gap?: number;
  /** The colour behind the photo, so the gap reads as a cut. */
  backgroundColor: string;
  /** A single colour: a Close Friends ring, or grey for a seen story. */
  color?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function StoryRing({
  size,
  thickness = 3,
  gap = 2,
  backgroundColor,
  color,
  children,
  style,
}: Props) {
  const radius = size / 2 - thickness / 2;
  // Arc length plus a small overlap, so the segments meet with no seam.
  const arcWidth = ((2 * Math.PI * radius) / SEGMENTS) * 1.9;
  const inner = Math.max(1, size - 2 * (thickness + gap));

  return (
    <View style={[{ width: size, height: size }, styles.center, style]}>
      {color ? (
        <View
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: thickness,
            borderColor: color,
          }}
        />
      ) : (
        Array.from({ length: SEGMENTS }).map((_, index) => {
          const turn = index / SEGMENTS;
          const degrees = turn * 360;
          const radians = (degrees * Math.PI) / 180;
          return (
            <View
              key={index}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: size / 2 + radius * Math.sin(radians) - arcWidth / 2,
                top: size / 2 - radius * Math.cos(radians) - thickness / 2,
                width: arcWidth,
                height: thickness,
                borderRadius: thickness / 2,
                backgroundColor: colourAt(turn),
                transform: [{ rotate: `${degrees}deg` }],
              }}
            />
          );
        })
      )}
      <View
        style={{
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
