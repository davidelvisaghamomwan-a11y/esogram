/**
 * Esogram STORY — TEXT TOOL Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <                         Done   │  black background
 *   ├──────────────────────────────────┤
 *   │   ┌──────────────────────────┐   │
 *   │   │     Type something       │   │  GRAY preview box only (no photos)
 *   │   └──────────────────────────┘   │
 *   │ [Classic] Modern Neon Typewriter Strong │ font pills
 *   │ ● ● ● ● ● ● ● ●  ◉              │  color circles + custom color wheel
 *   │ A ─────────●───────── A         │  size slider, also pinch on preview
 *   │  align  |  None Typewriter Pop Bounce │
 *   │   Q W E R T Y U I O P ...       │  phone keyboard
 *   └──────────────────────────────────┘
 *
 * Typing is direct in the preview (phone keyboard opens). Font and colour
 * change instantly. Tap a colour to pick it; tap the same colour again to
 * switch the background on / off. The colour wheel opens a custom colour box.
 * Size slider and pinch on the preview both change the size. Done saves
 * storyText to the shared draft and returns to the Story Editor. Back cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import {
  clearStoryTextDraft,
  DEFAULT_STORY_TEXT,
  peekStoryTextDraft,
  setStoryTextDraft,
  type StoryTextAlign,
  type StoryTextAnimation,
  type StoryTextFont,
} from '../navigation/storyTextDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const MUTED = '#8E8E8E';
const BLUE = '#0A84FF';
const PREVIEW_BG = '#3A3A3A';
const BORDER = '#4A4A4A';

const FONTS: { key: StoryTextFont; label: string }[] = [
  { key: 'classic', label: 'Classic' },
  { key: 'modern', label: 'Modern' },
  { key: 'neon', label: 'Neon' },
  { key: 'typewriter', label: 'Typewriter' },
  { key: 'strong', label: 'Strong' },
];

const COLORS = ['#FFFFFF', '#8E8E8E', '#FF3B30', '#FF9500', '#FFE600', '#34C759', '#0A84FF', '#AF52DE'];
const EXTRA_COLORS = ['#FF2D55', '#5AC8FA', '#00C7BE', '#FFD60A', '#30D158', '#BF5AF2', '#A2845E', '#1C1C1E'];

const ALIGNS: { key: StoryTextAlign; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { key: 'left', icon: 'reorder-three-outline', label: 'Align left' },
  { key: 'center', icon: 'menu-outline', label: 'Align center' },
  { key: 'right', icon: 'reorder-two-outline', label: 'Align right' },
];

const ANIMATIONS: StoryTextAnimation[] = ['none', 'typewriter', 'pop', 'bounce'];
const MIN_SIZE = 14;
const MAX_SIZE = 72;
const TRACK_WIDTH_FALLBACK = 260;

function familyFor(font: StoryTextFont): string {
  switch (font) {
    case 'modern':
      return fonts2026.sansMedium;
    case 'neon':
      return fonts2026.sansBold;
    case 'typewriter':
      return fonts2026.mono;
    case 'strong':
      return fonts2026.sansHeadline;
    default:
      return fonts2026.sansBold;
  }
}

function labelFor(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function StoryText() {
  const insets = useSafeAreaInsets();
  const keyboardPad = useKeyboardPadding();
  const saved = peekStoryTextDraft() ?? DEFAULT_STORY_TEXT;

  const [text, setText] = useState(saved.text);
  const [font, setFont] = useState<StoryTextFont>(saved.font);
  const [color, setColor] = useState(saved.color);
  const [bgColor, setBgColor] = useState<string | null>(saved.bgColor);
  const [size, setSize] = useState(saved.size);
  const [align, setAlign] = useState<StoryTextAlign>(saved.align);
  const [animation, setAnimation] = useState<StoryTextAnimation>(saved.animation);
  const [customOpen, setCustomOpen] = useState(false);
  const [customHex, setCustomHex] = useState(saved.color);
  const [customTarget, setCustomTarget] = useState<'text' | 'bg'>('text');

  const x = saved.x;
  const y = saved.y;
  const rotation = saved.rotation;
  const editingId = saved.editingId;

  /* ---------------- Animation preview ---------------- */
  const animScale = useRef(new Animated.Value(1)).current;
  const animY = useRef(new Animated.Value(0)).current;
  const animOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    animScale.stopAnimation();
    animY.stopAnimation();
    animOpacity.stopAnimation();
    animScale.setValue(1);
    animY.setValue(0);
    animOpacity.setValue(1);
    if (animation === 'pop') {
      Animated.sequence([
        Animated.timing(animScale, { toValue: 0.6, duration: 120, useNativeDriver: true }),
        Animated.spring(animScale, { toValue: 1.15, friction: 4, useNativeDriver: true }),
        Animated.spring(animScale, { toValue: 1, friction: 5, useNativeDriver: true }),
      ]).start();
      return;
    }
    if (animation === 'bounce') {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(animY, { toValue: -14, duration: 300, useNativeDriver: true }),
          Animated.timing(animY, { toValue: 0, duration: 300, useNativeDriver: true }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }
    if (animation === 'typewriter') {
      Animated.sequence([
        Animated.timing(animOpacity, { toValue: 0.2, duration: 80, useNativeDriver: true }),
        Animated.timing(animOpacity, { toValue: 1, duration: 260, useNativeDriver: true }),
      ]).start();
    }
    return undefined;
  }, [animation, text, animOpacity, animScale, animY]);

  /* ---------------- Size slider ---------------- */
  const trackRef = useRef<View>(null);
  const trackLeft = useRef(0);
  const trackWidth = useRef(TRACK_WIDTH_FALLBACK);
  const sizeAtStart = useRef(size);
  const latestSize = useRef(size);
  latestSize.current = size;

  const clampSize = (value: number) => Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(value)));

  const sliderPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          trackRef.current?.measureInWindow((xPos, _y, width) => {
            trackLeft.current = xPos;
            if (width > 0) trackWidth.current = width;
          });
          const pageX = event.nativeEvent.pageX;
          if (pageX > 0) {
            const ratio = (pageX - trackLeft.current) / Math.max(1, trackWidth.current);
            const next = clampSize(MIN_SIZE + Math.max(0, Math.min(1, ratio)) * (MAX_SIZE - MIN_SIZE));
            sizeAtStart.current = next;
            setSize(next);
          } else {
            sizeAtStart.current = latestSize.current;
          }
        },
        onPanResponderMove: (event) => {
          const pageX = event.nativeEvent.pageX;
          const ratio = (pageX - trackLeft.current) / Math.max(1, trackWidth.current);
          setSize(clampSize(MIN_SIZE + Math.max(0, Math.min(1, ratio)) * (MAX_SIZE - MIN_SIZE)));
        },
      }),
    [],
  );

  /* Pinch on the preview also changes the size. */
  const pinchStart = useRef({ dist: 0, size: 32 });
  const previewPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2,
        onPanResponderGrant: (event) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            pinchStart.current = { dist: Math.hypot(dx, dy) || 1, size: latestSize.current };
          }
        },
        onPanResponderMove: (event) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2 && pinchStart.current.dist > 0) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.hypot(dx, dy) || 1;
            setSize(clampSize(pinchStart.current.size * (dist / pinchStart.current.dist)));
          }
        },
      }),
    [],
  );

  /* ---------------- Colour ---------------- */
  const tapColor = (value: string) => {
    if (color === value) {
      // Tap the selected colour again: background ON / OFF.
      setBgColor((current) => (current ? null : value));
      return;
    }
    setColor(value);
    if (bgColor) setBgColor(value);
  };

  const openCustomColor = (target: 'text' | 'bg') => {
    setCustomTarget(target);
    setCustomHex(target === 'text' ? color : bgColor ?? '#FFFFFF');
    setCustomOpen(true);
  };

  const applyCustomColor = () => {
    let hex = customHex.trim();
    if (!hex.startsWith('#')) hex = `#${hex}`;
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return;
    if (customTarget === 'text') {
      setColor(hex);
      if (bgColor) setBgColor(hex);
    } else {
      setBgColor(hex);
    }
    setCustomOpen(false);
  };

  /* ---------------- Save / cancel ---------------- */
  const onBack = useCallback(() => {
    clearStoryTextDraft();
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  }, []);

  const onDone = useCallback(() => {
    const value = text.trim();
    if (!value) {
      clearStoryTextDraft();
      if (router.canGoBack()) router.back();
      else router.replace('/story/editor' as never);
      return;
    }
    setStoryTextDraft({
      editingId,
      text: value,
      font,
      color,
      bgColor,
      size,
      align,
      animation,
      x,
      y,
      rotation,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  }, [align, animation, bgColor, color, editingId, font, rotation, size, text, x, y]);

  const thumbRatio = (size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top, paddingBottom: Platform.OS === 'ios' ? 0 : keyboardPad }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: Back, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving text">
          <Ionicons name="chevron-back" size={32} color={WHITE} />
        </Pressable>
        <Pressable
          style={[styles.topBtn, styles.doneBtn]}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, save text">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      {/* Gray preview box with direct typing */}
      <View style={styles.previewArea}>
        <View style={styles.previewBox} {...previewPan.panHandlers}>
          <Animated.View
            style={[
              styles.previewInner,
              { opacity: animOpacity, transform: [{ scale: animScale }, { translateY: animY }] },
            ]}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Type something"
              placeholderTextColor="#B8B8B8"
              autoFocus
              multiline
              blurOnSubmit={false}
              style={[
                styles.previewInput,
                {
                  color,
                  backgroundColor: bgColor ?? 'transparent',
                  fontSize: size,
                  lineHeight: Math.round(size * 1.25),
                  textAlign: align,
                  fontFamily: familyFor(font),
                },
                font === 'neon'
                  ? { textShadowColor: color, textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } }
                  : null,
              ]}
              accessibilityLabel="Story text"
            />
          </Animated.View>
        </View>
      </View>

      {/* Fonts row */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
        {FONTS.map((item) => {
          const active = font === item.key;
          return (
            <Pressable
              key={item.key}
              style={[styles.fontPill, active ? styles.fontPillActive : null]}
              onPress={() => setFont(item.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${item.label} font`}>
              <Text
                style={[
                  styles.fontPillText,
                  { fontFamily: familyFor(item.key) },
                  item.key === 'neon' ? { textShadowColor: WHITE, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } } : null,
                  active ? styles.fontPillTextActive : null,
                ]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Colors row + custom colour wheel */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colorsRow}>
        {COLORS.map((value) => {
          const selected = color === value;
          return (
            <Pressable
              key={value}
              style={[
                styles.colorOuter,
                selected ? styles.colorOuterActive : null,
                bgColor === value && selected ? styles.bgColorOn : null,
              ]}
              onPress={() => tapColor(value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Color ${value}${selected ? ', tap again for background' : ''}`}>
              <View style={[styles.colorCircle, { backgroundColor: value }]} />
            </Pressable>
          );
        })}
        <Pressable
          style={styles.colorOuter}
          onPress={() => openCustomColor('text')}
          accessibilityRole="button"
          accessibilityLabel="Custom text color">
          <Ionicons name="color-palette-outline" size={26} color={WHITE} />
        </Pressable>
      </ScrollView>

      {/* Size slider */}
      <View style={styles.sliderRow}>
        <Text style={styles.smallA}>A</Text>
        <Pressable
          ref={trackRef}
          style={styles.sliderTrack}
          onLayout={(event) => {
            trackWidth.current = event.nativeEvent.layout.width || TRACK_WIDTH_FALLBACK;
          }}
          {...sliderPan.panHandlers}
          accessibilityRole="adjustable"
          accessibilityLabel="Text size">
          <View style={styles.sliderLine} />
          <View style={[styles.sliderThumb, { left: `${Math.max(0, Math.min(1, thumbRatio)) * 100}%` }]} />
        </Pressable>
        <Text style={styles.bigA}>A</Text>
      </View>

      {/* Align + animation row */}
      <View style={styles.optionsRow}>
        {ALIGNS.map((item) => {
          const active = align === item.key;
          return (
            <Pressable
              key={item.key}
              style={[styles.squareBtn, active ? styles.squareBtnActive : null]}
              onPress={() => setAlign(item.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}>
              <Ionicons name={item.icon} size={20} color={active ? WHITE : MUTED} />
            </Pressable>
          );
        })}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.animChips}>
          {ANIMATIONS.map((value) => {
            const active = animation === value;
            return (
              <Pressable
                key={value}
                style={[styles.animChip, active ? styles.animChipActive : null]}
                onPress={() => setAnimation(value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${labelFor(value)} animation`}>
                <Text style={[styles.animChipText, active ? styles.animChipTextActive : null]}>
                  {labelFor(value)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Custom colour modal */}
      <Modal visible={customOpen} transparent animationType="fade" onRequestClose={() => setCustomOpen(false)}>
        <KeyboardAvoidingView
          style={[styles.modalRoot, { paddingBottom: Platform.OS === 'ios' ? 0 : keyboardPad }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCustomOpen(false)} />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Custom color</Text>
            <View style={styles.modalTargets}>
              <Pressable
                style={[styles.targetChip, customTarget === 'text' ? styles.targetChipActive : null]}
                onPress={() => setCustomTarget('text')}
                accessibilityRole="button"
                accessibilityState={{ selected: customTarget === 'text' }}>
                <Text style={styles.targetText}>Text color</Text>
              </Pressable>
              <Pressable
                style={[styles.targetChip, customTarget === 'bg' ? styles.targetChipActive : null]}
                onPress={() => setCustomTarget('bg')}
                accessibilityRole="button"
                accessibilityState={{ selected: customTarget === 'bg' }}>
                <Text style={styles.targetText}>Background</Text>
              </Pressable>
            </View>
            <View style={styles.extraGrid}>
              {EXTRA_COLORS.map((value) => (
                <Pressable
                  key={value}
                  style={[styles.extraSwatch, { backgroundColor: value }]}
                  onPress={() => setCustomHex(value)}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${value}`}
                />
              ))}
            </View>
            <TextInput
              value={customHex}
              onChangeText={setCustomHex}
              placeholder="#FFFFFF"
              placeholderTextColor={MUTED}
              autoCapitalize="characters"
              maxLength={7}
              style={styles.hexInput}
              accessibilityLabel="Custom hex color"
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.modalCancel} onPress={() => setCustomOpen(false)} accessibilityRole="button">
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.modalApply} onPress={applyCustomColor} accessibilityRole="button">
                <Text style={styles.modalApplyText}>Apply</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BLACK },
  topBar: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  topBtn: { minWidth: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  doneBtn: { alignItems: 'flex-end', paddingHorizontal: 8 },
  doneText: { color: BLUE, fontSize: 19, fontFamily: fonts2026.sansBold },
  previewArea: { alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10 },
  previewBox: {
    width: '100%',
    aspectRatio: 1.02,
    maxHeight: 360,
    borderRadius: 16,
    backgroundColor: PREVIEW_BG,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    overflow: 'hidden',
  },
  previewInner: { maxWidth: '100%' },
  previewInput: {
    minWidth: 160,
    maxWidth: '100%',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pillsRow: { gap: 8, paddingHorizontal: 16, paddingBottom: 10, alignItems: 'center' },
  fontPill: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 21,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontPillActive: { borderColor: WHITE, backgroundColor: '#2A2A2A' },
  fontPillText: { color: '#D0D0D0', fontSize: 16 },
  fontPillTextActive: { color: WHITE },
  colorsRow: { gap: 12, paddingHorizontal: 16, paddingBottom: 10, alignItems: 'center' },
  colorOuter: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorOuterActive: { borderColor: WHITE },
  bgColorOn: { backgroundColor: '#333333' },
  colorCircle: { width: 32, height: 32, borderRadius: 16 },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 22, paddingVertical: 6 },
  smallA: { color: MUTED, fontSize: 14, fontFamily: fonts2026.sans },
  bigA: { color: MUTED, fontSize: 22, fontFamily: fonts2026.sans },
  sliderTrack: { flex: 1, height: 36, justifyContent: 'center' },
  sliderLine: { height: 2, backgroundColor: '#5A5A5A', borderRadius: 1 },
  sliderThumb: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: WHITE,
    marginLeft: -12,
    top: 6,
  },
  optionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingBottom: 6 },
  squareBtn: {
    width: 36,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareBtnActive: { borderColor: WHITE, backgroundColor: '#2A2A2A' },
  animChips: { gap: 6, paddingLeft: 4, alignItems: 'center' },
  animChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  animChipActive: { borderColor: WHITE, backgroundColor: '#2A2A2A' },
  animChipText: { color: MUTED, fontSize: 13, fontFamily: fonts2026.sansMedium },
  animChipTextActive: { color: WHITE },
  modalRoot: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 360, backgroundColor: '#161616', borderRadius: 18, padding: 18, gap: 12 },
  modalTitle: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
  modalTargets: { flexDirection: 'row', gap: 8 },
  targetChip: { height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  targetChipActive: { borderColor: WHITE, backgroundColor: '#2A2A2A' },
  targetText: { color: WHITE, fontSize: 13, fontFamily: fonts2026.sansMedium },
  extraGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  extraSwatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: '#444444' },
  hexInput: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.mono,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalCancel: { height: 40, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  modalCancelText: { color: WHITE, fontSize: 15, fontFamily: fonts2026.sans },
  modalApply: { height: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  modalApplyText: { color: WHITE, fontSize: 15, fontFamily: fonts2026.sansBold },
});
