import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  getPickerBrightnessLevel,
  PICKER_BRIGHTNESS_MAX,
  PICKER_BRIGHTNESS_MIN,
  setPickerBrightness,
  subscribePickerBrightness,
} from '@/lib/createFlowBrightness';

type Props = {
  /** Icon and active track colour; use the picker's own text colour. */
  color?: string;
  style?: StyleProp<ViewStyle>;
};

const TRACK_WIDTH = 96;
const THUMB = 18;

/**
 * Small sun slider in the gallery picker top bar. Dragging it changes the
 * preview brightness at once, remembers the choice for the next picker open,
 * and keeps the user's level when the picker closes.
 */
export function PickerBrightnessSlider({ color = '#111111', style }: Props) {
  const [level, setLevel] = useState(() => getPickerBrightnessLevel());
  const widthRef = useRef(TRACK_WIDTH);
  const startLevelRef = useRef(level);
  const levelRef = useRef(level);
  levelRef.current = level;

  useEffect(() => subscribePickerBrightness(setLevel), []);

  const applyFromRatio = (ratio: number) => {
    const next = PICKER_BRIGHTNESS_MIN + Math.max(0, Math.min(1, ratio)) * (PICKER_BRIGHTNESS_MAX - PICKER_BRIGHTNESS_MIN);
    setPickerBrightness(next);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        // Keep the drag relative to where the thumb was, so a touch on either
        // side of the thumb does not make the brightness jump.
        startLevelRef.current = levelRef.current;
      },
      onPanResponderMove: (_event, gesture) => {
        const width = Math.max(1, widthRef.current - THUMB);
        const startRatio = (startLevelRef.current - PICKER_BRIGHTNESS_MIN) / (PICKER_BRIGHTNESS_MAX - PICKER_BRIGHTNESS_MIN);
        const ratio = startRatio + gesture.dx / width;
        applyFromRatio(ratio);
      },
    })
  ).current;

  const ratio = (level - PICKER_BRIGHTNESS_MIN) / (PICKER_BRIGHTNESS_MAX - PICKER_BRIGHTNESS_MIN);
  const percent = Math.round(level * 100);

  return (
    <View style={[styles.row, style]} accessibilityLabel="Preview brightness">
      <Ionicons name="sunny-outline" size={16} color={color} />
      <View
        style={styles.trackWrap}
        onLayout={(event) => { widthRef.current = event.nativeEvent.layout.width; }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Preview brightness"
        accessibilityValue={{ min: Math.round(PICKER_BRIGHTNESS_MIN * 100), max: 100, now: percent }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          const step = 0.05;
          if (event.nativeEvent.actionName === 'increment') setPickerBrightness(level + step);
          if (event.nativeEvent.actionName === 'decrement') setPickerBrightness(level - step);
        }}
        {...responder.panHandlers}>
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: color }]} />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            { left: `${Math.round(ratio * 100)}%`, borderColor: color, transform: [{ translateX: -THUMB / 2 }] },
          ]}
        />
      </View>
      <Ionicons name="sunny" size={20} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 8,
  },
  trackWrap: {
    width: TRACK_WIDTH,
    height: 48,
    justifyContent: 'center',
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.3)',
    overflow: 'hidden',
  },
  fill: { height: 4, borderRadius: 2 },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 2,
    backgroundColor: '#FFFFFF',
  },
});
