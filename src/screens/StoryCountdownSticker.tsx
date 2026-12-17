/**
 * Esogram STORY — COUNTDOWN STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X       Countdown (teal)   ⓘ ⋮   │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + TEAL #14B8A6 countdown sticker:
 *   │  │         - EMPTY -        │    │    white clock circle, white title,
 *   │  │ ┌──────────────────────┐ │    │    #99F6E4 "12 Days Left"
 *   │  │ │ (🕒) New Year        │ │    │
 *   │  │ │      12 Days Left    │ │    │
 *   │  │ └──────────────────────┘ │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ Event name [ Add event name ]│ │  white input, #E5E7EB border
 *   │ │ Date [ Jan 1, 2026 ⌄ ] Time [ 12:00 AM ⌄ ] │
 *   │ │ 🔔 Set Reminder        (ON)  │ │  TEAL toggle ON, gray OFF
 *   │ │ [          Done            ] │ │  TEAL #14B8A6, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. The preview updates live: Days Left, Hours Left (< 1 day), or
 * Ended. Date picker blocks past dates. Done saves
 * countdownSticker = { eventName, eventDate: 'YYYY-MM-DD', eventTime: 'HH:mm',
 * remind: true, x: 0.5, y: 0.4, style: 'teal' }
 * to the shared sticker draft and returns to the Story Editor. X cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#6B7280';
const TEAL = '#14B8A6';
const LIGHT_TEAL = '#99F6E4';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const INPUT_BORDER = '#E5E7EB';
const TOGGLE_OFF = '#D1D5DB';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTES = [0, 15, 30, 45];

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

function formatDateLong(date: Date): string {
  return `${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function formatTime12(hour24: number, minute: number): string {
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12}:${pad2(minute)} ${suffix}`;
}

function to24(hour12: number, period: 'AM' | 'PM'): number {
  if (period === 'AM') return hour12 === 12 ? 0 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
}

function countdownLabel(target: Date): string {
  const diff = target.getTime() - Date.now();
  if (diff <= 0) return 'Ended';
  const days = Math.ceil(diff / 86_400_000);
  if (days >= 1) return `${days} ${days === 1 ? 'Day' : 'Days'} Left`;
  const hours = Math.max(1, Math.ceil(diff / 3_600_000));
  return `${hours} ${hours === 1 ? 'Hour' : 'Hours'} Left`;
}

function uid() {
  return `cd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryCountdownSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const today = useMemo(() => startOfDay(new Date()), []);
  const [eventName, setEventName] = useState('');
  const [date, setDate] = useState<Date>(() => addDays(today, 12));
  const [hour24, setHour24] = useState(0);
  const [minute, setMinute] = useState(0);
  const [remind, setRemind] = useState(true);

  const [dateOpen, setDateOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => new Date(date.getFullYear(), date.getMonth(), 1));
  const [draftDate, setDraftDate] = useState<Date>(date);
  const [draftHour12, setDraftHour12] = useState(12);
  const [draftMinute, setDraftMinute] = useState(0);
  const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>('AM');

  const calendar = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; date?: Date; disabled: boolean }[] = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push({ day: null, disabled: false });
    for (let day = 1; day <= daysInMonth; day += 1) {
      const cellDate = new Date(year, month, day);
      cells.push({ day, date: cellDate, disabled: cellDate.getTime() < today.getTime() });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, disabled: false });
    return cells;
  }, [today, viewMonth]);

  const currentMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const canGoPrev = viewMonth.getTime() > currentMonthStart.getTime();

  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour24, minute);
  const previewName = eventName.trim() || 'New Year';
  const previewLeft = countdownLabel(target);

  const openDatePicker = () => {
    setDraftDate(date);
    setViewMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setDateOpen(true);
  };

  const confirmDate = () => {
    if (draftDate.getTime() < today.getTime()) return;
    setDate(draftDate);
    setDateOpen(false);
  };

  const openTimePicker = () => {
    const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    setDraftHour12(h12);
    setDraftMinute(minute);
    setDraftPeriod(hour24 >= 12 ? 'PM' : 'AM');
    setTimeOpen(true);
  };

  const confirmTime = () => {
    setHour24(to24(draftHour12, draftPeriod));
    setMinute(draftMinute);
    setTimeOpen(false);
  };

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    const name = eventName.trim() || 'New Year';
    addStoryStickerDraft({
      id: uid(),
      type: 'countdown',
      emoji: '⏳',
      label: name,
      x: 0.5,
      y: 0.4,
      scale: 1,
      style: 'teal',
      eventName: name,
      eventDate: toDateValue(date),
      eventTime: `${pad2(hour24)}:${pad2(minute)}`,
      remind,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: X, Countdown, info + dots */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding countdown">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.topTitle}>Countdown</Text>
          <View style={styles.titleUnderline} />
        </View>
        <View style={styles.topRight}>
          <Ionicons name="information-circle-outline" size={26} color={BLACK} />
          <Ionicons name="ellipsis-horizontal" size={24} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + teal countdown sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={60} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}

          {/* Teal countdown sticker on top, center */}
          <View style={styles.stickerWrap} pointerEvents="none">
            <View style={styles.stickerCard}>
              <View style={styles.clockCircle}>
                <Ionicons name="time-outline" size={26} color={WHITE} />
              </View>
              <View style={styles.stickerTextCol}>
                <Text style={styles.stickerTitle} numberOfLines={1}>
                  {previewName}
                </Text>
                <Text style={styles.stickerLeft} numberOfLines={1}>
                  {previewLeft}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: inputs + toggle + Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.fieldLabel}>Event name</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="pricetag-outline" size={20} color={TEAL} />
            <TextInput
              value={eventName}
              onChangeText={setEventName}
              placeholder="Add event name"
              placeholderTextColor={MUTED}
              style={styles.input}
              maxLength={40}
              accessibilityLabel="Event name"
            />
            {eventName ? (
              <Pressable onPress={() => setEventName('')} accessibilityRole="button" accessibilityLabel="Clear event name">
                <Ionicons name="close-circle" size={20} color="#C4C9D0" />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.dateTimeRow}>
            <View style={styles.dateCol}>
              <Text style={styles.fieldLabel}>Date</Text>
              <Pressable
                style={styles.pickerInput}
                onPress={openDatePicker}
                accessibilityRole="button"
                accessibilityLabel={`Date, ${formatDateLong(date)}`}>
                <Ionicons name="calendar-outline" size={20} color={TEAL} />
                <Text style={styles.pickerText} numberOfLines={1}>
                  {formatDateLong(date)}
                </Text>
                <Ionicons name="chevron-down" size={18} color={MUTED} />
              </Pressable>
            </View>
            <View style={styles.timeCol}>
              <Text style={styles.fieldLabel}>Time</Text>
              <Pressable
                style={styles.pickerInput}
                onPress={openTimePicker}
                accessibilityRole="button"
                accessibilityLabel={`Time, ${formatTime12(hour24, minute)}`}>
                <Ionicons name="time-outline" size={20} color={TEAL} />
                <Text style={styles.pickerText} numberOfLines={1}>
                  {formatTime12(hour24, minute)}
                </Text>
                <Ionicons name="chevron-down" size={18} color={MUTED} />
              </Pressable>
            </View>
          </View>

          <View style={styles.remindRow}>
            <Ionicons name="notifications-outline" size={24} color={TEAL} />
            <View style={styles.remindTextCol}>
              <Text style={styles.remindTitle}>Set Reminder</Text>
              <Text style={styles.remindSub}>Remind me before it ends</Text>
            </View>
            <Switch
              value={remind}
              onValueChange={setRemind}
              trackColor={{ false: TOGGLE_OFF, true: TEAL }}
              thumbColor={WHITE}
              ios_backgroundColor={TOGGLE_OFF}
              accessibilityLabel="Set Reminder"
            />
          </View>
        </ScrollView>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add countdown sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>

      {/* Date picker modal (past dates disabled) */}
      <Modal visible={dateOpen} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setDateOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDateOpen(false)} accessibilityLabel="Close date picker" />
          <View style={styles.modalPanel}>
            <View style={styles.modalHead}>
              <Pressable onPress={() => setDateOpen(false)} style={styles.modalClose} accessibilityRole="button" accessibilityLabel="Close date picker">
                <Ionicons name="close" size={24} color={BLACK} />
              </Pressable>
              <Text style={styles.modalTitle}>Select date</Text>
              <View style={styles.modalClose} />
            </View>
            <View style={styles.monthRow}>
              <Pressable
                onPress={() => setViewMonth((cur) => new Date(cur.getFullYear(), cur.getMonth() - 1, 1))}
                style={styles.monthBtn}
                disabled={!canGoPrev}
                accessibilityRole="button"
                accessibilityLabel="Previous month">
                <Ionicons name="chevron-back" size={22} color={canGoPrev ? BLACK : '#C8C8C8'} />
              </Pressable>
              <Text style={styles.monthLabel}>
                {MONTHS[viewMonth.getMonth()]} {viewMonth.getFullYear()}
              </Text>
              <Pressable
                onPress={() => setViewMonth((cur) => new Date(cur.getFullYear(), cur.getMonth() + 1, 1))}
                style={styles.monthBtn}
                accessibilityRole="button"
                accessibilityLabel="Next month">
                <Ionicons name="chevron-forward" size={22} color={BLACK} />
              </Pressable>
            </View>
            <View style={styles.weekRow}>
              {WEEKDAYS.map((day, index) => (
                <Text key={`${day}-${index}`} style={styles.weekLabel}>
                  {day}
                </Text>
              ))}
            </View>
            <View style={styles.calendarGrid}>
              {calendar.map((cell, index) => {
                if (!cell.day || !cell.date) return <View key={`blank-${index}`} style={styles.dayCell} />;
                const selected =
                  cell.date.getFullYear() === draftDate.getFullYear() &&
                  cell.date.getMonth() === draftDate.getMonth() &&
                  cell.date.getDate() === draftDate.getDate();
                return (
                  <Pressable
                    key={`day-${index}`}
                    style={[styles.dayCell, selected ? styles.dayCellSelected : null]}
                    disabled={cell.disabled}
                    onPress={() => setDraftDate(cell.date as Date)}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: cell.disabled }}
                    accessibilityLabel={`${cell.day} ${MONTHS[viewMonth.getMonth()]} ${viewMonth.getFullYear()}`}>
                    <Text
                      style={[
                        styles.dayText,
                        cell.disabled ? styles.dayTextDisabled : null,
                        selected ? styles.dayTextSelected : null,
                      ]}>
                      {cell.day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable style={styles.confirmButton} onPress={confirmDate} accessibilityRole="button" accessibilityLabel="Confirm date">
              <Text style={styles.confirmButtonText}>Select</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Time picker modal */}
      <Modal visible={timeOpen} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setTimeOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setTimeOpen(false)} accessibilityLabel="Close time picker" />
          <View style={styles.modalPanel}>
            <View style={styles.modalHead}>
              <Pressable onPress={() => setTimeOpen(false)} style={styles.modalClose} accessibilityRole="button" accessibilityLabel="Close time picker">
                <Ionicons name="close" size={24} color={BLACK} />
              </Pressable>
              <Text style={styles.modalTitle}>Select time</Text>
              <View style={styles.modalClose} />
            </View>
            <Text style={styles.timeHeading}>Hour</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeChips}>
              {HOURS.map((hour) => {
                const active = hour === draftHour12;
                return (
                  <Pressable
                    key={`hour-${hour}`}
                    style={[styles.timeChip, active ? styles.timeChipActive : null]}
                    onPress={() => setDraftHour12(hour)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${hour} hours`}>
                    <Text style={[styles.timeChipText, active ? styles.timeChipTextActive : null]}>{hour}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={styles.timeHeading}>Minute</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeChips}>
              {MINUTES.map((value) => {
                const active = value === draftMinute;
                return (
                  <Pressable
                    key={`minute-${value}`}
                    style={[styles.timeChip, active ? styles.timeChipActive : null]}
                    onPress={() => setDraftMinute(value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${pad2(value)} minutes`}>
                    <Text style={[styles.timeChipText, active ? styles.timeChipTextActive : null]}>{pad2(value)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={styles.timeHeading}>AM / PM</Text>
            <View style={styles.timeChips}>
              {(['AM', 'PM'] as const).map((period) => {
                const active = period === draftPeriod;
                return (
                  <Pressable
                    key={period}
                    style={[styles.timeChip, active ? styles.timeChipActive : null]}
                    onPress={() => setDraftPeriod(period)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={period}>
                    <Text style={[styles.timeChipText, active ? styles.timeChipTextActive : null]}>{period}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable style={styles.confirmButton} onPress={confirmTime} accessibilityRole="button" accessibilityLabel="Confirm time">
              <Text style={styles.confirmButtonText}>Select</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  titleWrap: { alignItems: 'center' },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  titleUnderline: { width: 28, height: 3, borderRadius: 2, backgroundColor: TEAL, marginTop: 3 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 4 },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
  photoBox: {
    height: 290,
    borderRadius: 20,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    marginTop: -90,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  stickerWrap: {
    position: 'absolute',
    bottom: 24,
    width: '82%',
    alignItems: 'center',
  },
  stickerCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: TEAL,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  clockCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerTextCol: { flex: 1 },
  stickerTitle: { color: WHITE, fontSize: 22, fontFamily: fonts2026.sansBold },
  stickerLeft: { color: LIGHT_TEAL, fontSize: 15, marginTop: 2, fontFamily: fonts2026.sans },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 8,
  },
  fieldLabel: { color: BLACK, fontSize: 14, marginTop: 6, marginBottom: 6, fontFamily: fonts2026.sansMedium },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  dateTimeRow: { flexDirection: 'row', gap: 10 },
  dateCol: { flex: 1.15 },
  timeCol: { flex: 1 },
  pickerInput: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 10,
  },
  pickerText: { flex: 1, color: BLACK, fontSize: 15, fontFamily: fonts2026.sansMedium },
  remindRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    paddingVertical: 4,
  },
  remindTextCol: { flex: 1 },
  remindTitle: { color: BLACK, fontSize: 16, fontFamily: fonts2026.sansMedium },
  remindSub: { color: MUTED, fontSize: 13, marginTop: 2, fontFamily: fonts2026.sans },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: TEAL,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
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
  modalTitle: { flex: 1, textAlign: 'center', color: BLACK, fontSize: 18, fontFamily: fonts2026.sansBold },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 8 },
  monthBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { color: BLACK, fontSize: 17, fontFamily: fonts2026.sansBold },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekLabel: { flex: 1, textAlign: 'center', color: MUTED, fontSize: 13, fontFamily: fonts2026.sansMedium },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.2857%', height: 42, alignItems: 'center', justifyContent: 'center' },
  dayCellSelected: { backgroundColor: TEAL, borderRadius: 21 },
  dayText: { color: BLACK, fontSize: 16, fontFamily: fonts2026.sans },
  dayTextDisabled: { color: '#C8C8C8' },
  dayTextSelected: { color: WHITE, fontFamily: fonts2026.sansBold },
  timeHeading: { color: MUTED, fontSize: 13, marginTop: 10, marginBottom: 6, fontFamily: fonts2026.sans },
  timeChips: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  timeChip: {
    minWidth: 48,
    height: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipActive: { backgroundColor: TEAL },
  timeChipText: { color: BLACK, fontSize: 15, fontFamily: fonts2026.sansMedium },
  timeChipTextActive: { color: WHITE },
  confirmButton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: TEAL,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  confirmButtonText: { color: WHITE, fontSize: 17, fontFamily: fonts2026.sansSemiBold },
});
