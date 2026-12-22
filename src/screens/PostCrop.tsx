/**
 * Esogram POST — Crop Page.
 *
 *   ┌──────────────────────────────────┐
 *   │ <       New post          Next   │  black top bar
 *   ├──────────────────────────────────┤
 *   │      ┌────────────────────┐      │
 *   │      │  GRAY placeholder  │      │  crop box, aspect from shape
 *   │      │     [crop icon]    │      │  pinch = zoom, drag = move
 *   │      └────────────────────┘      │
 *   │  [Original] [1:1] [4:5] [9:16]   │  Original selected (white border)
 *   │  [     Back    ]  [    Next    ] │
 *   └──────────────────────────────────┘
 *
 * This screen gets ONLY one selectedPhoto { uri, createdAt } from the picker.
 * It never loads the gallery and never sorts photos.
 *
 * The preview shows the picked photo inside the crop box. Pinch and drag move
 * the photo inside the box; Next hands the result to the Filters / Edit page.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCreateFlowBrightness } from '@/lib/createFlowBrightness';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goToPostFilter, peekPostDraft } from '../navigation/PostFlow';
import { clearResumeSection, getResumeSection, hydrateResumeState, saveResumeSection } from '@/lib/resumeState';
import { colors } from '../theme';
import { fonts2026 } from '../theme/fonts2026';

export type CropPhoto = {
  uri: string;
  createdAt: number;
  width?: number;
  height?: number;
  filename?: string;
  mimeType?: string;
  fileSize?: number | null;
};

export type CropShape = 'original' | '1:1' | '4:5' | '9:16';

export type CropResult = {
  photo: CropPhoto;
  shape: CropShape;
  zoom: number;
  offsetX: number;
  offsetY: number;
};

type Props = {
  /** The only photo data this screen receives from the picker. */
  selectedPhoto?: CropPhoto | null;
  onBack?: () => void;
  onNext?: (result: CropResult) => void;
};

/** Aspect ratio (width / height) of each crop shape. */
const SHAPE_ASPECT: Record<CropShape, number> = {
  original: 4 / 3,
  '1:1': 1,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
};

const SHAPES: { key: CropShape; label: string }[] = [
  { key: 'original', label: 'Original' },
  { key: '1:1', label: '1:1' },
  { key: '4:5', label: '4:5' },
  { key: '9:16', label: '9:16' },
];

/** Width of the little shape swatch under each label. Height is fixed. */
const SWATCH_WIDTH: Record<CropShape, number> = {
  original: 82,
  '1:1': 56,
  '4:5': 45,
  '9:16': 36,
};
const SWATCH_HEIGHT = 58;

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const PREVIEW_FILL = '#1A1A1A';

type Transform = { scale: number; x: number; y: number };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Keeps the zoomed photo covering the crop box, so no empty edge shows. */
function clampTransform(next: Transform, boxW: number, boxH: number): Transform {
  const scale = clamp(next.scale, MIN_ZOOM, MAX_ZOOM);
  const maxX = Math.max(0, (boxW * scale - boxW) / 2);
  const maxY = Math.max(0, (boxH * scale - boxH) / 2);
  return {
    scale,
    x: clamp(next.x, -maxX, maxX),
    y: clamp(next.y, -maxY, maxY),
  };
}

function touchDistance(touches: readonly NativeTouchEvent[]): number {
  if (touches.length < 2) return 0;
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.hypot(dx, dy);
}

/** Four corner brackets around four inward arrows, as in the reference. */
function CropCorners() {
  return (
    <View pointerEvents="none" style={styles.cropIcon}>
      <Ionicons name="contract-outline" size={26} color="#BDBDBD" />
      <View style={[styles.corner, styles.cornerTL]} />
      <View style={[styles.corner, styles.cornerTR]} />
      <View style={[styles.corner, styles.cornerBL]} />
      <View style={[styles.corner, styles.cornerBR]} />
    </View>
  );
}

