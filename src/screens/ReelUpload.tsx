/**
 * Esogram REEL — REEL UPLOAD Page (new design, MAIN; inside the Reel Flow).
 *
 *   ┌──────────────────────────────────┐
 *   │ X              Reel           (?) │  black #000000, white title/icons
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐     │
 *   │   │        (camera)         │     │  EMPTY user video placeholder:
 *   │   │ USER VIDEO WILL GO HERE │     │  #2A2A2A, dashed #6B7280, gray text
 *   │   │         - EMPTY         │     │
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘     │
 *   │  ♫ Audio  ✨ Effects  🕒 Timer  ⚡ │  RED #EF4444 / PURPLE #9333EA /
 *   │                                     │  BLUE #2196F3 / GREEN #22C55E
 *   │ [▢] [▢] [▢] [▢] [▢]                 │  gallery squares #4B4B4B
 *   │ [🖼]      ( ● )         [ Next ]   │  gallery icon / white capture /
 *   └──────────────────────────────────┘  BLUE #2196F3 Next
 *
 * No video is hardcoded. The box is empty unless the user picks or records a
 * video; then it shows <VideoView> / <Video source={{ uri: userSelectedVideo }} />.
 *
 * X = Feed with Discard reel? popup. ? = ReelHelp. Box = phone gallery.
 * Audio = ReelAudio, Effects = ReelEffects, Timer = ReelTimer, Speed = popup.
 * Capture = record / stop. Next = ReelEditor (disabled without a video).
 * reel = { video, audio, effect, timer: '3s', speed: '1x', cameFrom: 'Feed',
 *          nextPage: 'ReelEditor' }
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNotificationStore } from '@/store/notificationStore';
import { useCreateStore } from '@/store/createStore';
import CountdownOverlay from '../components/reel/CountdownOverlay';
import EffectOverlay from '../components/reel/EffectOverlay';
import {
  formatReelSpeed,
  peekReelDraft,
  setReelAudio,
  setReelEffect,
  setReelSpeed,
  setReelTimer,
  updateReelDraft,
  type ReelAudioTrack,
  type ReelEffect,
  type ReelSpeed,
  type ReelTimerConfig,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const RED = '#EF4444';
const PURPLE = '#9333EA';
const BLUE = '#2196F3';
const GREEN = '#22C55E';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const GALLERY_BG = '#4B4B4B';
const GALLERY_ICON_BG = '#3A3A3A';

const CLIP_SECONDS = 15;

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

type GalleryItem = { uri: string; thumb?: string; duration?: number };

export default function ReelUpload() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ videoUri?: string; audioName?: string; effectName?: string }>();
  const initialVideo =
    typeof params.videoUri === 'string' && params.videoUri ? params.videoUri : null;

  const draft = peekReelDraft();
  const [video, setVideo] = useState<string | null>(draft.video ?? initialVideo);
  const [videoDuration, setVideoDuration] = useState<number>(draft.duration || CLIP_SECONDS);
  const [audio, setAudio] = useState<ReelAudioTrack | null>(draft.audio);
  const [effect, setEffect] = useState<ReelEffect | null>(draft.effect);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [timer, setTimer] = useState<ReelTimerConfig | null>(draft.timer);
  const [speed, setSpeed] = useState<ReelSpeed>((draft.speed as ReelSpeed) || 1);
  const [discardOpen, setDiscardOpen] = useState(false);

  const [recording, setRecording] = useState(false);
  const [progress, setProgress] = useState(0);
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const cameraRef = useRef<CameraView>(null);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const clipTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  // Pick up the song attached on ReelAudio and the video saved in the draft.
  useFocusEffect(
    useCallback(() => {
      const next = peekReelDraft();
      setVideo(next.video);
      setVideoDuration(next.duration || CLIP_SECONDS);
      setAudio(next.audio);
      setEffect(next.effect);
      setTimer(next.timer);
      setSpeed((next.speed as ReelSpeed) || 1);
    }, []),
  );

  const applyVideo = useCallback((uri: string, duration: number) => {
    setVideo(uri);
    setVideoDuration(duration);
    updateReelDraft({ video: uri, duration });
  }, []);

  /* ---------------- Video preview (only the user's own video) ---------------- */
  const player = useVideoPlayer(video ? { uri: video } : null, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    if (video) player.play();
    else player.pause();
  }, [video, player]);

  /* ---------------- Real gallery videos (no demo rows) ---------------- */
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const permission = await MediaLibrary.requestPermissionsAsync();
        if (!permission.granted) return;
        const page = await MediaLibrary.getAssetsAsync({
          mediaType: ['video'],
          first: 6,
          sortBy: ['creationTime'],
        });
        const items = await Promise.all(
          page.assets.slice(0, 6).map(async (asset) => {
            let thumb: string | undefined;
            try {
              const result = await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 });
              thumb = result.uri;
            } catch {
              thumb = undefined;
            }
            return { uri: asset.uri, thumb, duration: asset.duration };
          }),
        );
        if (active) setGallery(items);
      } catch {
        // The gray squares stay until the phone gallery answers.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (progressTimer.current) clearInterval(progressTimer.current);
      if (clipTimeout.current) clearTimeout(clipTimeout.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
    },
    [],
  );

  /* ---------------- Gallery picker ---------------- */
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
      applyVideo(asset.uri, Math.max(1, Math.round((asset.duration ?? CLIP_SECONDS * 1000) / 1000)));
      setProgress(0);
    } catch {
      flash('Could not open the gallery.');
    }
  };

  const chooseGalleryItem = (item: GalleryItem) => {
    applyVideo(item.uri, Math.max(1, Math.round(item.duration ?? CLIP_SECONDS)));
    setProgress(0);
  };

  /* ---------------- Record / stop (timer-driven hands-free recording) ---------------- */
  const startRecording = async () => {
    try {
      if (!cameraPermission?.granted) {
        const result = await requestCameraPermission();
        if (!result.granted) {
          flash('Allow camera access to record a reel.');
          return;
        }
      }
      if (!cameraRef.current) return;
      // The timer clip length controls recording; without a timer use the video length.
      const clipSeconds = timer?.clipLength ?? (videoDuration || CLIP_SECONDS);
      const clipMs = clipSeconds * 1000;
      setRecording(true);
      setProgress(0);
      progressTimer.current = setInterval(() => {
        setProgress((value) => Math.min(0.99, value + 100 / clipMs));
      }, 100);
      // Auto-stop when the clip length is reached (hands-free).
      if (timer) {
        clipTimeout.current = setTimeout(() => {
          clipTimeout.current = null;
          cameraRef.current?.stopRecording();
        }, clipMs);
      }
      const result = await cameraRef.current.recordAsync();
      if (progressTimer.current) clearInterval(progressTimer.current);
      progressTimer.current = null;
      if (clipTimeout.current) clearTimeout(clipTimeout.current);
      clipTimeout.current = null;
      setRecording(false);
      if (result?.uri) {
        applyVideo(result.uri, clipSeconds);
        setProgress(1);
      }
    } catch {
      if (progressTimer.current) clearInterval(progressTimer.current);
      progressTimer.current = null;
      if (clipTimeout.current) clearTimeout(clipTimeout.current);
      clipTimeout.current = null;
      setRecording(false);
      flash('Could not record the video. Try again.');
    }
  };

  const stopRecording = () => {
    if (progressTimer.current) clearInterval(progressTimer.current);
    progressTimer.current = null;
    if (clipTimeout.current) clearTimeout(clipTimeout.current);
    clipTimeout.current = null;
    setRecording(false);
    cameraRef.current?.stopRecording();
  };

  // Countdown 3... 2... 1... (haptic tick per second), then recording starts.
  const runCountdown = (seconds: number) => {
    let left = seconds;
    setCountdownLeft(left);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    countdownTimer.current = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        if (countdownTimer.current) clearInterval(countdownTimer.current);
        countdownTimer.current = null;
        setCountdownLeft(null);
        void startRecording();
        return;
      }
      setCountdownLeft(left);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, 1000);
  };

  const cancelCountdown = () => {
    if (countdownTimer.current) clearInterval(countdownTimer.current);
    countdownTimer.current = null;
    setCountdownLeft(null);
  };

  const onCapture = () => {
    if (recording) {
      stopRecording();
      return;
    }
    if (countdownLeft !== null) {
      cancelCountdown();
      return;
    }
    if (timer && timer.countdown > 0) runCountdown(timer.countdown);
    else void startRecording();
  };

  /* ---------------- X: Discard reel? ---------------- */
  const openDiscard = () => setDiscardOpen(true);

  const keepDraft = () => {
    setDiscardOpen(false);
    const store = useCreateStore.getState();
    store.setKind('reel');
    if (video) {
      store.setMedia([
        {
          uri: video,
          type: 'video',
          width: 1080,
          height: 1920,
          duration: videoDuration,
        },
      ]);
    }
    store.saveDraft();
    flash('Reel draft saved');
    router.replace('/home' as never);
  };

  const discardReel = () => {
    setDiscardOpen(false);
    useCreateStore.getState().clearCreate();
    router.replace('/home' as never);
  };

  /* ---------------- Next: ReelEditor ---------------- */
  const onNext = () => {
    if (!video) return;
    const store = useCreateStore.getState();
    store.setKind('reel');
    store.setMusic(
      audio
        ? {
            id: audio.id,
            title: audio.title,
            artist: audio.artist,
            previewUrl: audio.url,
            duration: audio.duration,
          }
        : null,
    );
    store.setMedia([
      {
        uri: video,
        type: 'video',
        width: 1080,
        height: 1920,
        duration: videoDuration,
      },
    ]);
    updateReelDraft({ video, duration: videoDuration });
    router.push('/create/reel/edit' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Hidden camera used only while recording */}
      {cameraPermission?.granted ? (
        <CameraView ref={cameraRef} style={styles.hiddenCamera} facing="back" mode="video" />
      ) : null}

      {/* Top bar: X, Reel, ? */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topIcon}
          onPress={openDiscard}
          accessibilityRole="button"
          accessibilityLabel="Close reel">
          <Ionicons name="close" size={32} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle}>Reel</Text>
        <Pressable
          style={styles.topIcon}
          onPress={() => router.push('/reel/help' as never)}
          accessibilityRole="button"
          accessibilityLabel="How reels work">
          <Ionicons name="help-circle-outline" size={30} color={WHITE} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {/* Middle: empty user video box; tap opens the phone gallery */}
        <Pressable
          style={styles.videoBox}
          onPress={() => void pickVideo()}
          accessibilityRole="button"
          accessibilityLabel="Pick a video from your gallery">
          {video ? (
            <VideoView
              player={player}
              style={styles.userVideo}
              nativeControls={false}
              contentFit="cover"
              pointerEvents="none"
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="camera-outline" size={70} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}
          <EffectOverlay effect={effect} rounded={20} />
          <CountdownOverlay seconds={countdownLeft} />
          <View style={styles.speedBadge} pointerEvents="none">
            <Text style={styles.speedBadgeText}>{formatReelSpeed(speed)}</Text>
          </View>
          {recording ? (
            <View style={styles.recordProgressTrack} pointerEvents="none">
              <View style={[styles.recordProgressFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          ) : null}
          {video ? (
            <View style={styles.recordingDot} pointerEvents="none">
              <Ionicons name={recording ? 'radio-button-on' : 'checkmark-circle'} size={20} color={recording ? RED : GREEN} />
            </View>
          ) : null}
        </Pressable>

        {/* Tool row: Audio, Effects, Timer, Speed */}
        <View style={styles.toolsRow}>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/audio' as never)}
            accessibilityRole="button"
            accessibilityLabel="Audio">
            <MaterialCommunityIcons name="music-note" size={32} color={RED} />
            <Text style={styles.toolLabel}>Audio</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/effects' as never)}
            accessibilityRole="button"
            accessibilityLabel="Effects">
            <Ionicons name="sparkles" size={30} color={PURPLE} />
            <Text style={styles.toolLabel}>Effects</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/timer' as never)}
            accessibilityRole="button"
            accessibilityLabel="Timer">
            <Ionicons name="time-outline" size={32} color={BLUE} />
            <Text style={styles.toolLabel}>Timer</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/speed' as never)}
            accessibilityRole="button"
            accessibilityLabel={`Speed ${formatReelSpeed(speed)}`}>
            <MaterialCommunityIcons name="speedometer" size={32} color={GREEN} />
            <Text style={styles.toolLabel}>Speed</Text>
          </Pressable>
        </View>

        {/* Attached audio from ReelAudio: song name + waveform */}
        {audio ? (
          <View style={styles.audioRow}>
            <View style={styles.audioIcon}>
              <MaterialCommunityIcons name="music-note" size={20} color={RED} />
            </View>
            <View style={styles.audioInfo}>
              <Text style={styles.audioTitle} numberOfLines={1}>
                {audio.title}
              </Text>
              <Text style={styles.audioArtist} numberOfLines={1}>
                {audio.artist}
              </Text>
              <View style={styles.waveform}>
                {[6, 12, 8, 15, 10, 6, 13, 9, 16, 7, 11, 14, 8, 5].map((height, index) => (
                  <View key={index} style={[styles.waveBar, { height }]} />
                ))}
              </View>
            </View>
            <Pressable
              style={styles.audioRemove}
              onPress={() => {
                setReelAudio(null);
                setAudio(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Remove audio">
              <Ionicons name="close-circle" size={22} color={GRAY} />
            </Pressable>
          </View>
        ) : null}

        {/* Attached effect from ReelEffects: name + preview */}
        {effect ? (
          <View style={styles.audioRow}>
            <View style={styles.effectIcon}>
              <Ionicons name="sparkles" size={20} color={WHITE} />
            </View>
            <View style={styles.audioInfo}>
              <Text style={styles.audioTitle} numberOfLines={1}>
                {effect.name}
              </Text>
              <Text style={styles.audioArtist} numberOfLines={1}>
                Effect applied · Normal removes it
              </Text>
            </View>
            <Pressable
              style={styles.audioRemove}
              onPress={() => {
                setReelEffect(null);
                setEffect(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Remove effect">
              <Ionicons name="close-circle" size={22} color={GRAY} />
            </Pressable>
          </View>
        ) : null}

        {/* Timer badge from ReelTimer: e.g. "3s • 30s" */}
        {timer ? (
          <View style={styles.audioRow}>
            <View style={styles.timerIcon}>
              <Ionicons name="time-outline" size={20} color={WHITE} />
            </View>
            <View style={styles.audioInfo}>
              <Text style={styles.audioTitle} numberOfLines={1}>
                {timer.countdown}s • {timer.clipLength}s
              </Text>
              <Text style={styles.audioArtist} numberOfLines={1}>
                Countdown • Clip length · Recording only
              </Text>
            </View>
            <Pressable
              style={styles.audioRemove}
              onPress={() => {
                setReelTimer(null);
                setTimer(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Remove timer">
              <Ionicons name="close-circle" size={22} color={GRAY} />
            </Pressable>
          </View>
        ) : null}

        {/* Attached speed from ReelSpeed: e.g. "1x" */}
        {speed !== 1 ? (
          <View style={styles.audioRow}>
            <View style={styles.speedIcon}>
              <MaterialCommunityIcons name="speedometer" size={20} color={WHITE} />
            </View>
            <View style={styles.audioInfo}>
              <Text style={styles.audioTitle} numberOfLines={1}>
                Speed {formatReelSpeed(speed)}
              </Text>
              <Text style={styles.audioArtist} numberOfLines={1}>
                Applies to the whole reel
              </Text>
            </View>
            <Pressable
              style={styles.audioRemove}
              onPress={() => {
                setReelSpeed(1);
                setSpeed(1);
              }}
              accessibilityRole="button"
              accessibilityLabel="Reset speed to 1x">
              <Ionicons name="close-circle" size={22} color={GRAY} />
            </Pressable>
          </View>
        ) : null}

        {/* Gallery squares: real gallery videos, gray #4B4B4B when none */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.galleryRow}>
          {Array.from({ length: Math.max(5, gallery.length) }).map((_, index) => {
            const item = gallery[index];
            return (
              <Pressable
                key={item?.uri ?? `empty-${index}`}
                style={styles.gallerySquare}
                onPress={() => (item ? chooseGalleryItem(item) : void pickVideo())}
                accessibilityRole="button"
                accessibilityLabel={item ? `Use gallery video ${index + 1}` : 'Pick a video from your gallery'}>
                {item?.thumb ? (
                  <Image source={{ uri: item.thumb }} style={styles.galleryThumb} resizeMode="cover" />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Speed helpers + timer state */}
        <Text style={styles.metaText}>
          {timer ? `Timer ${timer.countdown}s • ${timer.clipLength}s` : 'Timer Off'} · Speed {formatReelSpeed(speed)}
        </Text>
        {!video ? <Text style={styles.errorText}>Pick or record a video first.</Text> : null}
      </ScrollView>

      {/* Bottom: gallery icon, white capture circle, Next */}
      <View style={[styles.bottomRow, { paddingBottom: insets.bottom + 10 }]}>
        <Pressable
          style={styles.galleryIconBtn}
          onPress={() => void pickVideo()}
          accessibilityRole="button"
          accessibilityLabel="Open gallery">
          <Ionicons name="image-outline" size={26} color={WHITE} />
        </Pressable>

        <Pressable
          style={styles.captureBtn}
          onPress={onCapture}
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}>
          <View style={[styles.captureInner, recording ? styles.captureRecording : null]} />
        </Pressable>

        <Pressable
          style={styles.nextBtn}
          onPress={onNext}
          disabled={!video}
          accessibilityRole="button"
          accessibilityLabel="Next"
          accessibilityState={{ disabled: !video }}>
          <Text style={styles.nextText}>Next</Text>
        </Pressable>
      </View>

      {/* Discard reel? [Keep Draft / Discard] */}
      <Modal visible={discardOpen} transparent animationType="fade" onRequestClose={() => setDiscardOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.discardCard}>
            <Text style={styles.discardTitle}>Discard reel?</Text>
            <Pressable
              style={styles.keepBtn}
              onPress={keepDraft}
              accessibilityRole="button"
              accessibilityLabel="Keep Draft">
              <Text style={styles.keepText}>Keep Draft</Text>
            </Pressable>
            <Pressable
              style={styles.discardBtn}
              onPress={discardReel}
              accessibilityRole="button"
              accessibilityLabel="Discard">
              <Text style={styles.discardText}>Discard</Text>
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
    backgroundColor: BLACK,
  },
  hiddenCamera: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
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
    fontSize: 23,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingBottom: 12,
  },
  videoBox: {
    marginTop: 8,
    marginHorizontal: 22,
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
    gap: 16,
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
  recordProgressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  recordProgressFill: {
    height: '100%',
    backgroundColor: RED,
  },
  recordingDot: {
    position: 'absolute',
    top: 12,
    right: 12,
  },
  toolsRow: {
    flexDirection: 'row',
    marginTop: 16,
    paddingHorizontal: 8,
  },
  toolBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  toolLabel: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansMedium,
  },
  galleryRow: {
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 4,
  },
  gallerySquare: {
    width: 86,
    height: 86,
    borderRadius: 20,
    backgroundColor: GALLERY_BG,
    borderWidth: 1,
    borderColor: '#6B6B6B',
    overflow: 'hidden',
  },
  galleryThumb: {
    width: '100%',
    height: '100%',
  },
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    marginHorizontal: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#1A1A1A',
  },
  audioIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  effectIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: PURPLE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedBadge: {
    position: 'absolute',
    right: 10,
    bottom: 12,
    minWidth: 42,
    height: 32,
    borderRadius: 8,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  speedBadgeText: {
    color: BLACK,
    fontSize: 15,
    fontFamily: fonts2026.sansBold,
  },
  audioInfo: {
    flex: 1,
  },
  audioTitle: {
    color: WHITE,
    fontSize: 15,
    fontFamily: fonts2026.sansSemiBold,
  },
  audioArtist: {
    color: GRAY,
    fontSize: 12,
    fontFamily: fonts2026.sans,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 4,
    height: 16,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: RED,
  },
  audioRemove: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaText: {
    color: GRAY,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    fontFamily: fonts2026.sans,
  },
  errorText: {
    color: RED,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
    fontFamily: fonts2026.sansMedium,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  galleryIconBtn: {
    width: 50,
    height: 50,
    borderRadius: 12,
    backgroundColor: GALLERY_ICON_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: WHITE,
    borderWidth: 3,
    borderColor: BLACK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: WHITE,
    borderWidth: 2,
    borderColor: BLACK,
  },
  captureRecording: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: RED,
    borderColor: RED,
  },
  nextBtn: {
    minWidth: 92,
    height: 46,
    borderRadius: 23,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  nextText: {
    color: WHITE,
    fontSize: 18,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  speedCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 18,
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 10,
  },
  speedTitle: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
    marginBottom: 8,
  },
  speedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  speedRowActive: {
    backgroundColor: '#2A2A2A',
  },
  speedText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansMedium,
  },
  speedTextActive: {
    color: BLUE,
  },
  discardCard: {
    width: '100%',
    maxWidth: 330,
    borderRadius: 18,
    backgroundColor: '#1A1A1A',
    padding: 20,
    gap: 12,
  },
  discardTitle: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  keepBtn: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#6B7280',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
  discardBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discardText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
});
