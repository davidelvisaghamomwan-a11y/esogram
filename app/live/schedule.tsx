/**
 * Schedule a live — /live/schedule
 *
 * Deep link: esogram://live/schedule
 *
 * A date, a time, a title and a topic. POST /live/schedule creates the reminder
 * and notifies the followers. The reminder is kept in the live store, so the
 * Profile can show "Upcoming Live" after a restart.
 *
 * Why a hand-made calendar: the app has no date-picker library, so the month
 * grid below is plain TypeScript. It shows the next three months, refuses a
 * past day, and pairs with hour and minute steppers for the time.
 */
import { useProfileStore } from '@/store/profileStore';
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  LIVE,
  LIVE_AUDIENCES,
  LIVE_TOPICS,
  formatScheduleTime,
  type LiveAudience,
  type LiveTopic,
} from '@/lib/mockLive';
import { useLiveStore } from '@/store/liveStore';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function monthLabel(date: Date): string {
  return date.toLocaleDateString([], { month: 'long', year: 'numeric' });
}

/** Days in the month, with blank cells before the first weekday. */
function monthCells(view: Date): (number | null)[] {
  const year = view.getFullYear();
  const month = view.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = Array.from({ length: first }, () => null);
  for (let day = 1; day <= days; day += 1) cells.push(day);
  return cells;
}

