import { DraftPill } from './TikTokStyleEditor/DraftPill';
import { Ionicons } from '@expo/vector-icons';
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraType,
  type FlashMode,
} from 'expo-camera';
import { Image } from 'expo-image';
import { Asset } from 'expo-asset';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { getGalleryAssets } from '@/src/lib/galleryLibrary';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  ScrollView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { track } from '@/lib/diagnostics';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MediaGalleryPicker from '../components/MediaGalleryPicker';
import type { RootStackScreenProps } from '../navigation/types';
import { clearCreateAudioPreset, getCreateAudioPreset, type CreateAudioPreset } from '../navigation/createFlow';
import { SAFE_ZONE, colors, radius, TOUCH } from '../theme';
import { FILTER_PRESETS, filterLook } from '../data/editorPresets';
import { lookFilterStyle } from '../utils/filters';
import CameraFilterPicker from './CameraFilterPicker';
import CameraSoundSheet from './CameraSoundSheet';
import CameraSoundTrimSheet from './CameraSoundTrimSheet';
import CameraSoundSearchPage from './CameraSoundSearchPage';
import { CameraEffectCarousel, CameraEffectStrip } from './CameraEffects';
import { cameraModeName, cameraModes, type CameraMode } from './cameraCaptureModes';
import { findReelEffect } from '@/lib/reelEffects';
import { Sheet } from '@/components/ui/Sheet';
import { STORY_TEXT_LIMIT } from '@/lib/textLimits';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import EffectOverlay from '../components/reel/EffectOverlay';
import type { FilterName, MediaAsset } from '../types/create';
import { formatDuration } from '../utils/format';

