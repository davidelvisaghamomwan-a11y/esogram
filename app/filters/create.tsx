/**
 * Custom filter builder — /filters/create (instaclone://filters/create)
 *
 * Nine sliders and a tint make a look. The preview follows every move, so the
 * builder sees the real photo, not a sample swatch. Save puts the filter at the
 * top of the tray for this account; a toast and a short confetti say it worked.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { FilterPreview } from '@/components/filters/FilterPreview';
import {
  FILTER_SAMPLE_MEDIA,
  FILTER_TINT_SWATCHES,
  FILTER_UI,
} from '@/config/filters';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { NEUTRAL_PARAMS, type FilterCategory, type FilterParams } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { go, goBack } from '@/utils/navigation';

const CATEGORIES: { id: FilterCategory; label: string }[] = [
  { id: 'CLASSIC', label: 'Classic' },
  { id: 'VINTAGE', label: 'Vintage' },
  { id: 'CINEMATIC', label: 'Cinematic' },
  { id: 'BEAUTY', label: 'Beauty' },
  { id: 'BLACK_WHITE', label: 'B&W' },
  { id: 'CUSTOM', label: 'Custom' },
];

type ParamKey = Exclude<keyof FilterParams, 'tintColor'>;

const SLIDERS: { key: ParamKey; label: string; min: number; max: number; format?: (value: number) => string }[] = [
  { key: 'brightness', label: 'Brightness', min: 0.6, max: 1.6, format: (v) => `${Math.round((v - 1) * 100)}` },
  { key: 'contrast', label: 'Contrast', min: 0.5, max: 1.6, format: (v) => `${Math.round((v - 1) * 100)}` },
  { key: 'saturation', label: 'Saturation', min: 0, max: 1.8, format: (v) => `${Math.round((v - 1) * 100)}` },
  { key: 'warmth', label: 'Warmth', min: -1, max: 1, format: (v) => `${Math.round(v * 100)}` },
  { key: 'vignette', label: 'Vignette', min: 0, max: 1, format: (v) => `${Math.round(v * 100)}` },
  { key: 'grain', label: 'Grain', min: 0, max: 1, format: (v) => `${Math.round(v * 100)}` },
  { key: 'fade', label: 'Fade', min: 0, max: 1, format: (v) => `${Math.round(v * 100)}` },
  { key: 'sepia', label: 'Sepia', min: 0, max: 1, format: (v) => `${Math.round(v * 100)}` },
  { key: 'grayscale', label: 'Black & white', min: 0, max: 1, format: (v) => `${Math.round(v * 100)}` },
];

export default function CreateFilterScreen() {
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const params = useLocalSearchParams<{ uri?: string }>();
  const mediaUri = typeof params.uri === 'string' && params.uri ? params.uri : FILTER_SAMPLE_MEDIA;

  const createCustomFilter = useFilterStore((state) => state.createCustomFilter);
  const isSaving = useFilterStore((state) => state.isSaving);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<FilterCategory>('CUSTOM');
  const [values, setValues] = useState<FilterParams>({ ...NEUTRAL_PARAMS });
  const [isPublic, setIsPublic] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const previewWidth = width - gutter * 2;
  const previewHeight = Math.min(FILTER_UI.postPreviewHeight, previewWidth * 1.1);

  const setParam = (key: ParamKey, value: number) =>
    setValues((current) => ({ ...current, [key]: value }));

  const save = async () => {
    if (isSaving) return;
    const clean = name.trim();
    if (!clean) {
      setError('Give the filter a name.');
      return;
    }
    setError('');
    const filter = await createCustomFilter({ name: clean, category, params: values, isPublic });
    if (!filter) {
      setError('Could not save the filter. Try again.');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setToast('Filter saved');
    setTimeout(() => go('/filters/my'), 900);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/filters')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Create filter</Text>
        <Pressable
          onPress={() => void save()}
          style={styles.icon}
          accessibilityRole="button"
          accessibilityLabel="Save filter">
          <Text style={[styles.saveText, { color: theme.accent }]}>Save</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: gutter, paddingTop: 10 }}>
          <FilterPreview
            media={{ uri: mediaUri, type: 'image' }}
            params={values}
            aspect="post"
            width={previewWidth}
            height={previewHeight}
            radius={14}
            background="#111111"
          />
        </View>

        <View style={{ paddingHorizontal: gutter, marginTop: 14 }}>
          <Text style={[styles.label, { color: theme.textMuted }]}>NAME</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="My look"
            placeholderTextColor={theme.textMuted}
            maxLength={30}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
            accessibilityLabel="Filter name"
          />

          <Text style={[styles.label, { color: theme.textMuted, marginTop: 12 }]}>CATEGORY</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {CATEGORIES.map((item) => {
              const active = category === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setCategory(item.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.text : theme.surface,
                      borderColor: active ? theme.text : theme.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}>
                  <Text style={[styles.chipText, { color: active ? theme.background : theme.text }]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={[styles.label, { color: theme.textMuted, marginTop: 14 }]}>TINT</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches}>
            {FILTER_TINT_SWATCHES.map((swatch) => {
              const active = values.tintColor === swatch.color || (swatch.color === 'transparent' && values.tintIntensity === 0);
              return (
                <Pressable
                  key={swatch.name}
                  onPress={() =>
                    setValues((current) => ({
                      ...current,
                      tintColor: swatch.color === 'transparent' ? '#FFFFFF' : swatch.color,
                      tintIntensity: swatch.color === 'transparent' ? 0 : current.tintIntensity || 0.12,
                    }))
                  }
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: swatch.color === 'transparent' ? theme.surface : swatch.color,
                      borderColor: active ? theme.text : theme.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${swatch.name} tint`}
                  accessibilityState={{ selected: active }}
                />
              );
            })}
          </ScrollView>
          <ParamSlider
            label="Tint strength"
            value={values.tintIntensity}
            min={0}
            max={0.6}
            format={(v) => `${Math.round((v / 0.6) * 100)}`}
            onChange={(value) => setValues((current) => ({ ...current, tintIntensity: value }))}
          />

          {SLIDERS.map((item) => (
            <ParamSlider
              key={item.key}
              label={item.label}
              value={values[item.key]}
              min={item.min}
              max={item.max}
              format={item.format}
              onChange={(value) => setParam(item.key, value)}
            />
          ))}

          <View style={styles.publicRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.publicTitle, { color: theme.text }]}>Share with everyone</Text>
              <Text style={[styles.publicHint, { color: theme.textMuted }]}>
                A private filter stays on your account only.
              </Text>
            </View>
            <Switch value={isPublic} onValueChange={setIsPublic} />
          </View>

          {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

          <Pressable
            onPress={() => void save()}
            style={[styles.primary, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Save filter">
            <Text style={[styles.primaryText, { color: theme.onAccent }]}>
              {isSaving ? 'Saving…' : 'Save filter'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {toast ? <Confetti /> : null}
      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/** One 0..1 style slider with a grey track and a white thumb. */
