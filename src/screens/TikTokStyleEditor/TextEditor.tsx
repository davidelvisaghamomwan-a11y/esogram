/**
 * Full-screen text editor that opens when a text overlay is added or tapped.
 * The media stays visible behind a light dim layer while the keyboard is open.
 * Only the black top bar, the typed text, the option rows and the keyboard
 * show; every other editor control is hidden by the parent while editing.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { TextAnimation, TextBackground, TextFont, TextOverlay } from '@/src/types/create';
import { fontStyle, textBackgroundMode, textOverlayStyle } from './overlays';

const EDITOR_FONTS: TextFont[] = [
  'Classic',
  'Elegance',
  'Neon',
  'Retro',
  'Comic',
  'Modern',
  'Bold',
  'Typewriter',
];

const EDITOR_COLORS = [
  '#FFFFFF',
  '#000000',
  '#FF2D55',
  '#FF3B30',
  '#FF9500',
  '#FFCC00',
  '#34C759',
  '#00C7BE',
  '#5AC8FA',
  '#007AFF',
  '#5856D6',
  '#AF52DE',
];

const EDITOR_ANIMATIONS: TextAnimation[] = ['None', 'Fade', 'Typewriter', 'Bounce', 'Glow'];
const CARET_PINK = '#FF2D55';
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

type TextStylePatch = Partial<Pick<TextOverlay, 'font' | 'color' | 'background' | 'backgroundStyle' | 'align'>>;

type Props = {
  item: TextOverlay;
  screenWidth: number;
  screenHeight: number;
  topInset: number;
  keyboardLift: number;
  onChangeText: (value: string) => void;
  onUpdate: (patch: TextStylePatch) => void;
  onAnimationChange: (animation: TextAnimation) => void;
  onDone: () => void;
};

export function TextEditor({
  item,
  screenWidth,
  screenHeight,
  topInset,
  keyboardLift,
  onChangeText,
  onUpdate,
  onAnimationChange,
  onDone,
}: Props) {
  const inputRef = useRef<TextInput>(null);
  const [panel, setPanel] = useState<'color' | 'animation' | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const bounce = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const keyboard = Math.max(0, keyboardLift);
  const topBarHeight = topInset + 56;

  // Opening the editor focuses the field and opens the keyboard on its own.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, []);

  // The animation chosen in the sparkle row plays on the live input.
  useEffect(() => {
    fade.stopAnimation();
    bounce.stopAnimation();
    pulse.stopAnimation();
    fade.setValue(1);
    bounce.setValue(0);
    pulse.setValue(1);
    if (item.animation === 'Fade') {
      fade.setValue(0.15);
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(fade, { toValue: 1, duration: 650, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.delay(700),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    if (item.animation === 'Bounce') {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(bounce, { toValue: -10, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(bounce, { toValue: 0, duration: 340, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.delay(450),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    if (item.animation === 'Glow') {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 0.7, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    return undefined;
  }, [item.animation, fade, bounce, pulse]);

  const backgroundMode = textBackgroundMode(item);
  const cycleBackground = () => {
    const next: TextBackground =
      backgroundMode === 'none' ? 'solid' : backgroundMode === 'solid' ? 'translucent' : 'none';
    onUpdate({ backgroundStyle: next, background: next !== 'none' });
  };
  const cycleAlign = () => {
    const current = item.align ?? 'center';
    const next = current === 'left' ? 'right' : current === 'right' ? 'center' : 'left';
    onUpdate({ align: next });
  };

  const animatedStyle = {
    opacity: item.animation === 'Fade' ? fade : item.animation === 'Glow' ? pulse : 1,
    transform: [{ translateY: item.animation === 'Bounce' ? bounce : 0 }],
  };
  const panelOpen = panel !== null;

  return (
    <View pointerEvents="box-none" style={styles.root}>
      <View pointerEvents="none" style={[styles.dim, { top: topBarHeight }]} />

      <View
        pointerEvents="box-none"
        style={[styles.inputArea, { top: topBarHeight, bottom: keyboard + 76 + (panelOpen ? 52 : 0) }]}>
        <Animated.View style={[styles.inputWrap, animatedStyle]}>
          <AnimatedTextInput
            ref={inputRef}
            autoFocus
            multiline
            value={item.text}
            onChangeText={onChangeText}
            selectionColor={CARET_PINK}
            cursorColor={CARET_PINK}
            autoCapitalize="sentences"
            autoCorrect={false}
            blurOnSubmit={false}
            textAlignVertical="center"
            accessibilityLabel="Text overlay"
            style={[styles.input, textOverlayStyle(item, screenWidth, screenHeight)]}
          />
        </Animated.View>
      </View>

      <View style={[styles.topBar, { height: topBarHeight, paddingTop: topInset }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose font"
          hitSlop={6}
          onPress={() => setPanel(null)}
          style={styles.topButton}>
          <Text style={styles.fontGlyph}>A</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose text color"
          accessibilityState={{ selected: panel === 'color' }}
          hitSlop={6}
          onPress={() => setPanel((current) => (current === 'color' ? null : 'color'))}
          style={styles.topButton}>
          <View style={[styles.wheel, panel === 'color' && styles.topIconActive]}>
            <LinearGradient
              colors={['#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#00C7BE', '#007AFF', '#AF52DE', '#FF2D55']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Text background ${backgroundMode}`}
          hitSlop={6}
          onPress={cycleBackground}
          style={styles.topButton}>
          <View style={[styles.backgroundIcon, backgroundMode !== 'none' && styles.backgroundIconOn]}>
            <Text style={styles.backgroundGlyph}>A</Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change text alignment"
          hitSlop={6}
          onPress={cycleAlign}
          style={styles.topButton}>
          <View style={styles.alignIcon}>
            <View style={[styles.alignLine, { width: 26 }]} />
            <View style={[styles.alignLine, { width: 18 }]} />
            <View style={[styles.alignLine, { width: 26 }]} />
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change text animation"
          accessibilityState={{ selected: panel === 'animation' }}
          hitSlop={6}
          onPress={() => setPanel((current) => (current === 'animation' ? null : 'animation'))}
          style={styles.topButton}>
          <View style={styles.animationIcon}>
            <Text style={styles.animationGlyph}>A</Text>
            <Text style={styles.sparkle}>✦</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Done" hitSlop={6} onPress={onDone} style={styles.doneButton}>
          <Text style={styles.doneLabel}>Done</Text>
        </Pressable>
      </View>

      {panel === 'color' ? (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          style={[styles.panelRow, { bottom: keyboard + 74 }]}
          contentContainerStyle={styles.paletteRow}>
          {EDITOR_COLORS.map((color) => (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={`Text colour ${color}`}
              accessibilityState={{ selected: item.color === color }}
              onPress={() => onUpdate({ color })}
              style={[styles.swatchRing, item.color === color && styles.swatchRingSelected]}>
              <View style={[styles.swatch, { backgroundColor: color }]} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {panel === 'animation' ? (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          style={[styles.panelRow, { bottom: keyboard + 74 }]}
          contentContainerStyle={styles.animationRow}>
          {EDITOR_ANIMATIONS.map((animation) => (
            <Pressable
              key={animation}
              accessibilityRole="button"
              accessibilityLabel={`${animation} animation`}
              accessibilityState={{ selected: item.animation === animation }}
              onPress={() => onAnimationChange(animation)}
              style={[styles.animationChip, item.animation === animation && styles.animationChipSelected]}>
              <Text style={[styles.animationChipLabel, item.animation === animation && styles.animationChipLabelSelected]}>
                {animation}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <ScrollView
        horizontal
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
        style={[styles.fontRow, { bottom: keyboard }]}
        contentContainerStyle={styles.fontRowContent}>
        {EDITOR_FONTS.map((font) => {
          const selected = item.font === font;
          return (
            <Pressable
              key={font}
              accessibilityRole="button"
              accessibilityLabel={`${font} font`}
              accessibilityState={{ selected }}
              onPress={() => onUpdate({ font })}
              style={[styles.fontChip, selected && styles.fontChipSelected]}>
              <Text style={[styles.fontChipLabel, fontStyle(font), selected && styles.fontChipLabelSelected]}>{font}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 70, elevation: 70 },
  dim: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.30)' },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: '#000000',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 2,
    zIndex: 3,
  },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  fontGlyph: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '600',
    lineHeight: 32,
    fontFamily: 'serif',
  },
  wheel: {
    width: 27,
    height: 27,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
  },
  topIconActive: { borderColor: '#FF2D55' },
  backgroundIcon: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backgroundIconOn: { backgroundColor: 'rgba(255,255,255,0.24)' },
  backgroundGlyph: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', lineHeight: 20 },
  alignIcon: { width: 26, height: 22, alignItems: 'center', justifyContent: 'center', gap: 4 },
  alignLine: { height: 3, borderRadius: 2, backgroundColor: '#FFFFFF' },
  animationIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  animationGlyph: { color: '#FFFFFF', fontSize: 21, fontWeight: '700', lineHeight: 25, marginTop: 3 },
  sparkle: { position: 'absolute', top: -3, right: -1, color: '#FFFFFF', fontSize: 13, lineHeight: 16 },
  doneButton: { marginLeft: 'auto', minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  doneLabel: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  inputArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    zIndex: 1,
  },
  inputWrap: { width: '86%', maxWidth: 520, alignItems: 'center' },
  input: {
    width: '100%',
    minHeight: 48,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  panelRow: { position: 'absolute', left: 0, right: 0, height: 46, zIndex: 2 },
  paletteRow: { alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  swatchRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchRingSelected: { borderColor: '#FFFFFF' },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)' },
  animationRow: { alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  animationChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.42)',
    backgroundColor: 'transparent',
  },
  animationChipSelected: { borderWidth: 2.5, borderColor: '#FFFFFF' },
  animationChipLabel: { color: 'rgba(255,255,255,0.72)', fontSize: 14, fontWeight: '600' },
  animationChipLabelSelected: { color: '#FFFFFF', fontWeight: '800' },
  fontRow: { position: 'absolute', left: 0, right: 0, height: 66, zIndex: 2 },
  fontRowContent: { alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  fontChip: {
    minHeight: 42,
    paddingHorizontal: 15,
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
    backgroundColor: 'transparent',
  },
  fontChipSelected: { borderWidth: 3, borderColor: '#FFFFFF' },
  fontChipLabel: { color: 'rgba(255,255,255,0.74)', fontSize: 18, lineHeight: 24 },
  fontChipLabelSelected: { color: '#FFFFFF' },
});
