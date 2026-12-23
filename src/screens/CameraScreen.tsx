/**
 * Camera - November 2026.
 *
 * Full-screen 9:16 CameraView.
 * Top: [X] [Flash] [Flip] [Timer 3s/10s] [Speed 0.5x/1x/2x] [LOG]
 * Side: [Filters] [LUT] [Green Screen]
 * Bottom: capture + gallery thumb
 *
 * Tap takes a photo. Hold records a video. The capture opens the shared editor
 * straight away; there is no Ready-to-edit page or mode selector.
 */
import { Ionicons } from '@expo/vector-icons';
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraType,
  type FlashMode,
} from 'expo-camera';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { getGalleryAssets } from '@/src/lib/galleryLibrary';
import { loadSession } from '@/lib/session';
import { fetchEffects, toggleEffectSave, type EffectItem } from '@/src/lib/effects';
import { parseEffectParams, scaleEffectParams } from '@/src/lib/effectRenderer';
import { CameraEffectsUI } from '@/src/components/CameraEffectsUI';
import { EffectPreviewOverlay } from '@/src/components/EffectPreviewOverlay';
import { Slider } from '../components/Slider';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { track } from '@/lib/diagnostics';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MediaGalleryPicker from '../components/MediaGalleryPicker';
import type { RootStackScreenProps } from '../navigation/types';
import { clearCreateAudioPreset, getCreateAudioPreset } from '../navigation/createFlow';
import { SAFE_ZONE, colors, radius, TOUCH } from '../theme';
import type { CreateMode, MediaAsset } from '../types/create';
import { formatDuration } from '../utils/format';

type CaptureMode = 'picture' | 'video';
const MIN_RECORD_SECONDS = 1;
const REEL_MAX_SECONDS = 180; // 3 minutes in 2026
const SHORT_MAX_SECONDS = 60;

const FILTER_LOOKS: { name: string; color: string; opacity: number }[] = [
  { name: 'None', color: 'transparent', opacity: 0 },
  { name: 'Warm', color: '#FFAA5A', opacity: 0.16 },
  { name: 'Cool', color: '#5AA0FF', opacity: 0.16 },
  { name: 'Mono', color: '#808080', opacity: 0.32 },
];

const LUT_LOOKS: { name: string; color: string; opacity: number }[] = [
  { name: 'None', color: 'transparent', opacity: 0 },
  { name: 'Film', color: '#FFC88C', opacity: 0.14 },
  { name: 'Teal', color: '#00BEB4', opacity: 0.16 },
  { name: 'Noir', color: '#14141E', opacity: 0.4 },
];

function captureFromParam(mode: CreateMode | undefined): CaptureMode {
  return mode === 'post' || mode === undefined ? 'picture' : 'video';
}

function SafeZoneOverlay() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.zoneTop} />
      <View style={styles.zoneBottom} />
      <View style={styles.zoneLeft} />
      <View style={styles.zoneRight} />
    </View>
  );
}

/** 36 dots around the capture button; the red ones show recording progress. */
function RecordingRing({ progress }: { progress: number }) {
  const active = Math.round(Math.max(0, Math.min(1, progress)) * 36);
  return (
    <View pointerEvents="none" style={styles.ring}>
      {Array.from({ length: 36 }).map((_, index) => (
        <View
          key={index}
          style={[styles.ringSlot, { transform: [{ rotate: `${index * 10}deg` }] }]}>
          <View style={[styles.ringDot, index < active ? styles.ringDotOn : null]} />
        </View>
      ))}
    </View>
  );
}