export default function PostCrop({ selectedPhoto, onBack, onNext }: Props) {
  useCreateFlowBrightness();
  const insets = useSafeAreaInsets();
  const savedCrop = peekPostDraft().cropData;
  const resumedCrop = selectedPhoto?.uri && getResumeSection('crop')?.uri === selectedPhoto.uri
    ? getResumeSection('crop')
    : undefined;
  const [shape, setShape] = useState<CropShape>(
    (savedCrop?.shape ?? resumedCrop?.shape ?? 'original') as CropShape
  );
  const [transform, setTransform] = useState<Transform>(() =>
    savedCrop
      ? { scale: savedCrop.zoom, x: savedCrop.offsetX, y: savedCrop.offsetY }
      : resumedCrop
        ? { scale: resumedCrop.zoom ?? 1, x: resumedCrop.offsetX ?? 0, y: resumedCrop.offsetY ?? 0 }
        : { scale: 1, x: 0, y: 0 }
  );
  const cropTouched = useRef(false);
  const transformRef = useRef<Transform>(transform);
  const boxRef = useRef({ width: 0, height: 0 });
  const gestureRef = useRef({
    mode: 'none' as 'none' | 'pan' | 'pinch',
    startScale: 1,
    startX: 0,
    startY: 0,
    startDistance: 0,
  });
  const [area, setArea] = useState({ width: 0, height: 0 });

  const applyTransform = useCallback((next: Transform) => {
    cropTouched.current = true;
    transformRef.current = next;
    setTransform(next);
  }, []);

  // The route can paint before the resume cache finishes loading. Restore the
  // crop shape and pan/zoom only if the user has not already touched it.
  useEffect(() => {
    if (!selectedPhoto?.uri || savedCrop) return;
    let alive = true;
    void hydrateResumeState().then(() => {
      if (!alive || cropTouched.current) return;
      const saved = getResumeSection('crop');
      if (!saved || saved.uri !== selectedPhoto.uri) return;
      if (saved.shape) setShape(saved.shape as CropShape);
      const next = {
        scale: Number.isFinite(saved.zoom) ? Number(saved.zoom) : 1,
        x: Number.isFinite(saved.offsetX) ? Number(saved.offsetX) : 0,
        y: Number.isFinite(saved.offsetY) ? Number(saved.offsetY) : 0,
      };
      transformRef.current = next;
      setTransform(next);
    }).catch(() => {});
    return () => { alive = false; };
  }, [savedCrop, selectedPhoto?.uri]);

  // Crop selection and position stay in small JSON while this screen is in
  // the background, so a process kill returns to the exact crop frame.
  useEffect(() => {
    if (!selectedPhoto?.uri) return;
    saveResumeSection('crop', {
      uri: selectedPhoto.uri,
      shape,
      zoom: transform.scale,
      offsetX: transform.x,
      offsetY: transform.y,
    });
  }, [selectedPhoto?.uri, shape, transform]);

  const resetTransform = useCallback(() => {
    applyTransform({ scale: 1, x: 0, y: 0 });
  }, [applyTransform]);

  const onSelectShape = useCallback(
    (nextShape: CropShape) => {
      cropTouched.current = true;
      setShape(nextShape);
      resetTransform();
    },
    [resetTransform]
  );

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const touches = event.nativeEvent.touches;
        const current = transformRef.current;
        if (touches.length >= 2) {
          gestureRef.current = {
            mode: 'pinch',
            startScale: current.scale,
            startX: current.x,
            startY: current.y,
            startDistance: touchDistance(touches),
          };
        } else {
          gestureRef.current = {
            mode: 'pan',
            startScale: current.scale,
            startX: current.x,
            startY: current.y,
            startDistance: 0,
          };
        }
      },
      onPanResponderMove: (event, gestureState) => {
        const touches = event.nativeEvent.touches;
        const box = boxRef.current;
        const current = transformRef.current;
        if (touches.length >= 2) {
          if (gestureRef.current.mode !== 'pinch' || gestureRef.current.startDistance <= 0) {
            gestureRef.current = {
              mode: 'pinch',
              startScale: current.scale,
              startX: current.x,
              startY: current.y,
              startDistance: touchDistance(touches),
            };
            return;
          }
          const distance = touchDistance(touches);
          const nextScale = gestureRef.current.startScale * (distance / gestureRef.current.startDistance);
          const target = clampTransform(
            { scale: nextScale, x: gestureRef.current.startX, y: gestureRef.current.startY },
            box.width,
            box.height
          );
          transformRef.current = target;
          setTransform(target);
          return;
        }
        if (gestureRef.current.mode !== 'pan') {
          gestureRef.current = {
            mode: 'pan',
            startScale: current.scale,
            startX: current.x,
            startY: current.y,
            startDistance: 0,
          };
          return;
        }
        const target = clampTransform(
          {
            scale: gestureRef.current.startScale,
            x: gestureRef.current.startX + gestureState.dx,
            y: gestureRef.current.startY + gestureState.dy,
          },
          box.width,
          box.height
        );
        transformRef.current = target;
        setTransform(target);
      },
      onPanResponderRelease: () => {
        gestureRef.current.mode = 'none';
      },
      onPanResponderTerminate: () => {
        gestureRef.current.mode = 'none';
      },
    })
  ).current;

  const onAreaLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setArea({ width, height });
  }, []);

  const onBoxLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    boxRef.current = { width, height };
  }, []);

  /* Crop box size: fit the chosen aspect inside the middle area. */
  const aspect = SHAPE_ASPECT[shape];
  const maxW = Math.max(0, area.width - 48);
  const maxH = Math.max(0, area.height - 32);
  let boxWidth = 0;
  let boxHeight = 0;
  if (maxW > 0 && maxH > 0) {
    if (maxW / maxH > aspect) {
      boxHeight = maxH;
      boxWidth = boxHeight * aspect;
    } else {
      boxWidth = maxW;
      boxHeight = boxWidth / aspect;
    }
  }

  const handleBack = useCallback(() => {
    clearResumeSection('crop');
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/create/post/picker' as never);
  }, [onBack]);

  const handleNext = useCallback(() => {
    if (!selectedPhoto?.uri) return;
    clearResumeSection('crop');
    const result: CropResult = {
      photo: selectedPhoto,
      shape,
      zoom: transform.scale,
      offsetX: transform.x,
      offsetY: transform.y,
    };
    if (onNext) {
      onNext(result);
      return;
    }
    // Carry only selectedPhoto + cropData to Filters / Edit.
    goToPostFilter(selectedPhoto, {
      shape,
      zoom: transform.scale,
      offsetX: transform.x,
      offsetY: transform.y,
    });
  }, [onNext, selectedPhoto, shape, transform]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back chevron, New post, Next */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Back to gallery">
          <Ionicons name="chevron-back" size={30} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>New post</Text>
        </View>
        <TouchableOpacity
          style={[styles.nextBtn, selectedPhoto?.uri ? null : styles.nextDisabled]}
          onPress={handleNext}
          disabled={!selectedPhoto?.uri}
          accessibilityRole="button"
          accessibilityLabel="Next to filters and edit">
          <Text style={styles.nextText}>Next</Text>
        </TouchableOpacity>
      </View>

      {/* Middle: gray preview placeholder = the selected photo area */}
      <View style={styles.previewWrap} onLayout={onAreaLayout}>
        {boxWidth > 0 && boxHeight > 0 ? (
          <View
            style={[styles.cropBox, { width: boxWidth, height: boxHeight }]}
            onLayout={onBoxLayout}
            {...panResponder.panHandlers}>
            {selectedPhoto?.uri ? (
              <Image
                pointerEvents="none"
                source={{ uri: selectedPhoto.uri }}
                style={[
                  styles.photoPlaceholder,
                  { width: boxWidth, height: boxHeight },
                  { transform: [{ translateX: transform.x }, { translateY: transform.y }, { scale: transform.scale }] },
                ]}
                contentFit="cover"
                cachePolicy="memory-disk"
                accessibilityLabel="Photo to crop"
              />
            ) : (
              <View
                pointerEvents="none"
                style={[
                  styles.photoPlaceholder,
                  { width: boxWidth, height: boxHeight },
                  { transform: [{ translateX: transform.x }, { translateY: transform.y }, { scale: transform.scale }] },
                ]}
              />
            )}
            <CropCorners />
          </View>
        ) : null}
      </View>

      {/* Shape options: Original, 1:1, 4:5, 9:16 */}
      <View style={styles.shapeRow}>
        {SHAPES.map((item) => {
          const active = shape === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={styles.shapeItem}
              onPress={() => onSelectShape(item.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Crop ${item.label}`}>
              <View style={styles.swatchSlot}>
                <View
                  style={[
                    styles.swatch,
                    { width: SWATCH_WIDTH[item.key] },
                    active ? styles.swatchActive : null,
                  ]}
                />
              </View>
              <Text style={[styles.shapeLabel, active ? styles.shapeLabelActive : null]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Bottom buttons: Back gray, Next blue */}
      <View style={[styles.buttonRow, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.nextButton, selectedPhoto?.uri ? null : styles.nextDisabled]}
          onPress={handleNext}
          disabled={!selectedPhoto?.uri}
          accessibilityRole="button"
          accessibilityLabel="Next">
          <Text style={styles.nextButtonText}>Next</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  nextBtn: {
    minWidth: 64,
    height: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  nextDisabled: {
    opacity: 0.4,
  },
  nextText: {
    color: colors.primary,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  previewWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropBox: {
    backgroundColor: PREVIEW_FILL,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPlaceholder: {
    position: 'absolute',
    left: 0,
    top: 0,
    backgroundColor: PREVIEW_FILL,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  cropIcon: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: 13,
    height: 13,
    borderColor: '#BDBDBD',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 3,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 3,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 3,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 3,
  },
  shapeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 18,
  },
  shapeItem: {
    flex: 1,
    alignItems: 'center',
  },
  swatchSlot: {
    height: SWATCH_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatch: {
    height: SWATCH_HEIGHT,
    borderRadius: 8,
    backgroundColor: '#1C1C1C',
    borderWidth: 1.5,
    borderColor: '#5A5A5A',
  },
  swatchActive: {
    backgroundColor: '#3C3C3C',
    borderWidth: 2,
    borderColor: colors.text,
  },
  shapeLabel: {
    marginTop: 9,
    color: '#9A9A9A',
    fontSize: 15,
    fontFamily: fonts2026.sansMedium,
  },
  shapeLabelActive: {
    color: colors.text,
    fontFamily: fonts2026.sansSemiBold,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  backButton: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#262626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    color: colors.text,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
  nextButton: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextButtonText: {
    color: colors.text,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
});
