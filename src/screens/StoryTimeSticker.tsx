/**
 * Esogram STORY — TIME STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X       Time Sticker        (?)  │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + NAVY #0F172A time sticker:
 *   │  │         - EMPTY -        │    │    white clock circle, white time,
 *   │  │  ( 🕒 8:00 PM           ) │    │    #E5E7EB "Wednesday Dec 16"
 *   │  │  (    Wednesday Dec 16  ) │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ Style [Digital Navy][Analog White][Minimal Black] │
 *   │ │ Time  [ 🕒 8:00 PM   x ]     │ │  white inputs, #E5E7EB border,
 *   │ │ Date  [ 📅 Wednesday Dec 16 ]│ │  BLUE #2196F3 icons
 *   │ │ [          Done            ] │ │  NAVY #0F172A, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. Defaults come from the phone clock. Tap a style pill, the time
 * input, or the date input to update the preview live. Done saves
 * timeSticker = { time: '20:00', display: '8:00 PM', date: 'Wednesday Dec 16',
 * style: 'digital_navy', x: 0.5, y: 0.4 } to the shared sticker draft and
 * returns to the Story Editor. X cancels. Viewers see the static picked time.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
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
const NAVY = '#0F172A';
const LIGHT_GRAY = '#E5E7EB';
const BLUE = '#2196F3';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const INPUT_BORDER = '#E5E7EB';

type TimeStyle = 'digital_navy' | 'analog_white' | 'minimal_black';

const STYLES: { key: TimeStyle; label: string }[] = [
  { key: 'digital_navy', label: 'Digital Navy' },
  { key: 'analog_white', label: 'Analog White' },
  { key: 'minimal_black', label: 'Minimal Black' },
];

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTES = [0, 15, 30, 45];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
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

function formatDateLong(date: Date): string {
  return `${WEEKDAYS_LONG[date.getDay()]} ${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}`;
}

function uid() {
  return `time-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Small analog clock: black ring and two hands. */
