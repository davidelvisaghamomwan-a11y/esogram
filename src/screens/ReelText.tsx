/**
 * Esogram REEL — ADD TEXT Page (new design, MAIN; overrides the old screen).
 *
 *   ┌──────────────────────────────────┐
 *   │ <           Add Text        Done │  black #000000, white title,
 *   ├──────────────────────────────────┤  Done BLUE #2196F3 text
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │  (camera) / user video    │   │  EMPTY user video placeholder:
 *   │   │ USER VIDEO WILL GO HERE    │   │  #2A2A2A + dashed border.
 *   │   │        - EMPTY             │   │  <Video source={{ uri:
 *   │   │      Hello Naples ✕        │   │  userSelectedVideo }} /> +
 *   │   │                 [resize]   │   │  <TextOverlay text={text} />.
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │
 *   │ [ Type something           (x)]  │  #1A1A1A, GRAY #9CA3AF placeholder,
 *   │ (Classic)(Modern)(Neon)(Typewriter)(Strong) │ WHITE cursor, clear X.
 *   │ (●)(●)(●)(●)(●)(●)(●)            │  Fonts + colors (selected BLUE ring).
 *   │ [             Done            ]  │  BLUE #2196F3 bg, white text.
 *   └──────────────────────────────────┘
 *
 * STATE: text, font, color, x, y, size (plus rotation).
 * Typing updates the video text live. Tap the text on video to edit it (no
 * duplicate object). Drag moves x/y (0..1), pinch resizes 12..72 and rotates,
 * bottom-right handle resizes, corner X deletes the text.
 * Done saves the text object { id, text, font, color, x, y, size, rotation,
 * start: 0, end: clipEnd } into the reel draft and returns to ReelEditor.
 * Back with unsaved text shows "Discard text?" [Keep / Discard] (Keep saves
 * the text as a draft). Max 10 texts, max 100 characters per text.
 * Empty text disables Done (gray) and shows "Type something first."
 */
