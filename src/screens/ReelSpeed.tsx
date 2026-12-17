/**
 * Esogram REEL — SPEED Page (new design, MAIN; inside the Reel Flow).
 *
 *   ┌──────────────────────────────────┐
 *   │ <             Speed           ✕  │  black #000000, white title/icons
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │  (camera) / user video    │   │  EMPTY user video placeholder:
 *   │   │ USER VIDEO WILL GO HERE    │   │  #2A2A2A + dashed border.
 *   │   │        - EMPTY             │   │  <Video source={{ uri:
 *   │   │                       [1x] │   │  userSelectedVideo }} rate={speed}/>
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │  WHITE badge, BLACK text.
 *   │ (0.3x)(0.5x)( 1x )(2x)(3x)       │  1x = WHITE bg, BLACK text (selected);
 *   │      1x = Normal speed           │  others #2A2A2A, WHITE text.
 *   │ [          Set Speed          ]  │  BLUE #2196F3, white text.
 *   └──────────────────────────────────┘
 *
 * STATE: speed (0.3 | 0.5 | 1 | 2 | 3), default 1.
 * User video preview plays at the chosen speed (expo-video playbackRate).
 * Back keeps the attached speed. X resets it to 1x Normal.
 * Set Speed saves reel.speed and returns to ReelUpload, which shows the
 * speed badge (e.g. "1x"). Audio pitch warning shows when speed is not 1x.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNotificationStore } from '@/store/notificationStore';
import {
  REEL_SPEEDS,
  formatReelSpeed,
  peekReelDraft,
  setReelSpeed,
  updateReelDraft,
  type ReelAudioTrack,
  type ReelSpeed,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const PILL_BG = '#2A2A2A';

const DESCRIPTIONS: Record<ReelSpeed, string> = {
  0.3: 'Super slow motion',
  0.5: 'Slow motion',
  1: 'Normal speed',
  2: 'Fast',
  3: 'Super fast',
};

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function ReelSpeed() {
  const insets = useSafeAreaInsets();
  const draft = peekReelDraft();

  const [selectedVideo, setSelectedVideo] = useState<string | null>(draft.video);
  const [audio, setAudio] = useState<ReelAudioTrack | null>(draft.audio);
  const [speed, setSpeed] = useState<ReelSpeed>(draft.speed ?? 1);

  // Pick up the draft when the page gains focus.
  useFocusEffect(
    useCallback(() => {
      const next = peekReelDraft();
      setSelectedVideo(next.video);
      setAudio(next.audio);
      setSpeed(next.speed ?? 1);
    }, []),
  );

  /* ---------------- User video preview at the chosen rate ---------------- */
  const player = useVideoPlayer(selectedVideo ? { uri: selectedVideo } : null, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.playbackRate = speed;
  });

  useEffect(() => {
    player.playbackRate = speed;
  }, [speed, player]);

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
    // Back keeps the attached speed.
    backToUpload();
  };

  const onCancel = () => {
    // X cancels the speed: back to 1x Normal.
    setReelSpeed(1);
    setSpeed(1);
    backToUpload();
  };

  const onSetSpeed = () => {
    setReelSpeed(speed);
    flash(`Speed ${formatReelSpeed(speed)} set`);
    backToUpload();
  };

  const label = formatReelSpeed(speed);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back <, Speed, X */}
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back, keep speed">
          <Ionicons name="chevron-back" size={30} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle}>Speed</Text>
        <Pressable style={styles.topIcon} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel speed">
          <Ionicons name="close" size={30} color={WHITE} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Empty user video box + WHITE speed badge bottom right */}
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
              <Ionicons name="videocam-outline" size={64} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}
        </Pressable>
        <View style={styles.badge} pointerEvents="none">
          <Text style={styles.badgeText}>{label}</Text>
        </View>

        {/* Speed pills: selected is WHITE with BLACK text, others #2A2A2A with WHITE text */}
        <View style={styles.pillRow}>
          {REEL_SPEEDS.map((value) => {
            const active = speed === value;
            return (
              <Pressable
                key={value}
                style={[styles.pill, active ? styles.pillActive : null]}
                onPress={() => setSpeed(value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${formatReelSpeed(value)} speed, ${DESCRIPTIONS[value]}`}>
                <Text style={[styles.pillText, active ? styles.pillTextActive : null]}>
                  {formatReelSpeed(value)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Description: e.g. "1x = Normal speed" */}
        <Text style={styles.description}>
          <Text style={styles.descriptionSpeed}>{label}</Text>
          <Text style={styles.descriptionRest}> = {DESCRIPTIONS[speed]}</Text>
        </Text>

        {/* Audio pitch warning when speed is not 1x and a song is attached */}
        {speed !== 1 && audio ? (
          <View style={styles.warningBox}>
            <Ionicons name="warning-outline" size={18} color="#FBBF24" />
            <Text style={styles.warningText}>
              {speed === 0.3
                ? 'Audio may sound slow. Audio pitch shifts at 0.3x speed.'
                : 'Audio pitch shifts at this speed.'}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom: Set Speed (BLUE #2196F3, white text) */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.setBtn}
          onPress={onSetSpeed}
          accessibilityRole="button"
          accessibilityLabel="Set Speed">
          <Text style={styles.setText}>Set Speed</Text>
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
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  videoBox: {
    marginTop: 22,
    marginHorizontal: 40,
    height: 330,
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
    gap: 12,
    paddingHorizontal: 18,
  },
  emptyText: {
    color: GRAY,
    fontSize: 16,
    lineHeight: 23,
    letterSpacing: 0.5,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  badge: {
    position: 'absolute',
    right: 26,
    top: 22 + 330 - 22,
    minWidth: 46,
    height: 40,
    borderRadius: 10,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  badgeText: {
    color: BLACK,
    fontSize: 19,
    fontFamily: fonts2026.sansBold,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 34,
  },
  pill: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: PILL_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: WHITE,
  },
  pillText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
  pillTextActive: {
    color: BLACK,
  },
  description: {
    marginTop: 24,
    textAlign: 'center',
    fontSize: 18,
    fontFamily: fonts2026.sans,
  },
  descriptionSpeed: {
    color: WHITE,
    fontFamily: fonts2026.sansSemiBold,
  },
  descriptionRest: {
    color: GRAY,
  },
  warningBox: {
    marginTop: 18,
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
