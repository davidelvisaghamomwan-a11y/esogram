/** A plain React Native slider used by trim, intensity and volume controls. */
import { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { clamp } from '../utils/format';

type Props = {
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  onComplete?: (value: number) => void;
  accent?: string;
};

export function Slider({ value, min = 0, max = 100, onChange, onComplete, accent = colors.primary }: Props) {
  const [width, setWidth] = useState(0);
  const dragStart = useRef(value);
  const lastValue = useRef(value);
  const latest = useRef({ min, max, width, onChange, onComplete });
  latest.current = { min, max, width, onChange, onComplete };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const current = latest.current;
          if (current.width <= 0) return;
          const next =
            current.min +
            clamp(event.nativeEvent.locationX / current.width, 0, 1) * (current.max - current.min);
          dragStart.current = next;
          lastValue.current = next;
          current.onChange(next);
        },
        onPanResponderMove: (_event, gesture) => {
          const current = latest.current;
          if (current.width <= 0) return;
          const next = clamp(
            dragStart.current + (gesture.dx / current.width) * (current.max - current.min),
            current.min,
            current.max
          );
          lastValue.current = next;
          current.onChange(next);
        },
        onPanResponderRelease: () => {
          latest.current.onComplete?.(lastValue.current);
        },
        onPanResponderTerminate: () => {
          latest.current.onComplete?.(lastValue.current);
        },
      }),
    []
  );

  const pct = max > min ? clamp((value - min) / (max - min), 0, 1) * 100 : 0;

  return (
    <View
      style={styles.wrap}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      {...pan.panHandlers}
      accessibilityRole="adjustable"
      accessibilityValue={{ min, max, now: Math.round(value) }}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: accent }]} />
      </View>
      <View
        pointerEvents="none"
        style={[styles.thumb, { left: `${pct}%`, backgroundColor: accent }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 36,
    justifyContent: 'center',
    marginHorizontal: 8,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8,
    top: 10,
  },
});
