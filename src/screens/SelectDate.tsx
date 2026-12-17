/**
 * Esogram POST — SELECT DATE Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <        Select date       Done  │  white top bar
 *   ├──────────────────────────────────┤
 *   │  (<)     December 2026     (>)   │
 *   │  S   M   T   W   T   F   S       │  weekdays gray
 *   │  1   2   3   4   5               │  past = light gray, disabled
 *   │  ...                 20 (blue)   │  selected = blue circle, white text
 *   │  Selected: Dec 20, 2026          │  gray pill
 *   │  [        Confirm Date        ]  │  blue button
 *   └──────────────────────────────────┘
 *
 * Calendar only — no photos.
 *
 * Opens on the current month; past days are disabled and months before the
 * current month cannot be opened. You can pick today up to 75 days ahead.
 * Confirm Date / Done saves scheduledDate = 'YYYY-MM-DD' to the PostFlow draft
 * and returns to Schedule this post, which shows the date. Back cancels and
 * keeps the old date.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { peekPostDraft, setPostDraft } from '../navigation/PostFlow';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const DISABLED = '#BDBDBD';
const MAX_DAYS_AHEAD = 75;

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function toDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDateValue(value: string): Date | null {
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatDateLong(date: Date): string {
  return `${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export default function SelectDate() {
  const insets = useSafeAreaInsets();
  const today = useMemo(() => startOfDay(new Date()), []);
  const maxDate = useMemo(() => addDays(today, MAX_DAYS_AHEAD), [today]);

  const savedValue = peekPostDraft().scheduledDate;
  const saved = savedValue ? parseDateValue(savedValue) : null;
  const savedValid =
    saved !== null && saved.getTime() >= today.getTime() && saved.getTime() <= maxDate.getTime();

  const [selectedDate, setSelectedDate] = useState<Date | null>(savedValid ? saved : null);
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const base = savedValid && saved ? saved : today;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const calendar = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; date?: Date; disabled: boolean }[] = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push({ day: null, disabled: false });
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      cells.push({
        day,
        date,
        disabled: date.getTime() < today.getTime() || date.getTime() > maxDate.getTime(),
      });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, disabled: false });
    return cells;
  }, [maxDate, today, viewMonth]);

  const currentMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const maxMonthStart = new Date(maxDate.getFullYear(), maxDate.getMonth(), 1);
  const canGoPrev = viewMonth.getTime() > currentMonthStart.getTime();
  const canGoNext = viewMonth.getTime() < maxMonthStart.getTime();

  const onBack = useCallback(() => {
    // Cancel: keep the old date.
    if (router.canGoBack()) router.back();
    else router.replace('/create/schedule' as never);
  }, []);

  const onConfirm = useCallback(() => {
    if (!selectedDate) return;
    setPostDraft({ scheduledDate: toDateValue(selectedDate) });
    if (router.canGoBack()) router.back();
    else router.replace('/create/schedule' as never);
  }, [selectedDate]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Select date, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving date">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Select date</Text>
        </View>
        <Pressable
          style={[styles.doneBtn, selectedDate ? null : styles.disabled]}
          onPress={onConfirm}
          disabled={!selectedDate}
          accessibilityRole="button"
          accessibilityLabel="Done, confirm date">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      {/* Month header with round arrows */}
      <View style={styles.monthRow}>
        <Pressable
          style={[styles.monthBtn, canGoPrev ? null : styles.monthBtnDisabled]}
          onPress={() => setViewMonth((cur) => new Date(cur.getFullYear(), cur.getMonth() - 1, 1))}
          disabled={!canGoPrev}
          accessibilityRole="button"
          accessibilityLabel="Previous month">
          <Ionicons name="chevron-back" size={24} color={canGoPrev ? TEXT : '#C8C8C8'} />
        </Pressable>
        <Text style={styles.monthLabel}>
          {MONTHS[viewMonth.getMonth()]} {viewMonth.getFullYear()}
        </Text>
        <Pressable
          style={[styles.monthBtn, canGoNext ? null : styles.monthBtnDisabled]}
          onPress={() => setViewMonth((cur) => new Date(cur.getFullYear(), cur.getMonth() + 1, 1))}
          disabled={!canGoNext}
          accessibilityRole="button"
          accessibilityLabel="Next month">
          <Ionicons name="chevron-forward" size={24} color={canGoNext ? TEXT : '#C8C8C8'} />
        </Pressable>
      </View>

      {/* Weekdays */}
      <View style={styles.weekRow}>
        {WEEKDAYS.map((day, index) => (
          <Text key={`${day}-${index}`} style={styles.weekLabel}>
            {day}
          </Text>
        ))}
      </View>

      {/* Calendar grid */}
      <View style={styles.calendarGrid}>
        {calendar.map((cell, index) => {
          if (!cell.day || !cell.date) {
            return <View key={`blank-${index}`} style={styles.dayCell} />;
          }
          const selected =
            selectedDate !== null &&
            cell.date.getFullYear() === selectedDate.getFullYear() &&
            cell.date.getMonth() === selectedDate.getMonth() &&
            cell.date.getDate() === selectedDate.getDate();
          return (
            <Pressable
              key={`day-${index}`}
              style={styles.dayCell}
              disabled={cell.disabled}
              onPress={() => setSelectedDate(cell.date as Date)}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: cell.disabled }}
              accessibilityLabel={`${cell.day} ${MONTHS[viewMonth.getMonth()]} ${viewMonth.getFullYear()}`}>
              <View style={[styles.dayCircle, selected ? styles.dayCircleSelected : null]}>
                <Text
                  style={[
                    styles.dayText,
                    cell.disabled ? styles.dayTextDisabled : null,
                    selected ? styles.dayTextSelected : null,
                  ]}>
                  {cell.day}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* Bottom: selected pill + Confirm Date */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.selectedPill}>
          <Text style={styles.selectedText}>
            Selected: {selectedDate ? formatDateLong(selectedDate) : 'None'}
          </Text>
        </View>
        <Pressable
          style={[styles.confirmButton, selectedDate ? null : styles.disabled]}
          onPress={onConfirm}
          disabled={!selectedDate}
          accessibilityRole="button"
          accessibilityLabel="Confirm Date">
          <Text style={styles.confirmButtonText}>Confirm Date</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  backBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  titleWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { color: TEXT, fontSize: 18, fontFamily: fonts2026.sansBold },
  doneBtn: { minWidth: 64, height: 48, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 8 },
  doneText: { color: BLUE, fontSize: 18, fontFamily: fonts2026.sansBold },
  disabled: { opacity: 0.4 },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 22,
    marginBottom: 16,
  },
  monthBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LINE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBtnDisabled: { opacity: 0.5 },
  monthLabel: { color: TEXT, fontSize: 23, fontFamily: fonts2026.sansBold },
  weekRow: { flexDirection: 'row', paddingHorizontal: 8, marginBottom: 10 },
  weekLabel: {
    flex: 1,
    textAlign: 'center',
    color: MUTED,
    fontSize: 14,
    fontFamily: fonts2026.sansMedium,
  },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 },
  dayCell: { width: '14.2857%', height: 54, alignItems: 'center', justifyContent: 'center' },
  dayCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleSelected: { backgroundColor: BLUE },
  dayText: { color: TEXT, fontSize: 20, fontFamily: fonts2026.sans },
  dayTextDisabled: { color: DISABLED },
  dayTextSelected: { color: WHITE, fontFamily: fonts2026.sansBold },
  bottom: {
    marginTop: 'auto',
    paddingHorizontal: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
    gap: 14,
  },
  selectedPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F1F1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  selectedText: { color: TEXT, fontSize: 17, fontFamily: fonts2026.sansMedium },
  confirmButton: {
    height: 56,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
});
