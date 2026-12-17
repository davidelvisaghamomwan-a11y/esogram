/**
 * Esogram POST — SELECT TIME Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <        Select time      Done   │  white top bar
 *   ├──────────────────────────────────┤
 *   │      5     00     AM             │
 *   │   ┌  6  :  15     PM  ┐          │  gray highlight bar, black bold
 *   │      7     30                    │  unselected light gray
 *   │      Selected: 6:15 PM           │  gray pill, live update
 *   │   [       Confirm Time        ]  │  blue button
 *   └──────────────────────────────────┘
 *
 * Time picker only — no photos.
 *
 * Three wheels side by side: Hour (1-12), Minute (00-55, step 5) and AM/PM.
 * Opens on the saved time, or on the current time rounded up to the next
 * 5 minutes (7:00 PM -> 7:15 PM). If the schedule date is today, a past time
 * shows "Pick a future time." and Confirm / Done stay disabled. Confirm Time /
 * Done saves scheduledTime = 'HH:mm' (e.g. '18:15') to the PostFlow draft and
 * returns to Schedule this post. Back cancels and keeps the old time.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { peekPostDraft, setPostDraft } from '../navigation/PostFlow';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';

const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTES = Array.from({ length: 12 }, (_, index) => index * 5);
const PERIODS = ['AM', 'PM'] as const;
const ITEM_HEIGHT = 58;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function parseTime(value: string | null | undefined): { hour12: number; minute: number; period: 'AM' | 'PM' } | null {
  if (!value) return null;
  const parts = value.split(':').map(Number);
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) return null;
  const [h24, minute] = parts;
  if (h24 < 0 || h24 > 23 || minute < 0 || minute > 59) return null;
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  // Snap the minute to the nearest available wheel value.
  let snapped = Math.round(minute / 5) * 5;
  if (snapped > 55) snapped = 55;
  return { hour12, minute: snapped, period };
}

function to24Hour(hour12: number, period: 'AM' | 'PM'): number {
  if (period === 'AM') return hour12 === 12 ? 0 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
}

function formatTime12(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  return `${hour12}:${pad2(minute)} ${period}`;
}

function roundedNow(): { hour12: number; minute: number; period: 'AM' | 'PM' } {
  const now = new Date();
  // Round up to the next 5-minute mark strictly after now (7:00 -> 7:15).
  let minutes = (Math.floor(now.getMinutes() / 5) + 1) * 5;
  let hours = now.getHours();
  if (minutes >= 60) {
    minutes = 0;
    hours = (hours + 1) % 24;
  }
  const period: 'AM' | 'PM' = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return { hour12, minute: minutes, period };
}

type WheelProps = {
  values: (string | number)[];
  selectedIndex: number;
  onChange: (index: number) => void;
  label: string;
  bold?: boolean;
};

function Wheel({ values, selectedIndex, onChange, label, bold }: WheelProps) {
  const ref = useRef<ScrollView>(null);
  const lastIndex = useRef(selectedIndex);

  useEffect(() => {
    // Keep the wheel aligned when the saved value changes (for example on open).
    if (lastIndex.current !== selectedIndex) {
      lastIndex.current = selectedIndex;
      ref.current?.scrollTo({ y: selectedIndex * ITEM_HEIGHT, animated: false });
    }
  }, [selectedIndex]);

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.y / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(values.length - 1, index));
    if (clamped !== selectedIndex) {
      lastIndex.current = clamped;
      onChange(clamped);
    }
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.y / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(values.length - 1, index));
    if (clamped !== selectedIndex) onChange(clamped);
  };

  return (
    <ScrollView
      ref={ref}
      style={styles.wheel}
      contentContainerStyle={styles.wheelContent}
      showsVerticalScrollIndicator={false}
      snapToInterval={ITEM_HEIGHT}
      decelerationRate="fast"
      onLayout={() => ref.current?.scrollTo({ y: selectedIndex * ITEM_HEIGHT, animated: false })}
      onScroll={handleScroll}
      onMomentumScrollEnd={handleScrollEnd}
      scrollEventThrottle={16}
      accessibilityLabel={label}>
      {values.map((value, index) => {
        const active = index === selectedIndex;
        return (
          <Pressable
            key={`${label}-${value}`}
            style={[styles.wheelItem, active ? styles.wheelItemActive : null]}
            onPress={() => {
              lastIndex.current = index;
              onChange(index);
              ref.current?.scrollTo({ y: index * ITEM_HEIGHT, animated: true });
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${value}`}>
            <Text
              style={[
                styles.wheelText,
                bold ? styles.wheelTextBold : null,
                active ? styles.wheelTextActive : null,
              ]}>
              {value}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default function SelectTime() {
  const insets = useSafeAreaInsets();
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const draft = peekPostDraft();
  const savedTimeValue = draft.scheduledTime ?? draft.advanced?.scheduledAt?.time ?? null;
  const savedDateValue = draft.scheduledDate ?? draft.advanced?.scheduledAt?.date ?? null;
  const isToday = savedDateValue ? savedDateValue === toDateValue(today) : false;

  const initial = parseTime(savedTimeValue) ?? roundedNow();
  const [hourIndex, setHourIndex] = useState(() => HOURS.indexOf(initial.hour12));
  const [minuteIndex, setMinuteIndex] = useState(() => MINUTES.indexOf(initial.minute));
  const [periodIndex, setPeriodIndex] = useState(() => (initial.period === 'PM' ? 1 : 0));

  const hour12 = HOURS[Math.max(0, hourIndex)] ?? 12;
  const minute = MINUTES[Math.max(0, minuteIndex)] ?? 0;
  const period = PERIODS[Math.max(0, periodIndex)] ?? 'AM';
  const hour24 = to24Hour(hour12, period);

  const chosen = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    hour24,
    minute,
  );
  const isFuture = !isToday || chosen.getTime() > Date.now();
  const canConfirm = isFuture;

  const display = formatTime12(hour12, minute, period);

  const onBack = useCallback(() => {
    // Cancel: keep the old time.
    if (router.canGoBack()) router.back();
    else router.replace('/create/schedule' as never);
  }, []);

  const onConfirm = useCallback(() => {
    if (!canConfirm) return;
    setPostDraft({ scheduledTime: `${pad2(hour24)}:${pad2(minute)}` });
    if (router.canGoBack()) router.back();
    else router.replace('/create/schedule' as never);
  }, [canConfirm, hour24, minute]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Select time, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving time">
          <Ionicons name="chevron-back" size={30} color={BLUE} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Select time</Text>
        </View>
        <Pressable
          style={[styles.doneBtn, canConfirm ? null : styles.disabled]}
          onPress={onConfirm}
          disabled={!canConfirm}
          accessibilityRole="button"
          accessibilityLabel="Done, confirm time">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      {/* Wheels with center highlight bar */}
      <View style={styles.pickerArea}>
        <View style={styles.highlightBar} pointerEvents="none" />
        <View style={styles.wheelsRow}>
          <Wheel
            values={HOURS}
            selectedIndex={hourIndex}
            onChange={setHourIndex}
            label="Hour"
            bold
          />
          <Text style={styles.colon}>:</Text>
          <Wheel
            values={MINUTES.map((value) => pad2(value))}
            selectedIndex={minuteIndex}
            onChange={setMinuteIndex}
            label="Minute"
            bold
          />
          <Wheel
            values={[...PERIODS]}
            selectedIndex={periodIndex}
            onChange={setPeriodIndex}
            label="AM or PM"
            bold
          />
        </View>
      </View>

      {/* Selected pill */}
      <View style={styles.pillWrap}>
        <View style={styles.selectedPill}>
          <Text style={styles.selectedText}>Selected: {display}</Text>
        </View>
        {!canConfirm ? <Text style={styles.errorText}>Pick a future time.</Text> : null}
      </View>

      {/* Bottom Confirm Time button */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.confirmButton, canConfirm ? null : styles.disabled]}
          onPress={onConfirm}
          disabled={!canConfirm}
          accessibilityRole="button"
          accessibilityLabel="Confirm Time">
          <Text style={styles.confirmButtonText}>Confirm Time</Text>
        </Pressable>
      </View>
    </View>
  );
}

function toDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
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
  pickerArea: {
    marginTop: 70,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  highlightBar: {
    position: 'absolute',
    left: '6%',
    right: '6%',
    top: ITEM_HEIGHT,
    height: ITEM_HEIGHT + 6,
    borderRadius: 14,
    backgroundColor: '#F0F0F0',
  },
  wheelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ITEM_HEIGHT * 3,
  },
  wheel: { flex: 1 },
  wheelContent: { paddingVertical: ITEM_HEIGHT },
  wheelItem: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelItemActive: {},
  wheelText: {
    color: '#BDBDBD',
    fontSize: 40,
    fontFamily: fonts2026.sans,
  },
  wheelTextBold: { fontFamily: fonts2026.sansBold },
  wheelTextActive: { color: TEXT, fontSize: 44 },
  colon: {
    color: TEXT,
    fontSize: 40,
    fontFamily: fonts2026.sansBold,
    marginHorizontal: 4,
    marginTop: -4,
  },
  pillWrap: {
    alignItems: 'center',
    marginTop: 36,
    gap: 12,
  },
  selectedPill: {
    backgroundColor: '#F2F2F2',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  selectedText: { color: TEXT, fontSize: 18, fontFamily: fonts2026.sansMedium },
  errorText: { color: '#D93025', fontSize: 14, fontFamily: fonts2026.sans },
  bottomBar: {
    marginTop: 'auto',
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  confirmButton: {
    height: 56,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
});
