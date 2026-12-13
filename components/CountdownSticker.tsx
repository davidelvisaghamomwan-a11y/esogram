/**
 * The Story countdown sticker.
 *
 * A pink-to-orange card with the title and the time left. The numbers refresh
 * every minute while the story is open, so a viewer sees a live timer.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GradientFill, gradientSlice } from '@/components/GradientFill';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { countdownParts } from '@/lib/stickerDrafts';

type Props = {
  title: string;
  targetDate: string;
  /** `gradient`, or one of the solid dots: white, black, blue. */
  color?: string;
  preview?: boolean;
  reminded?: boolean;
  onSetReminder?: () => void;
  /** A smaller card, for the 9:16 preview on the create screen. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export const COUNTDOWN_GRADIENT = { from: '#EC4899', to: '#FB923C' };

/** The four dots on the create screen: gradient, white, black, blue. */
export const COUNTDOWN_COLORS = ['gradient', '#FFFFFF', '#000000', '#3B82F6'] as const;

export function CountdownSticker({
  title,
  targetDate,
  color = 'gradient',
  preview = false,
  reminded = false,
  onSetReminder,
  compact = false,
  style,
}: Props) {
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // `now` only keeps the interval alive; countdownParts reads the clock.
  void now;
  const { days, hours, label } = countdownParts(targetDate);
  const solid = color !== 'gradient';
  const fill = solid ? color : COUNTDOWN_GRADIENT.from;
  const ink = color === '#FFFFFF' ? '#111111' : '#FFFFFF';
  const soft = color === '#FFFFFF' ? 'rgba(17,17,17,0.55)' : 'rgba(255,255,255,0.85)';

  return (
    <View style={[styles.card, compact ? styles.cardCompact : null, { backgroundColor: fill }, style]}>
      {!solid ? <GradientFill from={COUNTDOWN_GRADIENT.from} to={COUNTDOWN_GRADIENT.to} steps={16} /> : null}
      {solid ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fill, borderRadius: 20 }]} />
      ) : null}

      <View style={styles.badge}>
        <Ionicons name="calendar-outline" size={12} color={soft} />
        <Text style={[styles.badgeText, { color: soft }, bold]}>COUNTDOWN</Text>
      </View>

      <Text style={[styles.title, compact ? styles.titleCompact : null, { color: ink }, bold]} numberOfLines={2}>
        {title || 'Launch Day'}
      </Text>

      <View style={styles.timeRow}>
        <View style={styles.timeCell}>
          <Text style={[styles.number, compact ? styles.numberCompact : null, { color: ink }, bold]}>{days}</Text>
          <Text style={[styles.unit, { color: ink }, bold]}>DAYS</Text>
        </View>
        <View style={styles.timeCell}>
          <Text style={[styles.number, compact ? styles.numberCompact : null, { color: ink }, bold]}>{hours}</Text>
          <Text style={[styles.unit, { color: ink }, bold]}>HOURS</Text>
        </View>
      </View>

      <Text style={[styles.date, { color: soft }]}>{label}</Text>

      {onSetReminder && !preview ? (
        <Pressable
          onPress={onSetReminder}
          style={[styles.reminder, reminded ? styles.reminderOn : null]}
          accessibilityRole="button"
          accessibilityLabel={reminded ? 'Reminder on' : 'Set reminder'}
        >
          <Ionicons name={reminded ? 'checkmark-circle' : 'notifications-outline'} size={16} color="#111111" />
          <Text style={[styles.reminderText, bold]}>{reminded ? 'Reminder On' : 'Set Reminder'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One colour for the four dots on the create screen. */
export function countdownDotColor(index: number, color: string): string {
  return color === 'gradient' ? gradientSlice(COUNTDOWN_GRADIENT.from, COUNTDOWN_GRADIENT.to, index, 4) : color;
}

const styles = StyleSheet.create({
  card: {
    minWidth: 250,
    maxWidth: 300,
    borderRadius: 20,
    padding: 16,
    gap: 6,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6 },
  title: { fontSize: 22, fontWeight: '700' },
  timeRow: { flexDirection: 'row', gap: 18, alignItems: 'flex-end' },
  timeCell: { alignItems: 'flex-start' },
  number: { fontSize: 48, fontWeight: '700', lineHeight: 54 },
  unit: { fontSize: 16, fontWeight: '700', marginTop: -4 },
  date: { fontSize: 15 },
  cardCompact: { minWidth: 0, padding: 10, gap: 2, borderRadius: 14 },
  titleCompact: { fontSize: 16 },
  numberCompact: { fontSize: 32, lineHeight: 36 },
  reminder: {
    marginTop: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  reminderOn: { backgroundColor: 'rgba(255,255,255,0.9)' },
  reminderText: { color: '#111111', fontSize: 18, fontWeight: '700' },
});