type CaptureMode = 'picture' | 'video';
const MIN_RECORD_SECONDS = 1;
const REEL_MAX_SECONDS = 180; // 3 minutes in 2026
const SHORT_MAX_SECONDS = 60;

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
  // "Use audio" sends a sound into this picker; it travels on to the editor.
  const [audioPreset, setAudioPreset] = useState<CreateAudioPreset | null>(getCreateAudioPreset);
  const [soundOpen, setSoundOpen] = useState(false);
  const [soundSearchOpen, setSoundSearchOpen] = useState(false);
  const [soundHotResetToken, setSoundHotResetToken] = useState(0);
  const [soundTrimOpen, setSoundTrimOpen] = useState(false);
  useEffect(() => {
    // A preview from another screen must not run under the camera or a recording.
    useAudioPreviewStore.getState().stop();
    return () => {
      useAudioPreviewStore.getState().stop();
      clearCreateAudioPreset();
    };
  }, []);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicrophonePermission] = useMicrophonePermissions();

  const storyMode = route.params?.mode === 'story';
  const [mode, setMode] = useState<CameraMode>('photo');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('picture');
  const [text, setText] = useState('');
  const [preparingText, setPreparingText] = useState(false);
  const [effectId, setEffectId] = useState('normal');
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [effectsTray, setEffectsTray] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [grid, setGrid] = useState(false);
  const { height, width } = useWindowDimensions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [timer, setTimer] = useState<0 | 3 | 10>(0);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const [logMode, setLogMode] = useState(false);
  const [filter, setFilter] = useState<FilterName>('Normal');
  const [filtersOpen, setFiltersOpen] = useState(false);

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
  const longPressRef = useRef(false);
  const captureGeneration = useRef(0);

  const isVideo = captureMode === 'video';
  const maxSeconds = route.params?.mode === 'reel' ? REEL_MAX_SECONDS : SHORT_MAX_SECONDS;
  const recordLimit = typeof mode === 'number' ? mode : maxSeconds;
  const compact = height - insets.top - insets.bottom < 630;
  const activeEffect = effectId === 'normal' ? null : findReelEffect(effectId);
  const capturing = recording || countdown !== null;
  const textMode = mode === 'text';
  const filterPreset = FILTER_PRESETS.find((preset) => preset.name === filter);
  const captureFilter = filter === 'Normal' ? undefined : filter;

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
      setFiltersOpen(false);
      setEffectsOpen(false);
      setSoundOpen(false);
      setSoundSearchOpen(false);
      captureGeneration.current += 1;
      pendingPhotoRef.current = false;
      pendingVideoRef.current = false;
      if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
      if (countdownTimer.current) { clearInterval(countdownTimer.current); countdownTimer.current = null; }
      if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null; }
      holdRef.current = false;
      setCountdown(null);
      if (recordingRef.current) {
        try { cameraRef.current?.stopRecording(); } catch { /* Camera already closing. */ }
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

  const switchCaptureMode = (next: CaptureMode) => {
    if (captureModeRef.current === next) return;
    cameraReadyRef.current = false;
    captureModeRef.current = next;
    setCaptureMode(next);
  };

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
      audio: audioPreset,
    });
  };

  /* ------------------------------- Photo ---------------------------------- */

  const takePhoto = async () => {
    if (!cameraRef.current || busyRef.current) return;
    busyRef.current = true;
    const generation = captureGeneration.current;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      if (generation !== captureGeneration.current) return;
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
          initialFilter: captureFilter,
          initialEffectId: activeEffect?.id,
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
    const limit = recordLimit;
    const generation = captureGeneration.current;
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
      if (generation !== captureGeneration.current) return;
      if (video?.uri && mountedRef.current) {
        if (elapsed < MIN_RECORD_SECONDS) {
          Alert.alert('Too short', 'Record at least one second of video.');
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
            initialFilter: captureFilter,
            initialEffectId: activeEffect?.id,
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
        if (mode === 'photo') switchCaptureMode('picture');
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

  const canChangeSettings = () => !recordingRef.current && !busyRef.current && !countdownTimer.current;

  const chooseMode = (next: CameraMode) => {
    if (!canChangeSettings()) return;
    if (typeof next === 'number' && Platform.OS === 'web') {
      setHint('Video recording is available in the mobile app. You can upload a video here.');
      return;
    }
    pendingPhotoRef.current = false;
    pendingVideoRef.current = false;
    setMode(next);
    if (next === 'text') cameraReadyRef.current = false;
    else Keyboard.dismiss();
    switchCaptureMode(typeof next === 'number' ? 'video' : 'picture');
  };

  const openTextEditor = async () => {
    if (!text.trim() || !canChangeSettings()) return;
    busyRef.current = true;
    setPreparingText(true);
    Keyboard.dismiss();
    try {
      const background = await Asset.fromModule(require('../../assets/camera-text-background.png')).downloadAsync();
      if (!mountedRef.current) return;
      openEditorWithAsset({
        id: `camera-text-${Date.now()}`, uri: background.localUri ?? background.uri,
        width: 1080, height: 1920, duration: 0, type: 'photo', initialText: text.trim(),
      });
    } catch {
      if (mountedRef.current) setHint('Could not open text editing. Try again.');
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setPreparingText(false);
    }
  };

  const onCapturePressIn = () => {
    longPressRef.current = false;
    if (mode !== 'photo' || Platform.OS === 'web' || !canChangeSettings()) return;
    holdRef.current = true;
    holdTimer.current = setTimeout(() => {
      if (!holdRef.current) return;
      longPressRef.current = true;
      if (captureModeRef.current === 'video') {
        runCountdown(() => { if (holdRef.current) void startRecording(); });
      } else {
        pendingVideoRef.current = true;
        switchCaptureMode('video');
      }
    }, 250);
  };

  const onCapturePressOut = () => {
    if (mode !== 'photo') return;
    holdRef.current = false;
    pendingVideoRef.current = false;
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (!longPressRef.current) return;
    if (recordingRef.current) {
      lastReleaseRef.current = Date.now();
      cameraRef.current?.stopRecording();
    } else {
      cancelCountdown();
      switchCaptureMode('picture');
    }
  };

  const onCapturePress = () => {
    if (mode === 'text') { void openTextEditor(); return; }
    if (typeof mode === 'number' && recordingRef.current) {
      cameraRef.current?.stopRecording();
      return;
    }
    if (!canChangeSettings() || longPressRef.current || Date.now() - lastReleaseRef.current < 500) return;
    if (typeof mode === 'number') {
      if (!cameraReadyRef.current) { setHint('Camera is getting ready.'); return; }
      lightHaptic();
      runCountdown(() => { void startRecording(); });
      return;
    }
    if (captureModeRef.current === 'video' || !cameraReadyRef.current) {
      pendingPhotoRef.current = true;
      switchCaptureMode('picture');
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
      audio: audioPreset,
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
        <DraftPill />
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
        onCamera={() => setPickerOpen(false)}
        onPick={applyPickedAssets}
        validate={validatePick}
      />
    );
  }

  const shutterLabel = textMode ? 'Edit text post' : recording ? 'Stop recording'
    : typeof mode === 'number' ? 'Start recording' : 'Take a photo, or hold to record a video';
  const openFilters = () => { if (canChangeSettings()) setFiltersOpen(true); };
  const openEffects = () => { if (canChangeSettings()) setEffectsOpen(true); };
  const selectEffect = (id: string) => { if (canChangeSettings()) setEffectId(id); };
  const shutter = (
    <TouchableOpacity style={[styles.capture, compact && styles.captureCompact]}
      disabled={preparingText || (textMode && !text.trim())}
      onPress={onCapturePress} onPressIn={onCapturePressIn} onPressOut={onCapturePressOut}
      accessibilityRole="button" accessibilityLabel={shutterLabel}>
      {recording ? <View style={styles.captureStop} /> : textMode
        ? <Ionicons name="arrow-forward" size={29} color={colors.text} />
        : activeEffect
          ? <View style={styles.shutterEffect}><EffectOverlay effect={activeEffect} rounded={34} frameWidth={64} />
            <Ionicons name={typeof mode === 'number' ? 'videocam' : 'camera'} size={24} color={colors.text} /></View>
          : <View style={[styles.captureInner, typeof mode === 'number' && styles.captureVideo]} />}
    </TouchableOpacity>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' && textMode ? 'padding' : undefined}
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + 6 }]}>
      <View style={styles.canvas}>
        {!textMode ? (
          <>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, captureFilter && lookFilterStyle(filterLook(filter, 100)) as unknown as ViewStyle]}>
              <CameraView ref={cameraRef} active={appActive}
                style={StyleSheet.absoluteFill} facing={facing}
                flash={isVideo ? 'off' : flash}
                enableTorch={isVideo && flash === 'on' && facing === 'back'}
                zoom={zoom} mode={captureMode} onCameraReady={onCameraReady} mirror={facing === 'front'} />
            </View>
            {filterPreset && filterPreset.opacity > 0 ? (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: filterPreset.tint, opacity: filterPreset.opacity }]} />
            ) : null}
            {activeEffect ? <EffectOverlay effect={activeEffect} frameWidth={width} /> : null}
            {grid ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {(['33.33%', '66.66%'] as const).map((position) => (
                  <View key={position} style={StyleSheet.absoluteFill}>
                    <View style={[styles.gridVertical, { left: position }]} />
                    <View style={[styles.gridHorizontal, { top: position }]} />
                  </View>
                ))}
              </View>
            ) : null}
            {activeEffect && mode === 'photo' && !capturing ? (
              <TouchableOpacity style={styles.tapPreview} accessibilityRole="button" accessibilityLabel="Tap screen to take a photo"
                onPress={() => { longPressRef.current = false; onCapturePress(); }}>
                <Text style={styles.tapLabel}>Tap screen</Text>
              </TouchableOpacity>
            ) : null}
            {recording ? <SafeZoneOverlay /> : null}
          </>
        ) : (
          <View style={styles.textStage}>
            <TextInput multiline value={text} onChangeText={setText} maxLength={STORY_TEXT_LIMIT}
              accessibilityLabel="Text post" placeholder="Tap to type" placeholderTextColor="#C7BFCD"
              style={styles.textInput} />
          </View>
        )}

        <View style={styles.top}>
          <CameraTool icon="close" label="Close camera" onPress={() => navigation.goBack()} disabled={recording} />
          <View style={styles.audioChip}>
            <TouchableOpacity style={styles.audioTitle} disabled={capturing}
              accessibilityRole="button" accessibilityLabel={audioPreset ? `Trim sound: ${audioPreset.title}` : 'Add sound'}
              onPress={() => {
                if (!canChangeSettings()) return;
                if (audioPreset) setSoundTrimOpen(true);
                else setSoundOpen(true);
              }}>
              <Ionicons name="musical-note" size={17} color={colors.text} />
              <Text style={styles.audioChipText} numberOfLines={1}>{audioPreset?.title || 'Add sound'}</Text>
            </TouchableOpacity>
            {audioPreset ? (
              <TouchableOpacity style={styles.removeSound} accessibilityRole="button" accessibilityLabel="Trim selected sound"
                disabled={capturing} onPress={() => { if (canChangeSettings()) setSoundTrimOpen(true); }}>
                <Ionicons name="cut-outline" size={18} color={colors.text} />
              </TouchableOpacity>
            ) : null}
            {audioPreset ? (
              <TouchableOpacity style={styles.removeSound} accessibilityRole="button" accessibilityLabel="Remove sound"
                disabled={capturing} onPress={() => {
                  if (!canChangeSettings()) return;
                  useAudioPreviewStore.getState().stop();
                  clearCreateAudioPreset();
                  setAudioPreset(null);
                }}>
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            ) : null}
          </View>
          {!textMode ? <CameraTool icon="sync-outline" label="Flip camera" disabled={capturing}
            onPress={() => { if (canChangeSettings()) { setZoom(0); setFacing((current) => current === 'back' ? 'front' : 'back'); } }} />
            : <View style={styles.tool} />}
        </View>

        {!textMode && !capturing ? (
          <ScrollView style={[styles.toolRail, { bottom: compact ? 110 : 135 }]}
            contentContainerStyle={styles.railContent} showsVerticalScrollIndicator={false}>
            <CameraTool icon={flash === 'off' ? 'flash-off-outline' : 'flash-outline'} label={`Flash ${flash}`}
              selected={flash !== 'off'} onPress={() => setFlash((current) => current === 'off' ? 'auto' : current === 'auto' ? 'on' : 'off')} />
            <CameraTool icon="timer-outline" label={timer ? `Timer ${timer} seconds` : 'Timer off'}
              selected={timer > 0} badge={timer ? `${timer}s` : undefined}
              onPress={() => setTimer((current) => current === 0 ? 3 : current === 3 ? 10 : 0)} />
            <CameraTool icon="grid-outline" label="Framing grid" selected={grid} onPress={() => setGrid((value) => !value)} />
            {Platform.OS !== 'web' ? <CameraTool icon={zoom ? 'contract-outline' : 'expand-outline'}
              label={zoom ? 'Zoom out' : 'Zoom in'} selected={zoom > 0} onPress={() => setZoom((value) => value ? 0 : 0.12)} /> : null}
            <CameraTool icon="color-filter-outline" label="Camera filters" selected={Boolean(captureFilter)}
              onPress={openFilters} />
            <CameraTool icon="sparkles-outline" label="Show effect carousel" selected={effectsTray}
              onPress={() => setEffectsTray((value) => !value)} />
            <CameraTool icon={toolsOpen ? 'chevron-up' : 'chevron-down'} label={toolsOpen ? 'Fewer camera tools' : 'More camera tools'}
              selected={toolsOpen} onPress={() => setToolsOpen((value) => !value)} />
            {toolsOpen ? <>
              <CameraTool icon="speedometer-outline" label={`Speed ${speed}x`} badge={`${speed}x`} selected={speed !== 1}
                onPress={() => setSpeed((current) => current === 0.5 ? 1 : current === 1 ? 2 : 0.5)} />
              <CameraTool icon="film-outline" label="Log video mode" badge="LOG" selected={logMode} onPress={() => setLogMode((value) => !value)} />
            </> : null}
          </ScrollView>
        ) : null}

        {recording ? (
          <View style={styles.recordPill} pointerEvents="none">
            <View style={styles.recordDot} />
            <Text style={styles.recordText}>{formatDuration(recordSeconds)} / {formatDuration(recordLimit)}</Text>
          </View>
        ) : null}
        {countdown !== null ? (
          <View pointerEvents="none" style={styles.countdownWrap}>
            <Text style={styles.countdownText}>{countdown}</Text>
          </View>
        ) : null}
        {hint ? <View pointerEvents="none" style={styles.hintPill}><Text style={styles.hintText}>{hint}</Text></View> : null}

        <View style={styles.bottom}>
          {!capturing ? (
            <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.modeStrip} accessibilityLabel="Capture mode">
              {cameraModes(maxSeconds).map((choice) => (
                <TouchableOpacity key={choice} accessibilityRole="button"
                  accessibilityLabel={typeof choice === 'number' ? `Video, ${cameraModeName(choice)}` : cameraModeName(choice)}
                  accessibilityState={{ selected: choice === mode }}
                  onPress={() => chooseMode(choice)} style={[styles.mode, choice === mode && styles.modeActive]}>
                  <Text style={[styles.modeLabel, choice === mode && styles.modeLabelActive]}>{cameraModeName(choice).toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}
          <View style={[styles.captureRow, compact && styles.captureRowCompact]}>
            {recording ? <RecordingRing progress={recordSeconds / recordLimit} /> : null}
            <CameraEffectCarousel selected={effectId} onSelect={selectEffect} narrow={width < 340}
              showEffects={!capturing && !textMode && effectsTray}>
              {shutter}
            </CameraEffectCarousel>
          </View>
        </View>
      </View>

      {!capturing && <DraftPill />}
      <View style={styles.footer}>
        <TouchableOpacity style={styles.galleryThumb} onPress={() => { if (canChangeSettings()) void openGallery(); }}
          disabled={capturing} accessibilityRole="button" accessibilityLabel="Open gallery">
          {galleryUri ? <Image source={{ uri: galleryUri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
            : <Ionicons name="images-outline" size={22} color={colors.text} />}
        </TouchableOpacity>
        <TouchableOpacity style={styles.effectsButton} onPress={openEffects} disabled={capturing || textMode}
          accessibilityRole="button" accessibilityLabel="All effects">
          <Ionicons name="sparkles-outline" size={20} color={colors.text} />
          <Text style={styles.effectsLabel} numberOfLines={1}>All effects</Text>
          <Ionicons name="scan-outline" size={19} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.footerReset} disabled={capturing || textMode}
          onPress={() => selectEffect('normal')} accessibilityRole="button" accessibilityLabel="Clear camera effect">
          <Ionicons name="close" size={22} color="#181818" />
        </TouchableOpacity>
      </View>
      {filtersOpen ? <CameraFilterPicker selected={filter} onSelect={setFilter} onClose={() => setFiltersOpen(false)} /> : null}
      {effectsOpen ? (
        <Sheet visible onClose={() => setEffectsOpen(false)} title="All effects">
          <CameraEffectStrip selected={effectId} onSelect={(id) => { selectEffect(id); setEffectsOpen(false); setEffectsTray(true); }} />
        </Sheet>
      ) : null}
      {soundOpen ? <CameraSoundSheet selected={audioPreset?.id}
        onClose={() => { useAudioPreviewStore.getState().stop(); setSoundOpen(false); }}
        onOpenSearch={() => setSoundSearchOpen(true)}
        hotResetToken={soundHotResetToken}
        onSelect={(track) => { useAudioPreviewStore.getState().stop(); setAudioPreset(track); setSoundOpen(false); setSoundSearchOpen(false); }} /> : null}
      <CameraSoundSearchPage
        visible={soundSearchOpen}
        onClose={() => setSoundSearchOpen(false)}
        onDiscover={() => { setSoundHotResetToken((value) => value + 1); setSoundSearchOpen(false); }}
        onSelect={(track) => {
          useAudioPreviewStore.getState().stop();
          setAudioPreset(track);
          setSoundSearchOpen(false);
          setSoundOpen(false);
        }}
      />
      {soundTrimOpen && audioPreset ? (
        <CameraSoundTrimSheet
          title={audioPreset.title}
          trackId={audioPreset.id}
          previewUrl={audioPreset.streamUrl}
          trackDuration={audioPreset.trackDuration ?? 15}
          initialStart={audioPreset.trimStart ?? 0}
          onClose={() => setSoundTrimOpen(false)}
          onDone={(trimStart, trimDuration) => {
            setAudioPreset((current) => current ? { ...current, trimStart, trimDuration } : current);
            setSoundTrimOpen(false);
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

function CameraTool({ icon, label, onPress, selected, badge, disabled }: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  selected?: boolean;
  badge?: string;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity style={styles.tool} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected, disabled }} onPress={onPress} disabled={disabled}>
      <Ionicons name={icon} size={27} color={colors.text} style={styles.toolGlyph} />
      {badge ? <Text style={styles.toolBadge}>{badge}</Text> : null}
      {selected && !badge ? <View style={styles.toolSelected} /> : null}
    </TouchableOpacity>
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
  canvas: { flex: 1, overflow: 'hidden', borderRadius: 22, backgroundColor: '#191522' },
  top: { position: 'absolute', top: 8, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, zIndex: 20 },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  toolGlyph: { textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  toolBadge: { position: 'absolute', right: 0, bottom: 0, color: colors.text, backgroundColor: '#323232', borderRadius: 6, paddingHorizontal: 3, fontSize: 9, fontWeight: '700' },
  toolSelected: { position: 'absolute', right: 4, bottom: 5, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  audioChip: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', maxWidth: '64%', borderRadius: radius.pill, backgroundColor: 'rgba(25,25,25,0.66)' },
  audioTitle: { flexShrink: 1, flexDirection: 'row', gap: 7, alignItems: 'center', paddingHorizontal: 14, minHeight: 42 },
  audioChipText: { flexShrink: 1, color: colors.text, fontSize: 14, fontWeight: '700' },
  removeSound: { minWidth: 38, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  toolRail: { position: 'absolute', top: 60, right: 10, width: 48, zIndex: 20 },
  railContent: { alignItems: 'center', gap: 5 },
  gridVertical: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.7)' },
  gridHorizontal: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.7)' },
  textStage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, paddingTop: 66, paddingBottom: 140 },
  textInput: { width: '100%', color: colors.text, textAlign: 'center', fontSize: 28, fontWeight: '700', maxHeight: '100%' },
  recordPill: { position: 'absolute', top: 60, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(0,0,0,0.62)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, zIndex: 20 },
  recordDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.danger },
  recordText: { color: colors.text, fontSize: 13, fontWeight: '800' },
  countdownWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', zIndex: 25 },
  countdownText: { color: colors.text, fontSize: 110, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 16 },
  hintPill: { position: 'absolute', top: '31%', alignSelf: 'center', maxWidth: '72%', backgroundColor: 'rgba(0,0,0,0.72)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, zIndex: 20 },
  hintText: { color: colors.text, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 20, backgroundColor: 'rgba(0,0,0,0.21)' },
  modeStrip: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 3, paddingHorizontal: 8 },
  mode: { paddingHorizontal: 9, minHeight: 36, justifyContent: 'center', borderRadius: radius.pill },
  modeActive: { backgroundColor: '#FFFFFF' },
  modeLabel: { color: colors.text, fontWeight: '700', fontSize: 13, textShadowColor: '#333333', textShadowRadius: 3 },
  modeLabelActive: { color: '#181818', textShadowRadius: 0 },
  captureRow: { alignItems: 'center', justifyContent: 'center', height: 92 },
  captureRowCompact: { height: 72 },
  capture: { width: 72, height: 72, borderRadius: 36, borderColor: '#FFFFFF', borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  captureCompact: { width: 62, height: 62, borderRadius: 31 },
  shutterEffect: { width: '88%', height: '88%', borderRadius: 36, backgroundColor: '#3B3544', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  tapPreview: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingBottom: 74 },
  tapLabel: { color: colors.text, fontSize: 17, fontWeight: '700', textShadowColor: '#333333', textShadowRadius: 4 },
  captureInner: { width: '88%', height: '88%', borderRadius: 36, backgroundColor: '#FFFFFF' },
  captureVideo: { backgroundColor: colors.danger },
  captureStop: { width: 28, height: 28, borderRadius: 6, backgroundColor: colors.danger },
  ring: { position: 'absolute', width: 88, height: 88, alignItems: 'center', justifyContent: 'center' },
  ringSlot: { position: 'absolute', width: 88, height: 88, alignItems: 'center' },
  ringDot: { width: 3, height: 5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.28)' },
  ringDotOn: { backgroundColor: colors.danger },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 8, paddingHorizontal: 16 },
  galleryThumb: { width: 44, height: 44, borderRadius: 10, overflow: 'hidden', backgroundColor: '#292929', borderColor: '#FFFFFF', borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  effectsButton: { flex: 1, maxWidth: 230, minHeight: 48, borderRadius: radius.pill, paddingHorizontal: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 7, backgroundColor: '#333333' },
  effectsLabel: { flexShrink: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  footerReset: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  zoneTop: { position: 'absolute', top: 0, left: 0, right: 0, height: `${SAFE_ZONE.top * 100}%`, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.4)' },
  zoneBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: `${SAFE_ZONE.bottom * 100}%`, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.4)' },
  zoneLeft: { position: 'absolute', top: `${SAFE_ZONE.top * 100}%`, bottom: `${SAFE_ZONE.bottom * 100}%`, left: 0, width: `${SAFE_ZONE.side * 100}%` },
  zoneRight: { position: 'absolute', top: `${SAFE_ZONE.top * 100}%`, bottom: `${SAFE_ZONE.bottom * 100}%`, right: 0, width: `${SAFE_ZONE.side * 100}%` },
});
