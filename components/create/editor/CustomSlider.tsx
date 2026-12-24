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
import { SMALL_SLIDER_THUMB, SMALL_SLIDER_TRACK } from '@/lib/sliderGeometry';

type Props = {
  /** Current stored value. Used to sync the shared value when it changes. */
  value: number;
  min?: number;
  max?: number;
  /** Snap step. Use 0.1 for time in seconds; the default is 1. */
  step?: number;
  /** Called while touching or dragging, with the snapped value, so live previews follow the finger. */
  onChange?: (value: number) => void;
  onInteractionChange?: (active: boolean) => void;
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
  disabled?: boolean;
  label?: string;
};

export function CustomSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  onInteractionChange,
  onChangeEnd,
  sharedValue,
  bipolar = false,
  trackColor,
  fillColor,
  thumbColor,
  pill = false,
  disabled = false,
  label,
}: Props) {
  const localValue = useSharedValue(value);
  const progress = sharedValue ?? localValue;
  const trackWidth = useSharedValue(0);
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const lastReported = useSharedValue(Math.round(value / safeStep));
  const range = max - min;
  const stepRef = useRef(safeStep);
  const onChangeRef = useRef(onChange);
  const onChangeEndRef = useRef(onChangeEnd);
  const interactionRef = useRef(onInteractionChange);
  interactionRef.current = onInteractionChange;
  const notifyInteraction = useCallback((active: boolean) => interactionRef.current?.(active), []);
  stepRef.current = safeStep;
  onChangeRef.current = onChange;
  onChangeEndRef.current = onChangeEnd;

  const notifyChange = useCallback((next: number) => {
    onChangeRef.current?.(next);
  }, []);
  const notifyEnd = useCallback((next: number) => {
    const unit = Math.round(next / stepRef.current);
    onChangeEndRef.current(Math.round(unit * stepRef.current * 1000) / 1000);
  }, []);

  // When the parent switches filter or adjustment, jump to its stored value.
  useEffect(() => {
    progress.value = value;
    lastReported.value = Math.round(value / safeStep);
  }, [progress, value, min, max, safeStep, lastReported]);

  // Keep the gesture stable while the parent re-renders with live values.
  // The touch x position sets the value, so a tap on the track jumps there
  // and a drag follows the finger from any point on the track.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .minDistance(0)
        .hitSlop({ top: 8, bottom: 8, left: 8, right: 8 })
        .shouldCancelWhenOutside(false)
        .onBegin((event) => {
          runOnJS(notifyInteraction)(true);
          if (trackWidth.value <= 0 || range <= 0) return;
          const ratio = Math.max(0, Math.min(1, event.x / trackWidth.value));
          let next = min + ratio * range;
          if (bipolar && Math.abs(next) < 2.5) next = 0;
          let clamped = Math.max(min, Math.min(max, Math.round(next / safeStep) * safeStep));
          if (bipolar && Math.abs(clamped) < 2.5) clamped = 0;
          progress.value = clamped;
          const unit = Math.round(clamped / safeStep);
          lastReported.value = unit;
          runOnJS(notifyChange)(Math.round(unit * safeStep * 1000) / 1000);
        })
        .onUpdate((event) => {
          if (trackWidth.value <= 0 || range <= 0) return;
          const ratio = Math.max(0, Math.min(1, event.x / trackWidth.value));
          let next = min + ratio * range;
          if (bipolar && Math.abs(next) < 2.5) next = 0;
          let clamped = Math.max(min, Math.min(max, Math.round(next / safeStep) * safeStep));
          if (bipolar && Math.abs(clamped) < 2.5) clamped = 0;
          progress.value = clamped;
          const unit = Math.round(clamped / safeStep);
          if (unit !== lastReported.value) {
            lastReported.value = unit;
            runOnJS(notifyChange)(Math.round(unit * safeStep * 1000) / 1000);
          }
        })
        .onEnd(() => {
          runOnJS(notifyEnd)(progress.value);
        })
        .onFinalize(() => runOnJS(notifyInteraction)(false)),
    [bipolar, disabled, lastReported, max, min, notifyChange, notifyEnd, notifyInteraction, progress, range, safeStep, trackWidth]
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
    if (pill) return { left: 0, width: 18 + ratio * Math.max(0, width - 18) };
    return { left: 0, width: ratio * width };
  });

  const thumbStyle = useAnimatedStyle(() => {
    const width = trackWidth.value;
    const ratio = Math.max(0, Math.min(1, (progress.value - min) / range));
    if (pill) return { transform: [{ translateX: ratio * Math.max(0, width - 18) }] };
    return { transform: [{ translateX: ratio * width - 11 }] };
  });

  return (
    <View style={[styles.root, pill && styles.pillRoot]}
      accessibilityLabel={label}
      accessibilityRole={label ? 'adjustable' : undefined}
      aria-disabled={label ? disabled : undefined}
      aria-valuemin={label ? min : undefined}
      aria-valuemax={label ? max : undefined}
      aria-valuenow={label ? value : undefined}
      accessibilityActions={label && !disabled ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
      onAccessibilityAction={label && !disabled ? ({ nativeEvent }) => {
        if (nativeEvent.actionName !== 'increment' && nativeEvent.actionName !== 'decrement') return;
        const direction = nativeEvent.actionName === 'increment' ? 1 : -1;
        const next = Math.min(max, Math.max(min, value + direction * safeStep));
        onChange?.(next);
        onChangeEnd(next);
      } : undefined}>
      <GestureDetector gesture={pan}>
        <View
          style={[styles.area, pill && styles.pillArea]}
          onLayout={(event) => {
            trackWidth.value = event.nativeEvent.layout.width;
          }}>
          <View style={[styles.track, pill && styles.pillTrack, trackColor ? { backgroundColor: trackColor } : null]} />
          {value > min || !pill ? <Animated.View style={[styles.fill, pill && styles.pillFill, fillColor ? { backgroundColor: fillColor } : null, fillStyle]} /> : null}
          {bipolar ? <View style={styles.detent} pointerEvents="none" /> : null}
          <Animated.View style={[styles.thumb, pill && styles.pillThumb, thumbColor ? { backgroundColor: thumbColor } : null, thumbStyle]} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { height: 48, justifyContent: 'center', paddingHorizontal: 8 },
  area: { height: 48, justifyContent: 'center' },
  track: {
    height: SMALL_SLIDER_TRACK,
    width: '100%',
    borderRadius: SMALL_SLIDER_TRACK / 2,
    backgroundColor: '#3A3A3C',
  },
  fill: {
    position: 'absolute',
    height: SMALL_SLIDER_TRACK,
    borderRadius: SMALL_SLIDER_TRACK / 2,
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
    width: SMALL_SLIDER_THUMB,
    height: SMALL_SLIDER_THUMB,
    borderRadius: SMALL_SLIDER_THUMB / 2,
    backgroundColor: '#FFFFFF',
  },
  pillRoot: { height: 40, paddingHorizontal: 0 },
  pillArea: { height: 40 },
  pillTrack: { height: 40, borderRadius: 10, backgroundColor: '#F1F1F1' },
  pillFill: { top: 0, height: 40, borderRadius: 10, backgroundColor: '#D9D9D9' },
  pillThumb: {
    top: 0,
    width: 18,
    height: 40,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    elevation: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
});
