/**
 * Shared pieces for the create flow: header, permission gate, slider, progress.
 * Colours come from the app theme, so light mode stays white with black text.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Linking,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { PrimaryButton } from '@/components/profile/ui';

/** Top bar: X or back on the left, title in the middle, an action on the right. */
export function CreateHeader({
  title,
  onClose,
  onBack,
  right,
}: {
  title: string;
  onClose?: () => void;
  onBack?: () => void;
  right?: ReactNode;
}) {
  const theme = useTheme();
  const handler = onBack ?? onClose;
  return (
    <View style={[styles.header, { borderBottomColor: theme.border }]}>
      <Pressable
        onPress={handler}
        style={styles.headerButton}
        accessibilityRole="button"
        accessibilityLabel={onBack ? 'Back' : 'Close'}>
        <Ionicons name={onBack ? 'chevron-back' : 'close'} size={26} color={theme.text} />
      </Pressable>
      <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.headerRight}>{right}</View>
    </View>
  );
}

/** Shown when a permission is denied; both buttons do something real. */
export function PermissionScreen({
  title,
  body,
  onRequest,
  requesting,
}: {
  title: string;
  body: string;
  onRequest: () => void;
  requesting?: boolean;
}) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.permissionRoot, { backgroundColor: theme.background }]} edges={['top']}>
      <Ionicons name="lock-closed-outline" size={46} color={theme.textMuted} />
      <Text style={[styles.permissionTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.permissionBody, { color: theme.textMuted }]}>{body}</Text>
      <View style={styles.permissionActions}>
        <PrimaryButton
          label={requesting ? 'Asking…' : 'Allow access'}
          onPress={onRequest}
          disabled={requesting}
        />
        <View style={{ height: 8 }} />
        <PrimaryButton
          label="Open settings"
          variant="secondary"
          onPress={() => void Linking.openSettings()}
        />
      </View>
    </SafeAreaView>
  );
}

/** Simple horizontal slider (-100..100) that works with touch and the mouse. */
export function Slider({
  label,
  value,
  onChange,
  min = -100,
  max = 100,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const x = event.nativeEvent.locationX;
          const ratio = widthRef.current ? x / widthRef.current : 0;
          onChange(min + ratio * (max - min));
        },
        onPanResponderMove: (event) => {
          const x = event.nativeEvent.locationX;
          const ratio = widthRef.current ? x / widthRef.current : 0;
          onChange(min + ratio * (max - min));
        },
      }),
    [max, min, onChange]
  );

  const ratio = (value - min) / (max - min);

  return (
    <View style={styles.sliderRow}>
      <Text style={[styles.sliderLabel, { color: theme.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
      <View
        style={[styles.sliderTrack, { backgroundColor: theme.border }]}
        onLayout={(event: LayoutChangeEvent) => {
          widthRef.current = event.nativeEvent.layout.width;
          setWidth(event.nativeEvent.layout.width);
        }}
        {...responder.panHandlers}>
        <View
          style={[styles.sliderFill, { width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, backgroundColor: theme.accent }]}
        />
        <View
          style={[
            styles.sliderKnob,
            {
              left: Math.max(0, Math.min(1, ratio)) * Math.max(0, width - 18),
              backgroundColor: theme.background,
              borderColor: theme.accent,
            },
          ]}
        />
      </View>
      <Text style={[styles.sliderValue, { color: theme.text }]}>{Math.round(value)}</Text>
    </View>
  );
}

/**
 * Vertical slider for the Adjust row: 0 sits in the middle, -100 at the bottom
 * and 100 at the top. Height is set by the parent style (`height: 132`).
 */
export function VerticalSlider({
  label,
  icon,
  value,
  onChange,
  min = -100,
  max = 100,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const theme = useTheme();
  const [track, setTrack] = useState(0);
  const trackRef = useRef(0);

  const update = (y: number) => {
    const height = trackRef.current;
    if (!height) return;
    const ratio = 1 - Math.max(0, Math.min(1, y / height));
    onChange(Math.round(min + ratio * (max - min)));
  };
  const updateRef = useRef(update);
  updateRef.current = update;

  const responder = useMemo(
    () =>
      PanResponder.create({
        // Capture: the Adjust row sits in a ScrollView, so the slider, not the
        // scroll, must own the finger.
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => updateRef.current(event.nativeEvent.locationY),
        onPanResponderMove: (event) => updateRef.current(event.nativeEvent.locationY),
      }),
    []
  );

  const ratio = (value - min) / (max - min);
  const clamped = Math.max(0, Math.min(1, ratio));

  return (
    <View
      style={styles.vertical}
      accessibilityRole="adjustable"
      accessibilityLabel={`${label} ${Math.round(value)}`}
      accessibilityValue={{ min, max, now: Math.round(value) }}>
      <View
        style={styles.verticalTrackArea}
        onLayout={(event: LayoutChangeEvent) => {
          trackRef.current = event.nativeEvent.layout.height;
          setTrack(event.nativeEvent.layout.height);
        }}
        {...responder.panHandlers}>
        <View style={[styles.verticalTrack, { backgroundColor: theme.border }]} />
        <View
          style={[
            styles.verticalFill,
            {
              height: Math.max(0, track * clamped),
              backgroundColor: theme.accent,
            },
          ]}
        />
        <View
          style={[
            styles.verticalKnob,
            {
              top: Math.max(0, track - 18) * (1 - clamped),
              backgroundColor: theme.accent,
            },
          ]}
        />
      </View>
      <Ionicons name={icon} size={17} color={theme.textMuted} style={styles.verticalIcon} />
      <Text style={[styles.verticalLabel, { color: theme.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** 0-100 upload bar. Hidden until a publish starts. */
export function ProgressBar({ value }: { value: number }) {
  const theme = useTheme();
  if (value <= 0) return null;
  return (
    <View style={styles.progressWrap} accessibilityRole="progressbar" accessibilityValue={{ now: value, min: 0, max: 100 }}>
      <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
        <View style={[styles.progressFill, { width: `${value}%`, backgroundColor: theme.accent }]} />
      </View>
      <Text style={[styles.progressText, { color: theme.textMuted }]}>{Math.round(value)}%</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  headerRight: { minWidth: 64, alignItems: 'flex-end' },
  permissionRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  permissionTitle: { fontSize: 20, fontWeight: '700', marginTop: 8 },
  permissionBody: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  permissionActions: { width: '100%', marginTop: 18 },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  sliderLabel: { width: 78, fontSize: 12, fontWeight: '600' },
  sliderTrack: { flex: 1, height: 4, borderRadius: 2, justifyContent: 'center' },
  sliderFill: { position: 'absolute', left: 0, height: 4, borderRadius: 2 },
  sliderKnob: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
  },
  sliderValue: { width: 34, textAlign: 'right', fontSize: 12, fontWeight: '600' },
  vertical: { flex: 1, alignItems: 'center', gap: 6 },
  verticalTrackArea: { width: 30, height: 140, alignItems: 'center', justifyContent: 'center' },
  verticalTrack: { position: 'absolute', width: 4, height: '100%', borderRadius: 2 },
  verticalFill: { position: 'absolute', bottom: 0, width: 4, borderRadius: 2 },
  verticalKnob: { position: 'absolute', width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#FFFFFF' },
  verticalIcon: { marginTop: 2 },
  verticalLabel: { fontSize: 10, fontWeight: '600', textAlign: 'center' },
  progressWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  progressTrack: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: 4 },
  progressText: { fontSize: 11, fontWeight: '600' },
});
