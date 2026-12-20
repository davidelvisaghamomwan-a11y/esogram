/**
 * A 60 fps slider that runs on the UI thread.
 *
 * The thumb and the white fill follow a Reanimated shared value. A parent that
 * passes `onChange` gets rounded live values through `runOnJS`; `onEnd` always
 * commits the final value. The same shared value can drive the Skia colour
 * matrix for a live filter preview.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

type Props = {
  /** Current stored value. Used to sync the shared value when it changes. */
  value: number;
  min?: number;
  max?: number;
  /** Called while dragging, with the rounded value, so live previews follow the finger. */
  onChange?: (value: number) => void;
  /** Called once when the drag ends. */
  onChangeEnd: (value: number) => void;
  /** Optional shared value owned by the parent for live Skia preview. */
  sharedValue?: SharedValue<number>;
  /** True for adjustments: fill starts at the centre and 0 is a detent. */
  bipolar?: boolean;
  /** Optional colour overrides for light sheets. */
  trackColor?: string;
  fillColor?: string;
  thumbColor?: string;
  /** Thick grey track with a white pill thumb, for the volume sliders. */
  pill?: boolean;
};

export function CustomSlider({
  value,
  min = 0,
  max = 100,
  onChange,
  onChangeEnd,
  sharedValue,
  bipolar = false,
  trackColor,
  fillColor,
  thumbColor,
  pill = false,
}: Props) {
  const localValue = useSharedValue(value);
  const progress = sharedValue ?? localValue;
  const trackWidth = useSharedValue(0);
  const startValue = useSharedValue(value);
  const lastReported = useSharedValue(Math.round(value));
  const range = max - min;
  const onChangeRef = useRef(onChange);
  const onChangeEndRef = useRef(onChangeEnd);
  onChangeRef.current = onChange;
  onChangeEndRef.current = onChangeEnd;

  const notifyChange = useCallback((next: number) => {
    onChangeRef.current?.(next);
  }, []);
  const notifyEnd = useCallback((next: number) => {
    onChangeEndRef.current(Math.round(next));
  }, []);

  // When the parent switches filter or adjustment, jump to its stored value.
  useEffect(() => {
    progress.value = value;
    lastReported.value = Math.round(value);
  }, [progress, value, min, max, lastReported]);

  // Keep the gesture stable while the parent re-renders with live values.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .onBegin(() => {
          startValue.value = progress.value;
          lastReported.value = Math.round(progress.value);
        })
        .onUpdate((event) => {
          if (trackWidth.value <= 0 || range <= 0) return;
          const next = startValue.value + (event.translationX / trackWidth.value) * range;
          let clamped = Math.max(min, Math.min(max, next));
          if (bipolar && Math.abs(clamped) < 2.5) clamped = 0;
          progress.value = clamped;
          const rounded = Math.round(clamped);
          if (rounded !== lastReported.value) {
            lastReported.value = rounded;
            runOnJS(notifyChange)(rounded);
          }
        })
        .onEnd(() => {
          runOnJS(notifyEnd)(progress.value);
        }),
    [bipolar, lastReported, max, min, notifyChange, notifyEnd, progress, range, startValue, trackWidth]
  );

  const fillStyle = useAnimatedStyle(() => {
    const width = trackWidth.value;
    if (width <= 0) return { left: 0, width: 0 };
    const ratio = Math.max(0, Math.min(1, (progress.value - min) / range));
    if (bipolar) {
      const center = 0.5;
      return {
        left: Math.min(ratio, center) * width,
        width: Math.abs(ratio - center) * width,
      };
    }
    // The pill thumb stays inside the track: the fill ends at the thumb's right edge.
    if (pill) return { left: 0, width: 22 + ratio * Math.max(0, width - 22) };
    return { left: 0, width: ratio * width };
  });

  const thumbStyle = useAnimatedStyle(() => {
    const width = trackWidth.value;
    const ratio = Math.max(0, Math.min(1, (progress.value - min) / range));
    if (pill) return { transform: [{ translateX: ratio * Math.max(0, width - 22) }] };
    return { transform: [{ translateX: ratio * width - 11 }] };
  });

  return (
    <View style={[styles.root, pill && styles.pillRoot]}>
      <GestureDetector gesture={pan}>
        <View
          style={[styles.area, pill && styles.pillArea]}
          onLayout={(event) => {
            trackWidth.value = event.nativeEvent.layout.width;
          }}>
          <View style={[styles.track, pill && styles.pillTrack, trackColor ? { backgroundColor: trackColor } : null]} />
          <Animated.View style={[styles.fill, pill && styles.pillFill, fillColor ? { backgroundColor: fillColor } : null, fillStyle]} />
          {bipolar ? <View style={styles.detent} pointerEvents="none" /> : null}
          <Animated.View style={[styles.thumb, pill && styles.pillThumb, thumbColor ? { backgroundColor: thumbColor } : null, thumbStyle]} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { height: 36, justifyContent: 'center', paddingHorizontal: 8 },
  area: { height: 36, justifyContent: 'center' },
  track: {
    height: 2,
    width: '100%',
    borderRadius: 1,
    backgroundColor: '#3A3A3C',
  },
  fill: {
    position: 'absolute',
    height: 2,
    borderRadius: 1,
    backgroundColor: '#FFFFFF',
  },
  detent: {
    position: 'absolute',
    left: '50%',
    width: 2,
    height: 6,
    marginLeft: -1,
    borderRadius: 1,
    backgroundColor: '#8E8E8E',
  },
  thumb: {
    position: 'absolute',
    left: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  pillRoot: { height: 52, paddingHorizontal: 0 },
  pillArea: { height: 48 },
  pillTrack: { height: 44, borderRadius: 12, backgroundColor: '#EFEFEF' },
  pillFill: { top: 2, height: 44, borderRadius: 12, backgroundColor: '#D9D9D9' },
  pillThumb: {
    top: 2,
    width: 22,
    height: 44,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    elevation: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
});
