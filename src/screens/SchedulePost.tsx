/**
 * Esogram POST — SCHEDULE THIS POST Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <   Schedule this post     Done  │  white top bar
 *   ├──────────────────────────────────┤
 *   │          ( calendar )            │
 *   │      Choose when to post         │
 *   │  [calendar] Select date       >  │  opens date picker
 *   │  [clock]    Select time       >  │  opens time picker
 *   │  ┌────┐ Your post will be        │  live preview, gray square only
 *   │  │gray│ published on Dec 20,     │
 *   │  └────┘ 2026 at 6:00 PM.         │
 *   │  [         Schedule (blue)     ] │
 *   └──────────────────────────────────┘
 *
 * No photos: the preview is a gray square placeholder + icon.
 *
 * Date: today up to 75 days in the future, past days disabled. Time: hour +
 * minute chips; if the date is today only future times are allowed. Done /
 * Schedule saves scheduledAt = { date: 'YYYY-MM-DD', time: 'HH:mm',
 * status: 'scheduled' } to the PostFlow draft and returns to Advanced settings.
 * Back without Schedule cancels and leaves the old value.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { peekPostDraft, setPostDraft, type ScheduledAt } from '../navigation/PostFlow';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const SURFACE = '#F7F7F7';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MAX_DAYS_AHEAD = 75;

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

function formatTime12(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${pad2(minute)} ${suffix}`;
}

export default function SchedulePost() {
  const insets = useSafeAreaInsets();
  const saved = peekPostDraft().advanced?.scheduledAt ?? null;

  const today = useMemo(() => startOfDay(new Date()), []);
  const maxDate = useMemo(() => addDays(today, MAX_DAYS_AHEAD), [today]);

  // Existing saved schedule, if it is still in range and in the future.
  const savedDate = saved ? parseDateValue(saved.date) : null;
  const savedTimeParts = saved ? saved.time.split(':').map(Number) : null;
  const savedValid =
    savedDate &&
    savedTimeParts &&
    savedTimeParts.length === 2 &&
    savedDate.getTime() >= today.getTime() &&
    savedDate.getTime() <= maxDate.getTime() &&
    new Date(
      savedDate.getFullYear(),
      savedDate.getMonth(),
      savedDate.getDate(),
      savedTimeParts[0],
      savedTimeParts[1],
    ).getTime() > Date.now();

  const focused = useIsFocused();
  const draftDateValue = peekPostDraft().scheduledDate;
  const draftDateParsed = draftDateValue ? parseDateValue(draftDateValue) : null;
  const initialDateValue = draftDateParsed ?? (savedValid ? savedDate : null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(() => initialDateValue);
  useEffect(() => {
    if (!focused) return;
    const value = peekPostDraft().scheduledDate;
    if (!value) return;
    const parsed = parseDateValue(value);
    if (parsed) setSelectedDate(parsed);
  }, [focused]);
  useEffect(() => {
    if (!focused) return;
    const value = peekPostDraft().scheduledTime;
    const parts = parseTimeValue(value);
    if (parts) {
      setSelectedHour(parts[0]);
      setSelectedMinute(parts[1]);
    }
  }, [focused]);
  const parseTimeValue = (value: string | null): [number, number] | null => {
    if (!value) return null;
    const parts = value.split(':').map(Number);
    if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) return null;
    if (parts[0] < 0 || parts[0] > 23 || parts[1] < 0 || parts[1] > 59) return null;
    return [parts[0], parts[1]];
  };
  const draftTimeParts = parseTimeValue(peekPostDraft().scheduledTime);
  const initialTimeParts =
    draftTimeParts ?? (savedValid && savedTimeParts ? [savedTimeParts[0], savedTimeParts[1]] : null);
  const [selectedHour, setSelectedHour] = useState<number | null>(() => (initialTimeParts ? initialTimeParts[0] : null));
  const [selectedMinute, setSelectedMinute] = useState<number | null>(() => (initialTimeParts ? initialTimeParts[1] : null));

  const openDatePicker = () => {
    router.push('/create/select-date' as never);
  };

  const openTimePicker = () => {
    router.push('/create/select-time' as never);
  };

  const finalDateTime =
    selectedDate && selectedHour !== null && selectedMinute !== null
      ? new Date(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate(),
          selectedHour,
          selectedMinute,
        )
      : null;

  const inRange =
    selectedDate !== null &&
    selectedDate.getTime() >= today.getTime() &&
    selectedDate.getTime() <= maxDate.getTime();
  const scheduleValid = finalDateTime !== null && inRange && finalDateTime.getTime() > Date.now();

  const onBack = useCallback(() => {
    // Cancel: no schedule saved.
    if (router.canGoBack()) router.back();
    else router.replace('/create/advanced-settings' as never);
  }, []);

  const onSave = useCallback(() => {
    if (!selectedDate || selectedHour === null || selectedMinute === null || !scheduleValid) return;
    const scheduledAt: ScheduledAt = {
      date: toDateValue(selectedDate),
      time: `${pad2(selectedHour)}:${pad2(selectedMinute)}`,
      status: 'scheduled',
    };
    const draftNow = peekPostDraft();
    const current = draftNow.advanced ?? {
      hideLikesThisPost: false,
      commentsOff: false,
      hideLikesAll: false,
      showAILabel: false,
      scheduledAt: null,
    };
    setPostDraft({ advanced: { ...current, scheduledAt } });
    if (router.canGoBack()) router.back();
    else router.replace('/create/advanced-settings' as never);
  }, [scheduleValid, selectedDate, selectedHour, selectedMinute]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Schedule this post, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving schedule">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Schedule this post</Text>
        </View>
        <Pressable
          style={[styles.doneBtn, scheduleValid ? null : styles.disabled]}
          onPress={onSave}
          disabled={!scheduleValid}
          accessibilityRole="button"
          accessibilityLabel="Done, save schedule">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 120 + insets.bottom }]}>
        {/* Calendar icon circle + heading */}
        <View style={styles.hero}>
          <View style={styles.calendarCircle}>
            <Ionicons name="calendar-outline" size={56} color={TEXT} />
          </View>
          <Text style={styles.heroText}>Choose when to post</Text>
        </View>

        {/* Select date / time rows */}
        <View style={styles.pickerCard}>
          <Pressable
            style={styles.pickerRow}
            onPress={openDatePicker}
            accessibilityRole="button"
            accessibilityLabel={`Select date, ${selectedDate ? formatDateLong(selectedDate) : 'not set'}`}>
            <Ionicons name="calendar-outline" size={24} color={TEXT} />
            <Text style={[styles.pickerText, selectedDate ? styles.pickerTextSet : null]} numberOfLines={1}>
              {selectedDate ? formatDateLong(selectedDate) : 'Select date'}
            </Text>
            <Ionicons name="chevron-forward" size={22} color={MUTED} />
          </Pressable>
          <Pressable
            style={[styles.pickerRow, styles.pickerRowLast]}
            onPress={openTimePicker}
            accessibilityRole="button"
            accessibilityLabel={`Select time, ${selectedHour !== null && selectedMinute !== null ? formatTime12(selectedHour, selectedMinute) : 'not set'}`}>
            <Ionicons name="time-outline" size={24} color={TEXT} />
            <Text
              style={[styles.pickerText, selectedHour !== null && selectedMinute !== null ? styles.pickerTextSet : null]}
              numberOfLines={1}>
              {selectedHour !== null && selectedMinute !== null ? formatTime12(selectedHour, selectedMinute) : 'Select time'}
            </Text>
            <Ionicons name="chevron-forward" size={22} color={MUTED} />
          </Pressable>
        </View>

        {/* Preview card: gray square only */}
        <View style={styles.previewCard}>
          <View style={styles.previewThumb}>
            <Ionicons name="image-outline" size={40} color={WHITE} />
          </View>
          <Text style={styles.previewText}>
            {selectedDate && selectedHour !== null && selectedMinute !== null ? (
              <>
                Your post will be published on{' '}
                <Text style={styles.previewBold}>{formatDateLong(selectedDate)}</Text> at{' '}
                <Text style={styles.previewBold}>{formatTime12(selectedHour, selectedMinute)}</Text>.
              </>
            ) : (
              'Select a date and time to see when your post will be published.'
            )}
          </Text>
        </View>

        {selectedDate && finalDateTime && finalDateTime.getTime() <= Date.now() ? (
          <Text style={styles.warning}>Pick a date and time in the future.</Text>
        ) : null}
      </ScrollView>

      {/* Bottom Schedule button */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.scheduleButton, scheduleValid ? null : styles.disabled]}
          onPress={onSave}
          disabled={!scheduleValid}
          accessibilityRole="button"
          accessibilityLabel="Schedule post">
          <Text style={styles.scheduleButtonText}>Schedule</Text>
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
  content: { paddingHorizontal: 16 },
  hero: { alignItems: 'center', paddingTop: 26, paddingBottom: 24, gap: 20 },
  calendarCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#F3F3F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { color: TEXT, fontSize: 25, fontFamily: fonts2026.sansBold, textAlign: 'center' },
  pickerCard: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 14,
    backgroundColor: WHITE,
    overflow: 'hidden',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  pickerRowLast: { borderBottomWidth: 0 },
  pickerText: { flex: 1, color: MUTED, fontSize: 18, fontFamily: fonts2026.sans },
  pickerTextSet: { color: TEXT, fontFamily: fonts2026.sansMedium },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 20,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: LINE,
  },
  previewThumb: {
    width: 92,
    height: 92,
    borderRadius: 8,
    backgroundColor: '#D8D8D8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewText: {
    flex: 1,
    color: TEXT,
    fontSize: 17,
    lineHeight: 23,
    fontFamily: fonts2026.sans,
  },
  previewBold: { fontFamily: fonts2026.sansBold },
  warning: {
    color: '#D93025',
    fontSize: 14,
    marginTop: 14,
    textAlign: 'center',
    fontFamily: fonts2026.sans,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: WHITE,
  },
  scheduleButton: {
    height: 54,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scheduleButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansSemiBold },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  modalPanel: {
    backgroundColor: WHITE,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
    maxHeight: '88%',
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', height: 56 },
  modalClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { flex: 1, textAlign: 'center', color: TEXT, fontSize: 18, fontFamily: fonts2026.sansBold },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 8,
  },
  monthBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { color: TEXT, fontSize: 17, fontFamily: fonts2026.sansBold },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekLabel: { flex: 1, textAlign: 'center', color: MUTED, fontSize: 13, fontFamily: fonts2026.sansMedium },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.2857%', height: 42, alignItems: 'center', justifyContent: 'center' },
  dayCellSelected: { backgroundColor: BLUE, borderRadius: 21 },
  dayText: { color: TEXT, fontSize: 16, fontFamily: fonts2026.sans },
  dayTextDisabled: { color: '#C8C8C8' },
  dayTextSelected: { color: WHITE, fontFamily: fonts2026.sansBold },
  rangeHint: { color: MUTED, fontSize: 13, textAlign: 'center', marginTop: 10, fontFamily: fonts2026.sans },
  timeHeading: { color: MUTED, fontSize: 13, marginTop: 10, marginBottom: 6, fontFamily: fonts2026.sans },
  timeChips: { gap: 8, paddingBottom: 4 },
  timeChip: {
    minWidth: 48,
    height: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipActive: { backgroundColor: BLUE },
  timeChipText: { color: TEXT, fontSize: 15, fontFamily: fonts2026.sansMedium },
  timeChipTextActive: { color: WHITE },
  confirmButton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  confirmButtonText: { color: WHITE, fontSize: 17, fontFamily: fonts2026.sansSemiBold },
});