function AnalogClock({ size, color, borderWidth = 2 }: { size: number; color: string; borderWidth?: number }) {
  const hand = size / 2 - 6;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <View
        style={{
          position: 'absolute',
          width: 2,
          height: hand * 0.55,
          backgroundColor: color,
          borderRadius: 1,
          top: size / 2 - hand * 0.55,
          transformOrigin: 'bottom',
          transform: [{ rotate: '0deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: 2,
          height: hand * 0.78,
          backgroundColor: color,
          borderRadius: 1,
          top: size / 2 - hand * 0.78,
          transformOrigin: 'bottom',
          transform: [{ rotate: '90deg' }],
        }}
      />
    </View>
  );
}

export default function StoryTimeSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const now = useMemo(() => new Date(), []);
  const [hour24, setHour24] = useState(now.getHours());
  const [minute, setMinute] = useState(now.getMinutes());
  const [date, setDate] = useState<Date>(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const [style, setStyle] = useState<TimeStyle>('digital_navy');

  const [timeOpen, setTimeOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => new Date(date.getFullYear(), date.getMonth(), 1));
  const [draftDate, setDraftDate] = useState<Date>(date);
  const [draftHour12, setDraftHour12] = useState(now.getHours() % 12 === 0 ? 12 : now.getHours() % 12);
  const [draftMinute, setDraftMinute] = useState(now.getMinutes());
  const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>(now.getHours() >= 12 ? 'PM' : 'AM');

  const display = formatTime12(hour24, minute);
  const dateLabel = formatDateLong(date);
  const dateValue = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const shortDate = `${WEEKDAYS_LONG[date.getDay()].slice(0, 3)} ${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}`;

  const calendar = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; date?: Date }[] = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push({ day: null });
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push({ day, date: new Date(year, month, day) });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null });
    return cells;
  }, [viewMonth]);

  const openTimePicker = () => {
    setDraftHour12(hour24 % 12 === 0 ? 12 : hour24 % 12);
    setDraftMinute(minute);
    setDraftPeriod(hour24 >= 12 ? 'PM' : 'AM');
    setTimeOpen(true);
  };

  const confirmTime = () => {
    setHour24(to24(draftHour12, draftPeriod));
    setMinute(draftMinute);
    setTimeOpen(false);
  };

  const openDatePicker = () => {
    setDraftDate(date);
    setViewMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setDateOpen(true);
  };

  const confirmDate = () => {
    setDate(draftDate);
    setDateOpen(false);
  };

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    addStoryStickerDraft({
      id: uid(),
      type: 'time',
      emoji: '🕒',
      label: display,
      x: 0.5,
      y: 0.4,
      scale: 1,
      style,
      time: `${pad2(hour24)}:${pad2(minute)}`,
      display,
      date: dateLabel,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  const previewIsNavy = style === 'digital_navy';
  const previewTextColor = previewIsNavy ? WHITE : BLACK;
  const previewSubColor = previewIsNavy ? LIGHT_GRAY : MUTED;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: X, Time Sticker, help */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.closeCircle}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding time sticker">
          <Ionicons name="close" size={24} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Time Sticker</Text>
        <View style={styles.topBtn}>
          <Ionicons name="help-circle-outline" size={26} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + navy time sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={60} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
            </View>
          )}

          <View style={styles.stickerWrap} pointerEvents="none">
            <View
              style={[
                styles.stickerCard,
                previewIsNavy ? styles.stickerNavy : null,
                style === 'analog_white' ? styles.stickerWhite : null,
                style === 'minimal_black' ? styles.stickerMinimal : null,
              ]}>
              {style === 'analog_white' ? (
                <AnalogClock size={44} color={BLACK} borderWidth={2.5} />
              ) : (
                <Ionicons name="time-outline" size={42} color={previewTextColor} />
              )}
              <View style={styles.stickerTextCol}>
                <Text style={[styles.stickerTime, { color: previewTextColor }]} numberOfLines={1}>
                  {display}
                </Text>
                <Text style={[styles.stickerDate, { color: previewSubColor }]} numberOfLines={1}>
                  {dateLabel}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: style pills, time input, date input, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />

        <Text style={styles.fieldLabel}>Style</Text>
        <View style={styles.styleRow}>
          {STYLES.map((option) => {
            const active = style === option.key;
            return (
              <View key={option.key} style={styles.styleCol}>
                <Pressable
                  style={[
                    styles.stylePill,
                    option.key === 'digital_navy' ? styles.pillNavy : null,
                    option.key === 'analog_white' ? styles.pillWhite : null,
                    option.key === 'minimal_black' ? styles.pillMinimal : null,
                    active ? styles.pillActive : null,
                  ]}
                  onPress={() => setStyle(option.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={option.label}>
                  {option.key === 'analog_white' ? (
                    <AnalogClock size={30} color={BLACK} borderWidth={2} />
                  ) : (
                    <Ionicons
                      name="time-outline"
                      size={28}
                      color={option.key === 'digital_navy' ? WHITE : BLACK}
                    />
                  )}
                  <View style={styles.pillTextCol}>
                    <Text
                      style={[
                        styles.pillTime,
                        { color: option.key === 'digital_navy' ? WHITE : BLACK },
                      ]}
                      numberOfLines={1}>
                      {display}
                    </Text>
                    <Text
                      style={[
                        styles.pillDate,
                        { color: option.key === 'digital_navy' ? LIGHT_GRAY : MUTED },
                      ]}
                      numberOfLines={1}>
                      {shortDate}
                    </Text>
                  </View>
                  {active ? (
                    <View style={styles.checkBadge}>
                      <Ionicons name="checkmark" size={12} color={WHITE} />
                    </View>
                  ) : null}
                </Pressable>
                <Text style={[styles.styleLabel, active ? styles.styleLabelActive : null]} numberOfLines={1}>
                  {option.label}
                </Text>
                {active ? <View style={styles.styleUnderline} /> : null}
              </View>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>Time</Text>
        <Pressable
          style={styles.inputWrap}
          onPress={openTimePicker}
          accessibilityRole="button"
          accessibilityLabel={`Time, ${display}`}>
          <Ionicons name="time-outline" size={20} color={BLUE} />
          <Text style={styles.inputText} numberOfLines={1}>
            {display}
          </Text>
          <Ionicons name="caret-down" size={16} color={MUTED} />
          <Ionicons name="close-circle" size={20} color={BLUE} style={styles.clearIcon} />
        </Pressable>

        <Text style={styles.fieldLabel}>Date</Text>
        <Pressable
          style={styles.inputWrap}
          onPress={openDatePicker}
          accessibilityRole="button"
          accessibilityLabel={`Date, ${dateLabel}`}>
          <Ionicons name="calendar-outline" size={20} color={BLUE} />
          <Text style={styles.inputText} numberOfLines={1}>
            {dateLabel}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={MUTED} />
        </Pressable>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add time sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>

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

      {/* Date picker modal */}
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
                accessibilityRole="button"
                accessibilityLabel="Previous month">
                <Ionicons name="chevron-back" size={22} color={BLACK} />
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
                    onPress={() => setDraftDate(cell.date as Date)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${cell.day} ${MONTHS[viewMonth.getMonth()]} ${viewMonth.getFullYear()}`}>
                    <Text style={[styles.dayText, selected ? styles.dayTextSelected : null]}>{cell.day}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  closeCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: LIGHT_GRAY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
  photoBox: {
    height: 300,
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
    marginTop: -96,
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
    bottom: 26,
    width: '88%',
    alignItems: 'center',
  },
  stickerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    maxWidth: '100%',
  },
  stickerNavy: { backgroundColor: NAVY },
  stickerWhite: { backgroundColor: WHITE },
  stickerMinimal: { backgroundColor: WHITE, borderWidth: 1, borderColor: '#D1D5DB' },
  stickerTextCol: { flexShrink: 1 },
  stickerTime: { fontSize: 27, fontFamily: fonts2026.sansBold },
  stickerDate: { fontSize: 14, marginTop: 2, fontFamily: fonts2026.sans },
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
  fieldLabel: { color: BLACK, fontSize: 14, marginTop: 8, marginBottom: 6, fontFamily: fonts2026.sansMedium },
  styleRow: { flexDirection: 'row', gap: 8 },
  styleCol: { flex: 1, alignItems: 'center' },
  stylePill: {
    width: '100%',
    height: 58,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    backgroundColor: WHITE,
    overflow: 'hidden',
  },
  pillNavy: { backgroundColor: NAVY },
  pillWhite: { backgroundColor: WHITE, borderWidth: 1, borderColor: INPUT_BORDER },
  pillMinimal: { backgroundColor: WHITE, borderWidth: 1, borderColor: '#9CA3AF' },
  pillActive: { borderWidth: 2, borderColor: BLUE },
  pillTextCol: { flex: 1 },
  pillTime: { fontSize: 11, fontFamily: fonts2026.sansBold },
  pillDate: { fontSize: 9, fontFamily: fonts2026.sans },
  checkBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  styleLabel: { color: MUTED, fontSize: 12, marginTop: 5, fontFamily: fonts2026.sans },
  styleLabelActive: { color: BLACK, fontFamily: fonts2026.sansBold },
  styleUnderline: { width: 26, height: 2, borderRadius: 1, backgroundColor: NAVY, marginTop: 2 },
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
  inputText: { flex: 1, color: BLACK, fontSize: 16, fontFamily: fonts2026.sans },
  clearIcon: { marginLeft: 2 },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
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
  timeChipActive: { backgroundColor: BLUE },
  timeChipText: { color: BLACK, fontSize: 15, fontFamily: fonts2026.sansMedium },
  timeChipTextActive: { color: WHITE },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 8 },
  monthBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { color: BLACK, fontSize: 17, fontFamily: fonts2026.sansBold },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekLabel: { flex: 1, textAlign: 'center', color: MUTED, fontSize: 13, fontFamily: fonts2026.sansMedium },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.2857%', height: 42, alignItems: 'center', justifyContent: 'center' },
  dayCellSelected: { backgroundColor: BLUE, borderRadius: 21 },
  dayText: { color: BLACK, fontSize: 16, fontFamily: fonts2026.sans },
  dayTextSelected: { color: WHITE, fontFamily: fonts2026.sansBold },
  confirmButton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  confirmButtonText: { color: WHITE, fontSize: 17, fontFamily: fonts2026.sansSemiBold },
});
