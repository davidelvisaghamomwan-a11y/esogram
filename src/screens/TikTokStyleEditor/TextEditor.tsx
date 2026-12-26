import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextStyle,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { editorChromeColors as chrome } from '@/lib/theme';
import { TOUCH_TARGET } from '@/lib/layout';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { TextBackground, TextOverlay } from '@/src/types/create';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { textSliderLayout } from './textEditorLayout';
import { fontStyle, textBackgroundMode, textOverlayStyle } from './overlays';
import { TextTemplateSheet } from './TextTemplateSheet';
import { TextDurationSheet } from './TextDurationSheet';
import { TextToSpeechSheet } from './TextToSpeechSheet';
import type { TextTemplate, TextStylePatch as TextTemplatePatch } from './textTemplates';
import { supportsTextToSpeech } from '@esogram/audio-mixer';
import {
  clampTextSize,
  EDITOR_TEXT_COLORS,
  EDITOR_TEXT_FONTS,
  TEXT_EDITOR_ROW_HEIGHT,
  TEXT_EDITOR_TOOLBAR_HEIGHT,
  TEXT_SIZE_BASE,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
} from './textEditorConfig';

const RAINBOW = ['#FE2C55', '#FF8A00', '#FFD60A', '#2ECC71', '#25F4EE', '#0095F6', '#7B61FF', '#E84393'] as const;
const CARET = '#FE2C55';
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
const TEXT_SLIDER_THUMB = 32;
const TEXT_SLIDER_TOUCH = 56;
const TEXT_SLIDER_EDGE_MARGIN = 14;
const TEXT_SLIDER_TOP_WIDTH = 28;
const TEXT_SLIDER_BOTTOM_WIDTH = 5;
const TRASH_CIRCLE_SIZE = 64;
const TRASH_HIT_RADIUS = 56;

export type TextEditorPanel = 'font' | 'color';
/** The value stored in `TextOverlay.font`: a real bundled font preset id. */
export type TextStylePreset = TextOverlay['font'];
/** One editable text item drawn on the media canvas. */
export type OverlayTextItem = TextOverlay;
/** Closed hides the style strip; styles shows it; editing shows it with the input focused. */
export type EditorSheetState = 'closed' | 'styles' | 'editing';
type TextStylePatch = TextTemplatePatch & Partial<Pick<TextOverlay, 'x' | 'y' | 'rotation' | 'start' | 'end'>>;
export type TextEditorFrame = { x: number; y: number; width: number; height: number };

type Props = {
  item: OverlayTextItem;
  width: number;
  topInset: number;
  bottomInset: number;
  /** The visible media rectangle inside the stage, in root coordinates. */
  frame: TextEditorFrame;
  /** Full timeline length in seconds; bounds the text start and end controls. */
  totalDuration: number;
  panel: TextEditorPanel;
  onPanelChange: (panel: TextEditorPanel) => void;
  onChangeText: (value: string) => void;
  onUpdate: (patch: TextStylePatch) => void;
  onDone: () => void;
  onCancel: () => void;
  /** Lets the canvas restore its background when the style controls are dismissed. */
  onSheetVisibilityChange: (visible: boolean) => void;
  /** Removes the text permanently after it is dropped on the trash circle. */
  onDelete: () => void;
  /** The chosen photo, drawn directly inside the transparent overlay so it stays visible. */
  mediaBackdrop?: ReactNode;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(min, value), Math.max(min, max));
}

function textSliderThumbTop(trackHeight: number, value: number) {
  const travel = Math.max(0, trackHeight - TEXT_SLIDER_THUMB);
  const ratio = clamp((value - TEXT_SIZE_MIN) / (TEXT_SIZE_MAX - TEXT_SIZE_MIN), 0, 1);
  return travel * (1 - ratio);
}

function textSliderDragValue(input: {
  startValue: number;
  startY: number;
  currentY: number;
  trackHeight: number;
  min: number;
  max: number;
  step?: number;
}) {
  const { startValue, startY, currentY, trackHeight, min, max } = input;
  const range = max - min;
  if (range <= 0 || trackHeight <= TEXT_SLIDER_THUMB) return startValue;
  const travel = trackHeight - TEXT_SLIDER_THUMB;
  const raw = startValue + ((startY - currentY) / travel) * range;
  const step = input.step && input.step > 0 ? input.step : 1;
  const snapped = Math.round(clamp(raw, min, max) / step) * step;
  return clampTextSize(clamp(snapped, min, max));
}