export default function ScheduleLiveScreen() {
  const ownerId = useProfileStore((state) => state.users[state.me]?.id);
  const scheduled = useLiveStore((state) => state.scheduled);
  const scheduleLive = useLiveStore((state) => state.scheduleLive);
  const cancelScheduled = useLiveStore((state) => state.cancelScheduled);
  const { notice, show } = useNotice();

  const today = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }, []);
  const [monthOffset, setMonthOffset] = useState(0);
  const [selected, setSelected] = useState<Date>(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    date.setHours(0, 0, 0, 0);
    return date;
  });
  const [hour, setHour] = useState(20);
  const [minute, setMinute] = useState(0);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState<LiveTopic | null>(null);
  const [audience, setAudience] = useState<LiveAudience>('followers');

  const view = useMemo(() => {
    const date = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
    return date;
  }, [monthOffset, today]);

  const cells = useMemo(() => monthCells(view), [view]);

  const startsAt = useMemo(() => {
    const date = new Date(selected);
    date.setHours(hour, minute, 0, 0);
    return date;
  }, [hour, minute, selected]);

  const inPast = startsAt.getTime() <= Date.now();

  const submit = () => {
    if (inPast) {
      show('Choose a time in the future.');
      return;
    }
    if (!scheduleLive({ title, topic, startsAt: startsAt.toISOString(), audience })) {
      show('Sign in to schedule a Live.');
      return;
    }
    show('Live reminder saved on this device.');
    setTitle('');
  };

  const stepHour = (delta: number) => setHour((value) => (value + delta + 24) % 24);
  const stepMinute = (delta: number) => setMinute((value) => (value + delta + 60) % 60);

  const upcoming = scheduled
    .filter((item) => ownerId && item.ownerId === ownerId && new Date(item.startsAt).getTime() > Date.now())
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => goBack('/live/go')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={LIVE.text} />
          </Pressable>
          <Text style={styles.title}>Schedule a live</Text>
          <View style={styles.iconButton} />
        </View>

        <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={styles.section}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Live title..."
              placeholderTextColor="rgba(255,255,255,0.5)"
              maxLength={80}
              accessibilityLabel="Live title"
              style={styles.input}
            />

            <Text style={styles.section}>Date</Text>
            <View style={styles.calendar}>
              <View style={styles.monthRow}>
                <Pressable
                  onPress={() => setMonthOffset((value) => Math.max(0, value - 1))}
                  disabled={monthOffset === 0}
                  style={[styles.monthButton, { opacity: monthOffset === 0 ? 0.3 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Previous month">
                  <Ionicons name="chevron-back" size={18} color={LIVE.text} />
                </Pressable>
                <Text style={styles.monthLabel}>{monthLabel(view)}</Text>
                <Pressable
                  onPress={() => setMonthOffset((value) => Math.min(2, value + 1))}
                  disabled={monthOffset === 2}
                  style={[styles.monthButton, { opacity: monthOffset === 2 ? 0.3 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Next month">
                  <Ionicons name="chevron-forward" size={18} color={LIVE.text} />
                </Pressable>
              </View>

              <View style={styles.weekRow}>
                {WEEKDAYS.map((day, index) => (
                  <Text key={`${day}-${index}`} style={styles.weekday}>
                    {day}
                  </Text>
                ))}
              </View>

              <View style={styles.grid}>
                {cells.map((day, index) => {
                  if (day === null) return <View key={`blank-${index}`} style={styles.day} />;
                  const cellDate = new Date(view.getFullYear(), view.getMonth(), day);
                  const isPast = cellDate.getTime() < today.getTime();
                  const isSelected =
                    cellDate.getFullYear() === selected.getFullYear() &&
                    cellDate.getMonth() === selected.getMonth() &&
                    cellDate.getDate() === selected.getDate();
                  return (
                    <Pressable
                      key={`day-${day}`}
                      disabled={isPast}
                      onPress={() => setSelected(cellDate)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected, disabled: isPast }}
                      accessibilityLabel={`${day} ${monthLabel(view)}`}
                      style={[
                        styles.day,
                        isSelected ? styles.daySelected : null,
                      ]}>
                      <Text
                        style={[
                          styles.dayText,
                          isPast ? styles.dayPast : null,
                          isSelected ? styles.dayTextSelected : null,
                        ]}>
                        {day}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Text style={styles.section}>Time</Text>
            <View style={styles.timeRow}>
              <TimeStepper
                label="Hour"
                value={String(hour).padStart(2, '0')}
                onUp={() => stepHour(1)}
                onDown={() => stepHour(-1)}
              />
              <Text style={styles.colon}>:</Text>
              <TimeStepper
                label="Minute"
                value={String(minute).padStart(2, '0')}
                onUp={() => stepMinute(15)}
                onDown={() => stepMinute(-15)}
              />
              <View style={styles.timePreview}>
                <Text style={styles.previewLabel}>Starts</Text>
                <Text style={styles.previewValue}>{formatScheduleTime(startsAt.toISOString())}</Text>
              </View>
            </View>

            <Text style={styles.section}>Topic</Text>
            <View style={styles.chips}>
              {LIVE_TOPICS.map((item) => {
                const active = topic === item.value;
                return (
                  <Pressable
                    key={item.value}
                    onPress={() => setTopic(active ? null : item.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Topic ${item.value}`}
                    style={[styles.chip, active ? styles.chipActive : null]}>
                    <Ionicons name={item.icon} size={14} color={active ? '#000000' : LIVE.text} />
                    <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{item.value}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.section}>Who can watch</Text>
            {LIVE_AUDIENCES.map((option) => {
              const active = audience === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => setAudience(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={option.label}
                  style={styles.audienceRow}>
                  <Ionicons name={option.icon} size={20} color={LIVE.text} />
                  <View style={styles.audienceBody}>
                    <Text style={styles.audienceTitle}>{option.label}</Text>
                    <Text style={styles.audienceSubtitle}>{option.body}</Text>
                  </View>
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={active ? LIVE.blue : LIVE.border}
                  />
                </Pressable>
              );
            })}

            <Pressable
              onPress={submit}
              disabled={inPast}
              accessibilityRole="button"
              accessibilityLabel="Schedule live"
              style={({ pressed }) => [
                styles.scheduleButton,
                { opacity: inPast ? 0.45 : pressed ? 0.85 : 1 },
              ]}>
              <Text style={styles.scheduleText}>Schedule Live</Text>
            </Pressable>
            <Text style={styles.note}>
              Your followers get a reminder now, and a notification when the live starts.
            </Text>

            {upcoming.length > 0 ? (
              <>
                <Text style={styles.section}>Upcoming</Text>
                {upcoming.map((item) => (
                  <View key={item.id} style={styles.upcomingRow}>
                    <View style={styles.upcomingBody}>
                      <Text style={styles.upcomingTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.upcomingMeta}>
                        {formatScheduleTime(item.startsAt)}
                        {item.topic ? ` · ${item.topic}` : ''} ·{' '}
                        {item.audience === 'everyone' ? 'Everyone' : 'Followers'}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        cancelScheduled(item.id);
                        show('Reminder cancelled');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Cancel ${item.title}`}
                      style={styles.cancelButton}>
                      <Text style={styles.cancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => go(`/live/go?title=${encodeURIComponent(item.title)}${item.topic ? `&topic=${encodeURIComponent(item.topic)}` : ''}`)}
                      accessibilityRole="button"
                      accessibilityLabel={`Start ${item.title} now`}
                      style={styles.startNowButton}>
                      <Text style={styles.startNowText}>Start now</Text>
                    </Pressable>
                  </View>
                ))}
              </>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <Notice message={notice} />
    </View>
  );
}

function TimeStepper({
  label,
  value,
  onUp,
  onDown,
}: {
  label: string;
  value: string;
  onUp: () => void;
  onDown: () => void;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable
        onPress={onUp}
        style={styles.stepperButton}
        accessibilityRole="button"
        accessibilityLabel={`Increase ${label.toLowerCase()}`}>
        <Ionicons name="chevron-up" size={18} color={LIVE.text} />
      </Pressable>
      <Text style={styles.stepperValue}>{value}</Text>
      <Pressable
        onPress={onDown}
        style={styles.stepperButton}
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${label.toLowerCase()}`}>
        <Ionicons name="chevron-down" size={18} color={LIVE.text} />
      </Pressable>
      <Text style={styles.stepperLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LIVE.background },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LIVE.border,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: LIVE.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  section: { color: LIVE.text, fontSize: 13, fontWeight: '700', marginTop: 12 },
  input: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    paddingHorizontal: 12,
    color: LIVE.text,
    fontSize: 16,
  },
  calendar: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    padding: 12,
    gap: 8,
  },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { color: LIVE.text, fontSize: 15, fontWeight: '700' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: LIVE.muted, fontSize: 11, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  day: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  daySelected: { backgroundColor: LIVE.blue },
  dayText: { color: LIVE.text, fontSize: 14 },
  dayPast: { color: 'rgba(255,255,255,0.3)' },
  dayTextSelected: { fontWeight: '800' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  colon: { color: LIVE.text, fontSize: 22, fontWeight: '700' },
  stepper: { alignItems: 'center', gap: 2 },
  stepperButton: {
    width: 44,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  stepperValue: { color: LIVE.text, fontSize: 22, fontWeight: '800', paddingVertical: 2 },
  stepperLabel: { color: LIVE.muted, fontSize: 10 },
  timePreview: { flex: 1, alignItems: 'flex-end', gap: 2 },
  previewLabel: { color: LIVE.muted, fontSize: 11 },
  previewValue: { color: LIVE.text, fontSize: 13, fontWeight: '600', textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
  },
  chipActive: { backgroundColor: LIVE.text, borderColor: LIVE.text },
  chipText: { color: LIVE.text, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#000000' },
  audienceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LIVE.border,
    minHeight: 48,
  },
  audienceBody: { flex: 1 },
  audienceTitle: { color: LIVE.text, fontSize: 15 },
  audienceSubtitle: { color: LIVE.muted, fontSize: 12, marginTop: 2 },
  scheduleButton: {
    marginTop: 18,
    minHeight: 50,
    borderRadius: 8,
    backgroundColor: LIVE.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scheduleText: { color: LIVE.text, fontSize: 16, fontWeight: '800' },
  note: { color: LIVE.muted, fontSize: 12, lineHeight: 18 },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LIVE.border,
  },
  upcomingBody: { flex: 1, minWidth: 0 },
  upcomingTitle: { color: LIVE.text, fontSize: 14, fontWeight: '600' },
  upcomingMeta: { color: LIVE.muted, fontSize: 12, marginTop: 2 },
  cancelButton: { minHeight: 36, justifyContent: 'center' },
  cancelText: { color: LIVE.red, fontSize: 12, fontWeight: '700' },
  startNowButton: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: LIVE.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startNowText: { color: LIVE.text, fontSize: 12, fontWeight: '700' },
});
