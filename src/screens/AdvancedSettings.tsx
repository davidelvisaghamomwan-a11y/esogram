/**
 * Esogram POST — ADVANCED SETTINGS Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <   Advanced settings      Done  │  white top bar
 *   ├──────────────────────────────────┤
 *   │ Hide like and view counts        │  gray small title
 *   │ Hide like counts on this post  ○ │  toggles OFF by default
 *   │ Turn off commenting            ○ │
 *   │ Hide like counts on all posts  ○ │
 *   │ Show AI label                  ○ │
 *   │ Schedule                         │
 *   │ Schedule this post            >  │  opens /create/schedule
 *   │ Choose advanced options for this post.│
 *   └──────────────────────────────────┘
 *
 * No photos: toggles + text only.
 *
 * Done saves advanced = { hideLikesThisPost, commentsOff, hideLikesAll,
 * showAILabel, scheduledAt } to the PostFlow draft and mirrors what the app
 * supports into createStore (hideLikes, disableComments, AI label). Back
 * without Done cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { peekPostDraft, setPostDraft, type AdvancedData } from '../navigation/PostFlow';
import { useCreateStore } from '../../store/createStore';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const TRACK_OFF = '#E6E6E6';
const TRACK_BORDER = '#D9D9D9';

type ToggleKey = 'hideLikesThisPost' | 'commentsOff' | 'hideLikesAll' | 'showAILabel';

const TOGGLE_ROWS: { key: ToggleKey; label: string }[] = [
  { key: 'hideLikesThisPost', label: 'Hide like counts on this post' },
  { key: 'commentsOff', label: 'Turn off commenting' },
  { key: 'hideLikesAll', label: 'Hide like counts on all posts' },
  { key: 'showAILabel', label: 'Show AI label' },
];

const DEFAULT_ADVANCED: AdvancedData = {
  hideLikesThisPost: false,
  commentsOff: false,
  hideLikesAll: false,
  showAILabel: false,
  scheduledAt: null,
};

function formatSchedule(scheduled: { date: string; time: string }): string {
  const [y, m, d] = scheduled.date.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(date.getTime())) return 'Set date';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()} · ${scheduled.time}`;
}

export default function AdvancedSettings() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const saved = peekPostDraft().advanced ?? DEFAULT_ADVANCED;
  const [form, setForm] = useState<AdvancedData>(saved);
  const setSetting = useCreateStore((state) => state.setSetting);

  // Refresh the scheduled time when coming back from the Schedule page.
  useEffect(() => {
    if (!focused) return;
    const current = peekPostDraft().advanced;
    if (current) setForm((prev) => ({ ...prev, scheduledAt: current.scheduledAt }));
  }, [focused]);

  const toggle = useCallback((key: ToggleKey, value: boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const onBack = useCallback(() => {
    // Cancel: nothing is saved.
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, []);

  const onDone = useCallback(() => {
    setPostDraft({ advanced: form });
    // Mirror the choices the current app supports.
    setSetting('hideLikes', form.hideLikesThisPost);
    setSetting('disableComments', form.commentsOff);
    const draft = peekPostDraft();
    if (form.showAILabel) {
      setPostDraft({ aiLabel: { isAI: true, label: 'AI Info' } });
    } else if (draft.aiLabel?.isAI) {
      setPostDraft({ aiLabel: null });
    }
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, [form, setSetting]);

  const openSchedule = useCallback(() => {
    // Keep the current toggles while the user picks a schedule.
    setPostDraft({ advanced: form });
    router.push('/create/schedule' as never);
  }, [form]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Advanced settings, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Advanced settings</Text>
        </View>
        <Pressable
          style={styles.doneBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, save advanced settings">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={styles.sectionTitle}>Hide like and view counts</Text>

        <View style={styles.toggles}>
          {TOGGLE_ROWS.map((row) => (
            <View key={row.key} style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>{row.label}</Text>
              <Switch
                value={form[row.key]}
                onValueChange={(value) => toggle(row.key, value)}
                trackColor={{ false: TRACK_OFF, true: BLUE }}
                thumbColor={WHITE}
                ios_backgroundColor={TRACK_OFF}
                accessibilityLabel={row.label}
              />
            </View>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Schedule</Text>

        <Pressable
          style={styles.scheduleRow}
          onPress={openSchedule}
          accessibilityRole="button"
          accessibilityLabel={
            form.scheduledAt ? `Schedule this post, ${formatSchedule(form.scheduledAt)}` : 'Schedule this post'
          }>
          <View style={styles.scheduleText}>
            <Text style={styles.toggleLabel}>Schedule this post</Text>
            {form.scheduledAt ? (
              <Text style={styles.scheduleValue}>{formatSchedule(form.scheduledAt)}</Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={22} color={MUTED} />
        </Pressable>

        <Text style={styles.hint}>Choose advanced options for this post.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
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
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingHorizontal: 16,
  },
  sectionTitle: {
    color: MUTED,
    fontSize: 14,
    fontFamily: fonts2026.sans,
    marginTop: 24,
    marginBottom: 6,
  },
  toggles: {
    marginTop: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 64,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  toggleLabel: {
    flex: 1,
    color: TEXT,
    fontSize: 18,
    fontFamily: fonts2026.sans,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 60,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  scheduleText: {
    flex: 1,
  },
  scheduleValue: {
    color: MUTED,
    fontSize: 13,
    marginTop: 2,
    fontFamily: fonts2026.sans,
  },
  hint: {
    color: '#9A9A9A',
    fontSize: 15,
    marginTop: 42,
    paddingHorizontal: 2,
    fontFamily: fonts2026.sans,
  },
});
