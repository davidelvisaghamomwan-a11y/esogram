/**
 * Esogram REEL — ALLOW DOWNLOADS Page (detail page for the Allow downloads
 * toggle on the Reel Advanced Settings page).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Allow Downloads     Done │  white top bar, blue Done
 *   ├──────────────────────────────────┤
 *   │     ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐      │
 *   │     │   (video)            │      │  EMPTY user video placeholder
 *   │     │ USER VIDEO WILL GO...│      │  (or the user's own preview)
 *   │     │      - EMPTY         │      │  with blue download arrow badge.
 *   │     │              (⤓)     │      │
 *   │     └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘      │
 *   │ Allow downloads       ON [●]  ✓  │  blue = ON, gray = OFF
 *   │ Don't allow downloads       [○]  │
 *   │ People can download this reel... │  description changes with choice.
 *   │ [             Done             ] │  blue full width
 *   └──────────────────────────────────┘
 *
 * Choice saves to reelDraft.advanced.allowDownloads at once, so Back and Done
 * both keep it and the Reel Advanced Settings page shows it.
 */
import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useNotificationStore } from '@/store/notificationStore';
import { DEFAULT_REEL_ADVANCED, peekReelDraft, updateReelDraft } from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const BADGE_BLUE = '#2196F3';
const GREEN = '#34C759';
const TRACK_OFF = '#E5E5EA';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function ReelAllowDownloads() {
  const insets = useSafeAreaInsets();
  const { gutter, contentMax, tablet, touchTarget } = useLayout();
  const draft = peekReelDraft();
  const video = draft.video;

  const [allow, setAllow] = useState<boolean>(() => ({
    ...DEFAULT_REEL_ADVANCED,
    ...draft.advanced,
  }).allowDownloads);
  const [playing, setPlaying] = useState(true);

  const select = (value: boolean) => {
    setAllow(value);
    const current = { ...DEFAULT_REEL_ADVANCED, ...peekReelDraft().advanced };
    updateReelDraft({ advanced: { ...current, allowDownloads: value } });
  };

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/advanced-settings' as never);
  };

  const onDone = () => {
    const current = { ...DEFAULT_REEL_ADVANCED, ...peekReelDraft().advanced };
    updateReelDraft({ advanced: { ...current, allowDownloads: allow } });
    flash(allow ? 'Downloads allowed' : 'Downloads turned off');
    onBack();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Allow Downloads, Done */}
      <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
        <Pressable style={[styles.topIcon, { minHeight: touchTarget }]} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Advanced Settings">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <Text style={styles.topTitle}>Allow Downloads</Text>
        <Pressable style={[styles.topDone, { minHeight: touchTarget }]} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done, save download choice">
          <Text style={styles.topDoneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: insets.bottom + 28, maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}
        showsVerticalScrollIndicator={false}>
        {/* Video box: EMPTY placeholder or the user's own preview, with download badge */}
        <View style={styles.boxWrap}>
          <Pressable
            style={styles.videoBox}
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
                <Ionicons name="videocam-outline" size={58} color="#C4C4C4" />
                <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE\n- EMPTY'}</Text>
              </View>
            )}
            <View style={styles.downloadBadge} pointerEvents="none">
              <Ionicons name="arrow-down" size={22} color={WHITE} />
            </View>
          </Pressable>
        </View>

        {/* Allow downloads row */}
        <Pressable
          style={styles.row}
          onPress={() => select(true)}
          accessibilityRole="radio"
          accessibilityState={{ selected: allow, checked: allow }}
          accessibilityLabel="Allow downloads">
          <Text style={styles.rowLabel}>Allow downloads</Text>
          {allow ? <Text style={styles.onText}>ON</Text> : null}
          <Toggle value={allow} />
          {allow ? (
            <View style={styles.checkCircle}>
              <Ionicons name="checkmark" size={16} color={WHITE} />
            </View>
          ) : null}
        </Pressable>

        {/* Don't allow downloads row */}
        <Pressable
          style={[styles.row, styles.rowLast]}
          onPress={() => select(false)}
          accessibilityRole="radio"
          accessibilityState={{ selected: !allow, checked: !allow }}
          accessibilityLabel="Don't allow downloads">
          <Text style={styles.rowLabel}>Don&apos;t allow downloads</Text>
          <Toggle value={!allow} />
          {!allow ? (
            <View style={styles.checkCircle}>
              <Ionicons name="checkmark" size={16} color={WHITE} />
            </View>
          ) : null}
        </Pressable>

        {/* Live description */}
        <Text style={styles.description}>
          {allow
            ? 'People can download this reel to their phone.\nWhen people watch your reel, they will see the Download button. They can tap it and save your reel to their phone gallery.'
            : 'People can NOT download this reel.\nThe Download button will NOT show on your reel.'}
        </Text>

        {/* Bottom Done */}
        <Pressable style={styles.doneBtn} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done, save download choice">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Toggle({ value }: { value: boolean }) {
  return (
    <View style={[styles.track, value ? styles.trackOn : styles.trackOff]}>
      <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: TEXT, fontSize: 21, fontFamily: fonts2026.sansBold },
  topDone: { minWidth: 62, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  topDoneText: { color: BLUE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
  content: { paddingHorizontal: 18, paddingBottom: 28 },
  boxWrap: { alignItems: 'center', marginTop: 12 },
  videoBox: {
    width: '72%',
    maxWidth: 340,
    aspectRatio: 0.92,
    borderRadius: 16,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userVideo: { width: '100%', height: '100%' },
  emptyVideo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 12 },
  emptyText: {
    color: MUTED,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: 0.3,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  downloadBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BADGE_BLUE,
    borderWidth: 3,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 66,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  rowLast: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { flex: 1, color: TEXT, fontSize: 20, fontFamily: fonts2026.sans },
  onText: { color: MUTED, fontSize: 16, fontFamily: fonts2026.sans, marginRight: 2 },
  track: {
    width: 60,
    height: 36,
    borderRadius: 18,
    padding: 3,
    justifyContent: 'center',
  },
  trackOn: { backgroundColor: BADGE_BLUE },
  trackOff: { backgroundColor: TRACK_OFF },
  knob: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: WHITE,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  knobOn: { transform: [{ translateX: 24 }] },
  knobOff: { transform: [{ translateX: 0 }] },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  description: {
    color: MUTED,
    fontSize: 17,
    lineHeight: 25,
    marginTop: 18,
    fontFamily: fonts2026.sans,
  },
  doneBtn: {
    marginTop: 34,
    height: 56,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: { color: WHITE, fontSize: 20, fontFamily: fonts2026.sansSemiBold },
});
