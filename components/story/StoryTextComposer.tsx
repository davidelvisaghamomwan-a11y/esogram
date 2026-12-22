import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { storyTextStyle } from '@/components/story/StoryText';
import { MentionSuggestions } from '@/components/MentionSuggestions';
import { useCaptionTokens } from '@/lib/hooks/useCaptionTokens';
import type { StoryTextLayer } from '@/lib/storyData';
import { STORY } from '@/lib/storyTheme';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import {
  SMALL_SLIDER_THUMB,
  SMALL_SLIDER_TOUCH,
  SMALL_SLIDER_TRACK,
  verticalSliderDragValue,
  verticalSliderThumbTop,
} from '@/lib/sliderGeometry';

export type TextDraft = Pick<StoryTextLayer, 'text' | 'color' | 'font' | 'size' | 'background' | 'alignment' | 'animated'>;

const COLORS = ['#FFFFFF', '#000000', '#FF3040', '#FFD166', '#5BC0EB', '#9B5DE5', '#1DB954', '#FF8C42'];
const FONTS: { id: StoryTextLayer['font']; label: string }[] = [
  { id: 'system', label: 'Classic' }, { id: 'modern', label: 'Modern' }, { id: 'neon', label: 'Neon' },
  { id: 'mono', label: 'Typewriter' }, { id: 'strong', label: 'Strong' }, { id: 'dm-sans', label: 'DM Sans' },
];

