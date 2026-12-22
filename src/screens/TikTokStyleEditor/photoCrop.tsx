import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import type { EditorClip } from '@/src/types/create';

const MIN_FRAME = 80;
/** Invisible grab area (dp) around each corner bracket and edge tick. */
const HANDLE_TOUCH = 48;
export type PhotoRatio = 'original' | 'freeform' | '3:4' | '9:16' | '1:1' | '4:5';
const RATIO_VALUES: Record<Exclude<PhotoRatio, 'original' | 'freeform'>, number> = {
  '3:4': 3 / 4,
  '9:16': 9 / 16,
  '1:1': 1,
  // Older drafts can still carry 4:5. It is not in the crop row.
  '4:5': 4 / 5,
};
export type PhotoCropTransform = {
  scale: number;
  x: number;
  y: number;
  rotation?: number;
  flipX?: boolean;
  angle?: number;
};

const OPTIONS: { id: PhotoRatio; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'freeform', label: 'Freeform' },
  { id: '3:4', label: '3:4' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
];

type Rect = { x: number; y: number; w: number; h: number };

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const haptic = () => { Haptics.selectionAsync().catch(() => {}); };

function touchDistance(touches: readonly NativeTouchEvent[]): number {
  if (touches.length < 2) return 0;
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.hypot(dx, dy);
}

/** Ratio icon drawn with views: Original, Freeform, 3:4, 9:16, 1:1. */
function RatioIcon({ id }: { id: PhotoRatio }) {
  if (id === 'original') {
    return <View style={styles.iconOriginal}><View style={styles.iconOriginalInner} /></View>;
  }
  if (id === 'freeform') {
    return (
      <View style={styles.iconFreeform}>
        <View style={[styles.cropCorner, { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 }]} />
        <View style={[styles.cropCorner, { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 }]} />
        <View style={[styles.cropCorner, { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 }]} />
        <View style={[styles.cropCorner, { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 }]} />
      </View>
    );
  }
  const size = id === '1:1' ? { width: 26, height: 26 } : id === '3:4' ? { width: 21, height: 28 } : { width: 16, height: 28 };
  return <View style={[styles.iconRect, size]} />;
}

