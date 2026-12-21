/**
 * Drawing helpers for text and sticker overlays in the TikTok-style editor.
 * Used both in the live preview and in the off-screen layer that is captured
 * for export, so what the user sees is what gets rendered.
 *
 * Every overlay is stored as a share of the frame (x and y, 0 to 1), a scale
 * multiplier and a rotation in radians. Sizes are derived from the frame width,
 * so a node at 0.5, 0.5 with scale 1 lands in the same place at the same
 * relative size in a 360 px preview and in a 1080 px export.
 *
 * In the live preview each overlay is wrapped in DraggableOverlay: one finger
 * drags it, two fingers pinch to resize and twist to rotate, tapping selects it,
 * a small X deletes it, and dropping it on the trash zone deletes it. The
 * export layer uses the plain OverlayPlacement, which draws the same committed
 * position and rotation with the committed scale baked into the font size so
 * text stays sharp.
 */
import { characterCount } from '@/lib/textLimits';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated as RNAnimated,
  Easing as RNEasing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type TextStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import type { StickerKind, StickerOverlay, TextFont, TextOverlay } from '@/src/types/create';

/** Height of the bottom band where dropping an overlay deletes it (screen pixels). */
export const TRASH_ZONE_HEIGHT = 160;
/** Half width of the trash target around the horizontal centre (screen pixels). */
export const TRASH_HALF_WIDTH = 96;

/** The frame width that the base text and emoji sizes are designed for. */
export const OVERLAY_BASE_WIDTH = 360;
/** Smallest and largest size multipliers a pinch can reach. */
export const MIN_OVERLAY_SCALE = 0.3;
export const MAX_OVERLAY_SCALE = 4;

const TEXT_BASE_SIZE = 22;
const EMOJI_BASE_SIZE = 48;
const DELETE_BUTTON_SIZE = 28;

/** A multiplier from the 360 px design frame to the current frame. */
export function overlayUnit(frameWidth?: number): number {
  const width = frameWidth && frameWidth > 0 ? frameWidth : OVERLAY_BASE_WIDTH;
  return Math.max(0.25, width / OVERLAY_BASE_WIDTH);
}

export function clampOverlayScale(scale: number): number {
  return Math.min(MAX_OVERLAY_SCALE, Math.max(MIN_OVERLAY_SCALE, scale));
}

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

/** The stored background state. Older drafts only have the boolean field. */
export function textBackgroundMode(item: Pick<TextOverlay, 'background' | 'backgroundStyle'>): 'none' | 'solid' | 'translucent' {
  return item.backgroundStyle ?? (item.background ? 'translucent' : 'none');
}

function parseHexColor(color: string): [number, number, number] | null {
  const value = color.trim().replace('#', '');
  if (value.length === 3) {
    return [parseInt(value[0] + value[0], 16), parseInt(value[1] + value[1], 16), parseInt(value[2] + value[2], 16)];
  }
  if (value.length === 6) {
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  }
  return null;
}

/** Black or white ink, whichever reads clearly on the chosen background colour. */
export function contrastInk(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) return '#FFFFFF';
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? '#111111' : '#FFFFFF';
}

