/**
 * Esogram STORY — DRAW Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ (X)                         (⤓)  │
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + the user's own drawing on top
 *   │  │         - EMPTY -        │    │    (marker or neon strokes)
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ████████████████████████████████ │
 *   │ █ [Marker] Neon   Eraser      █ │  BLACK #1A1A1A sheet
 *   │ █ ● ● ● ● ● ● ● ●  ◉          █ │  8 colors + custom wheel
 *   │ █ Thin ─────●──── Thick       █ │  GRAY #4B5563 track, WHITE dot
 *   │ █ ↶ Undo   🗑 Clear   [ Done ] █ │  BLUE #2196F3, white text
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. Draw with a finger on the photo. Marker draws a solid line; Neon
 * draws a glowing line; Eraser removes drawing only, never the photo. Drag the
 * slider from thin to thick. Undo removes the last stroke; Clear removes all
 * strokes. Done saves drawings = [{ pen, color, size, points }] to the shared
 * draft and returns to the Editor. X discards the new strokes.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  clearStoryDrawDraft,
  setStoryDrawDraft,
  type StoryDrawPen,
  type StoryDrawStroke,
} from '../navigation/storyDrawDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const MUTED = '#9CA3AF';
const SHEET = '#1A1A1A';
const MARKER_CARD = '#1F2937';
const BLUE = '#2196F3';
const NEON_PINK = '#EC4899';
const SLIDER_TRACK = '#4B5563';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';

type Tool = 'marker' | 'neon' | 'eraser';

const COLORS = [
  '#EF4444',
  '#F97316',
  '#FACC15',
  '#22C55E',
  '#2196F3',
  '#9333EA',
  '#EC4899',
  '#FFFFFF',
];

const MIN_SIZE = 2;
const MAX_SIZE = 14;

function uid() {
  return `draw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((value) => Number.isNaN(value))) return `rgba(255,255,255,${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isValidHex(value: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

export default function StoryDraw() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [tool, setTool] = useState<Tool>('marker');
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(5);
  const [strokes, setStrokes] = useState<StoryDrawStroke[]>([]);
  const [live, setLive] = useState<StoryDrawStroke | null>(null);

  const [wheelOpen, setWheelOpen] = useState(false);
  const [customHex, setCustomHex] = useState('#EF4444');
  const [customError, setCustomError] = useState<string | null>(null);

  const canvasW = useRef(1);
  const canvasH = useRef(1);
  const current = useRef<StoryDrawStroke | null>(null);

  const eraseAt = (pt: { x: number; y: number }) => {
    setStrokes((prev) => {
      const radius = 0.045;
      const next = prev.filter(
        (stroke) => !stroke.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < radius),
      );
      return next.length === prev.length ? prev : next;
    });
  };

  const canvasPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const pt = {
            x: Math.max(0, Math.min(1, event.nativeEvent.locationX / Math.max(1, canvasW.current))),
            y: Math.max(0, Math.min(1, event.nativeEvent.locationY / Math.max(1, canvasH.current))),
          };
          if (tool === 'eraser') {
            eraseAt(pt);
            current.current = null;
            setLive(null);
            return;
          }
          const stroke: StoryDrawStroke = {
            id: uid(),
            pen: tool,
            color,
            size,
            points: [pt],
          };
          current.current = stroke;
          setLive(stroke);
        },
        onPanResponderMove: (event) => {
          const pt = {
            x: Math.max(0, Math.min(1, event.nativeEvent.locationX / Math.max(1, canvasW.current))),
            y: Math.max(0, Math.min(1, event.nativeEvent.locationY / Math.max(1, canvasH.current))),
          };
          if (tool === 'eraser') {
            eraseAt(pt);
            return;
          }
          const stroke = current.current;
          if (!stroke) return;
          const last = stroke.points[stroke.points.length - 1];
          if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.008) return;
          stroke.points.push(pt);
          setLive({ ...stroke, points: [...stroke.points] });
        },
        onPanResponderRelease: () => {
          const stroke = current.current;
          current.current = null;
          setLive(null);
          if (stroke && stroke.points.length > 0) {
            setStrokes((prev) => [...prev, stroke]);
          }
        },
        onPanResponderTerminate: () => {
          current.current = null;
          setLive(null);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tool, color, size],
  );

  /* ---------------- Size slider ---------------- */
  const sliderW = useRef(1);
  const sliderPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / sliderW.current));
        setSize(Math.round(MIN_SIZE + ratio * (MAX_SIZE - MIN_SIZE)));
      },
      onPanResponderMove: (event) => {
        const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / sliderW.current));
        setSize(Math.round(MIN_SIZE + ratio * (MAX_SIZE - MIN_SIZE)));
      },
    }),
  ).current;
  const sizeRatio = (size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);

  const pickColor = (next: string) => {
    setColor(next);
    if (tool === 'eraser') setTool('marker');
  };

  const applyCustom = () => {
    const value = customHex.trim();
    if (!isValidHex(value)) {
      setCustomError('Enter a hex color like #FF6B00.');
      return;
    }
    pickColor(value.startsWith('#') ? value.toUpperCase() : `#${value.toUpperCase()}`);
    setCustomError(null);
    setWheelOpen(false);
  };

  const undo = () => setStrokes((prev) => prev.slice(0, -1));
  const clear = () => {
    current.current = null;
    setLive(null);
    setStrokes([]);
  };

  const onClose = () => {
    // Step 7: X cancels the drawing and discards the new strokes.
    clearStoryDrawDraft();
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  const onDone = () => {
    setStoryDrawDraft(strokes);
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  const renderStroke = (stroke: StoryDrawStroke, keyPrefix: string) =>
    stroke.points.map((point, index) => {
      const width = Math.max(1, stroke.size);
      const left = point.x * canvasW.current - width / 2;
      const top = point.y * canvasH.current - width / 2;
      const neon = stroke.pen === 'neon';
      if (neon) {
        const glowSize = width * 2.6;
        return (
          <View key={`${keyPrefix}-${index}`}>
            <View
              style={{
                position: 'absolute',
                left: point.x * canvasW.current - glowSize / 2,
                top: point.y * canvasH.current - glowSize / 2,
                width: glowSize,
                height: glowSize,
                borderRadius: glowSize / 2,
                backgroundColor: hexToRgba(stroke.color, 0.28),
              }}
            />
            <View
              style={{
                position: 'absolute',
                left,
                top,
                width,
                height: width,
                borderRadius: width / 2,
                backgroundColor: stroke.color,
                shadowColor: stroke.color,
                shadowOpacity: 1,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 0 },
                elevation: 6,
              }}
            />
          </View>
        );
      }
      return (
        <View
          key={`${keyPrefix}-${index}`}
          style={{
            position: 'absolute',
            left,
            top,
            width,
            height: width,
            borderRadius: width / 2,
            backgroundColor: stroke.color,
          }}
        />
      );
    });

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: X left, download icon right */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topCircle}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Cancel drawing and discard strokes">
          <Ionicons name="close" size={26} color={BLACK} />
        </Pressable>
        <View style={styles.topCircle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ionicons name="download-outline" size={24} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + user's drawing */}
      <View style={styles.canvasArea}>
        <View
          style={styles.canvas}
          onLayout={(event) => {
            canvasW.current = Math.max(1, event.nativeEvent.layout.width);
            canvasH.current = Math.max(1, event.nativeEvent.layout.height);
          }}
          {...canvasPan.panHandlers}>
          {userSelectedPhoto ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
            </View>
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={58} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
            </View>
          )}

          {/* User's drawing on top of the photo (or empty placeholder) */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {strokes.map((stroke) => renderStroke(stroke, stroke.id))}
            {live ? renderStroke(live, 'live') : null}
          </View>
        </View>
      </View>

      {/* Bottom sheet: BLACK #1A1A1A */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />

        {/* Pens row: Marker / Neon / Eraser */}
        <View style={styles.pensRow}>
          <Pressable
            style={[styles.penCard, tool === 'marker' ? styles.penCardActive : null]}
            onPress={() => setTool('marker')}
            accessibilityRole="button"
            accessibilityState={{ selected: tool === 'marker' }}
            accessibilityLabel="Marker pen, solid line">
            <MaterialCommunityIcons name="marker" size={28} color={WHITE} />
            <Text style={styles.penTitle}>Marker</Text>
          </Pressable>

          <Pressable
            style={styles.penCell}
            onPress={() => setTool('neon')}
            accessibilityRole="button"
            accessibilityState={{ selected: tool === 'neon' }}
            accessibilityLabel="Neon pen, glowing line">
            <MaterialCommunityIcons
              name="pencil"
              size={28}
              color={NEON_PINK}
              style={styles.neonIcon}
            />
            <Text style={styles.penTitle}>Neon</Text>
            <Text style={styles.penSub}>pink</Text>
          </Pressable>

          <Pressable
            style={styles.penCell}
            onPress={() => setTool('eraser')}
            accessibilityRole="button"
            accessibilityState={{ selected: tool === 'eraser' }}
            accessibilityLabel="Eraser, erase drawing only">
            <MaterialCommunityIcons name="eraser" size={28} color={WHITE} />
            <Text style={styles.penTitle}>Eraser</Text>
            <Text style={styles.penSub}>white</Text>
          </Pressable>
        </View>

        {/* Colors row: 8 exact circles + custom wheel */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.colorsRow}>
          {COLORS.map((item) => {
            const selected = color.toUpperCase() === item.toUpperCase() && tool !== 'eraser';
            return (
              <Pressable
                key={item}
                style={[
                  styles.colorCircle,
                  { backgroundColor: item },
                  item === '#FFFFFF' ? styles.whiteCircle : null,
                  selected ? styles.colorSelected : null,
                ]}
                onPress={() => pickColor(item)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Color ${item}`}>
                {selected ? <View style={styles.colorInnerRing} pointerEvents="none" /> : null}
              </Pressable>
            );
          })}
          <Pressable
            style={[styles.colorCircle, styles.wheelCircle]}
            onPress={() => {
              setCustomHex(color);
              setCustomError(null);
              setWheelOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Color wheel, custom color">
            <Ionicons name="color-palette" size={24} color={WHITE} />
          </Pressable>
        </ScrollView>

        {/* Size slider Thin to Thick */}
        <View style={styles.sizeRow}>
          <Text style={styles.sizeLabel}>Thin</Text>
          <View
            style={styles.sliderTouch}
            onLayout={(event) => {
              sliderW.current = Math.max(1, event.nativeEvent.layout.width);
            }}
            {...sliderPan.panHandlers}>
            <View style={styles.sliderTrack} />
            <View
              style={[
                styles.sliderDot,
                {
                  left: `${sizeRatio * 100}%`,
                  width: 16 + size * 0.9,
                  height: 16 + size * 0.9,
                  borderRadius: (16 + size * 0.9) / 2,
                  marginLeft: -(16 + size * 0.9) / 2,
                  top: 18 - (16 + size * 0.9) / 2,
                },
              ]}
            />
          </View>
          <Text style={styles.sizeLabel}>Thick</Text>
        </View>

        {/* Undo / Clear / Done row */}
        <View style={styles.actionsRow}>
          <Pressable
            style={styles.actionBtn}
            onPress={undo}
            disabled={strokes.length === 0}
            accessibilityRole="button"
            accessibilityLabel="Undo last stroke">
            <Ionicons name="arrow-undo" size={24} color={strokes.length === 0 ? '#6B7280' : WHITE} />
            <Text style={[styles.actionText, strokes.length === 0 ? styles.actionTextDim : null]}>Undo</Text>
          </Pressable>
          <Pressable
            style={styles.actionBtn}
            onPress={clear}
            disabled={strokes.length === 0}
            accessibilityRole="button"
            accessibilityLabel="Clear all drawing">
            <Ionicons name="trash-outline" size={24} color={strokes.length === 0 ? '#6B7280' : WHITE} />
            <Text style={[styles.actionText, strokes.length === 0 ? styles.actionTextDim : null]}>Clear</Text>
          </Pressable>
          <Pressable
            style={styles.doneButton}
            onPress={onDone}
            accessibilityRole="button"
            accessibilityLabel="Done, save drawing">
            <Text style={styles.doneButtonText}>Done</Text>
          </Pressable>
        </View>
      </View>

      {/* Custom color modal */}
      <Modal visible={wheelOpen} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setWheelOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setWheelOpen(false)} accessibilityLabel="Close custom color picker" />
          <View style={styles.modalPanel}>
            <View style={styles.modalHead}>
              <Pressable onPress={() => setWheelOpen(false)} style={styles.modalClose} accessibilityRole="button" accessibilityLabel="Close custom color picker">
                <Ionicons name="close" size={24} color={BLACK} />
              </Pressable>
              <Text style={styles.modalTitle}>Custom color</Text>
              <View style={styles.modalClose} />
            </View>
            <View style={styles.customPreviewRow}>
              <View
                style={[
                  styles.customPreview,
                  { backgroundColor: isValidHex(customHex) ? customHex : '#EF4444' },
                ]}
              />
              <View style={styles.customInputWrap}>
                <Text style={styles.customHash}>#</Text>
                <TextInput
                  value={customHex.replace('#', '')}
                  onChangeText={(value) => setCustomHex(`#${value.replace('#', '')}`)}
                  placeholder="EF4444"
                  placeholderTextColor={MUTED}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={7}
                  style={styles.customInput}
                  accessibilityLabel="Hex color"
                />
              </View>
            </View>
            {customError ? <Text style={styles.errorText}>{customError}</Text> : null}
            <Pressable style={styles.modalApply} onPress={applyCustom} accessibilityRole="button" accessibilityLabel="Use custom color">
              <Text style={styles.modalApplyText}>Use color</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvasArea: { flex: 1, paddingHorizontal: 16, paddingBottom: 12 },
  canvas: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  sheet: {
    backgroundColor: SHEET,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingHorizontal: 14,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#4B5563',
    marginBottom: 10,
  },
  pensRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  penCard: {
    flex: 1,
    minHeight: 86,
    borderRadius: 14,
    backgroundColor: MARKER_CARD,
    borderWidth: 1,
    borderColor: '#374151',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  penCardActive: {
    borderColor: '#6B7280',
    shadowColor: '#000000',
    shadowOpacity: 0.5,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  penCell: {
    flex: 1,
    minHeight: 86,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 14,
  },
  neonIcon: {
    textShadowColor: NEON_PINK,
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 0 },
  },
  penTitle: { color: WHITE, fontSize: 15, fontFamily: fonts2026.sansMedium },
  penSub: { color: MUTED, fontSize: 11, fontFamily: fonts2026.sans },
  colorsRow: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 2,
  },
  colorCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteCircle: { borderWidth: 1, borderColor: '#D1D5DB' },
  colorSelected: {
    borderWidth: 3,
    borderColor: WHITE,
  },
  colorInnerRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: WHITE,
  },
  wheelCircle: {
    backgroundColor: '#374151',
    borderWidth: 2,
    borderColor: '#6B7280',
  },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  sizeLabel: { color: MUTED, fontSize: 14, fontFamily: fonts2026.sans },
  sliderTouch: { flex: 1, height: 36, justifyContent: 'center' },
  sliderTrack: { height: 4, borderRadius: 2, backgroundColor: SLIDER_TRACK },
  sliderDot: {
    position: 'absolute',
    backgroundColor: WHITE,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 6,
  },
  actionText: { color: WHITE, fontSize: 13, fontFamily: fonts2026.sans },
  actionTextDim: { color: '#6B7280' },
  doneButton: {
    flex: 1.2,
    height: 46,
    borderRadius: 23,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButtonText: { color: WHITE, fontSize: 17, fontFamily: fonts2026.sansBold },
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  modalPanel: {
    backgroundColor: WHITE,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', height: 56 },
  modalClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { flex: 1, textAlign: 'center', color: BLACK, fontSize: 18, fontFamily: fonts2026.sansBold },
  customPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 },
  customPreview: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: '#E5E7EB' },
  customInputWrap: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 4,
  },
  customHash: { color: MUTED, fontSize: 17, fontFamily: fonts2026.sans },
  customInput: { flex: 1, color: BLACK, fontSize: 17, fontFamily: fonts2026.mono, paddingVertical: 0 },
  errorText: { color: '#EF4444', fontSize: 13, marginTop: 8, fontFamily: fonts2026.sans },
  modalApply: {
    height: 50,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  modalApplyText: { color: WHITE, fontSize: 17, fontFamily: fonts2026.sansSemiBold },
});
