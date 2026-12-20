/**
 * Drawing helpers for text and sticker overlays in the TikTok-style editor.
 * Used both in the live preview and in the off-screen layer that is captured
 * for export, so what the user sees is what gets rendered.
 *
 * In the live preview each overlay is wrapped in DraggableOverlay: one finger
 * drags it, two fingers pinch to resize and twist to rotate, and dropping it on
 * the trash zone at the bottom removes it. The export layer uses the plain
 * OverlayPlacement, which draws the same committed position, scale and rotation.
 */
import { useRef, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions, type TextStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import type { StickerOverlay, TextFont, TextOverlay } from '@/src/types/create';

/** Height of the bottom band where dropping an overlay deletes it. */
export const TRASH_ZONE_HEIGHT = 160;
const TRASH_HALF_WIDTH = 70;

export function fontStyle(font: TextFont): TextStyle {
  if (font === 'Classic') {
    return { fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontWeight: '600' };
  }
  if (font === 'Elegance') return { fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }), fontStyle: 'italic' };
  if (font === 'Neon') return { fontWeight: '800', letterSpacing: 1.6 };
  if (font === 'Retro') return { fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }), fontWeight: '800', fontStyle: 'italic' };
  if (font === 'Comic') return { fontFamily: Platform.select({ ios: 'Chalkboard SE', android: 'casual', default: 'cursive' }), fontWeight: '700' };
  if (font === 'Bold') return { fontWeight: '900' };
  if (font === 'Typewriter') {
    return { fontFamily: Platform.select({ ios: 'Courier', android: 'monospace' }), fontWeight: '700' };
  }
  return { fontWeight: '600' };
}