function ParamSlider({
  label,
  value,
  min,
  max,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  const theme = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const widthRef = useRef(0);
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));

  const update = (x: number) => {
    if (!widthRef.current) return;
    const next = min + Math.max(0, Math.min(1, x / widthRef.current)) * (max - min);
    onChange(Math.round(next * 100) / 100);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => update(event.nativeEvent.locationX),
        onPanResponderMove: (event) => update(event.nativeEvent.locationX),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [min, max]
  );

  const onLayout = (event: LayoutChangeEvent) => {
    widthRef.current = event.nativeEvent.layout.width;
    setTrackWidth(event.nativeEvent.layout.width);
  };

  return (
    <View style={styles.slider}>
      <View style={styles.sliderHead}>
        <Text style={[styles.sliderLabel, { color: theme.text }]}>{label}</Text>
        <Text style={[styles.sliderValue, { color: theme.textMuted }]}>
          {format ? format(value) : value.toFixed(2)}
        </Text>
      </View>
      <View style={styles.trackArea} onLayout={onLayout} {...responder.panHandlers}>
        <View style={[styles.track, { backgroundColor: theme.border }]} />
        <View style={[styles.track, styles.filled, { width: `${ratio * 100}%`, backgroundColor: theme.text }]} />
        <View
          style={[
            styles.knob,
            { left: ratio * Math.max(0, trackWidth - 20), backgroundColor: theme.text, borderColor: theme.background },
          ]}
        />
      </View>
    </View>
  );
}

/** Short confetti: 24 pieces fall for about one second after a save. */
function Confetti() {
  const pieces = useRef(
    Array.from({ length: 24 }, (_, index) => ({
      id: index,
      x: Math.random(),
      delay: Math.random() * 220,
      color: ['#0095F6', '#FF6B00', '#FFC107', '#E1306C', '#7FC7B0', '#C9B7E8'][index % 6],
      spin: Math.random() * 540 - 270,
      progress: new Animated.Value(0),
    }))
  ).current;

  useEffect(() => {
    Animated.parallel(
      pieces.map((piece) =>
        Animated.timing(piece.progress, {
          toValue: 1,
          duration: 900 + Math.random() * 400,
          delay: piece.delay,
          useNativeDriver: true,
        })
      )
    ).start();
  }, [pieces]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((piece) => (
        <Animated.View
          key={piece.id}
          style={[
            styles.confetti,
            {
              backgroundColor: piece.color,
              left: `${piece.x * 100}%`,
              opacity: piece.progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateY: piece.progress.interpolate({ inputRange: [0, 1], outputRange: [-40, 520] }) },
                { rotate: piece.progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${piece.spin}deg`] }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 58, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  saveText: { fontSize: 14, fontWeight: '700' },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4, marginBottom: 6 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: '600',
  },
  chips: { gap: 7, paddingBottom: 2 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '700' },
  swatches: { gap: 10, paddingBottom: 6 },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  slider: { marginTop: 12 },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sliderLabel: { fontSize: 13, fontWeight: '600' },
  sliderValue: { fontSize: 11, fontWeight: '700' },
  trackArea: { height: 32, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2 },
  filled: { position: 'absolute', left: 0 },
  knob: { position: 'absolute', width: 20, height: 20, borderRadius: 10, borderWidth: 2 },
  publicRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  publicTitle: { fontSize: 14, fontWeight: '700' },
  publicHint: { fontSize: 11, marginTop: 2 },
  error: { fontSize: 13, marginTop: 12 },
  primary: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  primaryText: { fontSize: 15, fontWeight: '700' },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.85)',
    borderRadius: 12,
    paddingVertical: 12,
  },
  toastText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  confetti: { position: 'absolute', top: 80, width: 8, height: 12, borderRadius: 2 },
});
