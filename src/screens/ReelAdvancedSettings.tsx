/**
 * Esogram REEL — ADVANCED SETTINGS Page (inside the Reel Flow).
 * Same style and toggles as the former Post Advanced Settings page, plus two
 * Reel-only rows: Allow downloads and Schedule this reel.
 *
 *   ┌──────────────────────────────────┐
 *   │ <   Advanced Settings      Done  │  white top bar, blue Done
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │  USER VIDEO WILL GO HERE │    │  EMPTY user video placeholder
 *   │  │         - EMPTY -        │    │  or the user's own muted preview.
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ 💙 Hide like counts on this reel  ○│
 *   │ 💬 Turn off commenting            ○│
 *   │ 💗 Hide likes on all reels        ○│
 *   │ ✨ Show AI label                  ●│  ON by default (blue)
 *   │ 📥 Allow downloads                ●│  ON by default (blue), Reel only
 *   │ 🕒 Schedule this reel             ○ >│ opens /create/schedule
 *   │ [             Done             ]  │  blue full width
 *   └──────────────────────────────────┘
 *
 * No demo media: the video box is empty until the user's own video exists.
 * Settings save to reelDraft.advanced as they change, so Back and Done keep them.
 */
import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useCreateStore } from '@/store/createStore';
import { useNotificationStore } from '@/store/notificationStore';
import { peekPostDraft, type ScheduledAt } from '../navigation/PostFlow';
import {
  DEFAULT_REEL_ADVANCED,
  peekReelDraft,
  updateReelDraft,
  type ReelAdvanced,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const TRACK_OFF = '#E5E5EA';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';

type BoolKey = 'hideLikesThisPost' | 'commentsOff' | 'hideLikesAll' | 'showAILabel' | 'allowDownloads';

const ROWS: {
  key: BoolKey;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  tile: string;
}[] = [
  {
    key: 'hideLikesThisPost',
    title: 'Hide like counts on this reel',
    subtitle: 'Only you will see how many likes this reel has',
    icon: 'heart',
    iconColor: '#1E88E5',
    tile: '#E3F2FD',
  },
  {
    key: 'commentsOff',
    title: 'Turn off commenting',
    subtitle: 'No one will be able to comment on this reel',
    icon: 'chatbubble-ellipses',
    iconColor: '#34C759',
    tile: '#E8F5E9',
  },
  {
    key: 'hideLikesAll',
    title: 'Hide likes on all reels',
    subtitle: 'Hide like counts across all of your reels',
    icon: 'heart-dislike',
    iconColor: '#F43F5E',
    tile: '#FCE4EC',
  },
  {
    key: 'showAILabel',
    title: 'Show AI label',
    subtitle: 'Label this reel as made with AI',
    icon: 'sparkles',
    iconColor: '#A855F7',
    tile: '#F3E8FF',
  },
  {
    key: 'allowDownloads',
    title: 'Allow downloads',
    subtitle: 'Let others save this reel to their device',
    icon: 'download-outline',
    iconColor: '#1E88E5',
    tile: '#E3F2FD',
  },
];

function formatSchedule(scheduled: { date: string; time: string }): string {
  const [y, m, d] = scheduled.date.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(date.getTime())) return 'Set date';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()} · ${scheduled.time}`;
}

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function ReelAdvancedSettings() {
  const insets = useSafeAreaInsets();
  const { height: winH, gutter, contentMax, tablet, touchTarget } = useLayout();
  const draft = peekReelDraft();
  const video = draft.video;

  const [form, setForm] = useState<ReelAdvanced>(() => ({ ...DEFAULT_REEL_ADVANCED, ...draft.advanced }));
  const [playing, setPlaying] = useState(true);
  const initialPostSchedule = useRef<ScheduledAt | null>(peekPostDraft().advanced?.scheduledAt ?? null);

  const persist = (next: ReelAdvanced) => {
    setForm(next);
    updateReelDraft({ advanced: next });
    // Mirror the choices the app already supports.
    const store = useCreateStore.getState();
    store.setSetting('hideLikes', next.hideLikesThisPost);
    store.setSetting('disableComments', next.commentsOff);
  };

  // Pick up a date + time chosen on the Schedule page when coming back.
  useFocusEffect(
    useCallback(() => {
      // Refresh from the draft (e.g. Allow downloads changed on its detail page).
      setForm({ ...DEFAULT_REEL_ADVANCED, ...peekReelDraft().advanced });
      const postSchedule = peekPostDraft().advanced?.scheduledAt ?? null;
      if (postSchedule && postSchedule !== initialPostSchedule.current) {
        initialPostSchedule.current = postSchedule;
        const current = { ...DEFAULT_REEL_ADVANCED, ...peekReelDraft().advanced };
        persist({
          ...current,
          scheduleEnabled: true,
          scheduledAt: { date: postSchedule.date, time: postSchedule.time, status: 'scheduled' },
        });
      }
    }, []),
  );

  const toggle = (key: BoolKey) => {
    const current = { ...DEFAULT_REEL_ADVANCED, ...peekReelDraft().advanced };
    persist({ ...current, [key]: !current[key] });
  };

  const toggleSchedule = () => {
    const current = { ...DEFAULT_REEL_ADVANCED, ...peekReelDraft().advanced };
    const nextEnabled = !current.scheduleEnabled;
    persist({ ...current, scheduleEnabled: nextEnabled });
    if (nextEnabled && !current.scheduledAt) {
      // Schedule is ON but no date/time yet: open the Schedule page to pick one.
      openSchedule();
    }
  };

  const openSchedule = () => {
    router.push('/create/schedule' as never);
  };

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/share' as never);
  };

  const onDone = () => {
    persist({ ...DEFAULT_REEL_ADVANCED, ...form });
    flash('Settings saved');
    onBack();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Advanced Settings, Done */}
      <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
        <Pressable style={[styles.topIcon, { minHeight: touchTarget }]} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Share Reel">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <Text style={styles.topTitle}>Advanced Settings</Text>
        <Pressable style={[styles.topDone, { minHeight: touchTarget }]} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done, save settings">
          <Text style={styles.topDoneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: insets.bottom + 28, maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}
        showsVerticalScrollIndicator={false}>
        {/* Video box: empty placeholder for the user's own video, or their preview */}
        <Pressable
          style={[styles.videoBox, { height: tablet ? Math.min(380, Math.max(230, winH * 0.36)) : Math.min(240, Math.max(150, winH * 0.24)) }]}
          onPress={() => video && setPlaying((value) => !value)}
          accessibilityRole="button"
          accessibilityLabel={video ? 'Toggle video preview' : 'User video preview placeholder'}>
          {video ? (
            <Video
              key={video}
              source={{ uri: video }}
              style={styles.userVideo}
              resizeMode={ResizeMode.CONTAIN}
              isMuted
              isLooping
              shouldPlay={playing}
              useNativeControls={false}
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="camera-outline" size={52} color="#9CA3AF" />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE\n- EMPTY -'}</Text>
            </View>
          )}
        </Pressable>

        {/* Toggle rows */}
        {ROWS.map((row) => (
          <View key={row.key} style={styles.row}>
            <Pressable
              style={styles.rowTouch}
              onPress={() =>
                row.key === 'allowDownloads'
                  ? router.push('/reel/allow-downloads' as never)
                  : toggle(row.key)
              }
              accessibilityRole="button"
              accessibilityLabel={row.title}>
              <View style={[styles.iconTile, { backgroundColor: row.tile }]}>
                <Ionicons name={row.icon} size={23} color={row.iconColor} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{row.title}</Text>
                <Text style={styles.rowSubtitle}>{row.subtitle}</Text>
              </View>
            </Pressable>
            <Toggle
              value={form[row.key]}
              onPress={() =>
                row.key === 'allowDownloads'
                  ? router.push('/reel/allow-downloads' as never)
                  : toggle(row.key)
              }
              label={row.title}
            />
          </View>
        ))}

        {/* Schedule this reel row: toggle + chevron opens Schedule page */}
        <View style={[styles.row, styles.rowLast]}>
          <View style={[styles.iconTile, { backgroundColor: '#FEF3C7' }]}>
            <Ionicons name="time" size={23} color="#F59E0B" />
          </View>
          <Pressable
            style={styles.rowText}
            onPress={openSchedule}
            accessibilityRole="button"
            accessibilityLabel="Schedule this reel, choose a date and time">
            <Text style={styles.rowTitle}>Schedule this reel</Text>
            <Text style={styles.rowSubtitle} numberOfLines={1}>
              {form.scheduleEnabled && form.scheduledAt
                ? `Scheduled · ${formatSchedule(form.scheduledAt)}`
                : 'Choose a date and time to post'}
            </Text>
          </Pressable>
          <Toggle value={form.scheduleEnabled} onPress={toggleSchedule} label="Schedule this reel" />
          <Pressable
            style={styles.chevronBtn}
            onPress={openSchedule}
            accessibilityRole="button"
            accessibilityLabel="Open Schedule Reel page">
            <Ionicons name="chevron-forward" size={22} color={MUTED} />
          </Pressable>
        </View>

        {/* Bottom Done */}
        <Pressable style={styles.doneBtn} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done, save settings">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Toggle({ value, onPress, label }: { value: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      style={[styles.track, value ? styles.trackOn : styles.trackOff]}
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      hitSlop={8}>
      <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  topIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: TEXT, fontSize: 21, fontFamily: fonts2026.sansBold },
  topDone: { minWidth: 62, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  topDoneText: { color: BLUE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
  content: { paddingHorizontal: 14, paddingBottom: 28 },
  videoBox: {
    marginTop: 12,
    height: 205,
    borderRadius: 14,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: { width: '100%', height: '100%' },
  emptyVideo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  emptyText: {
    color: '#8E8E8E',
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0.3,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 76,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  rowLast: { borderBottomWidth: 0 },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTouch: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1 },
  rowTitle: { color: TEXT, fontSize: 16.5, fontFamily: fonts2026.sansMedium },
  rowSubtitle: { color: MUTED, fontSize: 14, marginTop: 2, fontFamily: fonts2026.sans },
  track: {
    width: 52,
    height: 32,
    borderRadius: 16,
    padding: 3,
    justifyContent: 'center',
  },
  trackOn: { backgroundColor: BLUE },
  trackOff: { backgroundColor: TRACK_OFF },
  knob: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: WHITE,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  knobOn: { transform: [{ translateX: 20 }] },
  knobOff: { transform: [{ translateX: 0 }] },
  chevronBtn: { width: 26, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  doneBtn: {
    marginTop: 24,
    height: 54,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
});
