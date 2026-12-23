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
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { fetchSearchSuggestions, isApiConfigured, searchAll, type SearchUser } from '@/lib/api';
import { toImageSource } from '@/lib/feed';
import { useProfileStore } from '@/store/profileStore';
import { applyMention, findActiveMention } from '@/utils/parseMentions';
import type { TextBackground, TextOverlay } from '@/src/types/create';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { fontStyle, textBackgroundMode, textOverlayStyle } from './overlays';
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
const CARET = '#FFFFFF';
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
const TEXT_SLIDER_THUMB = 30;
const TEXT_SLIDER_TOUCH = 56;
const TEXT_SLIDER_EDGE_MARGIN = 8;
const TEXT_SLIDER_TOP_GAP = 16;
const TEXT_SLIDER_TOP_WIDTH = 28;
const TEXT_SLIDER_BOTTOM_WIDTH = 7;
/** Horizontal centre of the right-aligned white thumb inside the touch area. */
const TEXT_SLIDER_CENTER = TEXT_SLIDER_TOUCH - TEXT_SLIDER_THUMB / 2;
const TEXT_SLIDER_TRACK_COLOR = '#FFFFFF';
const MENTION_BAR_HEIGHT = 38;
const SUGGESTION_ROW_HEIGHT = 112;
const TRASH_CIRCLE_SIZE = 64;
const TRASH_HIT_RADIUS = 56;

export type TextEditorPanel = 'font' | 'color';
/** The value stored in `TextOverlay.font`: a real bundled font preset id. */
export type TextStylePreset = TextOverlay['font'];
/** One editable text item drawn on the media canvas. */
export type OverlayTextItem = TextOverlay;
/** Closed hides the style strip; styles shows it; editing shows it with the input focused. */
export type EditorSheetState = 'closed' | 'styles' | 'editing';
type TextStylePatch = Partial<Pick<TextOverlay, 'font' | 'color' | 'background' | 'backgroundStyle' | 'align' | 'scale' | 'rotation' | 'appearance' | 'x' | 'y'>>;
export type TextEditorFrame = { x: number; y: number; width: number; height: number };

type Props = {
  item: OverlayTextItem;
  width: number;
  topInset: number;
  bottomInset: number;
  /** The visible media rectangle inside the stage, in root coordinates. */
  frame: TextEditorFrame;
  panel: TextEditorPanel;
  onPanelChange: (panel: TextEditorPanel) => void;
  onChangeText: (value: string) => void;
  onUpdate: (patch: TextStylePatch) => void;
  onDone: () => void;
  onCancel: () => void;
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
  const capHeight = Math.min(14, height / 3);
  const tipHeight = Math.min(16, height / 3);
  const bodyHeight = Math.max(0, height - capHeight - tipHeight + 2);
  return (
    <View pointerEvents="none" style={[styles.taperTrack, { height, top: TEXT_SLIDER_THUMB / 2 }]}>
      <View style={[styles.taperCap, {
        width: TEXT_SLIDER_TOP_WIDTH,
        height: capHeight,
        left: TEXT_SLIDER_CENTER - TEXT_SLIDER_TOP_WIDTH / 2,
        borderTopLeftRadius: capHeight / 2,
        borderTopRightRadius: capHeight / 2,
      }]} />
      {bodyHeight > 0 ? (
        <View style={{
          position: 'absolute',
          top: capHeight - 1,
          left: TEXT_SLIDER_CENTER - TEXT_SLIDER_TOP_WIDTH / 2,
          width: 0,
          height: 0,
          borderLeftWidth: TEXT_SLIDER_TOP_WIDTH / 2,
          borderRightWidth: TEXT_SLIDER_TOP_WIDTH / 2,
          borderTopWidth: bodyHeight,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderTopColor: TEXT_SLIDER_TRACK_COLOR,
        }} />
      ) : null}
      <View style={[styles.taperTip, {
        width: TEXT_SLIDER_BOTTOM_WIDTH,
        height: tipHeight,
        left: TEXT_SLIDER_CENTER - TEXT_SLIDER_BOTTOM_WIDTH / 2,
        borderRadius: TEXT_SLIDER_BOTTOM_WIDTH / 2,
      }]} />
    </View>
  );
}

