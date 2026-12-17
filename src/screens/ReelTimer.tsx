/**
 * Esogram REEL — TIMER Page (new design, MAIN; overrides the old placeholder).
 *
 *   ┌──────────────────────────────────┐
 *   │ <             Timer           ✕  │  black #000000, white title/icons
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │  (camera) / user video    │   │  EMPTY user video placeholder:
 *   │   │ USER VIDEO WILL GO HERE    │   │  #2A2A2A + dashed border.
 *   │   │        - EMPTY             │   │  <Video source={{ uri:
 *   │   │            3               │   │  userSelectedVideo }} /> +
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │  <CountdownOverlay seconds={countdown}/>
 *   │ Countdown                        │
 *   │ ( 3s ) ( 10s )                   │  3s = WHITE bg, BLACK text (selected);
 *   │ Clip length                      │  10s = #2A2A2A, WHITE text
 *   │ (15s)( 30s )(60s)(90s)           │  30s = BLUE #2196F3, WHITE text;
 *   │ [         Set Timer          ]   │  others #2A2A2A. Button BLUE, white.
 *   └──────────────────────────────────┘
 *
 * STATE: countdown (3 | 10), clipLength (15 | 30 | 60 | 90).
 * Back keeps the attached timer. X cancels it (timer = Off / null).
 * Set Timer saves reel.timer = { countdown, clipLength } and returns to
 * ReelUpload, which shows the badge "3s • 30s" and uses it for recording:
 * countdown -> auto-start -> auto-stop at the clip length. Gallery uploads
 * ignore the timer. If the clip is longer than the attached audio, a warning
 * shows the audio length.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CountdownOverlay from '../components/reel/CountdownOverlay';
import { useNotificationStore } from '@/store/notificationStore';
import {
  peekReelDraft,
  setReelTimer,
  updateReelDraft,
  type ReelAudioTrack,
  type ReelTimerConfig,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const PILL_BG = '#2A2A2A';

const COUNTDOWNS: (3 | 10)[] = [3, 10];
const CLIP_LENGTHS: (15 | 30 | 60 | 90)[] = [15, 30, 60, 90];

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function ReelTimer() {
  const insets = useSafeAreaInsets();
  const draft = peekReelDraft();

  const [selectedVideo, setSelectedVideo] = useState<string | null>(draft.video);
  const [audio, setAudio] = useState<ReelAudioTrack | null>(draft.audio);
  const [countdown, setCountdown] = useState<3 | 10>(draft.timer?.countdown ?? 3);
  const [clipLength, setClipLength] = useState<15 | 30 | 60 | 90>(draft.timer?.clipLength ?? 30);

  // Pick up the draft when the page gains focus.
  useFocusEffect(
    useCallback(() => {
      const next = peekReelDraft();
      setSelectedVideo(next.video);
      setAudio(next.audio);
      if (next.timer) {
        setCountdown(next.timer.countdown);
        setClipLength(next.timer.clipLength);
      }
    }, []),
  );

  /* ---------------- User video preview (muted, looping) ---------------- */
  const player = useVideoPlayer(selectedVideo ? { uri: selectedVideo } : null, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    if (selectedVideo) player.play();
    else player.pause();
  }, [selectedVideo, player]);

  const pickVideo = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        flash('Allow photo access to pick a video.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        quality: 1,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const duration = Math.max(1, Math.round((asset.duration ?? 15_000) / 1000));
      setSelectedVideo(asset.uri);
      updateReelDraft({ video: asset.uri, duration });
    } catch {
      flash('Could not open the gallery.');
    }
  };

  /* ---------------- Save / cancel ---------------- */
  const backToUpload = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/upload' as never);
  };

  const onBack = () => {
    // Back keeps the attached timer (nothing is cleared).
    backToUpload();
  };

  const onCancel = () => {
    // X cancels the timer: Off, countdown 0, clip length back to 15s default.
    setReelTimer(null);
    setCountdown(3);
    setClipLength(15);
    backToUpload();
  };

  const onSetTimer = () => {
    const next: ReelTimerConfig = { countdown, clipLength };
    setReelTimer(next);
    flash(`Timer ${countdown}s • ${clipLength}s set`);
    backToUpload();
  };

  const audioTooShort = audio?.duration ? clipLength > audio.duration : false;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back <, Timer, X */}
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back, keep timer">
          <Ionicons name="chevron-back" size={30} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle}>Timer</Text>
        <Pressable style={styles.topIcon} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel timer">
          <Ionicons name="close" size={30} color={WHITE} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Empty user video box + big white countdown preview */}
        <Pressable
          style={styles.videoBox}
          onPress={() => void pickVideo()}
          accessibilityRole="button"
          accessibilityLabel="Pick a video from your gallery">
          {selectedVideo ? (
            <VideoView
              player={player}
              style={styles.userVideo}
              nativeControls={false}
              contentFit="cover"
              pointerEvents="none"
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="videocam-outline" size={58} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}
          <CountdownOverlay seconds={countdown} />
        </Pressable>

        {/* Countdown: 3s (WHITE pill) / 10s (#2A2A2A pill) */}
        <Text style={styles.sectionLabel}>Countdown</Text>
        <View style={styles.pillRow}>
          {COUNTDOWNS.map((value) => {
            const active = countdown === value;
            return (
              <Pressable
                key={value}
                style={[styles.countdownPill, active ? styles.countdownPillActive : null]}
                onPress={() => setCountdown(value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${value} seconds countdown`}>
                <Text style={[styles.countdownText, active ? styles.countdownTextActive : null]}>
                  {value}s
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Clip length: 15s / 30s (BLUE) / 60s / 90s */}
        <Text style={[styles.sectionLabel, styles.sectionGap]}>Clip length</Text>
        <View style={styles.pillRow}>
          {CLIP_LENGTHS.map((value) => {
            const active = clipLength === value;
            return (
              <Pressable
                key={value}
                style={[styles.clipPill, active ? styles.clipPillActive : null]}
                onPress={() => setClipLength(value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${value} seconds clip length`}>
                <Text style={styles.clipText}>{value}s</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Audio length warning when the clip is longer than the attached song */}
        {audioTooShort && audio?.duration ? (
          <View style={styles.warningBox}>
            <Ionicons name="warning-outline" size={18} color="#FBBF24" />
            <Text style={styles.warningText}>
              Audio is {audio.duration}s, clip is {clipLength}s. Audio will loop. Use a clip up to{' '}
              {audio.duration}s to match the audio length.
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom: Set Timer (BLUE #2196F3, white text) */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.setBtn}
          onPress={onSetTimer}
          accessibilityRole="button"
          accessibilityLabel="Set Timer">
          <Text style={styles.setText}>Set Timer</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BLACK,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topIcon: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: WHITE,
    fontSize: 24,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  videoBox: {
    marginTop: 8,
    marginHorizontal: 2,
    height: 350,
    borderRadius: 22,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: {
    width: '100%',
    height: '100%',
  },
  emptyVideo: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  emptyText: {
    color: GRAY,
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: 0.5,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  sectionLabel: {
    color: WHITE,
    fontSize: 20,
    marginTop: 18,
    marginBottom: 10,
    fontFamily: fonts2026.sansSemiBold,
  },
  sectionGap: {
    marginTop: 22,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 12,
  },
  countdownPill: {
    minWidth: 86,
    height: 50,
    borderRadius: 25,
    backgroundColor: PILL_BG,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  countdownPillActive: {
    backgroundColor: WHITE,
  },
  countdownText: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansSemiBold,
  },
  countdownTextActive: {
    color: BLACK,
  },
  clipPill: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: PILL_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipPillActive: {
    backgroundColor: BLUE,
  },
  clipText: {
    color: WHITE,
    fontSize: 18,
    fontFamily: fonts2026.sansSemiBold,
  },
  warningBox: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  warningText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fonts2026.sans,
  },
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    backgroundColor: BLACK,
  },
  setBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setText: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansSemiBold,
  },
});