function Rainbow({ size }: { size: number }) {
  const radius = size / 2;
  return <View style={[styles.rainbow, { width: size, height: size, borderRadius: radius }]}>
    <LinearGradient
      colors={RAINBOW}
      locations={[0, 0.14, 0.29, 0.43, 0.57, 0.71, 0.86, 1]}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
    <View pointerEvents="none" style={[styles.rainbowCore, { width: size * 0.34, height: size * 0.34, borderRadius: size * 0.17 }]} />
  </View>;
}

/** One smooth translucent tapered track: rounded cap, straight tapering body and rounded tip. */
function TaperedTrack({ height }: { height: number }) {
  if (height <= 0) return null;
  const cap = TEXT_SLIDER_TOP_WIDTH / 2;
  const tip = TEXT_SLIDER_BOTTOM_WIDTH / 2;
  const taper = (TEXT_SLIDER_TOP_WIDTH - TEXT_SLIDER_BOTTOM_WIDTH) / 2;
  return (
    <View pointerEvents="none" needsOffscreenAlphaCompositing style={[styles.taperTrack, { height: height + cap + tip, top: TEXT_SLIDER_THUMB / 2 - cap }]}>
      <View style={[styles.taperSlice, {
        top: 0, height: cap + 1, width: cap * 2, left: (TEXT_SLIDER_TOUCH - cap * 2) / 2,
        borderTopLeftRadius: cap, borderTopRightRadius: cap,
      }]} />
      <View style={[styles.taperBody, {
        top: cap, left: (TEXT_SLIDER_TOUCH - TEXT_SLIDER_TOP_WIDTH) / 2,
        width: TEXT_SLIDER_TOP_WIDTH, height,
        borderTopWidth: height, borderLeftWidth: taper, borderRightWidth: taper,
      }]} />
      <View style={[styles.taperSlice, {
        top: cap + height, height: tip, width: tip * 2, left: (TEXT_SLIDER_TOUCH - tip * 2) / 2,
        borderBottomLeftRadius: tip, borderBottomRightRadius: tip,
      }]} />
    </View>
  );
}

function TextSizeSlider({ value, onChange, top, height }: {
  value: number;
  onChange: (value: number) => void;
  top: number;
  height: number;
}) {
  const drag = useRef({ startY: 0, startValue: value });
  const latest = useRef({ value, onChange, height });
  latest.current = { value, onChange, height };
  const gesture = useMemo(() =>
    Gesture.Pan().minDistance(0).runOnJS(true)
      .shouldCancelWhenOutside(false)
      .onBegin(({ y }) => {
        drag.current = { startY: y, startValue: latest.current.value };
      })
      .onUpdate(({ y }) => {
        const current = latest.current;
        current.onChange(textSliderDragValue({
          startValue: drag.current.startValue,
          startY: drag.current.startY,
          currentY: y,
          trackHeight: current.height,
          min: TEXT_SIZE_MIN,
          max: TEXT_SIZE_MAX,
          step: 0.5,
        }));
      }), []);
  const travel = Math.max(0, height - TEXT_SLIDER_THUMB);
  const thumbY = textSliderThumbTop(height, value);
  return (
    <View style={[styles.sizeSlider, { top, height }]} accessibilityRole="adjustable" accessibilityLabel="Text size"
      aria-valuemin={TEXT_SIZE_MIN} aria-valuemax={TEXT_SIZE_MAX} aria-valuenow={Math.round(value)}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'increment') onChange(clampTextSize(value + 2));
        if (nativeEvent.actionName === 'decrement') onChange(clampTextSize(value - 2));
      }}>
      <GestureDetector gesture={gesture}>
        <View style={styles.sizeTouchArea}>
          <TaperedTrack height={travel} />
          <View pointerEvents="none" style={[styles.thumb, { top: thumbY }]} />
        </View>
      </GestureDetector>
    </View>
  );
}