function TextSizeSlider({ value, onChange, top, left, height }: {
  value: number;
  onChange: (value: number) => void;
  top: number;
  left: number;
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
    <View style={[styles.sizeSlider, { top, left, height }]} accessibilityRole="adjustable" accessibilityLabel="Text size"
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
  item, width, topInset, bottomInset, frame, panel, onPanelChange,
  onChangeText, onUpdate, onDone, onDelete, mediaBackdrop,
}: Props) {
  const { height: screenHeight } = useWindowDimensions();
  // Only the floating style strip lifts for the keyboard. The photo canvas never moves.
  const keyboardPad = useKeyboardPadding();
  const keyboardHeight = useKeyboardHeight();
  const styleBarLift = Platform.OS === 'ios' ? keyboardHeight : keyboardPad;
  const styleBarBottom = styleBarLift > 0 ? styleBarLift : bottomInset;
  const [editorSheetState, setEditorSheetState] = useState<EditorSheetState>('editing');
  const sheetVisible = editorSheetState !== 'closed';
  const inputRef = useRef<TextInput>(null);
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
  const me = useProfileStore((state) => state.me);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionUsers, setMentionUsers] = useState<SearchUser[]>([]);
  const currentFont = item.font === 'Comic' ? 'Comic Sans' : item.font;
  const backgroundMode = textBackgroundMode(item);
  const value = clampTextSize(TEXT_SIZE_BASE * (item.scale ?? 1));
  const latest = useRef({ value, rotation: item.rotation ?? 0, onUpdate });
  latest.current = { value, rotation: item.rotation ?? 0, onUpdate };
  // Coalesce slider drag updates to one store write per frame so the preview does not stutter.
  const pendingSize = useRef<number | null>(null);
  const sizeFrame = useRef<number | null>(null);
  useEffect(() => () => {
    if (sizeFrame.current !== null) cancelAnimationFrame(sizeFrame.current);
  }, []);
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

  // Real Esogram users only: search the Worker when the API is configured,
  // and filter the result by name or username as the person types after @.
  useEffect(() => {
    if (mentionQuery === null) { setMentionUsers([]); return; }
    if (!isApiConfigured) { setMentionUsers([]); return; }
    let active = true;
    const timer = setTimeout(() => {
      const query = mentionQuery.trim();
      void (query ? searchAll(query) : fetchSearchSuggestions()).then((data) => {
        if (!active) return;
        const needle = query.toLowerCase();
        setMentionUsers(data.users.filter((user) =>
          user.username.toLowerCase() !== me.toLowerCase() &&
          (!needle || user.username.toLowerCase().includes(needle) || user.displayName.toLowerCase().includes(needle))
        ).slice(0, 20));
      }).catch(() => { if (active) setMentionUsers([]); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [mentionQuery, me]);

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

  const keepTyping = () => {
    setEditorSheetState('editing');
    inputRef.current?.focus();
  };
  // A tap on empty photo area collapses the style strip and blurs the input.
  const hideSheet = () => {
    setMentionQuery(null);
    setEditorSheetState('closed');
    inputRef.current?.blur();
    Keyboard.dismiss();
  };
  const finishEditing = () => {
    setMentionQuery(null);
    onDone();
  };
  const cycleBackground = () => {
    const next: TextBackground = backgroundMode === 'solid' ? 'none' : 'solid';
    onUpdate({ background: next !== 'none', backgroundStyle: next });
    setMentionQuery(null);
    keepTyping();
  };
  const cycleAlign = () => {
    onUpdate({ align: item.align === 'left' ? 'right' : item.align === 'right' ? 'center' : 'left' });
    setMentionQuery(null);
    keepTyping();
  };
  const openFont = () => {
    setMentionQuery(null);
    onPanelChange('font');
    keepTyping();
    fontScroll.current?.scrollTo({ x: Math.max(0, (fontPositions.current[currentFont] ?? 0) - 12), animated: true });
  };
  const toggleColor = () => {
    setMentionQuery(null);
    onPanelChange(panel === 'color' ? 'font' : 'color');
    keepTyping();
  };
  const syncMention = (next: string) => {
    const active = findActiveMention(next, next.length);
    setMentionQuery(active ? active.query : null);
  };
  const handleTextChange = (next: string) => {
    onChangeText(next);
    syncMention(next);
  };
  const openMentions = () => {
    let next = item.text;
    if (next && !/\s$/.test(next)) next += ' ';
    next += '@';
    onChangeText(next);
    setMentionQuery('');
    keepTyping();
  };
  const insertMention = (username: string) => {
    const active = findActiveMention(item.text, item.text.length);
    const next = active
      ? applyMention(item.text, active.startIndex, active.endIndex, username)
      : `${item.text}${item.text && !/\s$/.test(item.text) ? ' ' : ''}@${username} `;
    onChangeText(next);
    setMentionQuery(null);
    keepTyping();
  };
  const availableFonts = EDITOR_TEXT_FONTS.flatMap((font) => ('asset' in font ? [font] : []));
  const top = topInset + TEXT_EDITOR_TOOLBAR_HEIGHT;
  const frameWidth = Math.max(1, frame.width);
  const frameHeight = Math.max(1, frame.height);
  const inputWidth = Math.max(48, frameWidth * 0.86);
  const measuredHeight = Math.min(inputHeight || 40, Math.max(32, frameHeight - 8));
  // Keep the editable text and cursor inside the visible picture, even when the
  // saved position is close to an edge or the text grows while typing.
  const anchorX = clamp(item.x * frameWidth, inputWidth / 2 + 4, frameWidth - inputWidth / 2 - 4);
  const anchorY = clamp(item.y * frameHeight, measuredHeight / 2 + 4, frameHeight - measuredHeight / 2 - 4);
  const sliderLeft = frame.x + frameWidth - TEXT_SLIDER_TOUCH - TEXT_SLIDER_EDGE_MARGIN;
  // The TikTok size slider sits on the upper right side of the picture.
  const sliderTop = frame.y + TEXT_SLIDER_TOP_GAP;
  const sliderAvailable = Math.max(0, frameHeight - TEXT_SLIDER_TOP_GAP * 2);
  const sliderHeight = Math.min(sliderAvailable, 210);
  const styleRowsHeight = panel === 'color' ? TEXT_EDITOR_ROW_HEIGHT * 2 : TEXT_EDITOR_ROW_HEIGHT;
  const activeRowHeight = mentionQuery !== null ? SUGGESTION_ROW_HEIGHT : styleRowsHeight + MENTION_BAR_HEIGHT;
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
      {mediaBackdrop ? (
        <View pointerEvents="none" style={[styles.mediaBackdrop, { left: frame.x, top: frame.y, width: frameWidth, height: frameHeight }]}>
          {mediaBackdrop}
        </View>
      ) : null}
      <View pointerEvents="none" style={styles.dim} />
      {/* Full-screen backdrop behind the text, slider, toolbar and style strip. Tap empty photo to close the sheet. */}
      <Pressable
        accessible={false}
        onPress={hideSheet}
        style={styles.canvasBackdrop}
      />
      <View style={[styles.topBar, { height: top, paddingTop: topInset }]}>
        <View style={styles.topBarSide} />
        <View style={styles.toolbarIcons}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose font" onPress={openFont} style={styles.toolbarButton}>
            <Text style={[styles.serif, fontStyle('Vintage')]}>A</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose text color" accessibilityState={{ selected: panel === 'color' }}
            onPress={toggleColor} style={styles.toolbarButton}>
            <Rainbow size={26} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Text background ${backgroundMode}`} onPress={cycleBackground} style={styles.toolbarButton}>
            <View style={[styles.background, backgroundMode === 'solid' && styles.backgroundOn]}>
              <Text style={[styles.backgroundGlyph, backgroundMode === 'solid' && { color: '#000000' }]}>A</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Change text alignment, ${item.align ?? 'center'}`} onPress={cycleAlign} style={styles.toolbarButton}>
            <MaterialCommunityIcons name={item.align === 'left' ? 'format-align-left' : item.align === 'right' ? 'format-align-right' : 'format-align-center'} size={26} color="#FFFFFF" />
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={finishEditing} style={styles.done}>
          <Text style={styles.doneLabel}>Done</Text>
        </Pressable>
      </View>

      <View pointerEvents="box-none" style={styles.stage}>
        <View
          pointerEvents="box-none"
          style={[styles.frameBox, {
            left: frame.x,
            top: frame.y,
            width: frameWidth,
            height: frameHeight,
          }]}>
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
                onChangeText={handleTextChange}
                onFocus={() => setEditorSheetState('editing')}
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
        </View>
        {sliderHeight >= TEXT_SLIDER_THUMB ? <TextSizeSlider value={value} onChange={setSize} top={sliderTop} left={sliderLeft} height={sliderHeight} /> : null}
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
      {sheetVisible ? (
      <View
        onStartShouldSetResponder={() => true}
        style={[styles.rows, {
          bottom: styleBarBottom,
          height: activeRowHeight,
        }]}>
        {mentionQuery !== null ? (
          <View style={styles.mentionRow} testID="text-mention-row">
            <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={styles.mentionRowContent} showsHorizontalScrollIndicator={false}>
              {mentionUsers.map((user) => {
                const photo = toImageSource(user.avatar);
                return (
                  <Pressable key={user.id || user.username} accessibilityRole="button" accessibilityLabel={`Mention ${user.username}`}
                    onPress={() => insertMention(user.username)} style={styles.mentionUser}>
                    {photo ? <Image source={photo} style={styles.mentionAvatar} contentFit="cover" /> :
                      <View style={[styles.mentionAvatar, styles.mentionFallback]}><Text style={styles.mentionFallbackText}>{user.username.slice(0, 1).toUpperCase()}</Text></View>}
                    <Text numberOfLines={2} style={styles.mentionName}>{user.displayName || user.username}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : (
          <>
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
                style={[styles.fontChip, selected && styles.selectedChip]}>
                <Text style={[styles.fontLabel, fontStyle(font.id)]}>{font.name}</Text>
              </Pressable>;
            })}
          </ScrollView>
        </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Mention someone" onPress={openMentions} style={styles.mentionBar}>
              <Ionicons name="at" size={18} color="#FFFFFF" />
              <Text style={styles.mentionBarText}>Mention</Text>
            </Pressable>
          </>
        )}
      </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 20, backgroundColor: 'transparent' },
  canvasBackdrop: { ...StyleSheet.absoluteFillObject, zIndex: 1, backgroundColor: 'transparent' },
  topBar: { position: 'absolute', zIndex: 3, top: 0, left: 0, right: 0, backgroundColor: 'transparent',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12 },
  topBarSide: { width: 60 },
  toolbarIcons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  toolbarButton: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44 },
  serif: { color: '#FFFFFF', fontSize: 26 },
  background: { width: 26, height: 26, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  backgroundOn: { backgroundColor: '#FFFFFF' },
  backgroundGlyph: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', includeFontPadding: false },
  rainbow: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF',
    backgroundColor: '#FE2C55' },
  rainbowCore: { backgroundColor: '#FFFFFF' },
  done: { width: 60, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  doneLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 17 },
  mediaBackdrop: { position: 'absolute', overflow: 'hidden', backgroundColor: 'transparent' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.16)' },
  stage: { ...StyleSheet.absoluteFillObject, zIndex: 2 },
  frameBox: { position: 'absolute' },
  inputAnchor: { position: 'absolute', alignItems: 'center' },
  input: { color: '#FFFFFF', minWidth: 48, minHeight: 34, padding: 0, textAlign: 'center', includeFontPadding: false,
    ...(Platform.OS === 'web' ? ({ caretColor: CARET } as TextStyle) : {}) },
  sizeSlider: { position: 'absolute', width: TEXT_SLIDER_TOUCH },
  sizeTouchArea: { flex: 1 },
  taperTrack: { position: 'absolute', left: 0, width: TEXT_SLIDER_TOUCH },
  taperCap: { position: 'absolute', top: 0, backgroundColor: TEXT_SLIDER_TRACK_COLOR },
  taperTip: { position: 'absolute', bottom: 0, backgroundColor: TEXT_SLIDER_TRACK_COLOR },
  thumb: { position: 'absolute', left: TEXT_SLIDER_TOUCH - TEXT_SLIDER_THUMB, width: TEXT_SLIDER_THUMB,
    height: TEXT_SLIDER_THUMB, borderRadius: TEXT_SLIDER_THUMB / 2, backgroundColor: '#FFFFFF',
    shadowColor: '#000000', shadowOpacity: 0.38, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 5 },
  trashCircle: { position: 'absolute', width: TRASH_CIRCLE_SIZE, height: TRASH_CIRCLE_SIZE, borderRadius: TRASH_CIRCLE_SIZE / 2,
    backgroundColor: 'rgba(58,58,60,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 30,
    shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 8 },
  trashCircleHot: { backgroundColor: '#FF2D55', transform: [{ scale: 1.12 }] },
  rows: { position: 'absolute', zIndex: 4, left: 0, right: 0 },
  styleRow: { height: TEXT_EDITOR_ROW_HEIGHT, backgroundColor: 'transparent' },
  row: { alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingRight: 24 },
  fontChip: { minWidth: 110, height: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, borderWidth: 2, borderRadius: 10,
    borderColor: 'transparent', backgroundColor: 'rgba(0,0,0,0.35)' },
  selectedChip: { borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.35)' },
  fontLabel: { color: '#FFFFFF', fontSize: 15 },
  mentionBar: { height: MENTION_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: 'rgba(0,0,0,0.45)' },
  mentionBarText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  mentionRow: { height: SUGGESTION_ROW_HEIGHT, backgroundColor: 'transparent' },
  mentionRowContent: { alignItems: 'flex-start', gap: 12, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 },
  mentionUser: { width: 82, alignItems: 'center' },
  mentionAvatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.2)' },
  mentionFallback: { alignItems: 'center', justifyContent: 'center' },
  mentionFallbackText: { color: '#FFFFFF', fontSize: 24, fontWeight: '700' },
  mentionName: { marginTop: 6, color: '#FFFFFF', fontSize: 14, lineHeight: 16, textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  colorSpacing: { gap: 4 },
  swatchTouch: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatchSelected: { borderColor: '#FFFFFF', transform: [{ scale: 1.12 }] },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF' },
});