export default function CameraScreen({ navigation, route }: RootStackScreenProps<'Camera'>) {
  const insets = useSafeAreaInsets();
  const { effectId: initialEffectParam } = useLocalSearchParams<{ effectId?: string }>();
  // "Use audio" sends a sound into this picker; it travels on to the editor.
  // selectedEffectId is separate state so changing effects never clears audio.
  const audioPreset = getCreateAudioPreset();
  useEffect(() => () => clearCreateAudioPreset(), []);
  const [effects, setEffects] = useState<EffectItem[]>([]);
  const [token, setToken] = useState('');
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [effectIntensity, setEffectIntensity] = useState(1);
  const preselectedEffectRef = useRef(false);
  const effectsRef = useRef<EffectItem[]>([]);
  useEffect(() => {
    effectsRef.current = effects;
  }, [effects]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = (await loadSession().catch(() => null)) ?? '';
        if (!active) return;
        setToken(token);
        const items = await fetchEffects({ token });
        if (!active) return;
        setEffects(items);
        const wanted = typeof initialEffectParam === 'string' ? initialEffectParam.trim() : '';
        if (wanted && !preselectedEffectRef.current) {
          preselectedEffectRef.current = true;
          const match = items.find((item) => item.id === wanted || item.slug === wanted);
          if (match) setSelectedEffectId(match.id);
        }
      } catch {
        // Effects are optional; the camera still works without them.
      }
    })();
    return () => {
      active = false;
    };
  }, [initialEffectParam]);

  const onToggleEffectSave = async (id: string) => {
    const previous = effectsRef.current;
    setEffects((current) =>
      current.map((item) => (item.id === id ? { ...item, is_saved: !item.is_saved } : item))
    );
    try {
      const result = await toggleEffectSave(id, token);
      setEffects((current) =>
        current.map((item) => (item.id === id ? { ...item, is_saved: result.saved } : item))
      );
    } catch {
      setEffects(previous);
    }
  };
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicrophonePermission] = useMicrophonePermissions();

  const storyMode = route.params?.mode === 'story';
  const [captureMode, setCaptureMode] = useState<CaptureMode>(() => captureFromParam(route.params?.mode));
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [timer, setTimer] = useState<0 | 3 | 10>(0);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const [logMode, setLogMode] = useState(false);
  const [filterIndex, setFilterIndex] = useState(0);
  const [lutIndex, setLutIndex] = useState(0);
  const [greenScreen, setGreenScreen] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [galleryUri, setGalleryUri] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(true);

  const cameraRef = useRef<CameraView>(null);
  const startedAt = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingRef = useRef(false);
  const busyRef = useRef(false);
  const holdRef = useRef(false);
  const mountedRef = useRef(true);
  const lastReleaseRef = useRef(0);
  const askedRef = useRef(false);
  const captureModeRef = useRef<CaptureMode>(captureMode);
  const cameraReadyRef = useRef(false);
  const pendingVideoRef = useRef(false);
  const pendingPhotoRef = useRef(false);

  const isVideo = captureMode === 'video';
  const maxSeconds = route.params?.mode === 'reel' ? REEL_MAX_SECONDS : SHORT_MAX_SECONDS;
  const filterLook = FILTER_LOOKS[filterIndex % FILTER_LOOKS.length];
  const lutLook = LUT_LOOKS[lutIndex % LUT_LOOKS.length];
  const selectedEffect = effects.find((item) => item.id === selectedEffectId) ?? null;
  const parsedEffectParams = useMemo(
    () => parseEffectParams(selectedEffect?.params_json),
    [selectedEffect?.params_json],
  );
  const scaledEffectParams = useMemo(
    () => scaleEffectParams(parsedEffectParams, effectIntensity),
    [parsedEffectParams, effectIntensity],
  );
  const effectParamsSnapshot = useMemo(
    () => (selectedEffect ? JSON.stringify({ ...scaledEffectParams, intensity: Math.round(effectIntensity * 100) }) : null),
    [selectedEffect, scaledEffectParams, effectIntensity],
  );

  /* ------------------------------ Lifecycle ------------------------------- */

  useEffect(() => {
    mountedRef.current = true;
    const camera = cameraRef.current;
    track('camera_opened');
    return () => {
      mountedRef.current = false;
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (recordTimer.current) clearInterval(recordTimer.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
      if (recordingRef.current) camera?.stopRecording();
    };
  }, []);

  // Background: stop timers, hold-to-record and the camera preview so the
  // hardware is released. Return: reopen the camera once, asynchronously, with
  // no reload of the screen.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        if (resumeTimer) clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => {
          resumeTimer = null;
          if (AppState.currentState === 'active' && mountedRef.current) setAppActive(true);
        }, 200);
        return;
      }
      if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
      setAppActive(false);
      if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
      if (countdownTimer.current) { clearInterval(countdownTimer.current); countdownTimer.current = null; }
      if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null; }
      holdRef.current = false;
      setCountdown(null);
      if (recordingRef.current) {
        recordingRef.current = false;
        busyRef.current = false;
        try { cameraRef.current?.stopRecording(); } catch { /* Camera already closing. */ }
        setRecording(false);
      }
      track('camera_background');
    });
    return () => {
      subscription.remove();
      if (resumeTimer) clearTimeout(resumeTimer);
    };
  }, []);

  // Ask for camera and microphone once, when the screen opens. The camera
  // still opens when only the camera is allowed; the microphone is asked in
  // the same pass and only blocks video recording.
  useEffect(() => {
    if (askedRef.current) return;
    if (cameraPermission && micPermission) {
      if (!cameraPermission.granted && cameraPermission.canAskAgain) {
        askedRef.current = true;
        void requestCameraPermission().then(() => {
          if (!micPermission.granted && micPermission.canAskAgain) void requestMicrophonePermission();
        });
      } else if (!micPermission.granted && micPermission.canAskAgain) {
        askedRef.current = true;
        void requestMicrophonePermission();
      }
    }
  }, [cameraPermission, micPermission, requestCameraPermission, requestMicrophonePermission]);

  // Newest gallery photo for the bottom-left thumbnail.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const permission = await MediaLibrary.getPermissionsAsync(false, ['photo', 'video']);
        if (!permission.granted) return;
        const page = await getGalleryAssets({
          first: 1,
          mediaType: ['photo'],
        });
        if (alive) setGalleryUri(page.assets[0]?.uri ?? null);
      } catch {
        // No thumbnail without library access.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    captureModeRef.current = captureMode;
    cameraReadyRef.current = false;
  }, [captureMode]);

  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(null), 1900);
    return () => clearTimeout(id);
  }, [hint]);

  /* ------------------------------ Countdown ------------------------------- */

  const cancelCountdown = () => {
    if (countdownTimer.current) clearInterval(countdownTimer.current);
    countdownTimer.current = null;
    setCountdown(null);
  };

  const runCountdown = (action: () => void) => {
    if (timer === 0) {
      action();
      return;
    }
    let left: number = timer;
    setCountdown(left);
    countdownTimer.current = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        if (countdownTimer.current) clearInterval(countdownTimer.current);
        countdownTimer.current = null;
        setCountdown(null);
        action();
        return;
      }
      setCountdown(left);
    }, 1000);
  };

  const openEditorWithAsset = (asset: MediaAsset, videoSpeed = 1) => {
    navigation.replace('Editor', {
      assets: [asset],
      type: asset.type === 'video' ? 'reel' : 'post',
      speed: asset.type === 'video' ? videoSpeed : 1,
      direct: true,
      storyMode,
      audio: audioPreset ?? undefined,
      effectId: selectedEffectId,
      effectParamsSnapshot,
    });
  };

  /* ------------------------------- Photo ---------------------------------- */

  const takePhoto = async () => {
    if (!cameraRef.current || busyRef.current) return;
    busyRef.current = true;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      if (photo?.uri && mountedRef.current) {
        setGalleryUri(photo.uri);
        setHint(null);
        openEditorWithAsset({
          id: `camera-${Date.now()}`,
          uri: photo.uri,
          type: 'photo',
          width: photo.width || 1080,
          height: photo.height || 1920,
          duration: 0,
          creationTime: Date.now(),
          isLog: logMode,
        });
      }
    } catch {
      if (mountedRef.current) Alert.alert('Camera', 'Could not take the photo. Try again.');
    } finally {
      busyRef.current = false;
    }
  };

  /* ------------------------------- Video ---------------------------------- */

  const startRecording = async () => {
    if (!cameraRef.current || recordingRef.current || busyRef.current) return;
    if (!micPermission?.granted) {
      setHint('Microphone permission is needed to record video.');
      return;
    }
    const limit = route.params?.mode === 'reel' ? REEL_MAX_SECONDS : SHORT_MAX_SECONDS;
    const log = logMode;
    recordingRef.current = true;
    setRecording(true);
    setRecordSeconds(0);
    setHint(null);
    startedAt.current = Date.now();

    recordTimer.current = setInterval(() => {
      const elapsed = (Date.now() - startedAt.current) / 1000;
      setRecordSeconds(Math.min(limit, elapsed));
      if (elapsed >= limit) cameraRef.current?.stopRecording();
    }, 100);

    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: limit });
      const elapsed = (Date.now() - startedAt.current) / 1000;
      if (video?.uri && mountedRef.current) {
        if (elapsed < MIN_RECORD_SECONDS) {
          Alert.alert('Too short', 'Hold the capture button to record a video.');
        } else {
          setGalleryUri(video.uri);
          setHint(null);
          openEditorWithAsset({
            id: `camera-${Date.now()}`,
            uri: video.uri,
            type: 'video',
            duration: Math.min(elapsed, limit),
            width: 1080,
            height: 1920,
            creationTime: Date.now(),
            isLog: log,
          }, speed);
        }
      }
    } catch {
      // Recording was cancelled or the camera was busy.
    } finally {
      recordingRef.current = false;
      if (recordTimer.current) {
        clearInterval(recordTimer.current);
        recordTimer.current = null;
      }
      if (mountedRef.current) {
        setRecording(false);
        setRecordSeconds(0);
      }
    }
  };

  // Tap takes a photo. Hold records a video. Switching capture type rebinds
  // the camera, so the pending action runs when the camera is ready again.
  const onCameraReady = () => {
    cameraReadyRef.current = true;
    if (pendingVideoRef.current && holdRef.current && !recordingRef.current) {
      pendingVideoRef.current = false;
      lightHaptic();
      runCountdown(() => {
        if (holdRef.current && !recordingRef.current) void startRecording();
      });
      return;
    }
    if (pendingPhotoRef.current) {
      pendingPhotoRef.current = false;
      lightHaptic();
      runCountdown(() => { void takePhoto(); });
    }
  };

  const onCapturePressIn = () => {
    if (busyRef.current || recordingRef.current) return;
    holdRef.current = true;
    holdTimer.current = setTimeout(() => {
      if (!holdRef.current) return;
      if (captureModeRef.current === 'video') {
        lightHaptic();
        runCountdown(() => {
          if (holdRef.current && !recordingRef.current) void startRecording();
        });
        return;
      }
      pendingVideoRef.current = true;
      setCaptureMode('video');
    }, 250);
  };

  const onCapturePressOut = () => {
    holdRef.current = false;
    pendingVideoRef.current = false;
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (recordingRef.current) {
      lastReleaseRef.current = Date.now();
      cameraRef.current?.stopRecording();
      return;
    }
    cancelCountdown();
  };

  const onCapturePress = () => {
    if (recordingRef.current || busyRef.current) return;
    if (Date.now() - lastReleaseRef.current < 500) return;
    if (captureModeRef.current === 'video') {
      pendingPhotoRef.current = true;
      setCaptureMode('picture');
      return;
    }
    lightHaptic();
    runCountdown(() => { void takePhoto(); });
  };

  /* ------------------------------- Gallery -------------------------------- */

  /** Picked gallery items open the shared editor at once. */
  const applyPickedAssets = (picked: MediaAsset[]) => {
    if (picked.length === 0) return;
    setPickerOpen(false);
    const hasVideo = picked.some((asset) => asset.type === 'video');
    const hasPhoto = picked.some((asset) => asset.type !== 'video');
    if (hasVideo && hasPhoto && !storyMode) {
      setHint('Choose only photos or only videos.');
      return;
    }
    setGalleryUri(picked[0].uri);
    setHint(null);
    navigation.replace('Editor', {
      assets: picked,
      type: hasPhoto ? 'post' : 'reel',
      direct: true,
      storyMode,
      audio: audioPreset ?? undefined,
      effectId: selectedEffectId,
      effectParamsSnapshot,
    });
  };

  /** Keeps a multiple pick to photos only or videos only. */
  const validatePick = (picked: MediaAsset[]): string | null => {
    const hasVideo = picked.some((asset) => asset.type === 'video');
    const hasPhoto = picked.some((asset) => asset.type !== 'video');
    return hasVideo && hasPhoto && !storyMode ? 'Choose only photos or only videos.' : null;
  };

  /** Picks photos or videos. Multi-select can add up to 10 photos to the editor. */
  const openGallery = async () => {
    if (Platform.OS !== 'web') {
      setPickerOpen(true);
      return;
    }
    const multiple = !storyMode;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 1,
        allowsMultipleSelection: multiple,
        selectionLimit: multiple ? 10 : 1,
        orderedSelection: multiple,
      });
      if (result.canceled || !result.assets?.length) return;
      applyPickedAssets(
        result.assets.map((asset, index) => ({
          id: `camera-${Date.now()}-${index}`,
          uri: asset.uri,
          type: asset.type === 'video' ? 'video' : 'photo',
          width: asset.width || 1080,
          height: asset.height || 1920,
          duration: Math.max(0, (asset.duration ?? 0) / 1000),
          creationTime: Date.now(),
          isLog: false,
        }))
      );
    } catch {
      setHint('Could not open your gallery. Try again.');
    }
  };

  /* ------------------------------- Render --------------------------------- */

  if (!cameraPermission) {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={colors.text} />
        <Text style={styles.hintText}>Starting the camera…</Text>
      </View>
    );
  }

  if (!cameraPermission.granted) {
    const canAsk = cameraPermission.canAskAgain;
    const ask = async () => {
      if (!canAsk) {
        await Linking.openSettings();
        return;
      }
      await requestCameraPermission();
      if (micPermission && !micPermission.granted && micPermission.canAskAgain) {
        await requestMicrophonePermission();
      }
    };
    return (
      <View style={[styles.root, styles.center]}>
        <Ionicons name="camera-outline" size={52} color={colors.text} />
        <Text style={styles.permTitle}>Allow Esogram to use your camera</Text>
        <Text style={styles.permText}>The camera takes your photos and videos. The microphone records sound for video.</Text>
        <TouchableOpacity style={styles.permBtn} onPress={() => void ask()}>
          <Text style={styles.permBtnText}>{canAsk ? 'Allow camera' : 'Open Settings'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.permCancel}>
          <Text style={styles.permCancelText}>Not now</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (pickerOpen) {
    return (
      <MediaGalleryPicker
        allowMultiple={!storyMode}
        maxSelect={10}
        onClose={() => setPickerOpen(false)}
        onPick={applyPickedAssets}
        validate={validatePick}
      />
    );
  }

  const progress = maxSeconds > 0 ? recordSeconds / maxSeconds : 0;

  return (
    <View style={styles.root}>
          <CameraView
            ref={cameraRef}
            active={appActive}
            style={StyleSheet.absoluteFill}
            facing={facing}
            flash={isVideo ? (flash === 'on' ? 'on' : 'off') : flash}
            mode={captureMode}
            onCameraReady={onCameraReady}
            mirror={facing === 'front'}
          />

          {/* Look overlays */}
          {filterLook.opacity > 0 ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: filterLook.color, opacity: filterLook.opacity }]}
            />
          ) : null}
          {lutLook.opacity > 0 ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: lutLook.color, opacity: lutLook.opacity }]}
            />
          ) : null}
          <EffectPreviewOverlay effect={selectedEffect} intensity={effectIntensity} />
          {greenScreen ? (
            <View pointerEvents="none" style={styles.greenScreenFrame}>
              <Text style={styles.greenScreenLabel}>Green Screen ON</Text>
            </View>
          ) : null}
          {recording ? <SafeZoneOverlay /> : null}

      {/* Top bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity
          style={styles.topIcon}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Close camera">
          <Ionicons name="close" size={25} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.topSpacer} />
        <TouchableOpacity
          style={styles.topIcon}
          onPress={() => setFlash((current) => (current === 'off' ? 'auto' : current === 'auto' ? 'on' : 'off'))}
          accessibilityRole="button"
          accessibilityLabel={`Flash ${flash}`}>
          <Ionicons
            name={flash === 'off' ? 'flash-off' : flash === 'auto' ? 'flash-outline' : 'flash'}
            size={21}
            color={flash === 'auto' ? '#FFD600' : colors.text}
          />
          <Text style={styles.topLabel}>{flash === 'off' ? 'Off' : flash === 'auto' ? 'Auto' : 'On'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.topIcon}
          onPress={() => setFacing((current) => (current === 'back' ? 'front' : 'back'))}
          accessibilityRole="button"
          accessibilityLabel="Flip camera">
          <Ionicons name="camera-reverse-outline" size={22} color={colors.text} />
          <Text style={styles.topLabel}>Flip</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.topIcon}
          onPress={() => setTimer((current) => (current === 0 ? 3 : current === 3 ? 10 : 0))}
          accessibilityRole="button"
          accessibilityLabel={timer === 0 ? 'Timer off' : `Timer ${timer} seconds`}>
          <Ionicons name="timer-outline" size={21} color={timer === 0 ? colors.text : colors.primary} />
          <Text style={[styles.topLabel, timer !== 0 ? styles.topLabelActive : null]}>
            {timer === 0 ? 'Timer' : `${timer}s`}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.topIcon}
          onPress={() => setSpeed((current) => (current === 0.5 ? 1 : current === 1 ? 2 : 0.5))}
          accessibilityRole="button"
          accessibilityLabel={`Speed ${speed}x`}>
          <Ionicons name="speedometer-outline" size={21} color={speed === 1 ? colors.text : colors.primary} />
          <Text style={[styles.topLabel, speed !== 1 ? styles.topLabelActive : null]}>{speed}x</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.logChip, logMode ? styles.logChipOn : null]}
          onPress={() => setLogMode((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ selected: logMode }}
          accessibilityLabel="Log video mode">
          <Text style={[styles.logChipText, logMode ? styles.logChipTextOn : null]}>LOG</Text>
        </TouchableOpacity>
      </View>

      {/* Sound chosen on an audio page, carried into the editor */}
      {audioPreset ? (
        <View style={[styles.audioChip, { top: insets.top + 74 }]} pointerEvents="none">
          <Ionicons name="musical-note" size={12} color={colors.text} />
          <Text style={styles.audioChipText} numberOfLines={1}>
            {audioPreset.isOriginal ? 'Original audio' : audioPreset.title}
            {audioPreset.artist ? ` · ${audioPreset.artist}` : ''}
          </Text>
        </View>
      ) : null}

      {/* Recording indicator */}
      {recording ? (
        <View style={[styles.recordPill, { top: insets.top + 74 }]} pointerEvents="none">
          <View style={styles.recordDot} />
          <Text style={styles.recordText}>
            {formatDuration(recordSeconds)} / {formatDuration(maxSeconds)}
          </Text>
          {logMode ? <Text style={styles.recordLog}>LOG</Text> : null}
        </View>
      ) : null}

      {/* Countdown */}
      {countdown !== null ? (
        <View pointerEvents="none" style={styles.countdownWrap}>
          <Text style={styles.countdownText}>{countdown}</Text>
        </View>
      ) : null}

      {/* Hint */}
      {hint ? (
        <View style={[styles.hintPill, { bottom: insets.bottom + 210 }]} pointerEvents="none">
          <Text style={styles.hintText}>{hint}</Text>
        </View>
      ) : null}

      {/* Side tools: Filters, LUT, Green Screen */}
      <View style={[styles.sideTools, { top: insets.top + 110 }]}>
        <TouchableOpacity
          style={styles.sideBtn}
          onPress={() => setFilterIndex((index) => (index + 1) % FILTER_LOOKS.length)}
          accessibilityRole="button"
          accessibilityLabel={`Camera filter: ${filterLook.name}`}>
          <View style={[styles.sideIcon, filterIndex !== 0 ? styles.sideIconOn : null]}>
            <Ionicons name="color-filter-outline" size={19} color={colors.text} />
          </View>
          <Text style={styles.sideLabel} numberOfLines={1}>
            {filterIndex === 0 ? 'Filters' : filterLook.name}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sideBtn}
          onPress={() => setLutIndex((index) => (index + 1) % LUT_LOOKS.length)}
          accessibilityRole="button"
          accessibilityLabel={`Camera LUT: ${lutLook.name}`}>
          <View style={[styles.sideIcon, lutIndex !== 0 ? styles.sideIconOn : null]}>
            <Ionicons name="contrast-outline" size={19} color={colors.text} />
          </View>
          <Text style={styles.sideLabel} numberOfLines={1}>
            {lutIndex === 0 ? 'LUT' : lutLook.name}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sideBtn}
          onPress={() => setGreenScreen((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ selected: greenScreen }}
          accessibilityLabel="Green screen">
          <View style={[styles.sideIcon, greenScreen ? styles.sideIconGreen : null]}>
            <Ionicons name="albums-outline" size={19} color={colors.text} />
          </View>
          <Text style={styles.sideLabel}>Green</Text>
        </TouchableOpacity>
      </View>

      {/* Bottom controls */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        {selectedEffect ? (
          <View style={styles.intensityRow}>
            <Text style={styles.intensityLabel}>Intensity</Text>
            <View style={styles.intensitySlider}>
              <Slider
                value={Math.round(effectIntensity * 100)}
                min={0}
                max={100}
                onChange={(value) => setEffectIntensity(value / 100)}
                accent={colors.primary}
              />
            </View>
            <Text style={styles.intensityValue}>{Math.round(effectIntensity * 100)}%</Text>
          </View>
        ) : null}
        <CameraEffectsUI
          effects={effects}
          selectedId={selectedEffectId}
          onSelect={(effect) => {
            setSelectedEffectId(effect?.id ?? null);
            setEffectIntensity(1);
          }}
          onToggleSave={(id) => void onToggleEffectSave(id)}
        />
        <View style={styles.captureRow}>
          <TouchableOpacity
            style={styles.galleryThumb}
            onPress={() => void openGallery()}
            accessibilityRole="button"
            accessibilityLabel="Open gallery">
            {galleryUri ? (
              <Image
                source={{ uri: galleryUri }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <Ionicons name="images-outline" size={22} color={colors.text} />
            )}
          </TouchableOpacity>

          <View style={styles.captureWrap}>
            {recording ? <RecordingRing progress={progress} /> : null}
            <TouchableOpacity
              style={[styles.capture, recording ? styles.captureRecording : null]}
              onPress={onCapturePress}
              onPressIn={onCapturePressIn}
              onPressOut={onCapturePressOut}
              accessibilityRole="button"
              accessibilityLabel="Take a photo, or hold to record a video">
              {recording ? (
                <View style={styles.captureStop} />
              ) : (
                <View style={[styles.captureInner, styles.capturePhoto]} />
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.galleryBtn}
            onPress={() => void openGallery()}
            accessibilityRole="button"
            accessibilityLabel="Gallery">
            <Ionicons name="images-outline" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  permTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  permText: {
    color: colors.secondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  permBtn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    minHeight: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permBtnText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  permCancel: {
    padding: 10,
  },
  permCancelText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '600',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 6,
    zIndex: 20,
  },
  topIcon: {
    minWidth: 46,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  topSpacer: {
    flex: 1,
  },
  topLabel: {
    color: colors.text,
    fontSize: 9,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 3,
  },
  topLabelActive: {
    color: colors.primary,
  },
  logChip: {
    marginTop: 10,
    marginLeft: 2,
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logChipOn: {
    backgroundColor: '#FF9F0A',
    borderColor: '#FF9F0A',
  },
  logChipText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
  },
  logChipTextOn: {
    color: colors.background,
  },
  audioChip: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '86%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    zIndex: 19,
  },
  audioChipText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  recordPill: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    zIndex: 20,
  },
  recordDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.danger,
  },
  recordText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  recordLog: {
    color: '#FF9F0A',
    fontSize: 11,
    fontWeight: '900',
  },
  countdownWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 25,
  },
  countdownText: {
    color: colors.text,
    fontSize: 110,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 16,
  },
  hintPill: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    zIndex: 20,
  },
  hintText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  sideTools: {
    position: 'absolute',
    right: 8,
    gap: 14,
    alignItems: 'center',
    zIndex: 20,
  },
  sideBtn: {
    alignItems: 'center',
    width: 58,
    gap: 4,
  },
  sideIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideIconOn: {
    backgroundColor: colors.primary,
  },
  sideIconGreen: {
    backgroundColor: '#00B85A',
  },
  sideLabel: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 3,
  },
  greenScreenFrame: {
    ...StyleSheet.absoluteFillObject,
    margin: 10,
    borderWidth: 3,
    borderColor: 'rgba(0, 255, 110, 0.9)',
    borderRadius: radius.md,
    justifyContent: 'flex-end',
    padding: 10,
  },
  greenScreenLabel: {
    color: '#00FF6E',
    fontSize: 11,
    fontWeight: '800',
  },
  guideWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 100,
    zIndex: 10,
  },
  canvasFrame: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  zoneTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: `${SAFE_ZONE.top * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.75)',
  },
  zoneBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: `${SAFE_ZONE.bottom * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.75)',
  },
  zoneLeft: {
    position: 'absolute',
    top: `${SAFE_ZONE.top * 100}%`,
    bottom: `${SAFE_ZONE.bottom * 100}%`,
    left: 0,
    width: `${SAFE_ZONE.side * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  zoneRight: {
    position: 'absolute',
    top: `${SAFE_ZONE.top * 100}%`,
    bottom: `${SAFE_ZONE.bottom * 100}%`,
    right: 0,
    width: `${SAFE_ZONE.side * 100}%`,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    backgroundColor: 'rgba(0,0,0,0.28)',
    zIndex: 20,
  },
  intensityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    minHeight: 36,
  },
  intensityLabel: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    width: 54,
  },
  intensitySlider: {
    flex: 1,
  },
  intensityValue: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    width: 38,
    textAlign: 'right',
  },
  captureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 30,
  },
  galleryThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  galleryBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.36)',
  },
  captureWrap: {
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringSlot: {
    position: 'absolute',
    width: 100,
    height: 100,
    alignItems: 'center',
  },
  ringDot: {
    width: 3,
    height: 8,
    borderRadius: 2,
    marginTop: 0,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  ringDotOn: {
    backgroundColor: colors.danger,
  },
  capture: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  captureRecording: {
    borderColor: colors.danger,
  },
  captureInner: {
    backgroundColor: colors.text,
  },
  capturePhoto: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  captureVideo: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.danger,
  },
  captureStop: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: colors.danger,
  },
  /* Preview */
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  previewTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  roundBtn: {
    width: TOUCH,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewStage: {
    flex: 1,
    backgroundColor: colors.background,
  },
  previewPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '44%',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capturedMeta: {
    position: 'absolute',
    left: 14,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  capturedMetaText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  logBadge: {
    backgroundColor: '#FF9F0A',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  logBadgeText: {
    color: colors.background,
    fontSize: 11,
    fontWeight: '900',
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 16,
    gap: 14,
  },
  retakeBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retakeText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
});
