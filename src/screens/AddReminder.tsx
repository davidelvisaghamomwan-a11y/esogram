/**
 * Esogram POST — ADD REMINDER Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Add reminder      Done   │  white top bar
 *   ├──────────────────────────────────┤
 *   │          ( bell )                │
 *   │ Remind followers about this post.│
 *   │ Event name            [________] │
 *   │ Date and time  [date] [time]  >  │  opens date + time picker
 *   │ ○ 1 day before                   │  only one selected
 *   │ ○ 1 hour before                  │
 *   │ ○ 30 minutes before              │
 *   │ [       Set Reminder (blue)    ] │
 *   └──────────────────────────────────┘
 *
 * No photos: text + icons only.
 *
 * Done / Set Reminder saves { eventName, eventDate, eventTime, remindBefore }
 * to the PostFlow draft and writes the "Event name · Date" line to createStore,
 * so the Caption page shows "Reminder - New Song Drop · 20 Dec 2026". Back
 * without Done cancels and saves nothing. Past dates cannot be picked.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setPostDraft, type RemindBefore, type ReminderData } from '../navigation/PostFlow';
import { useCreateStore } from '../../store/createStore';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const SURFACE = '#F2F2F2';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

const REMIND_OPTIONS: { key: RemindBefore; label: string }[] = [
  { key: '1day', label: '1 day before' },
  { key: '1hour', label: '1 hour before' },
  { key: '30min', label: '30 minutes before' },
];

const HOURS = Array.from({ length: 24 }, (_, index) => index);
const MINUTES = Array.from({ length: 12 }, (_, index) => index * 5);

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDateLabel(date: Date): string {
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

function formatDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatTime(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

function buildEventDate(date: Date, hour: number, minute: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0);
}

export default function AddReminder() {
  const insets = useSafeAreaInsets();
  const savedReminder = useCreateStore((state) => state.reminder);
  const setReminder = useCreateStore((state) => state.setReminder);

  const today = useMemo(() => startOfDay(new Date()), []);
  const [eventName, setEventName] = useState('');
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedHour, setSelectedHour] = useState(19);
  const [selectedMinute, setSelectedMinute] = useState(0);
  const [remindBefore, setRemindBefore] = useState<RemindBefore>('1day');
  const [pickerOpen, setPickerOpen] = useState(false);

  // Date/time picker draft state.
  const [viewMonth, setViewMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [draftDate, setDraftDate] = useState<Date>(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  const [draftHour, setDraftHour] = useState(19);
  const [draftMinute, setDraftMinute] = useState(0);

  const openPicker = () => {
    const baseDate = selectedDate ?? new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    setDraftDate(baseDate);
    setDraftHour(selectedHour);
    setDraftMinute(selectedMinute);
    setViewMonth(new Date(baseDate.getFullYear(), baseDate.getMonth(), 1));
    setPickerOpen(true);
  };

  const onBack = useCallback(() => {
    // Cancel: nothing is saved.
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, []);

  const save = useCallback(() => {
    const name = eventName.trim();
    if (!name) {
      Alert.alert('Event name', 'Type an event name first.');
      return;
    }
    if (!selectedDate) {
      Alert.alert('Date and time', 'Pick the date and time for this reminder.');
      return;
    }
    const eventAt = buildEventDate(selectedDate, selectedHour, selectedMinute);
    if (eventAt.getTime() <= Date.now()) {
      Alert.alert('Date and time', 'Pick a date and time in the future.');
      return;
    }
    const reminder: ReminderData = {
      eventName: name,
      eventDate: formatDateValue(selectedDate),
      eventTime: formatTime(selectedHour, selectedMinute),
      remindBefore,
    };
    setPostDraft({ reminder });
    setReminder(`${name} · ${formatDateLabel(selectedDate)}`);
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, [eventName, remindBefore, selectedDate, selectedHour, selectedMinute, setReminder]);

  /* Calendar cells for the month shown in the picker. */
  const calendar = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; date?: Date; past: boolean }[] = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push({ day: null, past: false });
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      cells.push({ day, date, past: date.getTime() < today.getTime() });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, past: false });
    return cells;
  }, [today, viewMonth]);

  const pickerDateTime = buildEventDate(draftDate, draftHour, draftMinute);
  const pickerInFuture = pickerDateTime.getTime() > Date.now();

  const confirmPicker = () => {
    if (!pickerInFuture) return;
    setSelectedDate(draftDate);
    setSelectedHour(draftHour);
    setSelectedMinute(draftMinute);
    setPickerOpen(false);
  };

  const dateTimeLabel = selectedDate
    ? `${formatDateLabel(selectedDate)} · ${formatTime(selectedHour, selectedMinute)}`
    : 'Select date and time';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Add reminder, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Add reminder</Text>
        </View>
        <Pressable
          style={styles.doneBtn}
          onPress={save}
          accessibilityRole="button"
          accessibilityLabel="Done, save reminder">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Bell circle + message */}
        <View style={styles.hero}>
          <View style={styles.bellCircle}>
            <Ionicons name="notifications-outline" size={38} color={TEXT} />
          </View>
          <Text style={styles.heroText}>{'Remind followers\nabout this post'}</Text>
        </View>

        {/* Inputs */}
        <View style={styles.inputs}>
          <View style={[styles.inputRow, styles.inputCard]}>
            <Text style={styles.inputLabel}>Event name</Text>
            <TextInput
              style={styles.input}
              value={eventName}
              onChangeText={setEventName}
              placeholder="New Song Drop"
              placeholderTextColor="#B0B0B0"
              maxLength={60}
              accessibilityLabel="Event name"
            />
          </View>
          <Pressable
            style={[styles.inputRow, styles.inputCard]}
            onPress={openPicker}
            accessibilityRole="button"
            accessibilityLabel={`Date and time, ${dateTimeLabel}`}>
            <Text style={styles.inputLabel}>Date and Time</Text>
            <Text
              style={[styles.dateValue, selectedDate ? styles.dateValueSet : null]}
              numberOfLines={1}>
              {dateTimeLabel}
            </Text>
            <Ionicons name="calendar-outline" size={24} color={TEXT} />
          </Pressable>
        </View>

        {/* Options: 3 radio rows */}
        <View style={styles.options}>
          {REMIND_OPTIONS.map((option) => {
            const active = remindBefore === option.key;
            return (
              <Pressable
                key={option.key}
                style={styles.optionRow}
                onPress={() => setRemindBefore(option.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={option.label}>
                <Text style={[styles.optionLabel, active ? styles.optionLabelActive : null]}>
                  {option.label}
                </Text>
                <View style={[styles.radioOuter, active ? styles.radioOuterActive : null]}>
                  {active ? <View style={styles.radioDot} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        {savedReminder ? (
          <Text style={styles.savedNote}>Current reminder: {savedReminder}</Text>
        ) : null}
      </ScrollView>

      {/* Bottom button */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.setButton}
          onPress={save}
          accessibilityRole="button"
          accessibilityLabel="Set Reminder">
          <Text style={styles.setButtonText}>Set Reminder</Text>
        </Pressable>
      </View>

      {/* Date + time picker */}
      <Modal
        visible={pickerOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.pickerRoot}>
          <Pressable
            style={styles.pickerBackdrop}
            onPress={() => setPickerOpen(false)}
            accessibilityLabel="Close date and time picker"
          />
          <View style={styles.pickerPanel}>
            <View style={styles.pickerHead}>
              <Pressable
                onPress={() => setPickerOpen(false)}
                style={styles.pickerClose}
                accessibilityRole="button"
                accessibilityLabel="Close picker">
                <Ionicons name="close" size={24} color={TEXT} />
              </Pressable>
              <Text style={styles.pickerTitle}>Date and time</Text>
              <View style={styles.pickerClose} />
            </View>

            {/* Month navigation */}
            <View style={styles.monthRow}>
              <Pressable
                onPress={() => setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                style={styles.monthBtn}
                disabled={
                  viewMonth.getFullYear() === today.getFullYear() &&
                  viewMonth.getMonth() === today.getMonth()
                }
                accessibilityRole="button"
                accessibilityLabel="Previous month">
                <Ionicons name="chevron-back" size={22} color={TEXT} />
              </Pressable>
              <Text style={styles.monthLabel}>
                {MONTHS[viewMonth.getMonth()]} {viewMonth.getFullYear()}
              </Text>
              <Pressable
                onPress={() => setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                style={styles.monthBtn}
                accessibilityRole="button"
                accessibilityLabel="Next month">
                <Ionicons name="chevron-forward" size={22} color={TEXT} />
              </Pressable>
            </View>

            {/* Weekday header */}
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
                  cell.date.getFullYear() === draftDate.getFullYear() &&
                  cell.date.getMonth() === draftDate.getMonth() &&
                  cell.date.getDate() === draftDate.getDate();
                const disabled = cell.past;
                return (
                  <Pressable
                    key={`day-${index}`}
                    style={[styles.dayCell, selected ? styles.dayCellSelected : null]}
                    disabled={disabled}
                    onPress={() => setDraftDate(cell.date as Date)}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled }}
                    accessibilityLabel={`${cell.day} ${MONTHS[viewMonth.getMonth()]} ${viewMonth.getFullYear()}`}>
                    <Text
                      style={[
                        styles.dayText,
                        disabled ? styles.dayTextDisabled : null,
                        selected ? styles.dayTextSelected : null,
                      ]}>
                      {cell.day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Time: hour and minute chips */}
            <Text style={styles.timeHeading}>Time</Text>
            <View style={styles.timeRow}>
              <View style={styles.timeCol}>
                <Text style={styles.timeColLabel}>Hour</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeChips}>
                  {HOURS.map((hour) => {
                    const active = hour === draftHour;
                    return (
                      <Pressable
                        key={`hour-${hour}`}
                        style={[styles.timeChip, active ? styles.timeChipActive : null]}
                        onPress={() => setDraftHour(hour)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${pad2(hour)} hours`}>
                        <Text style={[styles.timeChipText, active ? styles.timeChipTextActive : null]}>
                          {pad2(hour)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
              <View style={styles.timeCol}>
                <Text style={styles.timeColLabel}>Minute</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeChips}>
                  {MINUTES.map((minute) => {
                    const active = minute === draftMinute;
                    return (
                      <Pressable
                        key={`minute-${minute}`}
                        style={[styles.timeChip, active ? styles.timeChipActive : null]}
                        onPress={() => setDraftMinute(minute)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${pad2(minute)} minutes`}>
                        <Text style={[styles.timeChipText, active ? styles.timeChipTextActive : null]}>
                          {pad2(minute)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>

            {!pickerInFuture ? (
              <Text style={styles.pastWarning}>Pick a date and time in the future.</Text>
            ) : null}

            <Pressable
              style={[styles.pickerConfirm, pickerInFuture ? null : styles.disabled]}
              onPress={confirmPicker}
              disabled={!pickerInFuture}
              accessibilityRole="button"
              accessibilityLabel="Confirm date and time">
              <Text style={styles.pickerConfirmText}>Select</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  backBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: TEXT,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  doneBtn: {
    minWidth: 64,
    height: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  doneText: {
    color: BLUE,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingHorizontal: 16,
  },
  hero: {
    alignItems: 'center',
    paddingTop: 26,
    paddingBottom: 22,
    gap: 18,
  },
  bellCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#EAEAEA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: {
    color: TEXT,
    fontSize: 22,
    lineHeight: 28,
    fontFamily: fonts2026.sansMedium,
    textAlign: 'center',
  },
  inputs: {
    gap: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
  },
  inputCard: {
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#F7F7F7',
    borderWidth: 1,
    borderColor: '#EAEAEA',
  },
  inputLabel: {
    color: TEXT,
    fontSize: 17,
    fontFamily: fonts2026.sans,
  },
  input: {
    flex: 1,
    color: TEXT,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    textAlign: 'right',
    paddingVertical: 8,
  },
  dateValue: {
    flex: 1,
    color: '#B0B0B0',
    fontSize: 15,
    textAlign: 'right',
    fontFamily: fonts2026.sans,
  },
  dateValueSet: {
    color: BLUE,
  },
  options: {
    marginTop: 20,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  radioOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#B0B0B0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterActive: {
    borderColor: BLUE,
  },
  radioDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: BLUE,
  },
  optionLabel: {
    color: TEXT,
    fontSize: 17,
    fontFamily: fonts2026.sans,
  },
  optionLabelActive: {
    fontFamily: fonts2026.sansSemiBold,
  },
  savedNote: {
    color: MUTED,
    fontSize: 13,
    marginTop: 18,
    fontFamily: fonts2026.sans,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
    backgroundColor: WHITE,
  },
  setButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setButtonText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
  pickerRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  pickerBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  pickerPanel: {
    backgroundColor: WHITE,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 26,
  },
  pickerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  pickerClose: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerTitle: {
    color: TEXT,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  monthBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    color: TEXT,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekLabel: {
    width: '14.2857%',
    textAlign: 'center',
    color: MUTED,
    fontSize: 12,
    paddingVertical: 6,
    fontFamily: fonts2026.sansMedium,
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  dayCellSelected: {
    backgroundColor: BLUE,
  },
  dayText: {
    color: TEXT,
    fontSize: 15,
    fontFamily: fonts2026.sansMedium,
  },
  dayTextDisabled: {
    color: '#C8C8C8',
  },
  dayTextSelected: {
    color: WHITE,
    fontFamily: fonts2026.sansBold,
  },
  timeHeading: {
    color: TEXT,
    fontSize: 15,
    fontFamily: fonts2026.sansSemiBold,
    marginTop: 12,
    marginBottom: 6,
  },
  timeRow: {
    gap: 8,
  },
  timeCol: {
    gap: 4,
  },
  timeColLabel: {
    color: MUTED,
    fontSize: 12,
    fontFamily: fonts2026.sansMedium,
  },
  timeChips: {
    gap: 6,
    paddingVertical: 2,
  },
  timeChip: {
    width: 40,
    height: 36,
    borderRadius: 10,
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipActive: {
    backgroundColor: BLUE,
  },
  timeChipText: {
    color: TEXT,
    fontSize: 14,
    fontFamily: fonts2026.sansMedium,
  },
  timeChipTextActive: {
    color: WHITE,
    fontFamily: fonts2026.sansBold,
  },
  pastWarning: {
    color: '#E53935',
    fontSize: 13,
    marginTop: 8,
    fontFamily: fonts2026.sans,
  },
  pickerConfirm: {
    height: 50,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  pickerConfirmText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  disabled: {
    opacity: 0.4,
  },
});
