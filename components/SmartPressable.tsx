/**
 * SmartPressable — the app-wide instant-touch button.
 *
 * A drop-in replacement for React Native's `Pressable`:
 *   - scale 0.96 + opacity 0.82 start on PRESS-IN (40 ms, under 50 ms), not on
 *     release, so every button, icon and tab answers the finger at once
 *   - the release animation is short (90 ms), so fast taps never look stuck
 *   - optional light haptic on press-in (`haptic="light" | "selection" | "success"`)
 *   - a light haptic fires when a long press opens a menu
 *   - `touchSize` adds hitSlop around a small icon to reach 44 x 44
 *
 * Layout and colours do not change: only `transform` and `opacity` animate.
 * The animation runs on the UI thread through Reanimated, so JS work during
 * navigation or list scrolling never delays the press feedback.
 */
import { forwardRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { playHaptic, type HapticKind } from '@/lib/haptics';
import {
  PRESS_IN_MS,
  PRESS_OPACITY,
  PRESS_OUT_MS,
  PRESS_SCALE,
  resolveHitSlop,
  type HitSlopInput,
} from '@/lib/smartTouch';

export type SmartPressableProps = Omit<PressableProps, 'style' | 'children' | 'hitSlop'> & {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  /** Haptic on press-in. Main actions only: tab change, create, toggles. */
  haptic?: HapticKind;
  /** Smallest side of the control in px. Adds hitSlop up to 44 x 44. */
  touchSize?: number;
  /** Existing hitSlop; the larger value wins when `touchSize` is set. */
  hitSlop?: HitSlopInput;
  /** How far the button shrinks while pressed. */
  pressScale?: number;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESS_IN_EASING = Easing.out(Easing.quad);

export const SmartPressable = forwardRef<View, SmartPressableProps>(function SmartPressable({
  onPressIn,
  onPressOut,
  onLongPress,
  style,
  children,
  haptic = 'none',
  touchSize,
  hitSlop,
  pressScale = PRESS_SCALE,
  disabled,
  ...rest
}, ref) {
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const handlePressIn = (event: GestureResponderEvent) => {
    setPressed(true);
    scale.value = withTiming(pressScale, { duration: PRESS_IN_MS, easing: PRESS_IN_EASING });
    opacity.value = withTiming(PRESS_OPACITY, { duration: PRESS_IN_MS, easing: PRESS_IN_EASING });
    if (!disabled && haptic !== 'none') playHaptic(haptic);
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    setPressed(false);
    scale.value = withTiming(1, { duration: PRESS_OUT_MS, easing: PRESS_IN_EASING });
    opacity.value = withTiming(1, { duration: PRESS_OUT_MS, easing: PRESS_IN_EASING });
    onPressOut?.(event);
  };

  const handleLongPress = (event: GestureResponderEvent) => {
    // Every long-press menu gets the same light confirmation tap.
    if (!disabled) playHaptic('light');
    onLongPress?.(event);
  };

  const resolvedStyle = typeof style === 'function' ? style({ pressed }) : style;
  const resolvedChildren = typeof children === 'function' ? children({ pressed }) : children;

  return (
    <AnimatedPressable
      {...rest}
      ref={ref}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onLongPress={onLongPress ? handleLongPress : undefined}
      hitSlop={resolveHitSlop(hitSlop, touchSize) as PressableProps['hitSlop']}
      style={[resolvedStyle, animatedStyle]}>
      {resolvedChildren}
    </AnimatedPressable>
  );
});

export default SmartPressable;
