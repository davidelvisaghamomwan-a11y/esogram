/**
 * Create Countdown sticker — /create/story/countdown?uri=…&kind=…
 *
 * The name, the date and the time are chosen here. The two steppers change the
 * day and the half hour, so no extra date library is needed. Four colour dots
 * set the card fill.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { COUNTDOWN_COLORS, COUNTDOWN_GRADIENT, CountdownSticker, countdownDotColor } from '@/components/CountdownSticker';
import { StickerCreateShell } from '@/components/story/StickerCreateShell';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { countdownParts, newStoryCountdown, setCountdownDraft } from '@/lib/stickerDrafts';
import { useTheme } from '@/lib/theme';

/** Oct 17, 10:00 AM — the next one, so the timer always has time left. */
function nextCountdownTarget(now = new Date()): Date {
  const target = new Date(now);
  target.setMonth(9, 17);
  target.setHours(10, 0, 0, 0);
  if (target.getTime() <= now.getTime()) target.setFullYear(target.getFullYear() + 1);
  return target;
}

export default function CreateCountdownScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ uri?: string; kind?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';

  const [countdownTitle, setCountdownTitle] = useState('Launch Day');
  const [target, setTarget] = useState<Date>(() => nextCountdownTarget());
  const [countdownColor, setCountdownColor] = useState<string>('gradient');

  const shift = (days: number, minutes: number) => {
    const next = new Date(target);
    next.setDate(next.getDate() + days);
    next.setMinutes(next.getMinutes() + minutes);
    setTarget(next);
  };

  const { label } = countdownParts(target.toISOString());
  const canSave = countdownTitle.trim().length > 0;

  const done = () => {
    if (!canSave) return;
    setCountdownDraft(uri, newStoryCountdown(countdownTitle, target, countdownColor));
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor');
  };

  return (
    <StickerCreateShell
      title="Create Countdown"
      uri={uri}
      canSave={canSave}
      onDone={done}
      preview={
        <CountdownSticker
          title={countdownTitle || 'Launch Day'}
          targetDate={target.toISOString()}
          color={countdownColor}
          preview
          compact
          style={styles.previewSticker}
        />
      }
    >
      <Text style={[styles.label, { color: colors.text }]}>Name</Text>
      <TextInput
        value={countdownTitle}
        onChangeText={setCountdownTitle}
        placeholder="Countdown name"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
        maxLength={40}
        accessibilityLabel="Countdown name"
      />

      <Text style={[styles.label, { color: colors.text }]}>Date and time</Text>
      <View style={styles.stepperRow}>
        <TouchableOpacity
          onPress={() => shift(-1, 0)}
          style={[styles.stepButton, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel="One day earlier"
        >
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.stepperValue, { color: colors.text }]} numberOfLines={1}>
          {label}
        </Text>
        <TouchableOpacity
          onPress={() => shift(1, 0)}
          style={[styles.stepButton, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel="One day later"
        >
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.stepperRow}>
        <TouchableOpacity
          onPress={() => shift(0, -30)}
          style={[styles.stepButton, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel="Half an hour earlier"
        >
          <Ionicons name="remove" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.stepperValue, { color: colors.text }]}>Time</Text>
        <TouchableOpacity
          onPress={() => shift(0, 30)}
          style={[styles.stepButton, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel="Half an hour later"
        >
          <Ionicons name="add" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>

      <Text style={[styles.label, { color: colors.text }]}>Colour</Text>
      <View style={styles.dotRow}>
        {COUNTDOWN_COLORS.map((color) => {
          const active = color === countdownColor;
          return (
            <TouchableOpacity
              key={`countdown-color-${color}`}
              onPress={() => setCountdownColor(color)}
              style={[
                styles.dot,
                {
                  borderColor: active ? colors.accent : colors.border,
                  backgroundColor: color === 'gradient' ? COUNTDOWN_GRADIENT.from : color,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Countdown colour ${color}`}
            >
              {color === 'gradient' ? (
                <View style={styles.dotGradient}>
                  {[0, 1, 2, 3].map((slice) => (
                    <View key={`dot-${slice}`} style={{ flex: 1, backgroundColor: countdownDotColor(slice, color) }} />
                  ))}
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.note, { color: colors.textMuted }]}>
        Viewers can set a reminder, and the worker notifies them when the countdown ends
      </Text>
      <Text style={[styles.hint, bold, { color: colors.textMuted }]}>You can add only 1 Countdown per Story</Text>
    </StickerCreateShell>
  );
}

const styles = StyleSheet.create({
  previewSticker: { width: '100%', minWidth: 0, maxWidth: 260 },
  label: { fontSize: 15, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: { flex: 1, fontSize: 17, textAlign: 'center' },
  dotRow: { flexDirection: 'row', gap: 12 },
  dot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotGradient: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  note: { fontSize: 14 },
  hint: { fontSize: 13, fontWeight: '600' },
});