import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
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
  REEL_TEXT_COLORS,
  REEL_TEXT_FONTS,
  REEL_TEXT_FONT_LABELS,
  reelTextStyle,
  type ReelTextFont,
} from '@/lib/reelTextStyles';
import { useNotificationStore } from '@/store/notificationStore';
import {
  peekReelDraft,
  updateReelDraft,
  type ReelTextItem,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const INPUT_BG = '#1A1A1A';
const PILL_BG = '#2A2A2A';
const DISABLED = '#4B5563';
const MAX_TEXTS = 10;
const MAX_CHARS = 100;

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export default function ReelText() {
  const insets = useSafeAreaInsets();
  const keyboardPad = useKeyboardPadding();
  const draft = peekReelDraft();

  const [text, setText] = useState('');
  const [font, setFont] = useState<ReelTextFont>('classic');
  const [color, setColor] = useState<string>('#FFFFFF');
  const [x, setX] = useState(0.5);
  const [y, setY] = useState(0.4);
  const [size, setSize] = useState(32);
  const [rotation, setRotation] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [backOpen, setBackOpen] = useState(false);

  const inputRef = useRef<TextInput>(null);
  const boxRef = useRef({ width: 0, height: 0 });
  const latest = useRef({ x, y, size, rotation });
  latest.current = { x, y, size, rotation };
  const startRef = useRef({ x, y, size, rotation });
  const pinchRef = useRef<{ dist: number; angle: number; size: number; rotation: number } | null>(null);

  const video = draft.video;
  const clipEnd = draft.trim.end > draft.trim.start ? draft.trim.end : draft.duration || 30;
  const trimmed = text.trim();
  const canDone = trimmed.length > 0;

  /* ---------------- Drag / pinch / rotate on the text overlay ---------------- */
  const movePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3 || (gesture.numberActiveTouches ?? 0) >= 2,
        onPanResponderGrant: () => {
          startRef.current = { ...latest.current };
          pinchRef.current = null;
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches && touches.length >= 2) {
            const a = touches[0];
            const b = touches[1];
            const dist = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
            const angle = (Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) * 180) / Math.PI;
            if (!pinchRef.current) {
              pinchRef.current = {
                dist: Math.max(1, dist),
                angle,
                size: startRef.current.size,
                rotation: startRef.current.rotation,
              };
            }
            const nextSize = clamp(pinchRef.current.size * (dist / pinchRef.current.dist), 12, 72);
            setSize(nextSize);
            setRotation(pinchRef.current.rotation + (angle - pinchRef.current.angle));
            return;
          }
          pinchRef.current = null;
          const { width, height } = boxRef.current;
          const nx = clamp(startRef.current.x + gesture.dx / Math.max(1, width), 0.08, 0.92);
          const ny = clamp(startRef.current.y + gesture.dy / Math.max(1, height), 0.08, 0.92);
          setX(nx);
          setY(ny);
        },
      }),
    [],
  );

  // Bottom-right handle: resize.
  const resizePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startRef.current = { ...latest.current };
        },
        onPanResponderMove: (_event, gesture) => {
          const next = clamp(startRef.current.size + (gesture.dx + gesture.dy) * 0.12, 12, 72);
          setSize(next);
        },
      }),
    [],
  );

  /* ---------------- Save / cancel ---------------- */
  const goEditor = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create/reel/edit' as never);
  };

  const saveText = (): ReelTextItem[] => {
    const value = trimmed;
    if (!value) return peekReelDraft().texts;
    const existing = peekReelDraft().texts;
    const item: ReelTextItem = {
      id: activeId ?? `text-${Date.now()}`,
      text: value,
      font,
      color,
      x,
      y,
      size,
      rotation,
      start: 0,
      end: clipEnd,
    };
    if (activeId && existing.some((t) => t.id === activeId)) {
      const next = existing.map((t) => (t.id === activeId ? item : t));
      updateReelDraft({ texts: next });
      return next;
    }
    if (existing.length >= MAX_TEXTS) {
      flash('You can add up to 10 texts.');
      return existing;
    }
    const next = [...existing, item];
    updateReelDraft({ texts: next });
    return next;
  };

  const onDone = () => {
    if (!canDone) return;
    const existing = peekReelDraft().texts;
    if (!activeId && existing.length >= MAX_TEXTS) {
      flash('You can add up to 10 texts.');
      return;
    }
    saveText();
    flash('Text added to video');
    goEditor();
  };

  const onBack = () => {
    if (trimmed.length > 0) {
      setBackOpen(true);
      return;
    }
    goEditor();
  };

  const onKeepDraft = () => {
    setBackOpen(false);
    saveText();
    flash('Text kept as draft');
    goEditor();
  };

  const onDiscard = () => {
    setBackOpen(false);
    setText('');
    setActiveId(null);
    goEditor();
  };

  const onDeleteText = () => {
    setText('');
    setActiveId(null);
    setRotation(0);
    setX(0.5);
    setY(0.4);
  };

  const onClearInput = () => {
    setText('');
    setActiveId(null);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }, keyboardPad > 0 && { marginBottom: keyboardPad }]}>
      {/* Top bar: back <, Add Text, Done (BLUE text) */}
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle}>Add Text</Text>
        <Pressable
          style={styles.topDone}
          onPress={onDone}
          disabled={!canDone}
          accessibilityRole="button"
          accessibilityLabel="Done"
          accessibilityState={{ disabled: !canDone }}>
          <Text style={[styles.topDoneText, !canDone ? styles.doneDisabledText : null]}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="always"
        showsVerticalScrollIndicator={false}>
        {/* Video box: empty placeholder + live editable text overlay */}
        <View
          style={styles.videoBox}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            boxRef.current = { width, height };
          }}>
          {video ? (
            <Video
              key={video}
              source={{ uri: video }}
              style={styles.userVideo}
              resizeMode={ResizeMode.COVER}
              isMuted
              isLooping
              shouldPlay
              useNativeControls={false}
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="videocam-outline" size={62} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}

          {trimmed.length > 0 ? (
            <View
              style={[
                styles.overlayWrap,
                {
                  left: `${x * 100}%` as `${number}%`,
                  top: `${y * 100}%` as `${number}%`,
                  transform: [
                    { translateX: '-50%' },
                    { translateY: '-50%' },
                    { rotate: `${rotation}deg` },
                  ],
                },
              ]}
              {...movePan.panHandlers}>
              <View style={styles.overlayBox}>
                <TextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={(value) => setText(value.slice(0, MAX_CHARS))}
                  onFocus={() => setActiveId((id) => id)}
                  style={[styles.overlayInput, reelTextStyle(font, color, size)]}
                  multiline
                  maxLength={MAX_CHARS}
                  selectionColor={WHITE}
                  underlineColorAndroid="transparent"
                  accessibilityLabel="Text on video"
                />
              </View>

              {/* Corner X: delete this text */}
              <Pressable
                style={styles.deleteHandle}
                onPress={onDeleteText}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Delete this text">
                <Ionicons name="close" size={14} color={BLACK} />
              </Pressable>

              {/* Bottom-right handle: resize */}
              <View
                style={styles.resizeHandle}
                {...resizePan.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel="Resize text">
                <Ionicons name="resize" size={14} color={BLACK} />
              </View>
            </View>
          ) : null}
        </View>

        {/* Input: dark #1A1A1A, placeholder GRAY, WHITE cursor, clear X */}
        <View style={styles.inputRow}>
          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={(value) => setText(value.slice(0, MAX_CHARS))}
            placeholder="Type something"
            placeholderTextColor={GRAY}
            style={styles.input}
            maxLength={MAX_CHARS}
            selectionColor={WHITE}
            cursorColor={WHITE}
            accessibilityLabel="Type something"
          />
          {text.length > 0 ? (
            <Pressable
              style={styles.clearBtn}
              onPress={onClearInput}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear text">
              <Ionicons name="close-circle-outline" size={24} color={GRAY} />
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.counter}>
          {text.length}/{MAX_CHARS}
        </Text>
        {!canDone ? <Text style={styles.errorText}>Type something first.</Text> : null}

        {/* Fonts: selected WHITE bg / BLACK text; others #2A2A2A */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.fontRow}
          keyboardShouldPersistTaps="always">
          {REEL_TEXT_FONTS.map((item) => {
            const active = font === item;
            const sample = reelTextStyle(item, active ? BLACK : WHITE, 17);
            return (
              <Pressable
                key={item}
                style={[styles.fontPill, active ? styles.fontPillActive : null]}
                onPress={() => setFont(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${REEL_TEXT_FONT_LABELS[item]} font`}>
                <Text
                  style={[
                    sample,
                    styles.fontPillText,
                    item === 'neon' && !active ? styles.neonPillText : null,
                  ]}>
                  {REEL_TEXT_FONT_LABELS[item]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Colors: selected gets BLUE ring */}
        <View style={styles.colorRow}>
          {REEL_TEXT_COLORS.map((item) => {
            const active = color === item;
            return (
              <Pressable
                key={item}
                style={[styles.colorRing, active ? styles.colorRingActive : null]}
                onPress={() => setColor(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Text color ${item}`}>
                <View style={[styles.colorDot, { backgroundColor: item }]} />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Bottom Done */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.doneBtn, !canDone ? styles.doneBtnDisabled : null]}
          onPress={onDone}
          disabled={!canDone}
          accessibilityRole="button"
          accessibilityLabel="Done"
          accessibilityState={{ disabled: !canDone }}>
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      {/* Back: Discard text? [Keep / Discard] */}
      <Modal visible={backOpen} transparent animationType="fade" onRequestClose={() => setBackOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Discard text?</Text>
            <Text style={styles.modalText}>
              Keep saves your text as a draft on the video. Discard removes it.
            </Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalGray}
                onPress={onDiscard}
                accessibilityRole="button"
                accessibilityLabel="Discard text">
                <Text style={styles.modalGrayText}>Discard</Text>
              </Pressable>
              <Pressable
                style={styles.modalBlue}
                onPress={onKeepDraft}
                accessibilityRole="button"
                accessibilityLabel="Keep text">
                <Text style={styles.modalBlueText}>Keep</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BLACK },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  topIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: WHITE, fontSize: 23, fontFamily: fonts2026.sansBold },
  topDone: {
    minWidth: 64,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  topDoneText: { color: BLUE, fontSize: 18, fontFamily: fonts2026.sansSemiBold },
  doneDisabledText: { color: DISABLED },
  content: { paddingHorizontal: 18, paddingBottom: 12 },
  videoBox: {
    marginTop: 6,
    height: 340,
    borderRadius: 20,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: { width: '100%', height: '100%' },
  emptyVideo: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
  },
  emptyText: {
    color: GRAY,
    fontSize: 16,
    lineHeight: 23,
    letterSpacing: 0.4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  overlayWrap: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    borderRadius: 6,
    maxWidth: '88%',
  },
  overlayBox: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  overlayInput: {
    textAlign: 'center',
    padding: 0,
    margin: 0,
    minWidth: 60,
  },
  deleteHandle: {
    position: 'absolute',
    top: -12,
    left: -12,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  resizeHandle: {
    position: 'absolute',
    bottom: -12,
    right: -12,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  inputRow: {
    marginTop: 14,
    height: 50,
    borderRadius: 14,
    backgroundColor: INPUT_BG,
    borderWidth: 1,
    borderColor: '#2A2A2A',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  input: {
    flex: 1,
    color: WHITE,
    fontSize: 17,
    paddingVertical: 0,
    fontFamily: fonts2026.sans,
  },
  clearBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  counter: {
    color: GRAY,
    fontSize: 11,
    textAlign: 'right',
    marginTop: 4,
    fontFamily: fonts2026.sans,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 13,
    marginTop: 2,
    fontFamily: fonts2026.sansMedium,
  },
  fontRow: { gap: 8, paddingTop: 10, paddingBottom: 4 },
  fontPill: {
    height: 46,
    borderRadius: 12,
    backgroundColor: PILL_BG,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  fontPillActive: { backgroundColor: WHITE },
  fontPillText: { fontSize: 17 },
  neonPillText: { textShadowColor: BLUE, textShadowRadius: 8 },
  colorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingHorizontal: 2,
  },
  colorRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 3,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRingActive: { borderColor: BLUE },
  colorDot: { width: 32, height: 32, borderRadius: 16 },
  bottomBar: { paddingHorizontal: 18, paddingTop: 8, backgroundColor: BLACK },
  doneBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnDisabled: { backgroundColor: DISABLED },
  doneText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1A1A1A',
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
  },
  modalTitle: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  modalText: {
    color: GRAY,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    marginTop: 6,
  },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 20 },
  modalGray: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalGrayText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansSemiBold },
  modalBlue: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBlueText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansBold },
});
