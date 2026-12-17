/**
 * Esogram STORY — CAMERA Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X                        flash ⚙ │  black background
 *   │                                  │
 *   │   ┌──────────────────────────┐   │
 *   │   │      (camera icon)       │   │  BIG GRAY PREVIEW BOX ONLY
 *   │   │      Camera Preview      │   │  (no live camera picture here)
 *   │   └──────────────────────────┘   │
 *   │      Post   Story   Reel         │  Story selected, white + underline
 *   │  [gallery]   (capture)   (flip)  │
 *   │   [+ Your Story]  [☆ Close Friends]│
 *   └──────────────────────────────────┘
 *
 * No real photos on screen: the preview is a gray box and the gallery
 * thumbnail is a gray square. Behind the box a camera is still used so that
 * the controls work:
 *
 *  - Tap Capture = take a photo. Hold Capture = record a video up to 60s.
 *  - Tap the gallery square = open the phone library and pick a photo/video.
 *  - Tap Flip = switch front / back camera.
 *  - Tap Flash = OFF -> AUTO -> ON.
 *  - After capture or pick -> go to /story/editor with the media.
 *  - Tap X = close the camera, go back to Home, discard the draft.
 *
 * storyMedia = { uri, type: 'photo' | 'video', duration }
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { toPickedMedia } from '@/lib/uploads';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts2026 } from '../theme/fonts2026';

export type StoryMedia = {
  uri: string;
  type: 'photo' | 'video';
  duration: number;
};

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const MUTED = '#8E8E8E';
const BLUE = '#0095F6';
const PREVIEW_BG = '#1E1E1E';
const PREVIEW_BORDER = '#3A3A3A';
const PHOTO_DURATION_MS = 5000;
const VIDEO_FALLBACK_MS = 5000;
const MAX_VIDEO_SECONDS = 60;

function haptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export default function StoryCamera() {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [flashMode, setFlashMode] = useState<'off' | 'auto' | 'on'>('off');
  const [videoMode, setVideoMode] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [audience, setAudience] = useState<'everyone' | 'close_friends'>('everyone');
  const [notice, setNotice] = useState<string | null>(null);

  const cameraRef = useRef<CameraView>(null);
  const holdTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const recordingRef = useRef(false);
  const pendingRecord = useRef(false);
  const shortPress = useRef(true);
  const didRecord = useRef(false);
  const photoPending = useRef(false);

  // Ask for camera access once, without blocking the layout.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  useEffect(
    () => () => {
      if (holdTimeout.current) clearTimeout(holdTimeout.current);
      if (recordTimer.current) clearInterval(recordTimer.current);
    },
    [],
  );

  /** Opens the Story Editor with storyMedia attached. */
  const openEditor = useCallback(
    (media: StoryMedia) => {
      const query = [
        `uri=${encodeURIComponent(media.uri)}`,
        `kind=${media.type}`,
        `duration=${media.duration}`,
        `audience=${audience}`,
      ].join('&');
      router.push(`/story/editor?${query}` as never);
    },
    [audience],
  );

  const capturePhoto = useCallback(async () => {
    if (!cameraRef.current || busy) {
      photoPending.current = false;
      return;
    }
    setBusy(true);
    haptic();
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      if (photo?.uri) {
        openEditor({ uri: photo.uri, type: 'photo', duration: PHOTO_DURATION_MS });
      } else {
        setNotice('The shutter did not return a photo.');
      }
    } catch {
      setNotice('Camera is not ready yet. You can still pick from the gallery.');
    } finally {
      setBusy(false);
      photoPending.current = false;
    }
  }, [busy, openEditor]);

  const requestPhoto = useCallback(() => {
    if (photoPending.current) return;
    if (!permission?.granted || !cameraRef.current) {
      setNotice('Turn on camera access to take a photo, or pick from the gallery.');
      return;
    }
    photoPending.current = true;
    void capturePhoto();
  }, [capturePhoto, permission]);

  const beginRecording = useCallback(async () => {
    if (!cameraRef.current || recordingRef.current) return;
    recordingRef.current = true;
    didRecord.current = true;
    startedAt.current = Date.now();
    setRecording(true);
    setNotice(null);
    haptic();
    recordTimer.current = setInterval(() => {
      setRecordSeconds(Math.min(MAX_VIDEO_SECONDS, (Date.now() - startedAt.current) / 1000));
    }, 100);
    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: MAX_VIDEO_SECONDS });
      if (recordTimer.current) clearInterval(recordTimer.current);
      const seconds = Math.min(
        MAX_VIDEO_SECONDS,
        Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
      );
      setRecordSeconds(0);
      recordingRef.current = false;
      recordingRef.current = false;
      setRecording(false);
      setVideoMode(false);
      if (video?.uri) {
        openEditor({ uri: video.uri, type: 'video', duration: seconds * 1000 });
      }
    } catch {
      if (recordTimer.current) clearInterval(recordTimer.current);
      recordingRef.current = false;
      setRecording(false);
      setVideoMode(false);
      setRecordSeconds(0);
      setNotice('Recording stopped.');
    }
  }, [openEditor]);

  const onPressInCapture = useCallback(() => {
    if (busy) return;
    startedAt.current = Date.now();
    shortPress.current = true;
    didRecord.current = false;
    pendingRecord.current = false;
    photoPending.current = false;
    holdTimeout.current = setTimeout(() => {
      shortPress.current = false;
      if (!permission?.granted || !cameraRef.current) {
        setNotice('Turn on camera access to record a video, or pick from the gallery.');
        return;
      }
      pendingRecord.current = true;
      setVideoMode(true);
    }, 320);
  }, [busy, permission]);

  const onPressOutCapture = useCallback(() => {
    if (holdTimeout.current) clearTimeout(holdTimeout.current);
    if (recordingRef.current) {
      cameraRef.current?.stopRecording();
      return;
    }
    if (pendingRecord.current) {
      // Hold was too short for the camera to switch to video: cancel it.
      if (shortPress.current) {
        pendingRecord.current = false;
        setVideoMode(false);
        requestPhoto();
      } else {
        pendingRecord.current = false;
        setVideoMode(false);
        if (!didRecord.current) requestPhoto();
      }
      shortPress.current = true;
      return;
    }
    if (!didRecord.current) requestPhoto();
    shortPress.current = true;
  }, [requestPhoto]);

  const flip = useCallback(() => {
    haptic();
    setFacing((value) => (value === 'back' ? 'front' : 'back'));
  }, []);

  const cycleFlash = useCallback(() => {
    haptic();
    setFlashMode((value) => (value === 'off' ? 'auto' : value === 'auto' ? 'on' : 'off'));
  }, []);

  const pickFromLibrary = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.9,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const isVideo = asset.type === 'video' || (asset.duration ?? 0) > 0;
      const duration = isVideo ? Math.max(1000, toPickedMedia(asset, 'video').durationMs ?? VIDEO_FALLBACK_MS) : PHOTO_DURATION_MS;
      openEditor({ uri: asset.uri, type: isVideo ? 'video' : 'photo', duration });
    } catch {
      setNotice('Could not open the library.');
    }
  }, [openEditor]);

  const closeCamera = useCallback(() => {
    if (recordingRef.current) cameraRef.current?.stopRecording();
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  }, []);

  const flashIcon: keyof typeof Ionicons.glyphMap =
    flashMode === 'off' ? 'flash-outline' : flashMode === 'auto' ? 'flash-outline' : 'flash';

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + 8 }]}>
      {/* Hidden capture camera: the screen shows the gray preview box only. */}
      {permission?.granted ? (
        <CameraView
          ref={cameraRef}
          style={styles.hiddenCamera}
          facing={facing}
          flash={flashMode}
          mode={videoMode ? 'video' : 'picture'}
          onCameraReady={() => {
            if (pendingRecord.current) {
              pendingRecord.current = false;
              void beginRecording();
            }
          }}
        />
      ) : null}

      {/* Top bar: X close, flash, settings gear */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={closeCamera}
          accessibilityRole="button"
          accessibilityLabel="Close camera and discard draft">
          <Ionicons name="close" size={32} color={WHITE} />
        </Pressable>
        <View style={styles.topRight}>
          <Pressable
            style={styles.topBtn}
            onPress={cycleFlash}
            accessibilityRole="button"
            accessibilityLabel={`Flash ${flashMode}, tap to change`}>
            <Ionicons name={flashIcon} size={28} color={WHITE} />
            {flashMode !== 'off' ? (
              <Text style={styles.flashBadge}>{flashMode === 'auto' ? 'A' : 'ON'}</Text>
            ) : null}
          </Pressable>
          <Pressable
            style={styles.topBtn}
            onPress={() => router.push('/story/settings' as never)}
            accessibilityRole="button"
            accessibilityLabel="Story camera settings">
            <Ionicons name="settings-outline" size={28} color={WHITE} />
          </Pressable>
        </View>
      </View>

      {/* Big gray camera preview box */}
      <View style={styles.middle}>
        <View style={styles.previewBox}>
          <Ionicons name="camera-outline" size={64} color={MUTED} />
          <Text style={styles.previewText}>Camera Preview</Text>
          {recording ? (
            <View style={styles.recordingPill}>
              <View style={styles.recordingDot} />
              <Text style={styles.recordingText}>
                {Math.min(MAX_VIDEO_SECONDS, Math.floor(recordSeconds))}s / {MAX_VIDEO_SECONDS}s
              </Text>
            </View>
          ) : null}
          {busy ? (
            <View style={styles.busyOverlay}>
              <ActivityIndicator color={WHITE} />
            </View>
          ) : null}
        </View>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      </View>

      {/* Mode selector: Post - Story (selected) - Reel */}
      <View style={styles.modeRow}>
        <Pressable
          style={styles.modeBtn}
          onPress={() => router.push('/create/select' as never)}
          accessibilityRole="button"
          accessibilityLabel="Post mode">
          <Text style={styles.modeText}>Post</Text>
        </Pressable>
        <Pressable
          style={styles.modeBtn}
          onPress={() => {}}
          accessibilityRole="tab"
          accessibilityState={{ selected: true }}
          accessibilityLabel="Story mode, selected">
          <Text style={[styles.modeText, styles.modeTextActive]}>Story</Text>
          <View style={styles.modeUnderline} />
        </Pressable>
        <Pressable
          style={styles.modeBtn}
          onPress={() => router.push('/create/reel' as never)}
          accessibilityRole="button"
          accessibilityLabel="Reel mode">
          <Text style={styles.modeText}>Reel</Text>
        </Pressable>
      </View>

      {/* Capture row: gallery gray square, big white capture, flip */}
      <View style={styles.captureRow}>
        <Pressable
          style={styles.galleryBox}
          onPress={() => void pickFromLibrary()}
          accessibilityRole="button"
          accessibilityLabel="Open phone gallery">
          <Ionicons name="image-outline" size={28} color={WHITE} />
        </Pressable>

        <Pressable
          style={styles.captureOuter}
          onPressIn={onPressInCapture}
          onPressOut={onPressOutCapture}
          accessibilityRole="button"
          accessibilityLabel="Take a photo, hold to record a video">
          <View style={[styles.captureInner, recording ? styles.captureInnerRecording : null]} />
        </Pressable>

        <Pressable
          style={styles.flipBtn}
          onPress={flip}
          accessibilityRole="button"
          accessibilityLabel={`Switch to the ${facing === 'back' ? 'front' : 'back'} camera`}>
          <Ionicons name="camera-reverse-outline" size={30} color={WHITE} />
        </Pressable>
      </View>

      {/* Bottom pills: + Your Story, Star Close Friends */}
      <View style={styles.pillsRow}>
        <Pressable
          style={[styles.pill, audience === 'everyone' ? styles.pillActive : null]}
          onPress={() => setAudience('everyone')}
          accessibilityRole="button"
          accessibilityState={{ selected: audience === 'everyone' }}
          accessibilityLabel="Your Story">
          <View style={styles.pillIconCircle}>
            <Ionicons name="add" size={20} color={WHITE} />
          </View>
          <Text style={styles.pillText}>Your Story</Text>
        </Pressable>
        <Pressable
          style={[styles.pill, audience === 'close_friends' ? styles.pillActive : null]}
          onPress={() => setAudience('close_friends')}
          accessibilityRole="button"
          accessibilityState={{ selected: audience === 'close_friends' }}
          accessibilityLabel="Close Friends story">
          <View style={styles.pillIconCircle}>
            <Ionicons name="star-outline" size={18} color={WHITE} />
          </View>
          <Text style={styles.pillText}>Close Friends</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BLACK,
    paddingHorizontal: 16,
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
    justifyContent: 'space-between',
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  flashBadge: {
    position: 'absolute',
    right: 2,
    bottom: 6,
    color: WHITE,
    fontSize: 9,
    fontFamily: fonts2026.sansBold,
  },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  previewBox: {
    width: '86%',
    maxWidth: 420,
    aspectRatio: 0.68,
    borderRadius: 18,
    backgroundColor: PREVIEW_BG,
    borderWidth: 1,
    borderColor: PREVIEW_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  previewText: {
    color: MUTED,
    fontSize: 22,
    fontFamily: fonts2026.sans,
  },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 18,
  },
  recordingPill: {
    position: 'absolute',
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF3B30',
  },
  recordingText: {
    color: WHITE,
    fontSize: 13,
    fontFamily: fonts2026.sansMedium,
  },
  notice: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 12,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 34,
    marginBottom: 14,
  },
  modeBtn: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  modeText: {
    color: MUTED,
    fontSize: 18,
    fontFamily: fonts2026.sansMedium,
  },
  modeTextActive: {
    color: WHITE,
    fontFamily: fonts2026.sansBold,
  },
  modeUnderline: {
    width: 26,
    height: 2,
    borderRadius: 1,
    backgroundColor: WHITE,
    marginTop: 4,
  },
  captureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    marginBottom: 18,
  },
  galleryBox: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#3A3A3A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 4,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureInner: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: WHITE,
  },
  captureInnerRecording: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#FF3B30',
  },
  flipBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#4A4A4A',
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#4A4A4A',
    backgroundColor: '#121212',
  },
  pillActive: {
    borderColor: WHITE,
    backgroundColor: '#1F1F1F',
  },
  pillIconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    color: WHITE,
    fontSize: 15,
    fontFamily: fonts2026.sansMedium,
  },
});