export function TextEditor({
  item, width, topInset, bottomInset, frame, totalDuration, panel, onPanelChange,
  onChangeText, onUpdate, onDone, onCancel, onDelete, onSheetVisibilityChange, mediaBackdrop,
}: Props) {
  const { height: screenHeight } = useWindowDimensions();
  // Only the floating style strip lifts for the keyboard. The photo canvas never moves.
  const keyboardPad = useKeyboardPadding();
  const keyboardHeight = useKeyboardHeight();
  const styleBarLift = Platform.OS === 'ios' ? keyboardHeight : keyboardPad;
  const styleBarBottom = keyboardHeight > 0 ? styleBarLift : bottomInset;
  const [editorSheetState, setEditorSheetState] = useState<EditorSheetState>('editing');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templatesOpenRef = useRef(false);
  const [durationOpen, setDurationOpen] = useState(false);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [speechOpen, setSpeechOpen] = useState(false);
  const speechOpenRef = useRef(false);
  const sheetVisible = editorSheetState !== 'closed';
  const controlsOpacity = useRef(new Animated.Value(1)).current;
  const inputRef = useRef<TextInput>(null);
  const keyboardWasShown = useRef(false);
  const fontScroll = useRef<ScrollView>(null);
  const fontPositions = useRef<Record<string, number>>({});
  const motion = useRef(new Animated.Value(1)).current;
  const dragX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const dropScale = useRef(new Animated.Value(1)).current;
  const dragStart = useRef({ x: 0, y: 0 });
  const overTrashRef = useRef(false);
  const [draggingText, setDraggingText] = useState(false);
  const [overTrash, setOverTrash] = useState(false);
  const [inputHeight, setInputHeight] = useState(0);
  const [textBoxWidth, setTextBoxWidth] = useState(0);
  const currentFont = item.font === 'Comic' ? 'Comic Sans' : item.font;
  const backgroundMode = textBackgroundMode(item);
  const value = clampTextSize(TEXT_SIZE_BASE * (item.scale ?? 1));
  const latest = useRef({ value, rotation: item.rotation ?? 0, onUpdate });
  latest.current = { value, rotation: item.rotation ?? 0, onUpdate };
  // Coalesce slider drag updates to one store write per frame so the preview does not stutter.
  const pendingSize = useRef<number | null>(null);
  const sizeFrame = useRef<number | null>(null);
  const flushSize = () => {
    if (sizeFrame.current !== null) cancelAnimationFrame(sizeFrame.current);
    sizeFrame.current = null;
    const pending = pendingSize.current;
    pendingSize.current = null;
    if (pending !== null && pending !== latest.current.value) latest.current.onUpdate({ scale: pending / TEXT_SIZE_BASE });
  };
  useEffect(() => () => {
    if (sizeFrame.current !== null) cancelAnimationFrame(sizeFrame.current);
  }, []);
  const finishEditing = () => { flushSize(); onDone(); };
  const setSize = (next: number) => {
    const clamped = clampTextSize(next);
    pendingSize.current = clamped;
    if (sizeFrame.current !== null) return;
    sizeFrame.current = requestAnimationFrame(() => {
      sizeFrame.current = null;
      const pending = pendingSize.current;
      pendingSize.current = null;
      if (pending !== null && pending !== latest.current.value) latest.current.onUpdate({ scale: pending / TEXT_SIZE_BASE });
    });
  };

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    motion.setValue(1);
    if (!['Fade', 'Bounce', 'Glow'].includes(item.animation)) return;
    const effect = Animated.loop(Animated.sequence([
      Animated.timing(motion, { toValue: 0, duration: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(motion, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    effect.start();
    return () => effect.stop();
  }, [item.animation, motion]);

  const showSheet = () => {
    controlsOpacity.stopAnimation();
    controlsOpacity.setValue(1);
    setEditorSheetState('editing');
    onSheetVisibilityChange(true);
  };
  const keepTyping = () => {
    showSheet();
    inputRef.current?.focus();
  };
  // A tap on empty photo area collapses the style strip and blurs the input.
  const hideSheet = () => {
    // Ignore the later hide event after a photo tap, even if the user refocuses quickly.
    keyboardWasShown.current = false;
    setBackgroundOpen(false);
    setEditorSheetState('closed');
    onSheetVisibilityChange(false);
    Animated.timing(controlsOpacity, { toValue: 0, duration: 160, useNativeDriver: true }).start();
    inputRef.current?.blur();
    Keyboard.dismiss();
  };
  const hideSheetRef = useRef(hideSheet);
  hideSheetRef.current = hideSheet;
  useEffect(() => {
    // Android Back can dismiss the keyboard without blurring the input.
    const show = Keyboard.addListener('keyboardDidShow', () => { keyboardWasShown.current = true; });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      if (!keyboardWasShown.current || templatesOpenRef.current || speechOpenRef.current) return;
      hideSheetRef.current();
    });
    return () => { show.remove(); hide.remove(); };
  }, []);

  const openTemplates = () => {
    keyboardWasShown.current = false;
    templatesOpenRef.current = true;
    setBackgroundOpen(false);
    setDurationOpen(false);
    setSpeechOpen(false);
    speechOpenRef.current = false;
    onPanelChange('font');
    controlsOpacity.stopAnimation();
    controlsOpacity.setValue(1);
    setEditorSheetState('styles');
    onSheetVisibilityChange(true);
    setTemplatesOpen(true);
    Keyboard.dismiss();
    inputRef.current?.blur();
  };
  const closeTemplates = () => {
    templatesOpenRef.current = false;
    setTemplatesOpen(false);
    requestAnimationFrame(() => {
      showSheet();
      inputRef.current?.focus();
    });
  };
  const handleTemplateSelect = (template: TextTemplate) => {
    onUpdate(template.patch);
  };
  const openDuration = () => {
    keyboardWasShown.current = false;
    templatesOpenRef.current = false;
    setBackgroundOpen(false);
    setTemplatesOpen(false);
    setSpeechOpen(false);
    speechOpenRef.current = false;
    setDurationOpen(true);
    onPanelChange('font');
    controlsOpacity.stopAnimation();
    controlsOpacity.setValue(1);
    setEditorSheetState('styles');
    onSheetVisibilityChange(true);
    Keyboard.dismiss();
    inputRef.current?.blur();
  };
  const closeDuration = () => {
    setDurationOpen(false);
    requestAnimationFrame(() => {
      showSheet();
      inputRef.current?.focus();
    });
  };
  const openSpeech = () => {
    if (!supportsTextToSpeech()) return;
    keyboardWasShown.current = false;
    templatesOpenRef.current = false;
    speechOpenRef.current = true;
    setBackgroundOpen(false);
    setTemplatesOpen(false);
    setDurationOpen(false);
    setSpeechOpen(true);
    onPanelChange('font');
    controlsOpacity.stopAnimation();
    controlsOpacity.setValue(1);
    setEditorSheetState('styles');
    onSheetVisibilityChange(true);
    Keyboard.dismiss();
    inputRef.current?.blur();
  };
  const closeSpeech = () => {
    speechOpenRef.current = false;
    setSpeechOpen(false);
    requestAnimationFrame(() => {
      showSheet();
      inputRef.current?.focus();
    });
  };
  const toggleBackgroundMenu = () => {
    setBackgroundOpen((open) => !open);
    keepTyping();
  };
  const chooseBackground = (mode: TextBackground) => {
    setBackgroundOpen(false);
    onUpdate({ background: mode !== 'none', backgroundStyle: mode });
    keepTyping();
  };
  const cycleAlign = () => {
    onUpdate({ align: item.align === 'left' ? 'center' : item.align === 'right' ? 'left' : 'right' });
    keepTyping();
  };
  const openFont = () => {
    onPanelChange('font');
    keepTyping();
    setBackgroundOpen(false);
    fontScroll.current?.scrollTo({ x: Math.max(0, (fontPositions.current[currentFont] ?? 0) - 12), animated: true });
  };
  const toggleColor = () => {
    onPanelChange(panel === 'color' ? 'font' : 'color');
    keepTyping();
  };
  const availableFonts = EDITOR_TEXT_FONTS.flatMap((font) => ('asset' in font ? [font] : []));
  const top = topInset + TEXT_EDITOR_TOOLBAR_HEIGHT;
  const frameWidth = Math.max(1, frame.width);
  const frameHeight = Math.max(1, frame.height);
  const maxInputWidth = Math.max(48, frameWidth * 0.86);
  // The input box matches the natural text box width of the saved overlay, so a
  // right or left aligned text stays at the same place when Done closes the keyboard.
  const inputWidth = clamp(textBoxWidth > 0 ? textBoxWidth + 4 : 48, 48, maxInputWidth);
  const measuredHeight = Math.min(inputHeight || 40, Math.max(32, frameHeight - 8));
  // Keep the editable text and cursor inside the visible picture, even when the
  // saved position is close to an edge or the text grows while typing.
  const anchorX = clamp(item.x * frameWidth, inputWidth / 2 + 4, frameWidth - inputWidth / 2 - 4);
  const activeRowHeight = panel === 'color' ? TEXT_EDITOR_ROW_HEIGHT * 2 : TEXT_EDITOR_ROW_HEIGHT;
  const fontWidth = Math.max(1, Math.floor((width - 48) / 4));
  // Align the lower margin to the pill edge, including the row's vertical inset.
  const pillsTop = screenHeight - styleBarBottom - activeRowHeight + 7;
  // Move only the editing view above the keyboard and pills when the saved spot is
  // covered. The saved overlay x/y is untouched, so Done restores the exact place.
  const frameMinY = measuredHeight / 2 + 4;
  const frameMaxY = Math.max(frameMinY, frameHeight - measuredHeight / 2 - 4);
  const visibleMinY = Math.max(frameMinY, top + measuredHeight / 2 + 6 - frame.y);
  const visibleMaxY = Math.min(frameMaxY, pillsTop - measuredHeight / 2 - 6 - frame.y);
  const anchorY = visibleMaxY >= visibleMinY
    ? clamp(item.y * frameHeight, visibleMinY, visibleMaxY)
    : clamp(item.y * frameHeight, frameMinY, frameMaxY);
  const slider = textSliderLayout(frame.y, frameHeight, top, pillsTop);
  const trashTop = Math.max(frame.y + 12, screenHeight - styleBarBottom - activeRowHeight - TRASH_CIRCLE_SIZE - 18);
  const trashCenterX = width / 2;
  const trashCenterY = trashTop + TRASH_CIRCLE_SIZE / 2;
  const dragState = useRef({
    anchorX, anchorY, frameWidth, frameHeight, inputWidth, measuredHeight,
    trashCenterX, trashCenterY, onUpdate, onDelete,
  });
  dragState.current = {
    anchorX, anchorY, frameWidth, frameHeight, inputWidth, measuredHeight,
    trashCenterX, trashCenterY, onUpdate, onDelete,
  };
  const transformGesture = useMemo(() => {
    let startSize = TEXT_SIZE_BASE;
    let startRotation = 0;
    return Gesture.Simultaneous(
      Gesture.Pinch().runOnJS(true)
        .onStart(() => { startSize = latest.current.value; })
        .onUpdate((event) => latest.current.onUpdate({ scale: clampTextSize(startSize * event.scale) / TEXT_SIZE_BASE })),
      Gesture.Rotation().runOnJS(true)
        .onStart(() => { startRotation = latest.current.rotation; })
        .onUpdate((event) => latest.current.onUpdate({ rotation: startRotation + event.rotation })),
      Gesture.Pan()
        .minDistance(4)
        .maxPointers(1)
        .runOnJS(true)
        .shouldCancelWhenOutside(false)
        .onStart(() => {
          const current = dragState.current;
          dragStart.current = { x: current.anchorX, y: current.anchorY };
          dragX.setValue(0);
          dragY.setValue(0);
          dropScale.setValue(1);
          overTrashRef.current = false;
          setOverTrash(false);
          setDraggingText(true);
        })
        .onUpdate((event) => {
          dragX.setValue(event.translationX);
          dragY.setValue(event.translationY);
          const current = dragState.current;
          const over = Math.hypot(event.absoluteX - current.trashCenterX, event.absoluteY - current.trashCenterY) <= TRASH_HIT_RADIUS;
          if (over !== overTrashRef.current) {
            overTrashRef.current = over;
            setOverTrash(over);
            Animated.spring(dropScale, { toValue: over ? 0.5 : 1, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
          }
        })
        .onEnd((event, success) => {
          if (!success) return;
          const current = dragState.current;
          const over = Math.hypot(event.absoluteX - current.trashCenterX, event.absoluteY - current.trashCenterY) <= TRASH_HIT_RADIUS;
          if (over) {
            current.onDelete();
            return;
          }
          const minX = current.inputWidth / 2 + 4;
          const maxX = Math.max(minX, current.frameWidth - current.inputWidth / 2 - 4);
          const minY = current.measuredHeight / 2 + 4;
          const maxY = Math.max(minY, current.frameHeight - current.measuredHeight / 2 - 4);
          const nextX = clamp(dragStart.current.x + event.translationX, minX, maxX);
          const nextY = clamp(dragStart.current.y + event.translationY, minY, maxY);
          current.onUpdate({ x: nextX / current.frameWidth, y: nextY / current.frameHeight });
          setDraggingText(false);
          overTrashRef.current = false;
          setOverTrash(false);
          dropScale.setValue(1);
          requestAnimationFrame(() => {
            dragX.setValue(0);
            dragY.setValue(0);
          });
        })
        .onFinalize((_event, success) => {
          if (success) return;
          setDraggingText(false);
          overTrashRef.current = false;
          setOverTrash(false);
          dropScale.setValue(1);
          dragX.setValue(0);
          dragY.setValue(0);
        }),
    );
  }, [dragX, dragY, dropScale]);
  const bounce = item.animation === 'Bounce' ? motion.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) : 0;
  const animatedStyle = {
    opacity: item.animation === 'Fade' ? motion : item.animation === 'Glow' ? motion.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }) : 1,
    transform: [
      { translateX: '-50%' as const },
      { translateY: '-50%' as const },
      { translateX: dragX },
      { translateY: dragY },
      { translateY: bounce },
      { scale: dropScale },
      { rotate: `${item.rotation ?? 0}rad` },
    ],
  };

  return (
    <View pointerEvents="box-none" style={styles.root}>
      {/* 100% transparent editor sheet: media sits directly under the controls, with only a light TikTok dim. */}
      <Pressable
        accessible={false}
        onPress={hideSheet}
        style={[styles.mediaBackdrop, { left: frame.x, top: frame.y, width: frameWidth, height: frameHeight }]}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>{mediaBackdrop}</View>
      </Pressable>
      {sheetVisible ? <View pointerEvents="none" style={styles.dim} /> : null}
      <View style={[styles.topBar, { height: top, paddingTop: topInset }]}>
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(0,0,0,0.82)', 'rgba(0,0,0,0.46)', 'rgba(0,0,0,0)']}
          locations={[0, 0.62, 1]}
          style={StyleSheet.absoluteFill}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel text editing" onPress={onCancel} style={styles.topBarSide}>
          <Ionicons name="chevron-back" size={24} color={chrome.text} />
        </Pressable>
        <View style={styles.toolbarIcons}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose font" onPress={openFont} style={styles.toolbarButton}>
            <Text style={[styles.serif, fontStyle('Vintage')]}>A</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose text color" accessibilityState={{ selected: panel === 'color' }}
            onPress={toggleColor} style={styles.toolbarButton}>
            <Rainbow size={26} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Text style ${backgroundMode}`}
            accessibilityState={{ expanded: backgroundOpen, selected: backgroundMode !== 'none' }}
            onPress={toggleBackgroundMenu} style={[styles.toolbarButton, backgroundOpen && styles.toolbarButtonActive]}>
            <View style={[styles.background, backgroundMode === 'solid' && styles.backgroundOn]}>
              <Text style={[styles.backgroundGlyph, backgroundMode === 'solid' && { color: '#000000' }]}>A</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Change text alignment, ${item.align ?? 'center'}`} onPress={cycleAlign} style={styles.toolbarButton}>
            <MaterialCommunityIcons name={item.align === 'left' ? 'format-align-left' : item.align === 'right' ? 'format-align-right' : 'format-align-center'} size={25} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Set text duration" accessibilityState={{ expanded: durationOpen }}
            onPress={openDuration} style={styles.toolbarButton}>
            <Ionicons name="time-outline" size={24} color="#FFFFFF" />
          </Pressable>
          {supportsTextToSpeech() ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Text to speech" accessibilityState={{ expanded: speechOpen }}
              onPress={openSpeech} style={styles.toolbarButton}>
              <Ionicons name="volume-high-outline" size={23} color="#FFFFFF" />
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Text templates" accessibilityState={{ expanded: templatesOpen }}
            onPress={openTemplates} style={styles.toolbarButton}>
            <Ionicons name="albums-outline" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={finishEditing} style={styles.done}>
          <Text style={styles.doneLabel}>Done</Text>
        </Pressable>
      </View>

      {backgroundOpen ? (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel="Close text style options"
            onPress={() => setBackgroundOpen(false)} style={styles.backgroundDismiss} />
          <View pointerEvents="box-none" style={[styles.backgroundMenuWrap, { top: top + 2 }]}>
            <View accessibilityRole="menu" style={styles.backgroundMenu}>
              {([{ id: 'none', label: 'None' }, { id: 'solid', label: 'Background' }, { id: 'outline', label: 'Outline' }] as const).map((option) => {
                const active = backgroundMode === option.id;
                return (
                  <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={`${option.label} text style`}
                    accessibilityState={{ selected: active }} onPress={() => chooseBackground(option.id)}
                    style={[styles.backgroundOption, active && styles.backgroundOptionSelected]}>
                    <View style={[styles.backgroundOptionPreview,
                      option.id === 'solid' && styles.backgroundOptionSolid,
                      option.id === 'outline' && styles.backgroundOptionOutline]}>
                      <Text style={[styles.backgroundOptionGlyph, option.id === 'solid' && styles.backgroundOptionGlyphSolid]}>Aa</Text>
                    </View>
                    <Text style={[styles.backgroundOptionLabel, active && styles.backgroundOptionLabelSelected]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      ) : null}

      <View pointerEvents="box-none" style={styles.stage}>
        <View
          pointerEvents="box-none"
          style={[styles.frameBox, {
            left: frame.x,
            top: frame.y,
            width: frameWidth,
            height: frameHeight,
          }]}>
          <View pointerEvents="none" style={styles.measureLayer} accessible={false} importantForAccessibility="no-hide-descendants">
            <Text
              onLayout={({ nativeEvent: { layout } }) => {
                const next = Math.ceil(layout.width);
                if (next !== textBoxWidth) setTextBoxWidth(next);
              }}
              style={[textOverlayStyle(item, frameWidth, frameHeight), { maxWidth: maxInputWidth }]}>
              {item.text || ' '}
            </Text>
          </View>
          <GestureDetector gesture={transformGesture}>
            <Animated.View
              onLayout={({ nativeEvent: { layout } }) => {
                const nextHeight = Math.ceil(layout.height);
                if (nextHeight !== inputHeight) setInputHeight(nextHeight);
              }}
              style={[styles.inputAnchor, {
                left: anchorX,
                top: anchorY,
                width: inputWidth,
              }, animatedStyle]}>
              <AnimatedTextInput
                ref={inputRef}
                multiline
                value={item.text}
                onChangeText={onChangeText}
                onFocus={showSheet}
                onPressIn={showSheet}
                onBlur={() => setEditorSheetState((state) => (state === 'editing' ? 'styles' : state))}
                onKeyPress={({ nativeEvent }) => { if (nativeEvent.key === 'Escape') finishEditing(); }}
                selectionColor={CARET}
                cursorColor={CARET}
                autoCapitalize="sentences"
                autoCorrect={false}
                submitBehavior="newline"
                accessibilityLabel="Text overlay"
                style={[styles.input, textOverlayStyle(item, frameWidth, frameHeight), {
                  width: '100%',
                  maxHeight: Math.max(28, frameHeight - 8),
                }]}
              />
            </Animated.View>
          </GestureDetector>
          {slider.height > TEXT_SLIDER_THUMB && frameWidth >= TEXT_SLIDER_TOUCH + TEXT_SLIDER_EDGE_MARGIN ? (
            <Animated.View pointerEvents={sheetVisible && !templatesOpen ? 'box-none' : 'none'}
              accessibilityElementsHidden={!sheetVisible || templatesOpen} importantForAccessibility={sheetVisible && !templatesOpen ? 'auto' : 'no-hide-descendants'}
              aria-hidden={!sheetVisible || templatesOpen} style={[StyleSheet.absoluteFill, { opacity: templatesOpen ? 0 : controlsOpacity }]}>
              <TextSizeSlider value={value} onChange={setSize} top={slider.top} height={slider.height} />
            </Animated.View>
          ) : null}
        </View>
      </View>

      {draggingText ? (
        <View pointerEvents="none" testID="text-editor-trash"
          style={[styles.trashCircle, {
            left: trashCenterX - TRASH_CIRCLE_SIZE / 2,
            top: trashTop,
          }, overTrash && styles.trashCircleHot]}>
          <Ionicons name="trash-outline" size={28} color="#FFFFFF" />
        </View>
      ) : null}

      {/* Floating style strip: the only layer lifted by the keyboard. It sits flush above the keys. */}
      <Animated.View
        pointerEvents={sheetVisible && !templatesOpen ? 'auto' : 'none'}
        accessibilityElementsHidden={!sheetVisible || templatesOpen} importantForAccessibility={sheetVisible && !templatesOpen ? 'auto' : 'no-hide-descendants'}
        aria-hidden={!sheetVisible || templatesOpen}
        style={[styles.rows, {
          bottom: styleBarBottom,
          opacity: templatesOpen ? 0 : controlsOpacity,
          height: panel === 'color' ? TEXT_EDITOR_ROW_HEIGHT * 2 : TEXT_EDITOR_ROW_HEIGHT,
        }]}>
        {panel === 'color' ? (
          <View style={styles.styleRow} testID="text-color-row">
            <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={[styles.row, styles.colorSpacing]} showsHorizontalScrollIndicator={false}>
              {EDITOR_TEXT_COLORS.map(({ name, hex: color }) => {
                const selected = item.color.toUpperCase() === color;
                return <Pressable key={color} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected }}
                  onPress={() => { onUpdate({ color }); keepTyping(); }} style={[styles.swatchTouch, selected && styles.swatchSelected]}>
                  <View style={[styles.swatch, { backgroundColor: color }]} />
                </Pressable>;
              })}
            </ScrollView>
          </View>
        ) : null}
        <View style={styles.styleRow} testID="text-font-row">
          <ScrollView ref={fontScroll} horizontal keyboardShouldPersistTaps="always" contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>
            {availableFonts.map((font) => {
              const selected = currentFont === font.id;
              return <Pressable key={font.id} accessibilityRole="button" accessibilityLabel={font.name} accessibilityState={{ selected, disabled: false }}
                onPress={() => { onPanelChange('font'); onUpdate({ font: font.id }); keepTyping(); }}
                onLayout={({ nativeEvent: { layout } }) => {
                  fontPositions.current[font.id] = layout.x;
                  if (selected && layout.x + layout.width > width) {
                    fontScroll.current?.scrollTo({ x: Math.max(0, layout.x - 12), animated: false });
                  }
                }}
                style={[styles.fontChip, { width: fontWidth }, selected && styles.selectedChip]}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.fontLabel, fontStyle(font.id)]}>{font.name}</Text>
              </Pressable>;
            })}
          </ScrollView>
        </View>
      </Animated.View>

      {durationOpen ? (
        <TextDurationSheet item={item} totalDuration={totalDuration} onUpdate={onUpdate} onClose={closeDuration} />
      ) : null}
      {speechOpen ? (
        <TextToSpeechSheet text={item.text} onClose={closeSpeech} />
      ) : null}
      {templatesOpen ? (
        <TextTemplateSheet item={item} onSelect={handleTemplateSelect}
          onAnimationChange={(animation) => onUpdate({ animation })} onClose={closeTemplates} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 20, backgroundColor: 'transparent' },
  topBar: { position: 'absolute', zIndex: 3, top: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingBottom: 12 },
  topBarSide: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center', alignItems: 'center' },
  toolbarIcons: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  toolbarButton: { alignItems: 'center', justifyContent: 'center', flex: 1, maxWidth: TOUCH_TARGET, height: TOUCH_TARGET },
  toolbarButtonActive: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 12 },
  backgroundDismiss: { ...StyleSheet.absoluteFillObject, zIndex: 6 },
  backgroundMenuWrap: { position: 'absolute', left: 0, right: 0, zIndex: 7, alignItems: 'center' },
  backgroundMenu: { flexDirection: 'row', gap: 8, padding: 8, borderRadius: 18, backgroundColor: 'rgba(16,16,17,0.96)',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)',
    shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  backgroundOption: { width: 86, alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent' },
  backgroundOptionSelected: { borderColor: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.10)' },
  backgroundOptionPreview: { width: 46, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  backgroundOptionSolid: { backgroundColor: '#FFFFFF' },
  backgroundOptionOutline: { backgroundColor: 'transparent', borderWidth: 2, borderColor: '#FFFFFF' },
  backgroundOptionGlyph: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  backgroundOptionGlyphSolid: { color: '#111111' },
  backgroundOptionLabel: { color: 'rgba(255,255,255,0.82)', fontSize: 12, fontWeight: '600' },
  backgroundOptionLabelSelected: { color: '#FFFFFF', fontWeight: '800' },
  serif: { color: '#FFFFFF', fontSize: 26 },
  background: { width: 22, height: 22, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  backgroundOn: { backgroundColor: '#FFFFFF' },
  backgroundGlyph: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', includeFontPadding: false },
  rainbow: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF',
    backgroundColor: '#FE2C55' },
  rainbowCore: { backgroundColor: '#FFFFFF' },
  done: { width: TOUCH_TARGET + 6, minHeight: TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center' },
  doneLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 17 },
  mediaBackdrop: { position: 'absolute', overflow: 'hidden', backgroundColor: 'transparent' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.16)' },
  stage: { ...StyleSheet.absoluteFillObject, zIndex: 2 },
  frameBox: { position: 'absolute' },
  measureLayer: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  inputAnchor: { position: 'absolute', alignItems: 'center' },
  input: { color: '#FFFFFF', minWidth: 48, minHeight: 34, padding: 0, textAlign: 'center', includeFontPadding: false,
    ...(Platform.OS === 'web' ? ({ caretColor: CARET } as TextStyle) : {}) },
  sizeSlider: { position: 'absolute', right: TEXT_SLIDER_EDGE_MARGIN, width: TEXT_SLIDER_TOUCH },
  sizeTouchArea: { flex: 1 },
  taperTrack: { position: 'absolute', left: 0, width: TEXT_SLIDER_TOUCH, opacity: 0.45 },
  taperSlice: { position: 'absolute', backgroundColor: '#FFFFFF' },
  taperBody: { position: 'absolute', borderTopColor: '#FFFFFF', borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  thumb: { position: 'absolute', left: (TEXT_SLIDER_TOUCH - TEXT_SLIDER_THUMB) / 2, width: TEXT_SLIDER_THUMB,
    height: TEXT_SLIDER_THUMB, borderRadius: TEXT_SLIDER_THUMB / 2, backgroundColor: '#FFFFFF',
    shadowColor: '#000000', shadowOpacity: 0.38, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 5 },
  trashCircle: { position: 'absolute', width: TRASH_CIRCLE_SIZE, height: TRASH_CIRCLE_SIZE, borderRadius: TRASH_CIRCLE_SIZE / 2,
    backgroundColor: 'rgba(58,58,60,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 30,
    shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 8 },
  trashCircleHot: { backgroundColor: '#FF2D55', transform: [{ scale: 1.12 }] },
  rows: { position: 'absolute', zIndex: 4, left: 0, right: 0 },
  styleRow: { height: TEXT_EDITOR_ROW_HEIGHT, backgroundColor: 'transparent' },
  row: { alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  fontChip: { height: 44, justifyContent: 'center', paddingHorizontal: 4, borderWidth: 1, borderRadius: 10,
    borderColor: 'rgba(255,255,255,0.28)', backgroundColor: 'rgba(0,0,0,0.28)' },
  selectedChip: { borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.45)' },
  fontLabel: { color: '#FFFFFF', fontSize: 14, textAlign: 'center' },
  colorSpacing: { gap: 4 },
  swatchTouch: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatchSelected: { borderColor: '#FFFFFF', transform: [{ scale: 1.12 }] },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF' },
});
