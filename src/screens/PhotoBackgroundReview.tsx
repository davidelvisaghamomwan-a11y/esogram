import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import type { PersonTransform } from '@esogram/audio-mixer';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { colors, radius, TOUCH } from '../theme';

/** Review the actual rendered image before sending it to the shared editor. */
export default function PhotoBackgroundReview({ uri, hasEditorEffects, onRetake, onContinue, onAdjust, onChangeBackground }: {
  uri: string;
  hasEditorEffects: boolean;
  onRetake: () => void;
  onContinue: () => void;
  onAdjust?: (transform: PersonTransform) => Promise<boolean>;
  onChangeBackground?: (transform: PersonTransform) => Promise<boolean | null>;
}) {
  const insets = useSafeAreaInsets();
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [transform, setTransform] = useState<PersonTransform>({ scale: 1, x: 0, y: 0 });
  const [adjusting, setAdjusting] = useState(false);
  const [adjustError, setAdjustError] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const loaded = loadedUri === uri;
  const failed = failedUri === uri;
  const adjust = async (next: PersonTransform) => {
    if (!onAdjust || busy.current || !loaded) return;
    busy.current = true;
    setAdjusting(true);
    setAdjustError(false);
    try {
      if (await onAdjust(next) && mounted.current) setTransform(next);
    } catch {
      if (mounted.current) setAdjustError(true);
    } finally {
      busy.current = false;
      if (mounted.current) setAdjusting(false);
    }
  };
  const step = (field: keyof PersonTransform, delta: number) => {
    const min = field === 'scale' ? 0.5 : -0.5;
    const max = field === 'scale' ? 1.5 : 0.5;
    const value = Math.round(Math.max(min, Math.min(max, transform[field] + delta)) * 100) / 100;
    if (value !== transform[field]) void adjust({ ...transform, [field]: value });
  };
  const changeBackground = async () => {
    if (!onChangeBackground || busy.current || !loaded) return;
    busy.current = true;
    setAdjusting(true);
    setAdjustError(false);
    try {
      const changed = await onChangeBackground(transform);
      if (changed === false && mounted.current) setAdjustError(true);
    } catch {
      if (mounted.current) setAdjustError(true);
    } finally {
      busy.current = false;
      if (mounted.current) setAdjusting(false);
    }
  };
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <Text accessibilityRole="header" style={styles.title}>Review your photo</Text>
      <Text style={styles.subtitle}>Photo background applied</Text>
      <View style={styles.preview}>
        <Image key={uri} source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain"
          accessibilityLabel="Photo with selected background" onLoad={() => setLoadedUri(uri)} onError={() => setFailedUri(uri)} />
        {!loaded && !failed ? <ActivityIndicator color={colors.text} accessibilityLabel="Loading photo" /> : null}
        {failed ? <Text style={styles.error}>Could not load this photo. Please retake it.</Text> : null}
      </View>
      {onChangeBackground ? <Pressable accessibilityRole="button" accessibilityLabel="Change photo background"
        accessibilityState={{ disabled: adjusting || !loaded }} disabled={adjusting || !loaded}
        onPress={() => void changeBackground()} style={styles.changeBackground}>
        <Ionicons name="images-outline" size={18} color={colors.text} />
        <Text style={styles.buttonText}>Change background</Text>
      </Pressable> : null}
      {onAdjust ? <View>
        <Text style={styles.subtitle}>{adjusting ? 'Updating photo…' : 'Move and resize the person'}</Text>
        <View style={styles.controls}>
          {([
            ['Move left', 'arrow-back', () => step('x', -0.1)], ['Move up', 'arrow-up', () => step('y', -0.1)],
            ['Move down', 'arrow-down', () => step('y', 0.1)], ['Move right', 'arrow-forward', () => step('x', 0.1)],
            ['Make smaller', 'remove', () => step('scale', -0.1)], ['Make larger', 'add', () => step('scale', 0.1)],
          ] as const).map(([label, icon, action]) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ disabled: adjusting || !loaded }} disabled={adjusting || !loaded} onPress={action} style={styles.control}>
            <Ionicons name={icon} size={22} color={colors.text} />
          </Pressable>)}
          <Pressable accessibilityRole="button" accessibilityLabel="Reset person position" disabled={adjusting || !loaded}
            accessibilityState={{ disabled: adjusting || !loaded }} onPress={() => void adjust({ scale: 1, x: 0, y: 0 })} style={styles.control}>
            <Ionicons name="refresh" size={22} color={colors.text} />
          </Pressable>
        </View>
        {adjustError ? <Text accessibilityRole="alert" style={styles.subtitle}>Could not update the photo. Try again.</Text> : null}
      </View> : null}
      {hasEditorEffects ? <Text style={styles.subtitle}>Your filter and effects will appear in the editor.</Text> : null}
      <View style={styles.actions}>
        <Pressable style={[styles.button, styles.secondaryButton]} accessibilityRole="button" disabled={adjusting} onPress={onRetake}>
          <Text style={styles.buttonText}>Retake</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.primaryButton, (!loaded || failed || adjusting) && styles.disabled]}
          accessibilityRole="button" accessibilityState={{ disabled: !loaded || failed || adjusting }} disabled={!loaded || failed || adjusting} onPress={onContinue}>
          <Text style={styles.buttonText}>Continue</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 16, gap: 8 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: colors.secondary, fontSize: 13, textAlign: 'center' },
  preview: { flex: 1, overflow: 'hidden', borderRadius: radius.md, backgroundColor: colors.card, justifyContent: 'center' },
  error: { color: colors.text, backgroundColor: colors.overlaySurface, textAlign: 'center', padding: 12 },
  controls: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap' },
  control: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  changeBackground: { minHeight: TOUCH, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 12 },
  button: { flex: 1, minHeight: TOUCH, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  secondaryButton: { backgroundColor: colors.card },
  primaryButton: { backgroundColor: colors.danger },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.text, fontWeight: '800', fontSize: 15 },
});