function colorWithAlpha(color: string, alpha: number): string {
  const rgb = parseHexColor(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

/**
 * Text style for a frame of the given width. The committed scale is baked into
 * the font and padding size (not a GPU transform), so the text renders sharp at
 * every size.
 */
export function textOverlayStyle(item: TextOverlay, frameWidth = OVERLAY_BASE_WIDTH, frameHeight?: number): TextStyle {
  const unit = overlayUnit(frameWidth);
  let size = unit * clampOverlayScale(item.scale ?? 1);
  if (frameHeight && characterCount(item.text) > 120) {
    // Fit long text in the central safe area. Account for explicit line breaks
    // and reserve enough space for wide glyphs and font padding.
    const lines = item.text.split(/\r\n|[\r\n]/).map(characterCount);
    const maxWidth = frameWidth * 0.8;
    const maxHeight = frameHeight * 0.58;
    const lineCount = (font: number) => {
      const perLine = Math.max(1, Math.floor(maxWidth / (font * 1.12)));
      return lines.reduce((count, length) => count + Math.max(1, Math.ceil(length / perLine)), 0);
    };
    while (size > 0.001 && lineCount(TEXT_BASE_SIZE * size) * TEXT_BASE_SIZE * size * 1.35 > maxHeight) size *= 0.88;
  }
  const backgroundMode = textBackgroundMode(item);
  const hasBackground = backgroundMode !== 'none';
  const ink = hasBackground ? contrastInk(item.color) : item.color;
  const glow = item.appearance === 'glow' || item.animation === 'Glow';
  return {
    color: ink,
    fontSize: TEXT_BASE_SIZE * size,
    textAlign: item.align ?? 'center',
    ...(frameHeight && characterCount(item.text) > 120 ? { width: frameWidth * 0.8 } : {}),
    ...fontStyle(item.font),
    ...(hasBackground
      ? {
          backgroundColor: colorWithAlpha(item.color, backgroundMode === 'solid' ? 1 : 0.72),
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 8,
          overflow: 'hidden',
        }
      : { textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }),
    ...(glow
      ? {
          textShadowColor: hasBackground ? ink : item.color,
          textShadowOffset: { width: 0, height: 0 },
          textShadowRadius: hasBackground ? 2 : 10,
        }
      : item.appearance === 'outline'
        ? { textShadowColor: ink === '#000000' ? '#FFFFFF' : '#000000', textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 1 }
        : {}),
  };
}

type Transform = { x: number; y: number; scale?: number; rotation?: number };

/**
 * Places a non-interactive node at a share of the frame. x and y are the
 * node's centre, 0 to 1. Rotation (radians) is applied around that centre.
 * The node itself takes frameWidth to size its text or sticker.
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
        {
          left: `${x * 100}%`,
          top: `${y * 100}%`,
          transform: [
            { translateX: '-50%' },
            { translateY: '-50%' },
            { scale },
            { rotate: `${rotation}rad` },
          ],
        },
      ]}
      pointerEvents={interactive ? 'auto' : 'none'}>
      {children}
    </View>
  );
}

export function TextOverlayNode({
  item,
  selected,
  frameWidth = OVERLAY_BASE_WIDTH,
  frameHeight,
  playAnimation = false,
}: {
  item: TextOverlay;
  selected?: boolean;
  frameWidth?: number;
  frameHeight?: number;
  /** Live preview only: animate the text. Captures omit this so exports keep the final frame. */
  playAnimation?: boolean;
}) {
  const fullText = item.text || 'Text';
  const [shown, setShown] = useState(fullText);
  const fade = useRef(new RNAnimated.Value(1)).current;
  const bounce = useRef(new RNAnimated.Value(0)).current;
  const pulse = useRef(new RNAnimated.Value(1)).current;

  useEffect(() => {
    fade.stopAnimation();
    bounce.stopAnimation();
    pulse.stopAnimation();
    fade.setValue(1);
    bounce.setValue(0);
    pulse.setValue(1);
    if (!playAnimation) {
      setShown(fullText);
      return;
    }
    if (item.animation === 'Fade') {
      fade.setValue(0);
      const loop = RNAnimated.loop(
        RNAnimated.sequence([
          RNAnimated.timing(fade, { toValue: 1, duration: 650, easing: RNEasing.out(RNEasing.quad), useNativeDriver: true }),
          RNAnimated.delay(700),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    if (item.animation === 'Bounce') {
      const loop = RNAnimated.loop(
        RNAnimated.sequence([
          RNAnimated.timing(bounce, { toValue: -10, duration: 260, easing: RNEasing.out(RNEasing.quad), useNativeDriver: true }),
          RNAnimated.timing(bounce, { toValue: 0, duration: 340, easing: RNEasing.in(RNEasing.quad), useNativeDriver: true }),
          RNAnimated.delay(450),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    if (item.animation === 'Glow') {
      const loop = RNAnimated.loop(
        RNAnimated.sequence([
          RNAnimated.timing(pulse, { toValue: 0.7, duration: 600, easing: RNEasing.inOut(RNEasing.quad), useNativeDriver: true }),
          RNAnimated.timing(pulse, { toValue: 1, duration: 600, easing: RNEasing.inOut(RNEasing.quad), useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    if (item.animation === 'Typewriter') {
      let index = 0;
      setShown('');
      const timer = setInterval(() => {
        index = (index + 1) % (fullText.length + 9);
        setShown(fullText.slice(0, Math.min(fullText.length, index)));
      }, 85);
      return () => clearInterval(timer);
    }
    setShown(fullText);
  }, [playAnimation, item.animation, fullText, fade, bounce, pulse]);

  const animatedStyle = {
    opacity: item.animation === 'Fade' ? fade : item.animation === 'Glow' ? pulse : 1,
    transform: [{ translateY: item.animation === 'Bounce' ? bounce : 0 }],
  };

  return (
    <RNAnimated.View style={[styles.textAnimated, playAnimation ? animatedStyle : null]}>
      <Text style={[textOverlayStyle(item, frameWidth, frameHeight), selected ? styles.selected : null]}>
        {playAnimation && item.animation === 'Typewriter' ? shown : fullText}
      </Text>
    </RNAnimated.View>
  );
}

const STICKER_LOOKS: Record<StickerKind, { glyph: string; card: boolean }> = {
  GIF: { glyph: 'GIF', card: true },
  Poll: { glyph: '📊', card: true },
  Location: { glyph: '📍', card: true },
  Mention: { glyph: '@', card: true },
  Hashtag: { glyph: '#', card: true },
  Music: { glyph: '♫', card: true },
  Timer: { glyph: '⏱', card: true },
  Question: { glyph: '?', card: true },
  Emoji: { glyph: '😀', card: false },
};

function stickerUrl(item: StickerOverlay): string | null {
  if (item.kind !== 'GIF') return null;
  const found = [item.label, item.emoji].find((value) => /^https?:\/\//i.test((value ?? '').trim()));
  return found ? found.trim() : null;
}

/**
 * Draws a sticker, emoji, GIF, mention, location or other icon at the size
 * implied by frameWidth and the committed scale. Sizes are real font/image
 * sizes, so exported stickers stay sharp.
 */
export function StickerOverlayNode({
  item,
  selected,
  frameWidth = OVERLAY_BASE_WIDTH,
}: {
  item: StickerOverlay;
  selected?: boolean;
  frameWidth?: number;
}) {
  const unit = overlayUnit(frameWidth);
  const size = unit * clampOverlayScale(item.scale ?? 1);
  const look = STICKER_LOOKS[item.kind] ?? STICKER_LOOKS.Emoji;
  const emoji = (item.emoji ?? '').trim();
  const gifUri = stickerUrl(item);

  if (item.kind === 'GIF' && gifUri) {
    return (
      <View style={[styles.sticker, selected ? styles.selected : null]}>
        <Image
          source={{ uri: gifUri }}
          style={{ width: 96 * size, height: 72 * size, borderRadius: 10 * size }}
          resizeMode="cover"
        />
      </View>
    );
  }

  if (item.kind === 'Emoji') {
    return (
      <View style={[styles.sticker, { paddingHorizontal: 6 * size, paddingVertical: 2 * size }, selected ? styles.selected : null]}>
        <Text style={{ fontSize: EMOJI_BASE_SIZE * size }}>{emoji || '😀'}</Text>
      </View>
    );
  }

  const glyph = emoji || look.glyph;
  const label = (item.label ?? '').trim() || item.kind;
  return (
    <View style={[styles.sticker, selected ? styles.selected : null]}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6 * size,
          maxWidth: 260 * size,
          paddingHorizontal: 12 * size,
          paddingVertical: 7 * size,
          borderRadius: 12 * size,
          backgroundColor: 'rgba(17,24,39,0.82)',
        }}>
        <Text style={{ color: '#FFFFFF', fontSize: 17 * size, fontWeight: '800' }}>{glyph}</Text>
        <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 15 * size, fontWeight: '700', flexShrink: 1 }}>
          {label}
        </Text>
      </View>
    </View>
  );
}

/** True when a finger lifted over the trash zone (absolute screen coordinates). */
export function isOverTrash(absoluteX: number, absoluteY: number, width: number, height: number): boolean {
  return absoluteY > height - TRASH_ZONE_HEIGHT && Math.abs(absoluteX - width / 2) <= TRASH_HALF_WIDTH;
}

export type DraggableOverlayProps = Transform & {
  selected: boolean;
  disabled: boolean;
  /** Frame size the x and y shares belong to. Defaults to the window. */
  unit?: { width: number; height: number };
  /** Called on a tap (not after a drag, pinch or twist). */
  onSelect: () => void;
  /** Called when a drag, pinch or twist starts, so the editor can select and raise the overlay without opening an editor. */
  onActivate?: () => void;
  /** Called once when a drag, pinch or twist ends, with the new committed transform. */
  onCommit: (next: Required<Transform>) => void;
  /** Called when the overlay is dropped on the trash zone. */
  onDelete?: () => void;
  /** Called when the small X button on a selected overlay is pressed. */
  onDeletePress?: () => void;
  /** Called on a long press, so the editor can offer Delete. */
  onLongPress?: () => void;
  onDragChange: (dragging: boolean) => void;
  /** Called when the dragged finger enters or leaves the trash target. */
  onTrashHoverChange?: (over: boolean) => void;
  /** Called when any move, resize or rotate gesture starts or ends. */
  onGestureChange?: (active: boolean) => void;
  /** Shared guard the editor checks in its own zoom gestures, so a two-finger overlay gesture never zooms the media. */
  gestureActive?: SharedValue<boolean>;
  children: ReactNode;
};

/**
 * Makes one overlay movable, resizable, rotatable and deletable. Gestures run
 * on the UI thread and only write to the store when they end, so the timeline
 * is not re-rendered on every frame.
 */
export function DraggableOverlay(props: DraggableOverlayProps) {
  const window = useWindowDimensions();
  const propsRef = useRef(props);
  propsRef.current = props;

  const frameWidth = Math.max(1, props.unit?.width ?? window.width);
  const frameHeight = Math.max(1, props.unit?.height ?? window.height);
  const baseScale = clampOverlayScale(props.scale ?? 1);
  const baseRotation = props.rotation ?? 0;
  const disabled = props.disabled;
  const gestureActiveShared = props.gestureActive;

  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [draggingNow, setDraggingNow] = useState(false);

  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);
  const pinch = useSharedValue(1);
  const twist = useSharedValue(0);
  const dropX = useSharedValue(0);
  const dropY = useSharedValue(0);
  const hover = useSharedValue(false);
  const gestureCount = useSharedValue(0);
  const panStarted = useSharedValue(false);
  const multiTouch = useSharedValue(false);
  const longPressTriggered = useSharedValue(false);

  // JS-thread bridges. They read the latest props through propsRef so the
  // gesture objects stay stable while the component re-renders.
  const activateDrag = useCallback(() => {
    setDraggingNow(true);
    const current = propsRef.current;
    current.onDragChange(true);
    current.onActivate?.();
  }, []);

  const activateOnly = useCallback(() => {
    propsRef.current.onActivate?.();
  }, []);

  const selectTap = useCallback(() => {
    propsRef.current.onSelect();
  }, []);

  const handleLongPress = useCallback(() => {
    propsRef.current.onLongPress?.();
  }, []);

  const setGestureActiveJS = useCallback((active: boolean) => {
    propsRef.current.onGestureChange?.(active);
  }, []);

  const setTrashHoverJS = useCallback((over: boolean) => {
    propsRef.current.onTrashHoverChange?.(over);
  }, []);

  // Runs on the JS thread once the last gesture of a touch has finished.
  const finish = useCallback(
    (tx: number, ty: number, pinchFactor: number, twistDelta: number, fx: number, fy: number) => {
      const current = propsRef.current;
      dx.value = 0;
      dy.value = 0;
      pinch.value = 1;
      twist.value = 0;
      hover.value = false;
      setDraggingNow(false);
      current.onDragChange(false);
      current.onTrashHoverChange?.(false);

      const moved = Math.abs(tx) > 0.01 || Math.abs(ty) > 0.01;
      if (moved && isOverTrash(fx, fy, window.width, window.height)) {
        current.onDelete?.();
        return;
      }
      const changedScale = Math.abs(pinchFactor - 1) > 0.001;
      const changedRotation = Math.abs(twistDelta) > 0.0001;
      if (!moved && !changedScale && !changedRotation) return;
      const unitWidth = Math.max(1, current.unit?.width ?? window.width);
      const unitHeight = Math.max(1, current.unit?.height ?? window.height);
      current.onCommit({
        x: current.x + tx / unitWidth,
        y: current.y + ty / unitHeight,
        scale: clampOverlayScale((current.scale ?? 1) * pinchFactor),
        rotation: (current.rotation ?? 0) + twistDelta,
      });
    },
    [window.width, window.height, dx, dy, pinch, twist, hover]
  );

  const gesture = useMemo(() => {
    const beginGesture = () => {
      'worklet';
      if (gestureCount.value === 0) {
        if (gestureActiveShared) gestureActiveShared.value = true;
        runOnJS(setGestureActiveJS)(true);
      }
      gestureCount.value += 1;
    };
    const endGesture = () => {
      'worklet';
      const previous = gestureCount.value;
      gestureCount.value = previous > 0 ? previous - 1 : 0;
      if (previous === 1) {
        if (gestureActiveShared) gestureActiveShared.value = false;
        runOnJS(setGestureActiveJS)(false);
        runOnJS(finish)(dx.value, dy.value, pinch.value, twist.value, dropX.value, dropY.value);
      }
    };

    const pan = Gesture.Pan()
      .enabled(!disabled)
      .minDistance(3)
      .maxPointers(1)
      .onBegin(() => {
        panStarted.value = false;
        multiTouch.value = false;
        beginGesture();
      })
      .onStart((event) => {
        panStarted.value = true;
        // Start from the activation point, so the overlay never jumps by the
        // few pixels the finger moved before the drag was recognised.
        panStartX.value = event.translationX;
        panStartY.value = event.translationY;
        dx.value = 0;
        dy.value = 0;
        runOnJS(activateDrag)();
      })
      .onUpdate((event) => {
        dx.value = event.translationX - panStartX.value;
        dy.value = event.translationY - panStartY.value;
        dropX.value = event.absoluteX;
        dropY.value = event.absoluteY;
        const over =
          event.absoluteY > window.height - TRASH_ZONE_HEIGHT &&
          Math.abs(event.absoluteX - window.width / 2) <= TRASH_HALF_WIDTH;
        if (over !== hover.value) {
          hover.value = over;
          runOnJS(setTrashHoverJS)(over);
        }
      })
      .onFinalize(() => {
        endGesture();
      });

    const pinchGesture = Gesture.Pinch()
      .enabled(!disabled)
      .onBegin(() => {
        multiTouch.value = true;
        beginGesture();
      })
      .onStart(() => {
        runOnJS(activateOnly)();
      })
      .onUpdate((event) => {
        const minFactor = MIN_OVERLAY_SCALE / baseScale;
        const maxFactor = MAX_OVERLAY_SCALE / baseScale;
        pinch.value = Math.min(maxFactor, Math.max(minFactor, event.scale));
      })
      .onFinalize(() => {
        endGesture();
      });

    const rotation = Gesture.Rotation()
      .enabled(!disabled)
      .onBegin(() => {
        multiTouch.value = true;
        beginGesture();
      })
      .onStart(() => {
        runOnJS(activateOnly)();
      })
      .onUpdate((event) => {
        twist.value = event.rotation;
      })
      .onFinalize(() => {
        endGesture();
      });

    const tap = Gesture.Tap()
      .enabled(!disabled)
      .maxDuration(450)
      .maxDistance(12)
      .onEnd((_event, success) => {
        if (success && !panStarted.value && !multiTouch.value && !longPressTriggered.value) {
          runOnJS(selectTap)();
        }
      });

    const longPress = Gesture.LongPress()
      .enabled(!disabled)
      .minDuration(500)
      .maxDistance(14)
      .onBegin(() => {
        longPressTriggered.value = false;
      })
      .onStart(() => {
        longPressTriggered.value = true;
        runOnJS(activateOnly)();
        runOnJS(handleLongPress)();
      })
      .onFinalize(() => {
        longPressTriggered.value = false;
      });

    return Gesture.Simultaneous(pan, pinchGesture, rotation, tap, longPress);
  }, [
    disabled,
    baseScale,
    window.width,
    window.height,
    dx,
    dy,
    panStartX,
    panStartY,
    pinch,
    twist,
    dropX,
    dropY,
    hover,
    gestureCount,
    panStarted,
    multiTouch,
    longPressTriggered,
    gestureActiveShared,
    activateDrag,
    activateOnly,
    selectTap,
    handleLongPress,
    setGestureActiveJS,
    setTrashHoverJS,
    finish,
  ]);

  // Live movement while a gesture is in progress; the committed props take
  // over on release. The two percentage translations centre the overlay on its
  // x/y anchor and keep it centred when its font size changes after a pinch.
  // Translation stays in screen pixels, and scale/rotation pivot around the
  // centre of the overlay.
  const live = useAnimatedStyle(() => ({
    transform: [
      { translateX: '-50%' },
      { translateY: '-50%' },
      { translateX: dx.value },
      { translateY: dy.value },
      { scale: pinch.value },
      { rotate: `${baseRotation + twist.value}rad` },
    ],
  }));

  const anchorLeft = props.x * frameWidth;
  const anchorTop = props.y * frameHeight;
  const deleteLeft = Math.min(
    frameWidth - DELETE_BUTTON_SIZE - 2,
    Math.max(2, anchorLeft + layout.width / 2 - DELETE_BUTTON_SIZE / 2)
  );
  const deleteTop = Math.min(
    frameHeight - DELETE_BUTTON_SIZE - 2,
    Math.max(2, anchorTop - layout.height / 2 - DELETE_BUTTON_SIZE / 2)
  );
  const showDeleteX =
    props.selected && !disabled && !draggingNow && layout.width > 0 && Boolean(props.onDeletePress);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <GestureDetector gesture={gesture}>
        <Animated.View
          collapsable={false}
          onLayout={(event) => {
            const nextWidth = event.nativeEvent.layout.width;
            const nextHeight = event.nativeEvent.layout.height;
            setLayout((current) =>
              Math.abs(current.width - nextWidth) < 0.5 && Math.abs(current.height - nextHeight) < 0.5
                ? current
                : { width: nextWidth, height: nextHeight }
            );
          }}
          style={[
            styles.placement,
            {
              left: `${props.x * 100}%`,
              top: `${props.y * 100}%`,
              maxWidth: frameWidth * 0.86,
            },
            live,
          ]}>
          {props.children}
        </Animated.View>
      </GestureDetector>
      {showDeleteX ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete selected overlay"
          hitSlop={12}
          onPress={() => propsRef.current.onDeletePress?.()}
          style={[styles.deleteButton, { left: deleteLeft, top: deleteTop }]}>
          <Text style={styles.deleteGlyph}>×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  placement: { position: 'absolute', alignItems: 'center', maxWidth: '86%' },
  textAnimated: { alignItems: 'center' },
  sticker: { alignItems: 'center', justifyContent: 'center' },
  selected: { borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 8 },
  deleteButton: {
    position: 'absolute',
    width: DELETE_BUTTON_SIZE,
    height: DELETE_BUTTON_SIZE,
    borderRadius: DELETE_BUTTON_SIZE / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    elevation: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  deleteGlyph: { color: '#111111', fontSize: 20, fontWeight: '900', lineHeight: 22, marginTop: -1 },
});