export function StoryTextComposer({ draft, onChange, onDone, onCancel, onTag, showLocation, visibleHeight }: {
  draft: TextDraft;
  onChange: (patch: Partial<TextDraft>) => void;
  onDone: () => void;
  onCancel: () => void;
  onTag: (type: 'mention' | 'location') => void;
  showLocation: boolean;
  visibleHeight?: number;
}) {
  const textInput = useCaptionTokens(draft.text, (text) => onChange({ text }));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [trackHeight, setTrackHeight] = useState(1);
  const slider = useRef({ trackHeight, onChange, size: draft.size });
  slider.current = { trackHeight, onChange, size: draft.size };
  const sizeDrag = useRef({ startY: 0, startSize: draft.size });
  const opacity = useRef(new Animated.Value(1)).current;
  const keyboardPad = useKeyboardPadding();
  useEffect(() => {
    if (!draft.animated) { opacity.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => { loop.stop(); opacity.setValue(1); };
  }, [draft.animated, opacity]);

  const sizeGesture = useMemo(() => Gesture.Pan().minDistance(0).runOnJS(true)
    .shouldCancelWhenOutside(false)
    .onBegin(({ y }) => {
      sizeDrag.current = { startY: y, startSize: slider.current.size };
    })
    .onUpdate(({ y }) => {
      const { trackHeight: h, onChange: change } = slider.current;
      if (h < SMALL_SLIDER_THUMB) return;
      change({ size: verticalSliderDragValue({
        startValue: sizeDrag.current.startSize,
        startY: sizeDrag.current.startY,
        currentY: y,
        trackHeight: h,
        min: 14,
        max: 64,
        step: 1,
      }) });
    }), []);
  const sizeThumbY = verticalSliderThumbTop(trackHeight, draft.size, 14, 64);
  const alignments = ['left', 'center', 'right'] as const;
  const alignment = draft.alignment ?? 'center';
  const cycleAlignment = () => onChange({ alignment: alignments[(alignments.indexOf(alignment) + 1) % alignments.length] });

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.overlay, visibleHeight !== undefined && { height: visibleHeight, bottom: undefined }, keyboardPad > 0 && { marginBottom: keyboardPad }]}>
      <View style={styles.toolbar}>
        <Pressable onPress={onCancel} style={styles.tool} accessibilityRole="button" accessibilityLabel="Cancel text">
          <Ionicons name="close" size={24} color={STORY.text} />
        </Pressable>
        <Pressable onPress={cycleAlignment} style={styles.tool} accessibilityRole="button" accessibilityLabel={`Text alignment: ${alignment}`}>
          <Ionicons name={alignment === 'left' ? 'reorder-three-outline' : alignment === 'right' ? 'reorder-four-outline' : 'menu-outline'} size={24} color={STORY.text} />
        </Pressable>
        <Pressable onPress={() => setPaletteOpen((open) => !open)} style={styles.tool} accessibilityRole="button" accessibilityLabel="Text color">
          <View style={[styles.colorDot, { backgroundColor: draft.color }]} />
        </Pressable>
        <Pressable onPress={() => onChange({ background: !draft.background })} style={styles.tool} accessibilityRole="button" accessibilityLabel="Text background" accessibilityState={{ checked: draft.background }} aria-pressed={draft.background}>
          <Text style={[styles.toolLetter, draft.background && styles.activeLetter]}>A▣</Text>
        </Pressable>
        <Pressable onPress={() => onChange({ animated: !draft.animated })} style={styles.tool} accessibilityRole="button" accessibilityLabel="Animate text" accessibilityState={{ checked: Boolean(draft.animated) }} aria-pressed={Boolean(draft.animated)}>
          <Text style={[styles.toolLetter, draft.animated && styles.activeLetter]}>A✦</Text>
        </Pressable>
        <Pressable onPress={onDone} style={styles.tool} accessibilityRole="button" accessibilityLabel="Done editing text"><Text style={styles.done}>Done</Text></Pressable>
      </View>
      {paletteOpen ? <ScrollView horizontal keyboardShouldPersistTaps="always" style={styles.palette} contentContainerStyle={styles.paletteItems}>
        {COLORS.map((color) => <Pressable key={color} onPress={() => { onChange({ color }); setPaletteOpen(false); }}
          accessibilityRole="button" accessibilityLabel={`Text color ${color}`} style={[styles.colorChoice, { backgroundColor: color }, draft.color === color && styles.colorSelected]} />)}
      </ScrollView> : null}

      <View style={styles.editorArea}>
        <GestureDetector gesture={sizeGesture}>
          <View collapsable={false} style={styles.slider} onLayout={(event) => setTrackHeight(event.nativeEvent.layout.height)}
            accessibilityRole="adjustable" accessibilityLabel="Text size" accessibilityValue={{ min: 14, max: 64, now: draft.size }}
            aria-valuemin={14} aria-valuemax={64} aria-valuenow={draft.size}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(event) => onChange({ size: Math.max(14, Math.min(64, draft.size + (event.nativeEvent.actionName === 'increment' ? 2 : -2))) })}>
            <View pointerEvents="none" style={[styles.sliderLine, { height: Math.max(0, trackHeight - SMALL_SLIDER_THUMB) }]} />
            <View pointerEvents="none" style={[styles.sliderThumb, { top: sizeThumbY }]} />
          </View>
        </GestureDetector>
        <Animated.View style={[styles.inputWrap, { opacity }]}>
          <TextInput ref={textInput.inputRef} value={draft.text} onChangeText={textInput.onChangeText} onSelectionChange={textInput.onSelectionChange} autoFocus multiline
            accessibilityLabel="Story text" placeholder="Type your text" placeholderTextColor={STORY.text}
            style={[styles.input, storyTextStyle(draft)]} />
        </Animated.View>
      </View>

      <MentionSuggestions mentionQuery={textInput.token?.query ?? ''} visible={textInput.token?.symbol === '@'} onSelectUser={textInput.insert} />

      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={styles.fontStrip}
        contentContainerStyle={styles.fontItems}>
        {FONTS.map((font) => <Pressable key={font.id} onPress={() => onChange({ font: font.id })}
          accessibilityRole="radio" accessibilityState={{ checked: draft.font === font.id }} aria-checked={draft.font === font.id}
          accessibilityLabel={`${font.label} font`} style={[styles.fontButton, draft.font === font.id && styles.fontSelected]}>
          <Text style={[storyTextStyle({ ...draft, font: font.id, color: draft.font === font.id ? STORY.background : STORY.text, size: 21, background: false }), styles.sample]}>Aa</Text>
          <Text style={[styles.fontLabel, draft.font === font.id && { color: STORY.background }]}>{font.label}</Text>
        </Pressable>)}
      </ScrollView>
      <View style={styles.tags}>
        <Pressable onPress={() => onTag('mention')} style={styles.tag} accessibilityRole="button" accessibilityLabel="Add mention">
          <Ionicons name="at" size={20} color={STORY.text} /><Text style={styles.tagText}>Mention</Text>
        </Pressable>
        {showLocation ? <Pressable onPress={() => onTag('location')} style={styles.tag} accessibilityRole="button" accessibilityLabel="Add location">
          <Ionicons name="location-outline" size={20} color={STORY.text} /><Text style={styles.tagText}>Location</Text>
        </Pressable> : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: STORY.scrim },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingTop: 4 },
  tool: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  toolLetter: { color: STORY.text, fontWeight: '700', fontSize: 18 },
  activeLetter: { color: STORY.background, backgroundColor: STORY.text, overflow: 'hidden', borderRadius: 5 },
  done: { color: STORY.text, fontWeight: '700', fontSize: 16 },
  colorDot: { width: 25, height: 25, borderRadius: 13, borderWidth: 2, borderColor: STORY.text },
  palette: { flexGrow: 0 },
  paletteItems: { gap: 4, paddingHorizontal: 8 },
  colorChoice: { width: 36, height: 36, borderRadius: 18, margin: 6, borderWidth: 1, borderColor: STORY.text },
  colorSelected: { borderWidth: 3 },
  editorArea: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  slider: { width: SMALL_SLIDER_TOUCH, height: '60%', alignItems: 'center', justifyContent: 'center' },
  sliderLine: { width: SMALL_SLIDER_TRACK, borderRadius: SMALL_SLIDER_TRACK / 2, backgroundColor: STORY.text },
  sliderThumb: { position: 'absolute', left: (SMALL_SLIDER_TOUCH - SMALL_SLIDER_THUMB) / 2, width: SMALL_SLIDER_THUMB,
    height: SMALL_SLIDER_THUMB, borderRadius: SMALL_SLIDER_THUMB / 2, backgroundColor: STORY.text },
  inputWrap: { flex: 1, marginRight: 40 },
  input: { width: '100%', minHeight: 48 },
  fontStrip: { flexGrow: 0, maxHeight: 60 },
  fontItems: { gap: 8, paddingHorizontal: 12, alignItems: 'center' },
  fontButton: { minWidth: 70, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: STORY.scrim, paddingHorizontal: 6 },
  fontLabel: { color: STORY.text, fontSize: 9 },
  fontSelected: { backgroundColor: STORY.text },
  sample: { textAlign: 'center' },
  tags: { flexDirection: 'row', backgroundColor: STORY.scrim },
  tag: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  tagText: { color: STORY.text, fontSize: 14, fontWeight: '600' },
});
