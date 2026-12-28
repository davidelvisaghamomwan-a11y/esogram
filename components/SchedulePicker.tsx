import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  SCHEDULE_MAX_DAYS,
  SCHEDULE_TIME_SLOTS,
  addDays,
  defaultScheduledAt,
  formatTime12,
  pad2,
  startOfDay,
} from '@/lib/scheduleFormat';
import { useTheme } from '@/lib/theme';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Month calendar plus time slots. The value is an ISO date-time string, or
 * null for "post now". Past days and days after 75 days are disabled.
 */
export function SchedulePicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (iso: string) => void;
}) {
  const theme = useTheme();
  const initial = useMemo(() => {
    const parsed = value ? new Date(value) : null;
    return parsed && Number.isFinite(parsed.getTime()) ? parsed : new Date(defaultScheduledAt());
  }, [value]);
  const [cursor, setCursor] = useState(() => new Date(initial.getFullYear(), initial.getMonth(), 1));
  const today = useMemo(() => startOfDay(new Date()), []);
  const maxDate = useMemo(() => addDays(today, SCHEDULE_MAX_DAYS), [today]);
  const selectedDay = startOfDay(initial);
  const selectedMinutes = initial.getHours() * 60 + initial.getMinutes();

  const days = useMemo(() => {
    const firstWeekday = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: firstWeekday }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) => new Date(cursor.getFullYear(), cursor.getMonth(), index + 1)),
    ];
  }, [cursor]);

  const emit = (day: Date, minutes: number) => {
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60, 0, 0);
    onChange(next.toISOString());
  };

  const shiftMonth = (delta: number) => {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  };

  const monthLabel = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const canGoBack = cursor.getTime() > new Date(today.getFullYear(), today.getMonth(), 1).getTime();
  const canGoForward = cursor.getTime() < new Date(maxDate.getFullYear(), maxDate.getMonth(), 1).getTime();

  return (
    <View style={styles.root}>
      <View style={styles.monthRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          disabled={!canGoBack}
          onPress={() => shiftMonth(-1)}
          style={[styles.monthButton, !canGoBack && styles.disabled]}>
          <Ionicons name="chevron-back" size={20} color={theme.text} />
        </Pressable>
        <Text style={[styles.monthLabel, { color: theme.text }]}>{monthLabel}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          disabled={!canGoForward}
          onPress={() => shiftMonth(1)}
          style={[styles.monthButton, !canGoForward && styles.disabled]}>
          <Ionicons name="chevron-forward" size={20} color={theme.text} />
        </Pressable>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((day) => (
          <Text key={day} style={[styles.weekday, { color: theme.textMuted }]}>
            {day}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {days.map((day, index) => {
          if (!day) return <View key={`empty-${index}`} style={styles.dayCell} />;
          const disabled = day.getTime() < today.getTime() || day.getTime() > maxDate.getTime();
          const selected = day.getTime() === selectedDay.getTime();
          return (
            <Pressable
              key={day.toISOString()}
              accessibilityRole="button"
              accessibilityLabel={day.toDateString()}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => emit(day, selectedMinutes)}
              style={[styles.dayCell, selected && { backgroundColor: theme.accent, borderRadius: 18 }]}>
              <Text
                style={[
                  styles.dayText,
                  { color: disabled ? theme.textMuted : theme.text },
                  disabled && styles.disabled,
                  selected && { color: theme.onAccent, fontWeight: '800' },
                ]}>
                {day.getDate()}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.sectionLabel, { color: theme.text }]}>Time</Text>
      <ScrollView
        style={styles.timeScroll}
        contentContainerStyle={styles.timeGrid}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled>
        {SCHEDULE_TIME_SLOTS.map((minutes) => {
          const selected = minutes === selectedMinutes;
          return (
            <Pressable
              key={minutes}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => emit(selectedDay, minutes)}
              style={[
                styles.timeChip,
                { backgroundColor: selected ? theme.accent : theme.surface, borderColor: theme.border },
              ]}>
              <Text style={[styles.timeText, { color: selected ? theme.onAccent : theme.text }]}>
                {formatTime12(minutes)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={[styles.hint, { color: theme.textMuted }]}>
        Selected: {selectedDay.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} at{' '}
        {formatTime12(selectedMinutes)}
      </Text>
    </View>
  );
}

export function isoToDateParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: '', time: '' };
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return { date: '', time: '' };
  return {
    date: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
    time: `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
  };
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { fontSize: 16, fontWeight: '800' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: `${100 / 7}%`, height: 40, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15 },
  disabled: { opacity: 0.35 },
  sectionLabel: { fontSize: 15, fontWeight: '800', marginTop: 4 },
  timeScroll: { maxHeight: 168 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 4 },
  timeChip: {
    width: '31%',
    minHeight: 38,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  timeText: { fontSize: 13, fontWeight: '600' },
  hint: { fontSize: 12, marginTop: 2 },
});