export function textOverlayStyle(item: TextOverlay): TextStyle {
  return {
    color: item.color,
    fontSize: 22,
    textAlign: item.align ?? 'center',
    ...fontStyle(item.font),
    ...(item.background
      ? { backgroundColor: 'rgba(0,0,0,0.62)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, overflow: 'hidden' }
      : { textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }),
    ...(item.appearance === 'glow'
      ? { textShadowColor: item.color, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 8 }
      : item.appearance === 'outline'
        ? { textShadowColor: item.color === '#000000' ? '#FFFFFF' : '#000000', textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 1 }
        : {}),
  };
}

type Transform = { x: number; y: number; scale?: number; rotation?: number };

/**
 * Places a node at a share of the frame. x and y are the node's centre, 0 to 1.
 * scale and rotation (radians) are applied around that centre.
 */
export function OverlayPlacement({
  x,
  y,
  scale = 1,
  rotation = 0,
  interactive = false,
  children,
}: Transform & { interactive?: boolean; children: ReactNode }) {
  return (
    <View
      style={[
        styles.placement,
        { left: `${x * 100}%`, top: `${y * 100}%`, transform: [{ translateX: -60 }, { translateY: -30 }, { scale }, { rotate: `${rotation}rad` }] },
      ]}
      pointerEvents={interactive ? 'auto' : 'none'}>
      {children}
    </View>
  );
}

export function TextOverlayNode({ item, selected }: { item: TextOverlay; selected?: boolean }) {
  return (
    <Text style={[textOverlayStyle(item), selected ? styles.selected : null]}>{item.text || 'Text'}</Text>
  );
}

export function StickerOverlayNode({ item, selected }: { item: StickerOverlay; selected?: boolean }) {
  return (
    <View style={[styles.sticker, selected ? styles.selected : null]}>
      <Text style={styles.emoji}>{item.emoji}</Text>
    </View>
  );
}

/** True when a finger lifted over the trash zone (absolute screen coordinates). */
export function isOverTrash(absoluteX: number, absoluteY: number, width: number, height: number): boolean {
  return absoluteY > height - TRASH_ZONE_HEIGHT && Math.abs(absoluteX - width / 2) < TRASH_HALF_WIDTH;
}

export type DraggableOverlayProps = Transform & {
  selected: boolean;
  disabled: boolean;
  /** Frame size the x and y shares belong to. Defaults to the window. */
  unit?: { width: number; height: number };
  onSelect: () => void;
  /** Called once when a drag, pinch or twist ends, with the new committed transform. */
  onCommit: (next: Required<Transform>) => void;
  /** Called when the overlay is dropped on the trash zone. */
  onDelete: () => void;
  onDragChange: (dragging: boolean) => void;
  children: ReactNode;
};

/**
 * Makes one overlay movable. Gestures run on the UI thread and only write to the
 * store when they end, so the timeline is not re-rendered on every frame.
 */
export function DraggableOverlay(props: DraggableOverlayProps) {
  const window = useWindowDimensions();
  const propsRef = useRef(props);
  propsRef.current = props;

  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const pinch = useSharedValue(1);
  const twist = useSharedValue(0);
  const activeGestures = useSharedValue(0);
  const dropX = useSharedValue(0);
  const dropY = useSharedValue(0);

  // Runs on the JS thread once the last gesture of a touch has finished.
  const commit = (tx: number, ty: number, pinchFactor: number, twistDelta: number, fx: number, fy: number) => {
    const current = propsRef.current;
    dx.value = 0;
    dy.value = 0;
    pinch.value = 1;
    twist.value = 0;
    current.onDragChange(false);
    const moved = tx !== 0 || ty !== 0;
    if (moved && isOverTrash(fx, fy, window.width, window.height)) {
      current.onDelete();
      return;
    }
    const unitWidth = current.unit?.width ?? window.width;
    const unitHeight = current.unit?.height ?? window.height;
    current.onCommit({
      x: current.x + tx / unitWidth,
      y: current.y + ty / unitHeight,
      scale: (current.scale ?? 1) * pinchFactor,
      rotation: (current.rotation ?? 0) + twistDelta,
    });
  };

  const select = () => propsRef.current.onSelect();
  const setDragging = (value: boolean) => propsRef.current.onDragChange(value);

  const pan = Gesture.Pan()
    .enabled(!props.disabled)
    .minDistance(4)
    .onStart(() => {
      activeGestures.value += 1;
      runOnJS(setDragging)(true);
    })
    .onUpdate((event) => {
      dx.value = event.translationX;
      dy.value = event.translationY;
      dropX.value = event.absoluteX;
      dropY.value = event.absoluteY;
    })
    .onFinalize(() => {
      activeGestures.value -= 1;
      if (activeGestures.value === 0) {
        runOnJS(commit)(dx.value, dy.value, pinch.value, twist.value, dropX.value, dropY.value);
      }
    });

  const pinchGesture = Gesture.Pinch()
    .enabled(!props.disabled)
    .onStart(() => {
      activeGestures.value += 1;
    })
    .onUpdate((event) => {
      pinch.value = event.scale;
    })
    .onFinalize(() => {
      activeGestures.value -= 1;
      if (activeGestures.value === 0) {
        runOnJS(commit)(dx.value, dy.value, pinch.value, twist.value, dropX.value, dropY.value);
      }
    });

  const rotation = Gesture.Rotation()
    .enabled(!props.disabled)
    .onStart(() => {
      activeGestures.value += 1;
    })
    .onUpdate((event) => {
      twist.value = event.rotation;
    })
    .onFinalize(() => {
      activeGestures.value -= 1;
      if (activeGestures.value === 0) {
        runOnJS(commit)(dx.value, dy.value, pinch.value, twist.value, dropX.value, dropY.value);
      }
    });

  const tap = Gesture.Tap()
    .enabled(!props.disabled)
    .onEnd(() => {
      runOnJS(select)();
    });

  const gesture = Gesture.Simultaneous(pan, pinchGesture, rotation, tap);

  // Live movement while a gesture is in progress; the store takes over on release.
  const live = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: pinch.value }, { rotate: `${twist.value}rad` }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.placement, { left: `${props.x * 100}%`, top: `${props.y * 100}%`, transform: [{ translateX: -60 }, { translateY: -30 }, { scale: props.scale ?? 1 }, { rotate: `${props.rotation ?? 0}rad` }] }]}>
        <Animated.View style={live}>{props.children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  placement: { position: 'absolute', maxWidth: '90%' },
  sticker: { paddingHorizontal: 6, paddingVertical: 2 },
  emoji: { fontSize: 48 },
  selected: { borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 8 },
});