export function EditorPhotoCrop({
  clip,
  value,
  transform,
  onSave,
  onClose,
}: {
  clip: EditorClip;
  value: PhotoRatio;
  transform: PhotoCropTransform;
  onSave: (clip: EditorClip, ratio: PhotoRatio, transform: PhotoCropTransform) => void;
  onClose: () => void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const [ratio, setRatio] = useState<PhotoRatio>(OPTIONS.some((o) => o.id === value) ? value : 'original');
  const [straightenOpen, setStraightenOpen] = useState(false);
  const [rotation, setRotation] = useState(transform.rotation ?? 0);
  const [flipX, setFlipX] = useState(Boolean(transform.flipX));
  const [angle, setAngle] = useState(transform.angle ?? 0);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const [writing, setWriting] = useState(false);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const stateRef = useRef({ ratio, rotation, flipX, angle });
  stateRef.current = { ratio, rotation, flipX, angle };

  const sourceW = clip.width || 1080;
  const sourceH = clip.height || 1350;
  const sourceAspect = rotation % 180 === 90 ? sourceH / sourceW : sourceW / sourceH;

  /* The picture is drawn at its contain rect inside the stage. */
  const imageRect = useMemo<Rect>(() => {
    if (!stage.width || !stage.height) return { x: 0, y: 0, w: 0, h: 0 };
    const fitW = Math.min(stage.width, stage.height * sourceAspect);
    const fitH = fitW / sourceAspect;
    return { x: (stage.width - fitW) / 2, y: (stage.height - fitH) / 2, w: fitW, h: fitH };
  }, [stage, sourceAspect]);

  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const sc = useRef(new Animated.Value(1)).current;
  const current = useRef({ tx: 0, ty: 0, scale: 1 });
  const imageRectRef = useRef(imageRect);
  imageRectRef.current = imageRect;

  const setTransformNow = useCallback((next: { tx: number; ty: number; scale: number }) => {
    current.current = next;
    tx.setValue(next.tx);
    ty.setValue(next.ty);
    sc.setValue(next.scale);
  }, [sc, tx, ty]);

  const springToFill = useCallback((animate = true, withHaptic = true) => {
    const f = frameRef.current;
    const img = imageRectRef.current;
    if (!f.w || !f.h || !img.w || !img.h) return;
    const coverScale = Math.max(f.w / img.w, f.h / img.h);
    const scale = Math.max(1, current.current.scale);
    const halfW = (img.w * coverScale * scale) / 2;
    const halfH = (img.h * coverScale * scale) / 2;
    const dxC = f.x + f.w / 2 - (img.x + img.w / 2);
    const dyC = f.y + f.h / 2 - (img.y + img.h / 2);
    const rangeX = Math.max(0, halfW - f.w / 2);
    const rangeY = Math.max(0, halfH - f.h / 2);
    const target = {
      scale,
      tx: clamp(current.current.tx, dxC - rangeX, dxC + rangeX),
      ty: clamp(current.current.ty, dyC - rangeY, dyC + rangeY),
    };
    const moved = Math.abs(target.tx - current.current.tx) > 0.5 || Math.abs(target.ty - current.current.ty) > 0.5 || Math.abs(target.scale - current.current.scale) > 0.01;
    current.current = target;
    if (animate && moved) {
      if (withHaptic) Haptics.selectionAsync().catch(() => {});
      Animated.parallel([
        Animated.spring(tx, { toValue: target.tx, useNativeDriver: true, damping: 18, stiffness: 220 }),
        Animated.spring(ty, { toValue: target.ty, useNativeDriver: true, damping: 18, stiffness: 220 }),
        Animated.spring(sc, { toValue: target.scale, useNativeDriver: true, damping: 18, stiffness: 220 }),
      ]).start();
    } else {
      tx.setValue(target.tx);
      ty.setValue(target.ty);
      sc.setValue(target.scale);
    }
  }, [sc, tx, ty]);

  /* A frame of the chosen ratio, centred on the picture. */
  const computeFrame = useCallback((mode: PhotoRatio, img: Rect): Rect => {
    if (!img.w || !img.h) return { x: 0, y: 0, w: 0, h: 0 };
    if (mode === 'original') return { ...img };
    const aspect = mode === 'freeform' ? img.w / img.h : RATIO_VALUES[mode];
    let w = img.w - 24;
    let h = w / aspect;
    if (h > img.h - 24) {
      h = img.h - 24;
      w = h * aspect;
    }
    return { x: img.x + (img.w - w) / 2, y: img.y + (img.h - h) / 2, w, h };
  }, []);

  /* Start from the saved ratio and position once the stage is measured. */
  const initialised = useRef(false);
  useEffect(() => {
    if (!imageRect.w || !imageRect.h || initialised.current) return;
    initialised.current = true;
    const startFrame = computeFrame(ratio, imageRect);
    setFrame(startFrame);
    frameRef.current = startFrame;
    const coverScale = Math.max(startFrame.w / imageRect.w, startFrame.h / imageRect.h);
    // Saved transform was normalised to the frame size of the editor.
    const dxC = startFrame.x + startFrame.w / 2 - (imageRect.x + imageRect.w / 2);
    const dyC = startFrame.y + startFrame.h / 2 - (imageRect.y + imageRect.h / 2);
    const startTx = dxC + (transform.x ?? 0) * startFrame.w;
    const startTy = dyC + (transform.y ?? 0) * startFrame.h;
    setTransformNow({ tx: startTx, ty: startTy, scale: Math.max(1, transform.scale ?? 1) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageRect.w, imageRect.h]);

  const onStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStage({ width, height });
  }, []);

  /* Picture gestures: free drag (visible outside frame), pinch zoom; spring back on release. */
  const gestureRef = useRef({ mode: 'none' as 'none' | 'pan' | 'pinch', startTx: 0, startTy: 0, startScale: 1, startDistance: 0 });
  const picturePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const touches = event.nativeEvent.touches;
        if (touches.length >= 2) {
          gestureRef.current = { mode: 'pinch', startTx: current.current.tx, startTy: current.current.ty, startScale: current.current.scale, startDistance: touchDistance(touches) };
        } else {
          gestureRef.current = { mode: 'pan', startTx: current.current.tx, startTy: current.current.ty, startScale: current.current.scale, startDistance: 0 };
        }
      },
      onPanResponderMove: (event, gesture) => {
        const touches = event.nativeEvent.touches;
        if (touches.length >= 2) {
          if (gestureRef.current.mode !== 'pinch' || !gestureRef.current.startDistance) {
            gestureRef.current = { mode: 'pinch', startTx: current.current.tx, startTy: current.current.ty, startScale: current.current.scale, startDistance: touchDistance(touches) };
            return;
          }
          const distance = touchDistance(touches);
          const next = clamp(gestureRef.current.startScale * (distance / gestureRef.current.startDistance), 0.6, 6);
          current.current = { ...current.current, scale: next };
          sc.setValue(next);
          return;
        }
        if (gestureRef.current.mode !== 'pan') {
          gestureRef.current = { mode: 'pan', startTx: current.current.tx, startTy: current.current.ty, startScale: current.current.scale, startDistance: 0 };
          return;
        }
        const nextTx = gestureRef.current.startTx + gesture.dx;
        const nextTy = gestureRef.current.startTy + gesture.dy;
        current.current = { ...current.current, tx: nextTx, ty: nextTy };
        tx.setValue(nextTx);
        ty.setValue(nextTy);
      },
      onPanResponderRelease: () => {
        gestureRef.current.mode = 'none';
        springToFill(true, true);
      },
      onPanResponderTerminate: () => {
        gestureRef.current.mode = 'none';
        springToFill(true, true);
      },
    })
  ).current;

  /* The rect at finger-down. Every move is computed from this rect plus the
   * total finger travel, so the grabbed point never jumps and grab offset stays. */
  const gestureStart = useRef<Rect>({ x: 0, y: 0, w: 0, h: 0 });

  /* Drag inside the frame: move the whole frame, size stays the same, picture stays still. */
  const frameMovePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        gestureStart.current = frameRef.current;
      },
      onPanResponderMove: (_event, gesture) => {
        const img = imageRectRef.current;
        const old = gestureStart.current;
        if (!img.w || !img.h || !old.w || !old.h || stateRef.current.ratio === 'original') return;
        const next = {
          x: clamp(old.x + gesture.dx, img.x, img.x + img.w - old.w),
          y: clamp(old.y + gesture.dy, img.y, img.y + img.h - old.h),
          w: old.w,
          h: old.h,
        };
        frameRef.current = next;
        setFrame(next);
      },
      onPanResponderRelease: () => {
        // Picture may settle to stay covering the frame; the frame does not move.
        springToFill(false, false);
      },
      onPanResponderTerminate: () => {
        springToFill(false, false);
      },
    })
  ).current;

  /* Frame resize handles. Ratio modes keep the ratio; Freeform edges move alone. */
  const makeHandlePan = (hx: 'left' | 'right' | 'center', hy: 'top' | 'bottom' | 'center') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        gestureStart.current = frameRef.current;
      },
      onPanResponderMove: (_event, gesture) => {
        const img = imageRectRef.current;
        const old = gestureStart.current;
        const mode = stateRef.current.ratio;
        if (mode === 'original' || !img.w || !img.h || !old.w || !old.h) return;
        const minW = Math.min(MIN_FRAME, img.w);
        const minH = Math.min(MIN_FRAME, img.h);
        if (mode === 'freeform') {
          let left = old.x;
          let topY = old.y;
          let right = old.x + old.w;
          let bottomY = old.y + old.h;
          if (hx === 'left') left = clamp(old.x + gesture.dx, img.x, right - minW);
          if (hx === 'right') right = clamp(old.x + old.w + gesture.dx, left + minW, img.x + img.w);
          if (hy === 'top') topY = clamp(old.y + gesture.dy, img.y, bottomY - minH);
          if (hy === 'bottom') bottomY = clamp(old.y + old.h + gesture.dy, topY + minH, img.y + img.h);
          const next = { x: left, y: topY, w: right - left, h: bottomY - topY };
          frameRef.current = next;
          setFrame(next);
          return;
        }
        // Fixed ratio: the opposite corner or edge stays anchored.
        const aspect = RATIO_VALUES[mode as Exclude<PhotoRatio, 'original' | 'freeform'>];
        const minWidth = Math.max(minW, minH * aspect);
        let maxWidth = Math.min(img.w, img.h * aspect);
        const growth = (width: number) => width - old.w;
        let width = old.w;
        if (hx === 'right') {
          width = old.w + gesture.dx;
          maxWidth = Math.min(maxWidth, img.x + img.w - old.x);
        } else if (hx === 'left') {
          width = old.w - gesture.dx;
          maxWidth = Math.min(maxWidth, old.x + old.w - img.x);
        } else if (hy === 'bottom') {
          width = (old.h + gesture.dy) * aspect;
          const centreX = old.x + old.w / 2;
          maxWidth = Math.min(maxWidth, 2 * Math.min(centreX - img.x, img.x + img.w - centreX));
        } else if (hy === 'top') {
          width = (old.h - gesture.dy) * aspect;
          const centreX = old.x + old.w / 2;
          maxWidth = Math.min(maxWidth, 2 * Math.min(centreX - img.x, img.x + img.w - centreX));
        }
        if (hx !== 'center' && hy !== 'center') {
          // Corner: follow the finger on whichever axis moved more.
          const widthFromY = (hy === 'bottom' ? old.h + gesture.dy : old.h - gesture.dy) * aspect;
          if (Math.abs(growth(widthFromY)) > Math.abs(growth(width))) width = widthFromY;
          if (hx === 'left') {
            const maxByX = old.x + old.w - img.x;
            const maxByY = hy === 'top' ? (old.y + old.h - img.y) * aspect : (img.y + img.h - old.y) * aspect;
            maxWidth = Math.min(maxWidth, maxByX, maxByY);
          } else {
            const maxByX = img.x + img.w - old.x;
            const maxByY = hy === 'top' ? (old.y + old.h - img.y) * aspect : (img.y + img.h - old.y) * aspect;
            maxWidth = Math.min(maxWidth, maxByX, maxByY);
          }
        }
        width = clamp(width, Math.min(minWidth, maxWidth), maxWidth);
        const height = width / aspect;
        const nextX = hx === 'right' ? old.x : hx === 'left' ? old.x + old.w - width : old.x + (old.w - width) / 2;
        const nextY = hy === 'bottom' ? old.y : hy === 'top' ? old.y + old.h - height : old.y + (old.h - height) / 2;
        const next = {
          x: clamp(nextX, img.x, img.x + img.w - width),
          y: clamp(nextY, img.y, img.y + img.h - height),
          w: width,
          h: height,
        };
        frameRef.current = next;
        setFrame(next);
      },
      onPanResponderRelease: () => {
        springToFill(true, true);
      },
      onPanResponderTerminate: () => {
        springToFill(true, true);
      },
    });

  const handlePans = useRef({
    tl: makeHandlePan('left', 'top'),
    tr: makeHandlePan('right', 'top'),
    bl: makeHandlePan('left', 'bottom'),
    br: makeHandlePan('right', 'bottom'),
    top: makeHandlePan('center', 'top'),
    bottom: makeHandlePan('center', 'bottom'),
    left: makeHandlePan('left', 'center'),
    right: makeHandlePan('right', 'center'),
  }).current;

  const pickRatio = (next: PhotoRatio) => {
    if (next === ratio) return;
    haptic();
    setRatio(next);
    stateRef.current = { ...stateRef.current, ratio: next };
    const img = imageRectRef.current;
    const nextFrame = computeFrame(next, img);
    setFrame(nextFrame);
    frameRef.current = nextFrame;
    if (next === 'original') setTransformNow({ tx: 0, ty: 0, scale: 1 });
    // Wait for the new frame ref to be used on the next tick.
    requestAnimationFrame(() => springToFill(false, false));
  };

  const rotate90 = () => {
    if (writing) return;
    haptic();
    const nextRotation = (rotation + 90) % 360;
    setRotation(nextRotation);
    stateRef.current = { ...stateRef.current, rotation: nextRotation };
    const img = imageRectRef.current;
    const old = frameRef.current;
    const mode = stateRef.current.ratio;
    if (mode === 'original' || !img.w) return;
    if (mode === 'freeform') {
      // Freeform swaps width and height around the same centre.
      const cx = old.x + old.w / 2;
      const cy = old.y + old.h / 2;
      const w = clamp(old.h, MIN_FRAME, img.w);
      const h = clamp(old.w, MIN_FRAME, img.h);
      const next = { x: clamp(cx - w / 2, img.x, img.x + img.w - w), y: clamp(cy - h / 2, img.y, img.y + img.h - h), w, h };
      setFrame(next);
      frameRef.current = next;
      return;
    }
    // Fixed ratio: 3:4 becomes 4:3 style (mirror the ratio), 9:16 becomes 16:9.
    const aspect = 1 / RATIO_VALUES[mode as Exclude<PhotoRatio, 'original' | 'freeform'>];
    let w = img.w - 24;
    let h = w / aspect;
    if (h > img.h - 24) { h = img.h - 24; w = h * aspect; }
    const next = { x: img.x + (img.w - w) / 2, y: img.y + (img.h - h) / 2, w, h };
    setFrame(next);
    frameRef.current = next;
    requestAnimationFrame(() => springToFill(false, false));
  };

  /* Straighten slider: -45..45 degrees. */
  const sliderRef = useRef({ width: 0, startAngle: 0 });
  const angleRef = useRef(angle);
  angleRef.current = angle;
  const sliderPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        sliderRef.current.startAngle = angleRef.current;
        const w = sliderRef.current.width || 1;
        const x = event.nativeEvent.locationX;
        const value = Math.round(((x / w) * 90 - 45));
        setAngle(clamp(value, -45, 45));
      },
      onPanResponderMove: (event) => {
        const w = sliderRef.current.width || 1;
        const x = event.nativeEvent.locationX;
        setAngle(clamp(Math.round((x / w) * 90 - 45), -45, 45));
      },
      onPanResponderRelease: () => {
        Haptics.selectionAsync().catch(() => {});
      },
    })
  ).current;

  async function save() {
    if (writing) return;
    const mode = ratio;
    const img = imageRectRef.current;
    const f = frameRef.current;
    // The editor centres the picture in the frame, so the saved offset is the
    // picture shift relative to the frame centre, not the stage origin.
    const dxC = f.x + f.w / 2 - (img.x + img.w / 2);
    const dyC = f.y + f.h / 2 - (img.y + img.h / 2);
    const baseTransform: PhotoCropTransform = {
      scale: current.current.scale,
      x: (current.current.tx - dxC) / f.w,
      y: (current.current.ty - dyC) / f.h,
      rotation,
      flipX,
      angle,
    };
    if (mode !== 'freeform') {
      onSave(clip, mode, baseTransform);
      return;
    }
    if (!clip.uri) { onClose(); return; }
    if (!sourceW || !sourceH) {
      onSave(clip, mode, baseTransform);
      return;
    }
    // Map the frame rectangle back into source pixels. Rotation, flip and the
    // straighten angle are applied by the editor preview and the photo capture.
    const cx = img.x + img.w / 2;
    const cy = img.y + img.h / 2;
    const zoom = Math.max(0.0001, current.current.scale);
    const toSource = (stageX: number, stageY: number) => {
      const u = 0.5 + (stageX - cx - current.current.tx) / (img.w * zoom);
      const v = 0.5 + (stageY - cy - current.current.ty) / (img.h * zoom);
      return { u: clamp(u, 0, 1), v: clamp(v, 0, 1) };
    };
    const a = toSource(f.x, f.y);
    const b = toSource(f.x + f.w, f.y + f.h);
    const originX = Math.round(Math.min(a.u, b.u) * sourceW);
    const originY = Math.round(Math.min(a.v, b.v) * sourceH);
    const width = Math.max(1, Math.round(Math.abs(b.u - a.u) * sourceW));
    const height = Math.max(1, Math.round(Math.abs(b.v - a.v) * sourceH));
    setWriting(true);
    try {
      const result = await manipulateAsync(
        clip.uri,
        [{ crop: { originX: Math.min(sourceW - 1, originX), originY: Math.min(sourceH - 1, originY), width: Math.min(width, sourceW - originX), height: Math.min(height, sourceH - originY) } }],
        { format: SaveFormat.PNG }
      );
      onSave(
        { ...clip, uri: result.uri, width: result.width, height: result.height },
        'original',
        { scale: 1, x: 0, y: 0, rotation: 0, flipX: false, angle: 0 }
      );
    } catch {
      setWriting(false);
      onSave(clip, mode, baseTransform);
    }
  }

  const editableFrame = ratio !== 'original' && frame.w > 0;
  const handleTouch = HANDLE_TOUCH;
  const corner = 24;
  const tick = 18;
  const angleBoost = angle ? 1 / Math.max(0.2, Math.cos((Math.abs(angle) * Math.PI) / 180)) : 1;
  const drawScale = imageRect.w ? Math.max(frame.w / imageRect.w, frame.h / imageRect.h) * angleBoost : 1;

  return (
    <Modal visible statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: top + 8, paddingBottom: bottom + 8 }]}>
        {/* Top 3 buttons: straighten left, mirror + rotate right */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Straighten"
            accessibilityState={{ selected: straightenOpen }}
            onPress={() => setStraightenOpen((open) => !open)}
            style={styles.topButton}>
            <View style={styles.straightenIcon}>
              <View style={styles.straightenBox} />
              <View style={styles.straightenDash} />
            </View>
          </Pressable>
          <View style={styles.topRight}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mirror"
              accessibilityState={{ selected: flipX }}
              onPress={() => { haptic(); setFlipX((value) => !value); }}
              style={styles.topButton}>
              <View style={styles.mirrorIcon}>
                <View style={styles.mirrorLine} />
                <View style={[styles.mirrorTri, styles.mirrorTriLeft]} />
                <View style={[styles.mirrorTri, styles.mirrorTriRight]} />
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Rotate 90 degrees"
              onPress={rotate90}
              style={styles.topButton}>
              <View style={styles.rotateIcon}>
                <View style={styles.rotateBox} />
                <Text style={styles.rotateArrow}>↻</Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* Picture + TikTok frame */}
        <View style={styles.stage} onLayout={onStageLayout}>
          {imageRect.w > 0 && frame.w > 0 ? (
            <>
              <View
                pointerEvents="box-none"
                style={{ position: 'absolute', left: 0, top: 0, width: stage.width, height: stage.height }}
                {...picturePan.panHandlers}>
                <Animated.View
                  style={{
                    position: 'absolute',
                    left: imageRect.x,
                    top: imageRect.y,
                    width: imageRect.w,
                    height: imageRect.h,
                    transform: [
                      { translateX: tx },
                      { translateY: ty },
                      { rotate: `${rotation + angle}deg` },
                      { scale: Animated.multiply(sc, drawScale / Math.max(0.0001, Math.max(frame.w / imageRect.w, frame.h / imageRect.h))) },
                      { scaleX: flipX ? -1 : 1 },
                    ],
                  }}>
                  <Image source={{ uri: clip.uri }} contentFit="cover" style={StyleSheet.absoluteFill} />
                </Animated.View>
              </View>

              {/* Frame: thick white L corners + edge ticks, no border, no grid */}
              <View pointerEvents="box-none" style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.w, height: frame.h }}>
                <View pointerEvents="none" style={[styles.lCorner, styles.lTL]} />
                <View pointerEvents="none" style={[styles.lCorner, styles.lTR]} />
                <View pointerEvents="none" style={[styles.lCorner, styles.lBL]} />
                <View pointerEvents="none" style={[styles.lCorner, styles.lBR]} />
                <View pointerEvents="none" style={[styles.tick, styles.tickTop]} />
                <View pointerEvents="none" style={[styles.tick, styles.tickBottom]} />
                <View pointerEvents="none" style={[styles.tick, styles.tickLeft]} />
                <View pointerEvents="none" style={[styles.tick, styles.tickRight]} />
                {editableFrame ? (
                  <>
                    <View {...frameMovePan.panHandlers} style={StyleSheet.absoluteFill} accessibilityLabel="Move crop frame" />
                    <View {...handlePans.tl.panHandlers} style={[styles.touch, { left: -handleTouch / 2, top: -handleTouch / 2, width: handleTouch, height: handleTouch }]} accessibilityLabel="Top left frame handle" />
                    <View {...handlePans.tr.panHandlers} style={[styles.touch, { right: -handleTouch / 2, top: -handleTouch / 2, width: handleTouch, height: handleTouch }]} accessibilityLabel="Top right frame handle" />
                    <View {...handlePans.bl.panHandlers} style={[styles.touch, { left: -handleTouch / 2, bottom: -handleTouch / 2, width: handleTouch, height: handleTouch }]} accessibilityLabel="Bottom left frame handle" />
                    <View {...handlePans.br.panHandlers} style={[styles.touch, { right: -handleTouch / 2, bottom: -handleTouch / 2, width: handleTouch, height: handleTouch }]} accessibilityLabel="Bottom right frame handle" />
                    <View {...handlePans.top.panHandlers} style={[styles.touch, { left: '50%', top: -handleTouch / 2, width: handleTouch, height: handleTouch, marginLeft: -handleTouch / 2 }]} accessibilityLabel="Top frame edge" />
                    <View {...handlePans.bottom.panHandlers} style={[styles.touch, { left: '50%', bottom: -handleTouch / 2, width: handleTouch, height: handleTouch, marginLeft: -handleTouch / 2 }]} accessibilityLabel="Bottom frame edge" />
                    <View {...handlePans.left.panHandlers} style={[styles.touch, { top: '50%', left: -handleTouch / 2, width: handleTouch, height: handleTouch, marginTop: -handleTouch / 2 }]} accessibilityLabel="Left frame edge" />
                    <View {...handlePans.right.panHandlers} style={[styles.touch, { top: '50%', right: -handleTouch / 2, width: handleTouch, height: handleTouch, marginTop: -handleTouch / 2 }]} accessibilityLabel="Right frame edge" />
                  </>
                ) : null}
              </View>
            </>
          ) : null}
        </View>

        {/* Straighten slider under the picture */}
        {straightenOpen ? (
          <View style={styles.sliderWrap}>
            <Text style={styles.angleValue}>{angle > 0 ? `+${angle}` : angle}°</Text>
            <View
              style={styles.sliderTrack}
              onLayout={(event) => { sliderRef.current.width = event.nativeEvent.layout.width; }}
              {...sliderPan.panHandlers}>
              <View style={styles.sliderLine} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reset angle to 0"
                onPress={() => { haptic(); setAngle(0); }}
                style={styles.sliderCentre}>
                <View style={styles.sliderCentreMark} />
              </Pressable>
              <View pointerEvents="none" style={[styles.sliderThumb, { left: `${((angle + 45) / 90) * 100}%` }]} />
            </View>
          </View>
        ) : null}

        {/* Bottom ratio row: icon above label */}
        <View style={styles.ratioRow}>
          {OPTIONS.map((item) => {
            const active = ratio === item.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Crop ${item.label}`}
                onPress={() => pickRatio(item.id)}
                style={styles.ratioItem}>
                <View style={[styles.ratioIconSlot, active && styles.ratioIconSlotActive]}>
                  <RatioIcon id={item.id} />
                </View>
                <Text style={[styles.ratioLabel, active && styles.ratioLabelActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.bottomBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel crop" onPress={onClose} disabled={writing} style={styles.bottomButton}>
            <Text style={styles.bottomText}>Cancel</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Save crop" onPress={() => void save()} disabled={writing} style={styles.bottomButton}>
            <Text style={styles.bottomText}>{writing ? 'Saving…' : 'Save'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const WHITE = '#FFFFFF';
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000', paddingHorizontal: 16 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 52 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  straightenIcon: { width: 28, height: 24, alignItems: 'center', justifyContent: 'center' },
  straightenBox: { width: 24, height: 18, borderWidth: 2, borderColor: WHITE, borderRadius: 4 },
  straightenDash: { position: 'absolute', left: 0, right: 0, height: 0, borderTopWidth: 2, borderColor: WHITE, borderStyle: 'dashed' },
  mirrorIcon: { width: 28, height: 26, alignItems: 'center', justifyContent: 'center' },
  mirrorLine: { position: 'absolute', width: 2, height: 26, backgroundColor: WHITE },
  mirrorTri: { position: 'absolute', width: 0, height: 0, borderTopWidth: 9, borderBottomWidth: 9, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  mirrorTriLeft: { left: 1, borderLeftWidth: 10, borderLeftColor: WHITE, borderTopWidth: 0, borderBottomWidth: 0, width: 10, height: 18, backgroundColor: 'transparent', borderWidth: 0 },
  mirrorTriRight: { right: 1, width: 10, height: 18, backgroundColor: WHITE },
  rotateIcon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  rotateBox: { width: 20, height: 20, borderWidth: 2, borderColor: WHITE, borderRadius: 3 },
  rotateArrow: { position: 'absolute', right: -3, top: -9, color: WHITE, fontSize: 20, fontWeight: '700' },
  stage: { flex: 1, marginVertical: 6 },
  lCorner: { position: 'absolute', width: 24, height: 24, borderColor: WHITE },
  lTL: { left: 0, top: 0, borderTopWidth: 4, borderLeftWidth: 4 },
  lTR: { right: 0, top: 0, borderTopWidth: 4, borderRightWidth: 4 },
  lBL: { left: 0, bottom: 0, borderBottomWidth: 4, borderLeftWidth: 4 },
  lBR: { right: 0, bottom: 0, borderBottomWidth: 4, borderRightWidth: 4 },
  tick: { position: 'absolute', backgroundColor: WHITE, borderRadius: 2 },
  tickTop: { top: 0, left: '50%', width: 20, height: 4, marginLeft: -10 },
  tickBottom: { bottom: 0, left: '50%', width: 20, height: 4, marginLeft: -10 },
  tickLeft: { left: 0, top: '50%', width: 4, height: 20, marginTop: -10 },
  tickRight: { right: 0, top: '50%', width: 4, height: 20, marginTop: -10 },
  touch: { position: 'absolute' },
  sliderWrap: { alignItems: 'center', paddingVertical: 8, gap: 4 },
  angleValue: { color: WHITE, fontSize: 13, fontWeight: '700' },
  sliderTrack: { width: '78%', height: 36, justifyContent: 'center' },
  sliderLine: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.4)' },
  sliderCentre: { position: 'absolute', alignSelf: 'center', width: 24, height: 36, alignItems: 'center', justifyContent: 'center' },
  sliderCentreMark: { width: 2, height: 14, backgroundColor: 'rgba(255,255,255,0.7)' },
  sliderThumb: { position: 'absolute', width: 14, height: 14, borderRadius: 7, marginLeft: -7, backgroundColor: WHITE },
  ratioRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start', paddingTop: 8 },
  ratioItem: { alignItems: 'center', minWidth: 58, gap: 6 },
  ratioIconSlot: { width: 52, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ratioIconSlotActive: { backgroundColor: '#333333' },
  ratioLabel: { color: WHITE, fontSize: 13, fontWeight: '500' },
  ratioLabelActive: { fontWeight: '800' },
  iconOriginal: { width: 26, height: 28, borderWidth: 2, borderColor: WHITE, borderRadius: 5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  iconOriginalInner: { width: 10, height: 10, borderWidth: 2, borderColor: WHITE, borderRadius: 2 },
  iconFreeform: { width: 28, height: 28 },
  cropCorner: { position: 'absolute', width: 11, height: 11, borderColor: WHITE },
  iconRect: { borderWidth: 2, borderColor: WHITE, borderRadius: 3 },
  bottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 },
  bottomButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  bottomText: { color: WHITE, fontSize: 16, fontWeight: '800' },
});
