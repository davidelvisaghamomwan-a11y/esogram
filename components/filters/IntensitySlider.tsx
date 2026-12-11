/**
 * Intensity slider: 32 high, sits above the tray, appears only when the
 * selected filter is not Normal. Drag left and right to fade the filter in and
 * out; the preview follows on every move.
 */
import { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { FILTER_SURFACE, FILTER_UI, type FilterSurface } from '@/config/filters';

export function IntensitySlider({
  value,
  onChange,
  surface = 'story',
  label = 'Intensity',
}: {
  value: number;
  onChange: (value: number) => void;
  surface?: FilterSurface;
  label?: string;
}) {
  const tokens = FILTER_SURFACE[surface];
  const [trackWidth, setTrackWidth] = useState(0);
  const widthRef = useRef(0);
  const valueRef = useRef(value);
  valueRef.current = value;

  const update = (x: number) => {
    const width = widthRef.current;
    if (!width) return;
    onChange(Math.max(0, Math.min(1, x / width)));
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => update(event.nativeEvent.locationX),
        onPanResponderMove: (event) => update(event.nativeEvent.locationX),
      }),
    // `update` only reads refs and the onChange prop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const onLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    widthRef.current = width;
    setTrackWidth(width);
  };

  return (
    <View
      style={styles.root}
      accessibilityRole="adjustable"
      accessibilityLabel={`${label} ${Math.round(value * 100)} percent`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: tokens.label }]}>{label}</Text>
        <Text style={[styles.value, { color: tokens.muted }]}>{Math.round(value * 100)}</Text>
      </View>
      <View style={styles.trackArea} onLayout={onLayout} {...responder.panHandlers}>
        <View style={[styles.line, { backgroundColor: tokens.track }]} />
        <View
          style={[
            styles.line,
            styles.filled,
            { width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: tokens.thumb },
          ]}
        />
        <View
          style={[
            styles.thumb,
            {
              left: Math.max(0, Math.min(1, value)) * Math.max(0, trackWidth - 18),
              backgroundColor: tokens.thumb,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: FILTER_UI.padding, paddingBottom: 4 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: FILTER_UI.intensityLabel, fontWeight: '700' },
  value: { fontSize: 11, fontWeight: '700' },
  trackArea: { height: FILTER_UI.sliderHeight, justifyContent: 'center' },
  line: { height: 4, borderRadius: 2 },
  filled: { position: 'absolute', left: 0 },
  thumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.18)',
  },
});
