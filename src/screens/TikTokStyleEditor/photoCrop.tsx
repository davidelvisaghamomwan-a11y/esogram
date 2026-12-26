import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  StyleSheet,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import type { EditorClip } from '@/src/types/create';
import {
  dragPicture,
  editorTransformToPicture,
  fitPicture,
  pinchPicture,
  pictureToEditorTransform,
  togglePictureZoom,
  type CropPicture,
} from './cropGestures';

const MIN_FRAME = 80;
/** Invisible grab area (dp) around each corner bracket and edge tick. */
const HANDLE_TOUCH = 48;
export type PhotoRatio = 'original' | 'freeform' | '3:4' | '9:16' | '1:1' | '4:3' | '16:9' | '4:5';
const RATIO_VALUES: Record<Exclude<PhotoRatio, 'original' | 'freeform'>, number> = {
  '3:4': 3 / 4,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:3': 4 / 3,
  '16:9': 16 / 9,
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
  /** Width / height of the frame for a Freeform crop. */
  aspect?: number;
};

const OPTIONS: { id: PhotoRatio; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'freeform', label: 'Freeform' },
  { id: '3:4', label: '3:4' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '4:3', label: '4:3' },
  { id: '16:9', label: '16:9' },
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

/** Midpoint between two fingers, relative to the crop stage view. */
function touchMidpoint(touches: readonly NativeTouchEvent[]): { x: number; y: number } {
  if (touches.length < 2) return { x: 0, y: 0 };
  return {
    x: (touches[0].locationX + touches[1].locationX) / 2,
    y: (touches[0].locationY + touches[1].locationY) / 2,
  };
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
  const size = id === '1:1' ? { width: 26, height: 26 } : id === '3:4' ? { width: 21, height: 28 } : id === '4:3' ? { width: 28, height: 21 } : id === '16:9' ? { width: 32, height: 18 } : { width: 16, height: 28 };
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
  const [ratio, setRatio] = useState<PhotoRatio>(value === '4:5' || OPTIONS.some((o) => o.id === value) ? value : 'original');
  const [straightenOpen, setStraightenOpen] = useState(false);
  const [rotation, setRotation] = useState(transform.rotation ?? 0);
  const [flipX, setFlipX] = useState(Boolean(transform.flipX));
  const [angle, setAngle] = useState(transform.angle ?? 0);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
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
  const computeFrame = useCallback((mode: PhotoRatio, img: Rect, savedAspect?: number): Rect => {
    if (!img.w || !img.h) return { x: 0, y: 0, w: 0, h: 0 };
    if (mode === 'original') return { ...img };
    const aspect = mode === 'freeform' ? (savedAspect && savedAspect > 0 ? savedAspect : img.w / img.h) : RATIO_VALUES[mode];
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
    const startFrame = computeFrame(ratio, imageRect, transform.aspect);
    setFrame(startFrame);
    frameRef.current = startFrame;
    // Saved values use the editor's cover-fit frame model, the same model as
    // this page, so the saved picture position and zoom reopen exactly.
    const start = editorTransformToPicture(imageRect, startFrame, transform);
    setTransformNow({ tx: start.tx, ty: start.ty, scale: start.scale });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageRect.w, imageRect.h]);

  const onStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStage({ width, height });
  }, []);

  // Original mode keeps the frame on the whole picture, even after a rotation
  // changes the picture rectangle.
  useEffect(() => {
    if (stateRef.current.ratio !== 'original' || !imageRect.w || !imageRect.h) return;
    const prev = frameRef.current;
    if (prev.x === imageRect.x && prev.y === imageRect.y && prev.w === imageRect.w && prev.h === imageRect.h) return;
    const next = { ...imageRect };
    frameRef.current = next;
    setFrame(next);
  }, [imageRect]);

  /* Picture gestures: drag with one finger, pinch with two; spring back on release. */
  const gestureRef = useRef({
    mode: 'none' as 'none' | 'pan' | 'pinch',
    start: { tx: 0, ty: 0, scale: 1 } as CropPicture,
    startDistance: 0,
    startMid: { x: 0, y: 0 },
    baseDx: 0,
    baseDy: 0,
    moved: false,
  });
  const lastTapRef = useRef(0);

  const animatePicture = useCallback((target: CropPicture) => {
    if (Math.abs(target.tx - current.current.tx) > 0.1 || Math.abs(target.ty - current.current.ty) > 0.1 || Math.abs(target.scale - current.current.scale) > 0.005) {
      Haptics.selectionAsync().catch(() => {});
    }
    current.current = target;
    Animated.parallel([
      Animated.spring(tx, { toValue: target.tx, useNativeDriver: true, damping: 18, stiffness: 220 }),
      Animated.spring(ty, { toValue: target.ty, useNativeDriver: true, damping: 18, stiffness: 220 }),
      Animated.spring(sc, { toValue: target.scale, useNativeDriver: true, damping: 18, stiffness: 220 }),
    ]).start();
  }, [sc, tx, ty]);

  const resetPicture = useCallback(() => {
    const img = imageRectRef.current;
    const f = frameRef.current;
    if (!img.w || !img.h || !f.w || !f.h) return;
    haptic();
    animatePicture(fitPicture(img, f));
  }, [animatePicture]);

  const toggleDoubleTap = useCallback(() => {
    const img = imageRectRef.current;
    const f = frameRef.current;
    if (!img.w || !img.h || !f.w || !f.h) return;
    haptic();
    animatePicture(togglePictureZoom(img, f, current.current));
  }, [animatePicture]);

  const picturePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const touches = event.nativeEvent.touches;
        const start = { ...current.current };
        if (touches.length >= 2) {
          gestureRef.current = {
            mode: 'pinch',
            start,
            startDistance: touchDistance(touches),
            startMid: touchMidpoint(touches),
            baseDx: 0,
            baseDy: 0,
            moved: false,
          };
        } else {
          gestureRef.current = {
            mode: 'pan',
            start,
            startDistance: 0,
            startMid: { x: 0, y: 0 },
            baseDx: 0,
            baseDy: 0,
            moved: false,
          };
        }
      },
      onPanResponderMove: (event, gesture) => {
        const touches = event.nativeEvent.touches;
        const img = imageRectRef.current;
        const f = frameRef.current;
        if (!img.w || !img.h || !f.w || !f.h) return;
        if (touches.length >= 2) {
          if (gestureRef.current.mode !== 'pinch' || gestureRef.current.startDistance <= 0) {
            gestureRef.current = {
              mode: 'pinch',
              start: { ...current.current },
              startDistance: touchDistance(touches),
              startMid: touchMidpoint(touches),
              baseDx: gesture.dx,
              baseDy: gesture.dy,
              moved: true,
            };
            return;
          }
          // Pinch centre stays under the two fingers; the picture never shrinks
          // below cover, so no gap opens inside the frame.
          const next = pinchPicture({
            img,
            frame: f,
            start: gestureRef.current.start,
            startMid: gestureRef.current.startMid,
            currentMid: touchMidpoint(touches),
            startDistance: gestureRef.current.startDistance,
            distance: touchDistance(touches),
          });
          current.current = next;
          tx.setValue(next.tx);
          ty.setValue(next.ty);
          sc.setValue(next.scale);
          gestureRef.current.moved = true;
          return;
        }
        if (gestureRef.current.mode !== 'pan') {
          gestureRef.current = {
            mode: 'pan',
            start: { ...current.current },
            startDistance: 0,
            startMid: { x: 0, y: 0 },
            baseDx: gesture.dx,
            baseDy: gesture.dy,
            moved: true,
          };
          return;
        }
        const dx = gesture.dx - gestureRef.current.baseDx;
        const dy = gesture.dy - gestureRef.current.baseDy;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) gestureRef.current.moved = true;
        // Small elastic overscroll past the edge; release springs back.
        const next = dragPicture({ img, frame: f, start: gestureRef.current.start, dx, dy });
        current.current = next;
        tx.setValue(next.tx);
        ty.setValue(next.ty);
      },
      onPanResponderRelease: (_event, gesture) => {
        const mode = gestureRef.current.mode;
        const moved = gestureRef.current.moved;
        gestureRef.current.mode = 'none';
        if (mode === 'pan' && !moved && Math.abs(gesture.dx) < 6 && Math.abs(gesture.dy) < 6) {
          const now = Date.now();
          if (now - lastTapRef.current < 300) {
            lastTapRef.current = 0;
            toggleDoubleTap();
          } else {
            lastTapRef.current = now;
            springToFill(true, false);
          }
          return;
        }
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
          // Keep the picture covering the resized frame while the handle moves.
          springToFill(false, false);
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
        // Keep the picture covering the resized frame while the handle moves.
        springToFill(false, false);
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

  function save() {
    const mode = ratio;
    const img = imageRectRef.current;
    const f = frameRef.current;
    if (!img.w || !img.h || !f.w || !f.h) { onClose(); return; }
    // Both the crop page and the editor show the picture cover-fit in the
    // frame, so the zoom and the offset relative to the frame centre are kept.
    const saved = pictureToEditorTransform(img, f, current.current);
    const baseTransform: PhotoCropTransform = {
      scale: saved.scale,
      x: saved.x,
      y: saved.y,
      rotation,
      flipX,
      angle,
      ...(mode === 'freeform' ? { aspect: f.w / f.h } : {}),
    };
    // Nothing is baked into the file: the original picture and these values are
    // kept, so the crop page can reopen and adjust them again.
    onSave(clip, mode, baseTransform);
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
                accessibilityLabel="Move or zoom picture"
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

              {/* Dim everything outside the selected crop rectangle. */}
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <View style={[styles.cropShade, { left: 0, top: 0, right: 0, height: frame.y }]} />
                <View style={[styles.cropShade, { left: 0, top: frame.y + frame.h, right: 0, bottom: 0 }]} />
                <View style={[styles.cropShade, { left: 0, top: frame.y, width: frame.x, height: frame.h }]} />
                <View style={[styles.cropShade, { left: frame.x + frame.w, top: frame.y, right: 0, height: frame.h }]} />
              </View>

              {/* Rule-of-thirds grid and draggable frame handles. */}
              <View pointerEvents="box-none" style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.w, height: frame.h }}>
                <View pointerEvents="none" style={[styles.gridLineVertical, { left: '33.333%' }]} />
                <View pointerEvents="none" style={[styles.gridLineVertical, { left: '66.666%' }]} />
                <View pointerEvents="none" style={[styles.gridLineHorizontal, { top: '33.333%' }]} />
                <View pointerEvents="none" style={[styles.gridLineHorizontal, { top: '66.666%' }]} />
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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ratioRow}>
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
        </ScrollView>

        <View style={styles.bottomBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel crop" onPress={onClose} style={styles.bottomButton}>
            <Text style={styles.bottomText}>Cancel</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Reset picture" onPress={resetPicture} style={styles.bottomButton}>
            <Text style={styles.bottomText}>Reset</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Save crop" onPress={save} style={styles.bottomButton}>
            <Text style={styles.bottomText}>Save</Text>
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
  cropShade: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.62)' },
  gridLineVertical: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.72)' },
  gridLineHorizontal: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.72)' },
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
  ratioRow: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: 8, paddingHorizontal: 2, gap: 8 },
  ratioItem: { alignItems: 'center', width: 58, gap: 6 },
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
