/**
 * A 60 fps slider that runs on the UI thread.
 *
 * The thumb and the white fill follow a Reanimated shared value. React state
 * changes only when the finger lifts (`onEnd`, through `runOnJS`), so dragging
 * never re-renders the editor. The same shared value can drive the Skia colour
 * matrix for a live filter preview.
 */
import { useEffect } from 'react';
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
};

export function CustomSlider({
  value,
  min = 0,
  max = 100,
  onChangeEnd,
  sharedValue,
  bipolar = false,
  trackColor,
  fillColor,
  thumbColor,
}: Props) {
  const localValue = useSharedValue(value);
  const progress = sharedValue ?? localValue;
  const trackWidth = useSharedValue(0);
  const startValue = useSharedValue(value);
  const range = max - min;

  // When the parent switches filter or adjustment, jump to its stored value.
  useEffect(() => {
    progress.value = value;
  }, [progress, value, min, max]);

  const finish = (next: number) => {
    onChangeEnd(Math.round(next));
  };

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      startValue.value = progress.value;
    })
    .onUpdate((event) => {
      if (trackWidth.value <= 0 || range <= 0) return;
      const next = startValue.value + (event.translationX / trackWidth.value) * range;
      let clamped = Math.max(min, Math.min(max, next));
      if (bipolar && Math.abs(clamped) < 2.5) clamped = 0;
      progress.value = clamped;
    })
    .onEnd(() => {
      runOnJS(finish)(progress.value);
    });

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
    return { left: 0, width: ratio * width };
  });

  const thumbStyle = useAnimatedStyle(() => {
    const width = trackWidth.value;
    const ratio = Math.max(0, Math.min(1, (progress.value - min) / range));
    return { transform: [{ translateX: ratio * width - 11 }] };
  });

  return (
    <View style={styles.root}>
      <GestureDetector gesture={pan}>
        <View
          style={styles.area}
          onLayout={(event) => {
            trackWidth.value = event.nativeEvent.layout.width;
          }}>
          <View style={[styles.track, trackColor ? { backgroundColor: trackColor } : null]} />
          <Animated.View style={[styles.fill, fillColor ? { backgroundColor: fillColor } : null, fillStyle]} />
          {bipolar ? <View style={styles.detent} pointerEvents="none" /> : null}
          <Animated.View style={[styles.thumb, thumbColor ? { backgroundColor: thumbColor } : null, thumbStyle]} />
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
});
