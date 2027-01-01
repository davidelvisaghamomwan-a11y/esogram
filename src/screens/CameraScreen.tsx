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
import { Video, ResizeMode } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import * as MediaLibrary from 'expo-media-library';
import { deleteAsync } from 'expo-file-system/legacy';
import { createPhotoBackgroundSession, type PhotoBackgroundSession } from '@/lib/media/greenScreenPhoto';
import { GLAM_GLOW_RETOUCH, photoLookStyle, photoRetouchOverlays } from '@/lib/media/photoRetouch';
import { supportsPersonPhotoTransform, supportsVideoBackground, supportsVideoBackgroundVideo, type PersonTransform } from '@esogram/audio-mixer';
import { getGalleryAssets } from '@/src/lib/galleryLibrary';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  ScrollView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
  type GestureResponderEvent,
} from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MediaGalleryPicker from '../components/MediaGalleryPicker';
import type { RootStackScreenProps } from '../navigation/types';
import { clearCreateAudioPreset, getCreateAudioPreset, type CreateAudioPreset } from '../navigation/createFlow';
import { go } from '@/utils/navigation';
import { SAFE_ZONE, colors, radius, TOUCH } from '../theme';
import { cubeToOnlineLook, type OnlineFilter } from '@/lib/onlineFilters';
import { FILTER_PRESETS, filterLook } from '../data/editorPresets';
import { lookFilterStyle } from '../utils/filters';
import { parseCubeLut } from '../utils/lut';
import CameraFilterPicker from './CameraFilterPicker';
import CameraSoundSheet from './CameraSoundSheet';
import CameraSoundTrimSheet from './CameraSoundTrimSheet';
import CameraSoundSearchPage from './CameraSoundSearchPage';
import PhotoBackgroundReview from './PhotoBackgroundReview';
import {
  CameraEffectCarousel,
  GILDED_MOTH_EFFECT,
  GILDED_MOTH_ENGINE_SOURCE,
  GILDED_MOTH_ID,
  GILDED_MOTH_MANIFEST,
} from './CameraEffects';
import { CameraEffectSheet } from './CameraEffectSheet';
import { ArEffectThumbnail } from '@/components/effects/ArEffectThumbnail';
import { EffectArtwork } from '@/components/effects/EffectArtwork';
import { AREffectCamera, type AREffectCameraHandle, type ArCameraCapture } from '../components/camera/AREffectCamera';
import { downloadArEffect, listDownloadedArEffects, loadArEffectPackage, type ArEffect, type ArEffectPackage } from '@/lib/arEffects';
import { cameraZoom, recordedVideoDuration, remainingCameraSeconds } from './cameraRecording';
import { startWebCameraRecording, type WebCameraRecording } from './webCameraRecording';
import { cameraModeName, cameraModes, type CameraMode } from './cameraCaptureModes';
import { findReelEffect } from '@/lib/reelEffects';
import { Sheet } from '@/components/ui/Sheet';
import { useTheme } from '@/lib/theme';
import { STORY_TEXT_LIMIT } from '@/lib/textLimits';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import EffectOverlay from '../components/reel/EffectOverlay';
import type { FilterName, InitialOnlineFilter, MediaAsset } from '../types/create';
import { formatDuration } from '../utils/format';

type CaptureMode = 'picture' | 'video';
type CameraVideoBackground = { uri: string; kind: 'photo' | 'video' };
const CAMERA_SPEEDS = [0.3, 0.5, 1, 2, 3] as const;
type CameraSpeed = typeof CAMERA_SPEEDS[number];
const MIN_RECORD_SECONDS = 1;

/** Preview look for an online LUT saved on a camera capture. */
function assetOnlineLook(asset: MediaAsset | null | undefined) {
  const text = asset?.initialOnlineFilter?.lutText;
  if (!text) return null;
  const parsed = parseCubeLut(text);
  return parsed ? cubeToOnlineLook(parsed, 100) : null;
}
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
  const theme = useTheme();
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
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [photoBackground, setPhotoBackground] = useState<string | null>(null);
  const [videoBackground, setVideoBackground] = useState<CameraVideoBackground | null>(null);
  const [greenScreenOpen, setGreenScreenOpen] = useState(false);
  const [photoReview, setPhotoReview] = useState<MediaAsset | null>(null);
  const [effectId, setEffectId] = useState('normal');
  const [effectStrength, setEffectStrength] = useState(100);
  const [effectStrengthOpen, setEffectStrengthOpen] = useState(false);
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [effectsTray, setEffectsTray] = useState(true);
  const [specialEffect, setSpecialEffect] = useState<'gold-coast' | null>(null);
  const [quickArBusyId, setQuickArBusyId] = useState<string | null>(null);
  const [savedEffectIds, setSavedEffectIds] = useState<string[]>([]);
  const [arPackage, setArPackage] = useState<ArEffectPackage | null>(null);
  const [arReady, setArReady] = useState(false);
  const [arTracking, setArTracking] = useState(false);
  const isFocused = useIsFocused();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [grid, setGrid] = useState(false);
  const { height, width } = useWindowDimensions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [photoFlash, setPhotoFlash] = useState<FlashMode>('off');
  const [videoLight, setVideoLight] = useState(false);
  const [timer, setTimer] = useState<0 | 3 | 10>(0);
  const [speed, setSpeed] = useState<CameraSpeed>(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [filter, setFilter] = useState<FilterName>('Normal');
  const filterIntensity = 90;
  const [onlineFilter, setOnlineFilter] = useState<{ filter: OnlineFilter; lutText: string } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [retouch, setRetouch] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedClips, setRecordedClips] = useState<MediaAsset[]>([]);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [galleryUri, setGalleryUri] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(true);

  const cameraRef = useRef<CameraView>(null);
  const cameraPreviewRef = useRef<View>(null);
  const arRef = useRef<AREffectCameraHandle>(null);
  const arPendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const photoReviewRef = useRef<MediaAsset | null>(null);
  const photoReviewSessionRef = useRef<PhotoBackgroundSession | null>(null);
  const clipsRef = useRef<MediaAsset[]>([]);
  const zoomRef = useRef(0);
  const shutterStart = useRef<{ y: number; zoom: number } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const pinchResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (event) => event.nativeEvent.touches.length === 2,
    onPanResponderGrant: (event) => {
      const [a, b] = event.nativeEvent.touches;
      if (a && b) pinch.current = { distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY), zoom: zoomRef.current };
    },
    onPanResponderMove: (event) => {
      const [a, b] = event.nativeEvent.touches;
      if (!a || !b || !pinch.current) return;
      const distance = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
      const next = cameraZoom(pinch.current.zoom, distance - pinch.current.distance, 400);
      zoomRef.current = next;
      setZoom(next);
    },
    onPanResponderRelease: () => { pinch.current = null; },
    onPanResponderTerminate: () => { pinch.current = null; },
  })).current;
  const startedAt = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingRef = useRef(false);
  const webRecorderRef = useRef<WebCameraRecording | null>(null);
  const webStopRequestedRef = useRef(false);
  const arPackageRef = useRef<ArEffectPackage | null>(null);
  arPackageRef.current = arPackage;
  const hadArPackageRef = useRef(false);
  const [arReleased, setArReleased] = useState(true);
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

  function stopActiveRecording() {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (Platform.OS === 'web' && !arPackageRef.current) {
      webStopRequestedRef.current = true;
      webRecorderRef.current?.stop();
      return;
    }
    if (arPackageRef.current) arRef.current?.stopRecording();
    else cameraRef.current?.stopRecording();
  }

  const isVideo = captureMode === 'video';
  const videoGreenScreen = Platform.OS === 'android' && supportsVideoBackground();
  const rearLight = (Platform.OS === 'android' || Platform.OS === 'ios') && facing === 'back';
  const maxSeconds = route.params?.mode === 'reel' ? REEL_MAX_SECONDS : SHORT_MAX_SECONDS;
  const recordLimit = typeof mode === 'number' ? mode : maxSeconds;
  const recordedSeconds = recordLimit - remainingCameraSeconds(recordedClips, recordLimit);
  const compact = height - insets.top - insets.bottom < 630;
  const activeEffect = effectId === 'normal' ? null : findReelEffect(effectId);
  const activeEffectKey = arPackage?.effect.id ?? activeEffect?.id ?? null;
  const activeEffectLabel = arPackage?.effect.name ?? (activeEffect ? activeEffect.name : null);
  const isGildedMoth = arPackage?.effect.id === GILDED_MOTH_ID;
  const activeSaved = Boolean(activeEffectKey && effectId !== 'normal' && savedEffectIds.includes(activeEffectKey));
  const capturing = recording || countdown !== null || preparingPhoto;
  const textMode = mode === 'text';
  const filterPreset = FILTER_PRESETS.find((preset) => preset.name === filter);
  const captureFilter = filter === 'Normal' ? undefined : filter;
  const onlineLook = useMemo(() => {
    const text = onlineFilter?.lutText;
    if (!text) return null;
    const parsed = parseCubeLut(text);
    return parsed ? cubeToOnlineLook(parsed, filterIntensity) : null;
  }, [onlineFilter, filterIntensity]);
  const initialOnlineFilter = useMemo<InitialOnlineFilter | undefined>(() => onlineFilter ? {
    id: onlineFilter.filter.id,
    name: onlineFilter.filter.name,
    lutText: onlineFilter.lutText,
    licence: onlineFilter.filter.licence.name,
    attribution: onlineFilter.filter.licence.attribution,
  } : undefined, [onlineFilter]);
  const reviewAsset = reviewIndex !== null ? recordedClips[reviewIndex] ?? null : null;
  const reviewOnlineLook = useMemo(() => assetOnlineLook(reviewAsset), [reviewAsset]);
  const retouchLayers = retouch ? photoRetouchOverlays(GLAM_GLOW_RETOUCH) : [];
  const previewLook = retouch
    ? photoLookStyle(filter, filterIntensity, GLAM_GLOW_RETOUCH)
    : onlineLook
      ? lookFilterStyle(onlineLook.look)
      : captureFilter ? lookFilterStyle(filterLook(filter, filterIntensity)) : undefined;

  /* ------------------------------ Lifecycle ------------------------------- */

  useEffect(() => {
    mountedRef.current = true;
    const arHandle = arRef;
    return () => {
      mountedRef.current = false;
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (recordTimer.current) clearInterval(recordTimer.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
      if (recordingRef.current) stopActiveRecording();
      if (arPendingTimer.current) clearTimeout(arPendingTimer.current);
      try { arHandle.current?.cleanup(); } catch { /* AR view is unmounting. */ }
      const abandoned = photoReviewRef.current;
      photoReviewRef.current = null;
      const session = photoReviewSessionRef.current;
      photoReviewSessionRef.current = null;
      if (session) void session.dispose();
      if (abandoned) void deleteAsync(abandoned.uri, { idempotent: true }).catch(() => {});
    };
  }, []);

  const discardPhotoReview = () => {
    const abandoned = photoReviewRef.current;
    photoReviewRef.current = null;
    const session = photoReviewSessionRef.current;
    photoReviewSessionRef.current = null;
    if (session) void session.dispose();
    setPhotoReview(null);
    if (abandoned) void deleteAsync(abandoned.uri, { idempotent: true }).catch(() => {});
  };

  useEffect(() => {
    if (!photoReview) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      discardPhotoReview();
      return true;
    });
    return () => subscription.remove();
  }, [photoReview]);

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
        try { stopActiveRecording(); } catch { /* Camera already closing. */ }
      }
      try { arRef.current?.cleanup(); } catch { /* AR view is closing. */ }
    });
    return () => {
      subscription.remove();
      if (resumeTimer) clearTimeout(resumeTimer);
    };
  }, []);

  // Let the AR WebView release the camera before the native preview opens.
  // Opening both cameras during the handoff causes Android to report the
  // camera as busy.
  useEffect(() => {
    if (arPackage) {
      hadArPackageRef.current = true;
      setArReleased(false);
      return;
    }
    if (!hadArPackageRef.current) return;
    const timer = setTimeout(() => {
      hadArPackageRef.current = false;
      setArReleased(true);
    }, 350);
    return () => clearTimeout(timer);
  }, [arPackage]);

  // Reset AR readiness when the selected effect or facing changes; the new
  // WebView reports ready once its camera stream opens.
  useEffect(() => {
    if (!arPackage) return;
    setArReady(false);
    setArTracking(false);
  }, [arPackage, facing]);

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
    // On web expo-camera keeps the same stream when only picture/video mode
    // changes, so onCameraReady does not fire again. Keep the ready flag.
    if (Platform.OS !== 'web') cameraReadyRef.current = false;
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

  const keepPhotoReview = () => {
    const asset = photoReviewRef.current;
    if (!asset) return;
    photoReviewRef.current = null;
    const session = photoReviewSessionRef.current;
    photoReviewSessionRef.current = null;
    if (session) void session.dispose();
    setGalleryUri(asset.uri);
    openEditorWithAsset(asset);
  };

  const adjustPhotoReview = async (transform?: PersonTransform, background?: string): Promise<boolean> => {
    const session = photoReviewSessionRef.current;
    const previous = photoReviewRef.current;
    if (!session || !previous) return false;
    const generation = captureGeneration.current;
    const result = background ? await session.render(transform, background) : await session.render(transform);
    if (!mountedRef.current || generation !== captureGeneration.current || photoReviewSessionRef.current !== session || photoReviewRef.current !== previous) {
      await deleteAsync(result.uri, { idempotent: true }).catch(() => {});
      return false;
    }
    const next = { ...previous, uri: result.uri, width: result.width, height: result.height };
    photoReviewRef.current = next;
    setPhotoReview(next);
    void deleteAsync(previous.uri, { idempotent: true }).catch(() => {});
    return true;
  };

  const changeReviewBackground = async (transform: PersonTransform): Promise<boolean | null> => {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false,
    });
    const uri = !picked.canceled && picked.assets?.[0]?.uri;
    if (!uri || !mountedRef.current) return null;
    const changed = await adjustPhotoReview(supportsPersonPhotoTransform() ? transform : undefined, uri);
    if (changed) setPhotoBackground(uri);
    return changed;
  };

  /* ------------------------------- Photo ---------------------------------- */

  const takePhoto = async () => {
    if (typeof arPackage !== 'undefined' && arPackage) {
      if (typeof arRef === 'undefined' || !arRef.current || busyRef.current) return;
      if (typeof arReady !== 'undefined' && !arReady) { setHint('AR camera is getting ready.'); return; }
      busyRef.current = true;
      setPreparingPhoto(true);
      setHint(null);
      arRef.current.capturePhoto();
      if (typeof arPendingTimer !== 'undefined') {
        if (arPendingTimer.current) clearTimeout(arPendingTimer.current);
        arPendingTimer.current = setTimeout(() => {
          busyRef.current = false;
          if (mountedRef.current) {
            setPreparingPhoto(false);
            setHint('The AR camera did not respond. Try again.');
          }
        }, 12_000);
      }
      return;
    }
    if (!cameraRef.current || busyRef.current) return;
    busyRef.current = true;
    const generation = captureGeneration.current;
    let session: PhotoBackgroundSession | null = null;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      if (generation !== captureGeneration.current) return;
      if (photo?.uri && mountedRef.current) {
        let result = { uri: photo.uri, width: photo.width || 1080, height: photo.height || 1920 };
        if (photoBackground) {
          setPreparingPhoto(true);
          session = await createPhotoBackgroundSession(photo.uri, photoBackground);
          if (generation !== captureGeneration.current || !mountedRef.current) return;
          result = await session.render();
          if (generation !== captureGeneration.current || !mountedRef.current) {
            await deleteAsync(result.uri, { idempotent: true }).catch(() => {});
            return;
          }
        }
        setHint(null);
        const asset: MediaAsset = {
          id: `camera-${Date.now()}`,
          uri: result.uri,
          type: 'photo',
          width: result.width,
          height: result.height,
          duration: 0,
          creationTime: Date.now(),
                      initialFilter: captureFilter,
            initialFilterIntensity: filterIntensity,
            initialOnlineFilter,
          initialRetouch: retouch || undefined,
          initialEffectId: activeEffect?.id,
          initialEffectStrength: activeEffect ? effectStrength : undefined,
        };
        if (photoBackground) {
          // The review owns this temporary composite until it is kept or discarded.
          photoReviewRef.current = asset;
          photoReviewSessionRef.current = session;
          session = null;
          cameraReadyRef.current = false;
          setPhotoReview(asset);
        } else {
          setGalleryUri(result.uri);
          openEditorWithAsset(asset);
        }
      }
    } catch {
      if (mountedRef.current && generation === captureGeneration.current) Alert.alert('Camera', photoBackground
        ? 'Could not add the photo background. Try again or remove it.'
        : 'Could not take the photo. Try again.');
    } finally {
      if (session) void session.dispose();
      busyRef.current = false;
      if (mountedRef.current) setPreparingPhoto(false);
    }
  };

  /* ------------------------------- Video ---------------------------------- */

  const startRecording = async () => {
    if (typeof arPackage !== 'undefined' && arPackage && typeof arRef !== 'undefined') {
      if (!arRef.current || recordingRef.current || busyRef.current) return;
      if (typeof arReady !== 'undefined' && !arReady) { setHint('AR camera is getting ready.'); return; }
      if (Platform.OS !== 'web' && !micPermission?.granted) { setHint('Microphone permission is needed to record video.'); return; }
      const isSequence = typeof mode === 'number';
      if (isSequence && clipsRef.current.length >= 20) { setHint('You can record up to 20 clips.'); return; }
      const used = isSequence ? recordLimit - remainingCameraSeconds(clipsRef.current, recordLimit) : 0;
      const requestedLimit = isSequence ? remainingCameraSeconds(clipsRef.current, recordLimit) : recordLimit;
      const limit = Math.min(requestedLimit, 60);
      if (limit < MIN_RECORD_SECONDS) { setHint('Recording limit reached. Review or remove a clip.'); return; }
      recordingRef.current = true;
      if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setRecording(true);
      setRecordSeconds(0);
      setHint(null);
      startedAt.current = Date.now();
      if (recordTimer.current) clearInterval(recordTimer.current);
      recordTimer.current = setInterval(() => {
        const elapsed = (Date.now() - startedAt.current) / 1000;
        setRecordSeconds(Math.min(limit, used + elapsed));
        if (elapsed >= limit) stopActiveRecording();
      }, 100);
      arRef.current.startRecording();
      if (typeof arPendingTimer !== 'undefined') {
        if (arPendingTimer.current) clearTimeout(arPendingTimer.current);
        arPendingTimer.current = setTimeout(() => {
          if (!recordingRef.current) return;
          recordingRef.current = false;
          if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null; }
          if (mountedRef.current) { setRecording(false); setRecordSeconds(0); setHint('The AR camera did not start recording. Try again.'); }
        }, 12_000);
      }
      return;
    }
    if (!cameraRef.current || recordingRef.current || busyRef.current) return;
    if (Platform.OS !== 'web' && !micPermission?.granted) {
      setHint('Microphone permission is needed to record video.');
      return;
    }
    if (Platform.OS === 'web') {
      const isSequence = typeof mode === 'number';
      if (isSequence && clipsRef.current.length >= 20) { setHint('You can record up to 20 clips.'); return; }
      const used = isSequence ? recordLimit - remainingCameraSeconds(clipsRef.current, recordLimit) : 0;
      const limit = isSequence ? remainingCameraSeconds(clipsRef.current, recordLimit) : recordLimit;
      if (limit < MIN_RECORD_SECONDS) { setHint('Recording limit reached. Review or remove a clip.'); return; }
      const generation = captureGeneration.current;
      recordingRef.current = true;
      webStopRequestedRef.current = false;
      setRecording(true);
      setRecordSeconds(0);
      setHint(null);
      startedAt.current = Date.now();
      if (recordTimer.current) clearInterval(recordTimer.current);
      recordTimer.current = setInterval(() => {
        const elapsed = (Date.now() - startedAt.current) / 1000;
        setRecordSeconds(Math.min(recordLimit, used + elapsed));
        if (elapsed >= limit) stopActiveRecording();
      }, 100);
      try {
        const previewNode = cameraPreviewRef.current as unknown as { querySelector?: (selector: string) => HTMLVideoElement | null } | null;
        const previewVideo = previewNode?.querySelector?.('video') ?? null;
        const webRecorder = await startWebCameraRecording({
          facing: facing === 'front' ? 'front' : 'back',
          video: previewVideo,
          maxDurationMs: Math.max(1000, Math.round(limit * 1000)),
        });
        if (!recordingRef.current || generation !== captureGeneration.current) { webRecorder.cancel(); return; }
        webRecorderRef.current = webRecorder;
        if (webStopRequestedRef.current) webRecorder.stop();
        const capture = await webRecorder.promise;
        webRecorderRef.current = null;
        if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null; }
        if (generation !== captureGeneration.current || !mountedRef.current) return;
        if (capture?.uri) {
          const elapsed = (Date.now() - startedAt.current) / 1000;
          const measured = capture.durationMs > 0 ? capture.durationMs / 1000 : elapsed;
          if (measured < MIN_RECORD_SECONDS) {
            Alert.alert('Too short', 'Record at least one second of video.');
          } else {
            setGalleryUri(capture.uri);
            setHint(null);
            const asset: MediaAsset = {
              id: `camera-${Date.now()}-${clipsRef.current.length}`,
              uri: capture.uri,
              type: 'video',
              duration: measured,
              ...(measured > limit ? { trim: { start: 0, end: limit } } : {}),
              width: 720,
              height: 1280,
              creationTime: Date.now(),
              initialFilter: captureFilter,
              initialFilterIntensity: filterIntensity,
              initialOnlineFilter,
              initialRetouch: retouch || undefined,
              initialEffectId: activeEffect?.id,
              initialEffectStrength: activeEffect ? effectStrength : undefined,
              initialSpeed: isSequence ? speed : undefined,
            };
            if (isSequence) {
              clipsRef.current = [...clipsRef.current, asset];
              setRecordedClips(clipsRef.current);
            } else {
              openEditorWithAsset(asset, speed);
            }
          }
        }
      } catch (error) {
        if (mountedRef.current) setHint(error instanceof Error ? error.message : 'Could not record the video. Try again.');
      } finally {
        recordingRef.current = false;
        webRecorderRef.current = null;
        if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null; }
        if (mountedRef.current) { setRecording(false); setRecordSeconds(0); }
      }
      return;
    }
    const isSequence = typeof mode === 'number';
    if (isSequence && clipsRef.current.length >= 20) { setHint('You can record up to 20 clips.'); return; }
    const used = isSequence ? recordLimit - remainingCameraSeconds(clipsRef.current, recordLimit) : 0;
    const limit = isSequence ? remainingCameraSeconds(clipsRef.current, recordLimit) : recordLimit;
    if (limit < MIN_RECORD_SECONDS) { setHint('Recording limit reached. Review or remove a clip.'); return; }
    const generation = captureGeneration.current;
    recordingRef.current = true;
    setRecording(true);
    setRecordSeconds(0);
    setHint(null);
    startedAt.current = Date.now();

    recordTimer.current = setInterval(() => {
      const elapsed = (Date.now() - startedAt.current) / 1000;
      setRecordSeconds(Math.min(recordLimit, used + elapsed));
      if (elapsed >= limit) stopActiveRecording();
    }, 100);

    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: Math.floor(limit) });
      const elapsed = (Date.now() - startedAt.current) / 1000;
      if (recordTimer.current) {
        clearInterval(recordTimer.current);
        recordTimer.current = null;
      }
      if (generation !== captureGeneration.current) return;
      if (video?.uri && mountedRef.current) {
        const measured = await recordedVideoDuration(video.uri, elapsed);
        if (generation !== captureGeneration.current || !mountedRef.current) return;
        if (measured < MIN_RECORD_SECONDS) {
          Alert.alert('Too short', 'Record at least one second of video.');
        } else {
          setGalleryUri(video.uri);
          setHint(null);
          const asset: MediaAsset = {
            id: `camera-${Date.now()}-${clipsRef.current.length}`,
            uri: video.uri,
            type: 'video',
            duration: measured,
            ...(measured > limit ? { trim: { start: 0, end: limit } } : {}),
            width: 1080,
            height: 1920,
            creationTime: Date.now(),
            initialFilter: captureFilter,
            initialFilterIntensity: filterIntensity,
            initialOnlineFilter,
            initialRetouch: retouch || undefined,
            initialEffectId: activeEffect?.id,
            initialEffectStrength: activeEffect ? effectStrength : undefined,
            initialSpeed: isSequence ? speed : undefined,
            ...(videoBackground?.kind === 'video' ? { initialBackgroundVideoUri: videoBackground.uri }
              : videoBackground ? { initialBackgroundImageUri: videoBackground.uri } : {}),
          };
          if (isSequence) {
            clipsRef.current = [...clipsRef.current, asset];
            setRecordedClips(clipsRef.current);
          } else {
            openEditorWithAsset(asset, speed);
          }
        }
      }
    } catch {
      if (mountedRef.current) setHint('Could not record the video. Try again.');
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

  const onArPhoto = (capture: ArCameraCapture) => {
    if (arPendingTimer.current) { clearTimeout(arPendingTimer.current); arPendingTimer.current = null; }
    busyRef.current = false;
    if (!mountedRef.current) return;
    setPreparingPhoto(false);
    setGalleryUri(capture.uri);
    setHint(null);
    const asset: MediaAsset = {
      id: `camera-${Date.now()}`,
      uri: capture.uri,
      type: 'photo',
      width: capture.width || 720,
      height: capture.height || 1280,
      duration: 0,
      creationTime: Date.now(),
      initialArEffectId: arPackage?.effect.id,
      initialArEffectName: arPackage?.effect.name,
    };
    openEditorWithAsset(asset);
  };

  const onArVideo = (capture: ArCameraCapture) => {
    if (arPendingTimer.current) { clearTimeout(arPendingTimer.current); arPendingTimer.current = null; }
    const elapsed = Math.max(0, (Date.now() - startedAt.current) / 1000);
    const measured = capture.durationMs && capture.durationMs > 0 ? capture.durationMs / 1000 : elapsed;
    if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null; }
    if (!mountedRef.current) return;
    recordingRef.current = false;
    busyRef.current = false;
    setRecording(false);
    setRecordSeconds(0);
    if (measured < MIN_RECORD_SECONDS) {
      Alert.alert('Too short', 'Record at least one second of video.');
      if (capture.uri.startsWith('file://')) void deleteAsync(capture.uri, { idempotent: true }).catch(() => {});
      return;
    }
    const isSequence = typeof mode === 'number';
    const limit = Math.min(recordLimit, 60);
    setGalleryUri(capture.uri);
    setHint(null);
    const asset: MediaAsset = {
      id: `camera-${Date.now()}-${clipsRef.current.length}`,
      uri: capture.uri,
      type: 'video',
      duration: measured,
      ...(measured > limit ? { trim: { start: 0, end: limit } } : {}),
      width: capture.width || 720,
      height: capture.height || 1280,
      creationTime: Date.now(),
      initialArEffectId: arPackage?.effect.id,
      initialArEffectName: arPackage?.effect.name,
      initialSpeed: isSequence ? speed : undefined,
    };
    if (isSequence) {
      clipsRef.current = [...clipsRef.current, asset];
      setRecordedClips(clipsRef.current);
    } else {
      openEditorWithAsset(asset, speed);
    }
  };

  const onArError = (message: string) => {
    if (arPendingTimer.current) { clearTimeout(arPendingTimer.current); arPendingTimer.current = null; }
    busyRef.current = false;
    if (recordingRef.current) {
      recordingRef.current = false;
      if (recordTimer.current) { clearInterval(recordTimer.current); recordTimer.current = null; }
      if (mountedRef.current) { setRecording(false); setRecordSeconds(0); }
    }
    if (mountedRef.current) {
      setPreparingPhoto(false);
      setHint(message || 'The AR effect could not continue. Try another effect or the regular camera.');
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
    if (clipsRef.current.length && (typeof next !== 'number' || remainingCameraSeconds(clipsRef.current, next) < 0.01)) {
      setHint('Finish or remove your clips before changing mode.');
      return;
    }
    pendingPhotoRef.current = false;
    pendingVideoRef.current = false;
    if (next !== 'photo' && photoBackground) setPhotoBackground(null);
    if (typeof next !== 'number' && videoBackground) setVideoBackground(null);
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

  const onCapturePressIn = (event: GestureResponderEvent) => {
    shutterStart.current = { y: event.nativeEvent.pageY, zoom: zoomRef.current };
    longPressRef.current = false;
    if ((mode !== 'photo' && typeof mode !== 'number') || Platform.OS === 'web' || !canChangeSettings()) return;
    holdRef.current = true;
    holdTimer.current = setTimeout(() => {
      if (!holdRef.current) return;
      longPressRef.current = true;
      if (mode === 'photo' && photoBackground) {
        setHint('Remove the photo background to record a video.');
        return;
      }
      if (arPackage) {
        runCountdown(() => { if (holdRef.current && !recordingRef.current) void startRecording(); });
      } else if (captureModeRef.current === 'video') {
        runCountdown(() => { if (holdRef.current) void startRecording(); });
      } else {
        pendingVideoRef.current = true;
        switchCaptureMode('video');
      }
    }, 250);
  };

  const onCapturePressOut = () => {
    shutterStart.current = null;
    if (mode !== 'photo' && typeof mode !== 'number') return;
    holdRef.current = false;
    pendingVideoRef.current = false;
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (!longPressRef.current) return;
    if (recordingRef.current) {
      lastReleaseRef.current = Date.now();
      stopActiveRecording();
    } else {
      cancelCountdown();
      if (mode === 'photo') switchCaptureMode('picture');
    }
  };

  const onShutterMove = (event: GestureResponderEvent) => {
    if (!holdRef.current || !recordingRef.current || !shutterStart.current) return;
    const next = cameraZoom(shutterStart.current.zoom, shutterStart.current.y - event.nativeEvent.pageY, 300);
    zoomRef.current = next;
    setZoom(next);
  };

  const onCapturePress = () => {
    if (mode === 'text') { void openTextEditor(); return; }
    if (longPressRef.current || Date.now() - lastReleaseRef.current < 500) return;
    if (typeof mode === 'number' && recordingRef.current) {
      stopActiveRecording();
      return;
    }
    if (!canChangeSettings()) return;
    if (effectsOpen) setEffectsOpen(false);
    if (filtersOpen) setFiltersOpen(false);
    if (arPackage) {
      if (!arReady) { setHint('AR camera is getting ready.'); return; }
      lightHaptic();
      runCountdown(() => { if (typeof mode === 'number') void startRecording(); else void takePhoto(); });
      return;
    }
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
    if (clipsRef.current.length) { setHint('Finish or remove your recorded clips first.'); return; }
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
          // On web, expo-image-picker returns the video duration in seconds.
          duration: asset.type === 'video' && Number.isFinite(asset.duration) ? Math.max(0, Number(asset.duration)) : 0,
          creationTime: Date.now(),
          isLog: false,
        }))
      );
    } catch {
      setHint('Could not open your gallery. Try again.');
    }
  };

  /* ------------------------------- Render --------------------------------- */

  if (photoReview) {
    return <PhotoBackgroundReview uri={photoReview.uri}
      hasEditorEffects={Boolean(photoReview.initialFilter || photoReview.initialOnlineFilter || photoReview.initialRetouch || photoReview.initialEffectId)}
      onRetake={discardPhotoReview}
      onAdjust={supportsPersonPhotoTransform() ? adjustPhotoReview : undefined}
      onChangeBackground={changeReviewBackground}
      onContinue={keepPhotoReview} />;
  }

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
        {Platform.OS === 'web' ? (
          <TouchableOpacity
            style={styles.permGalleryBtn}
            onPress={() => void openGallery()}
            accessibilityRole="button"
            accessibilityLabel="Choose from gallery">
            <Text style={styles.permGalleryText}>Choose from gallery</Text>
          </TouchableOpacity>
        ) : null}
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
        onOpenDrafts={() => go('/create/drafts')}
        validate={validatePick}
      />
    );
  }

  const shutterLabel = textMode ? 'Edit text post' : recording ? 'Stop recording'
    : typeof mode === 'number' ? 'Start recording' : 'Take a photo, or hold to record a video';
  const openFilters = () => { if (canChangeSettings()) setFiltersOpen(true); };
  const chooseFilter = (name: FilterName) => {
    if (!canChangeSettings()) return;
    setSpecialEffect(null);
    setFilter(name);
    setOnlineFilter(null);
  };
  const chooseOnlineFilter = (next: OnlineFilter, lutText: string) => {
    if (!canChangeSettings()) return;
    setSpecialEffect(null);
    setFilter('Normal');
    setOnlineFilter({ filter: next, lutText });
  };
  const clearOnlineFilter = () => {
    if (!canChangeSettings()) return;
    setSpecialEffect(null);
    setFilter('Normal');
    setOnlineFilter(null);
  };
  const openEffects = () => { if (canChangeSettings()) setEffectsOpen(true); };
  const choosePhotoBackground = async () => {
    if (!canChangeSettings()) return;
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false,
      });
      if (!picked.canceled && picked.assets?.[0]?.uri && mountedRef.current) {
        setPhotoBackground(picked.assets[0].uri);
      }
    } catch {
      if (mountedRef.current) setHint('Could not choose a photo. Try again.');
    }
  };
  const chooseVideoBackground = async (kind: 'photo' | 'video') => {
    if (!canChangeSettings()) return;
    if (kind === 'video' && !supportsVideoBackgroundVideo()) {
      setHint('Video green-screen backgrounds need the latest Esogram Android app.');
      return;
    }
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: [kind === 'video' ? 'videos' : 'images'], quality: kind === 'photo' ? 1 : undefined,
        allowsMultipleSelection: false,
      });
      const asset = picked.assets?.[0];
      if (picked.canceled || !asset?.uri || !mountedRef.current) return;
      if (!/^(file|content):\/\//.test(asset.uri)) {
        setHint(kind === 'video' ? 'Choose a video from this device. Try again.' : 'Choose a photo from this device. Try again.');
        return;
      }
      if (kind === 'video' && (!Number.isFinite(asset.duration ?? 0) || (asset.duration ?? 0) <= 0)) {
        setHint('Choose a video with a readable duration. Try again.');
        return;
      }
      setVideoBackground({ uri: asset.uri, kind });
    } catch {
      if (mountedRef.current) setHint(kind === 'video' ? 'Could not choose a video. Try again.' : 'Could not choose a photo. Try again.');
    }
  };
  const selectEffect = (id: string) => {
    if (!canChangeSettings()) return;
    if (clipsRef.current.length) { setHint('Finish your clips before changing effects.'); return; }
    setSpecialEffect(null);
    if (arPackageRef.current) {
      try { arRef.current?.cleanup(); } catch { /* AR view is closing. */ }
      setArPackage(null);
      setArReady(false);
      setArTracking(false);
      cameraReadyRef.current = false;
    }
    setEffectId(id);
    if (id === 'normal') setEffectStrengthOpen(false);
  };

  const selectGoldCoast = (id: string) => {
    if (id !== 'gold-coast' || !canChangeSettings()) return;
    if (clipsRef.current.length) { setHint('Finish your clips before changing effects.'); return; }
    if (arPackageRef.current) {
      try { arRef.current?.cleanup(); } catch { /* AR view is closing. */ }
      setArPackage(null);
      setArReady(false);
      setArTracking(false);
      cameraReadyRef.current = false;
    }
    setEffectId('normal');
    setEffectStrengthOpen(false);
    setSpecialEffect('gold-coast');
    setFilter('Los Angeles');
    setOnlineFilter(null);
  };

  const loadGildedMothPackage = async (): Promise<ArEffectPackage> => {
    const downloaded = await listDownloadedArEffects();
    for (const cachedEffect of downloaded) {
      const cached = await loadArEffectPackage(cachedEffect.id);
      if (!cached) continue;
      return {
        effect: GILDED_MOTH_EFFECT,
        manifest: GILDED_MOTH_MANIFEST,
        engineScript: cached.engineScript,
        engineNetwork: cached.engineNetwork,
        cached: true,
      };
    }
    if (!GILDED_MOTH_ENGINE_SOURCE) {
      throw new Error('Connect once to download the face tracker, then open Gilded Moth.');
    }
    const enginePackage = await downloadArEffect(GILDED_MOTH_ENGINE_SOURCE);
    return {
      effect: GILDED_MOTH_EFFECT,
      manifest: GILDED_MOTH_MANIFEST,
      engineScript: enginePackage.engineScript,
      engineNetwork: enginePackage.engineNetwork,
      cached: false,
    };
  };

  const chooseQuickArEffect = async (effect: ArEffect) => {
    if (!canChangeSettings() || clipsRef.current.length) return;
    if (quickArBusyId) return;
    setQuickArBusyId(effect.id);
    try {
      const pkg = effect.id === GILDED_MOTH_ID
        ? await loadGildedMothPackage()
        : (await loadArEffectPackage(effect.id)) ?? (await downloadArEffect(effect));
      if (!mountedRef.current) return;
      await activateArEffect(pkg);
    } catch (reason) {
      if (mountedRef.current) setHint(reason instanceof Error ? reason.message : 'The effect could not be opened.');
    } finally {
      if (mountedRef.current) setQuickArBusyId(null);
    }
  };

  const activateArEffect = async (pkg: ArEffectPackage) => {
    if (!canChangeSettings()) return;
    if (clipsRef.current.length) { setHint('Finish your clips before changing effects.'); return; }
    if (arPendingTimer.current) { clearTimeout(arPendingTimer.current); arPendingTimer.current = null; }
    setSpecialEffect(null);
    setEffectId('normal');
    setEffectStrengthOpen(false);
    setFilter('Normal');
    setOnlineFilter(null);
    setRetouch(false);
    setArReady(false);
    setArTracking(false);
    setArPackage(pkg);
    setEffectsTray(true);
    setHint(null);
  };

  const shutter = (
    <TouchableOpacity style={[styles.capture, compact && styles.captureCompact]}
      disabled={preparingText || (textMode && !text.trim())}
      onPress={onCapturePress} onPressIn={onCapturePressIn} onPressOut={onCapturePressOut}
      onTouchMove={onShutterMove} pressRetentionOffset={{ top: 300, bottom: 100, left: 100, right: 100 }}
      accessibilityRole="button" accessibilityLabel={shutterLabel}>
      {recording ? <View style={styles.captureStop} /> : textMode
        ? <Ionicons name="arrow-forward" size={29} color={colors.text} />
        : activeEffect
          ? <View style={styles.shutterEffect}><EffectOverlay effect={activeEffect} rounded={34} frameWidth={64} strength={effectStrength} />
            <Ionicons name={typeof mode === 'number' ? 'videocam' : 'camera'} size={24} color={colors.text} /></View>
          : <View style={[styles.captureInner, typeof mode === 'number' && styles.captureVideo]} />}
    </TouchableOpacity>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' && textMode ? 'padding' : undefined}
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + 6 }]}>
      <View style={styles.canvas} {...(Platform.OS !== 'web' ? pinchResponder.panHandlers : {})}>
        {!textMode ? (
          <>
            {arPackage && appActive && isFocused ? (
              <AREffectCamera ref={arRef} pkg={arPackage}
                facing={facing === 'front' ? 'front' : 'back'}
                style={StyleSheet.absoluteFill}
                onPhoto={onArPhoto} onVideo={onArVideo}
                onRecordingChange={(active) => {
                  if (active && arPendingTimer.current) { clearTimeout(arPendingTimer.current); arPendingTimer.current = null; }
                }}
                onReady={() => { if (mountedRef.current) { setArReady(true); setHint(null); } }}
                onTrackingChange={(tracking) => { if (mountedRef.current) setArTracking(tracking); }}
                onError={onArError} />
            ) : arPackage || !arReleased ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFill} />
            ) : (
              <View ref={cameraPreviewRef} pointerEvents="none" style={[StyleSheet.absoluteFill, previewLook as unknown as ViewStyle]}>
                <CameraView ref={cameraRef} active={appActive}
                  style={StyleSheet.absoluteFill} facing={facing}
                  flash={!isVideo && rearLight ? photoFlash : 'off'}
                  enableTorch={isVideo && rearLight && videoLight}
                  zoom={zoom} mode={captureMode} onCameraReady={onCameraReady} mirror={facing === 'front'} />
              </View>
            )}
            {!arPackage && filterPreset && filterPreset.opacity > 0 ? (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: filterPreset.tint, opacity: filterPreset.opacity * 0.9 }]} />
            ) : null}
            {!arPackage && onlineLook?.tint ? (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: onlineLook.tint.color, opacity: onlineLook.tint.opacity }]} />
            ) : null}
            {!arPackage ? retouchLayers.map((overlay, index) => (
              <View key={`camera-retouch-${index}`} pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: overlay.color, opacity: overlay.opacity }]} />
            )) : null}
            {!arPackage && activeEffect ? <EffectOverlay effect={activeEffect} frameWidth={width} strength={effectStrength} /> : null}
            {!arPackage && specialEffect === 'gold-coast' ? (
              <View pointerEvents="none" style={styles.goldCoastSticker}>
                <Ionicons name="location" size={14} color="#FFFFFF" />
                <Text style={styles.goldCoastStickerText}>Gold Coast</Text>
              </View>
            ) : null}
            {arPackage && appActive && !capturing && !isGildedMoth ? (
              <View pointerEvents="none" style={styles.arBadge}>
                <Ionicons name={arTracking ? 'sparkles' : 'hourglass-outline'} size={14} color={colors.text} />
                <Text style={styles.arBadgeText} numberOfLines={1}>{arPackage.effect.name}</Text>
              </View>
            ) : null}
            {!arPackage && grid ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {(['33.33%', '66.66%'] as const).map((position) => (
                  <View key={position} style={StyleSheet.absoluteFill}>
                    <View style={[styles.gridVertical, { left: position }]} />
                    <View style={[styles.gridHorizontal, { top: position }]} />
                  </View>
                ))}
              </View>
            ) : null}
            {!arPackage && activeEffect && mode === 'photo' && !capturing ? (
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

        {activeEffect && effectStrengthOpen && !textMode && !capturing && recordedClips.length === 0 ? (
          <View style={styles.effectStrengthControl}>
            <Text style={styles.effectStrengthLabel}>Strength</Text>
            <View style={styles.effectStrengthSlider}>
              <CustomSlider label="Camera effect strength" value={effectStrength} min={0} max={100}
                onChange={(value) => { if (canChangeSettings() && !clipsRef.current.length) setEffectStrength(value); }}
                onChangeEnd={(value) => { if (canChangeSettings() && !clipsRef.current.length) setEffectStrength(value); }} />
            </View>
            <Text style={styles.effectStrengthLabel}>{effectStrength}%</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close effect strength"
              onPress={() => setEffectStrengthOpen(false)} style={styles.effectStrengthClose}>
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        ) : null}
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
            onPress={() => { if (canChangeSettings()) { zoomRef.current = 0; setZoom(0); setFacing((current) => current === 'back' ? 'front' : 'back'); } }} />
            : <View style={styles.tool} />}
        </View>

        {activeEffectLabel && !textMode && !capturing && !isGildedMoth ? (
          <View pointerEvents="none" style={styles.effectInfo}>
            <View style={styles.effectInfoThumb}>
              {arPackage ? (
                <ArEffectThumbnail effect={arPackage.effect} fallbackUri={arPackage.effect.thumbnailUrl} style={StyleSheet.absoluteFill} />
              ) : activeEffect ? (
                <EffectArtwork effect={activeEffect} style={StyleSheet.absoluteFill} />
              ) : null}
            </View>
            <View style={styles.effectInfoText}>
              <Text style={styles.effectInfoName} numberOfLines={1}>{activeEffectLabel}</Text>
              <Text style={styles.effectInfoBy} numberOfLines={1}>Created by: Esogram</Text>
            </View>
          </View>
        ) : null}

        {!textMode && !capturing ? (
          <ScrollView style={[styles.toolRail, { bottom: compact ? 134 : 162 }]}
            contentContainerStyle={styles.railContent} showsVerticalScrollIndicator={false}>
            {rearLight ? (typeof mode === 'number' ? (
              <CameraTool icon={videoLight ? 'flashlight' : 'flashlight-outline'}
                label={videoLight ? 'Video light on' : 'Video light off'} selected={videoLight}
                onPress={() => { if (canChangeSettings()) setVideoLight((value) => !value); }} />
            ) : (
              <CameraTool icon={photoFlash === 'off' ? 'flash-off-outline' : 'flash-outline'}
                label={`Photo flash ${photoFlash}`} selected={photoFlash !== 'off'}
                badge={photoFlash === 'auto' ? 'AUTO' : undefined}
                onPress={() => { if (canChangeSettings()) setPhotoFlash((current) => current === 'off' ? 'auto' : current === 'auto' ? 'on' : 'off'); }} />
            )) : null}
            <CameraTool icon="timer-outline" label={timer ? `Timer ${timer} seconds` : 'Timer off'}
              selected={timer > 0} badge={timer ? `${timer}s` : undefined}
              onPress={() => setTimer((current) => current === 0 ? 3 : current === 3 ? 10 : 0)} />
            {activeEffect && recordedClips.length === 0 ? (
              <CameraTool icon="options-outline" label="Adjust effect strength" selected={effectStrengthOpen}
                onPress={() => { if (canChangeSettings()) setEffectStrengthOpen((value) => !value); }} />
            ) : null}
            {Platform.OS === 'android' && mode === 'photo' ? (
              <CameraTool icon="image-outline" label={photoBackground ? 'Change photo background' : 'Choose photo background'}
                selected={Boolean(photoBackground)} onPress={() => void choosePhotoBackground()} />
            ) : null}
            {Platform.OS === 'android' && mode === 'photo' && photoBackground ? (
              <CameraTool icon="close-circle-outline" label="Remove photo background"
                onPress={() => setPhotoBackground(null)} />
            ) : null}
            {videoGreenScreen && isVideo ? (
              <CameraTool icon={videoBackground?.kind === 'video' ? 'videocam-outline' : 'image-outline'}
                label={videoBackground ? `Change ${videoBackground.kind === 'video' ? 'video' : 'photo'} background` : 'Choose video or photo background'}
                selected={Boolean(videoBackground)} onPress={() => { if (canChangeSettings()) setGreenScreenOpen(true); }} />
            ) : null}
            {videoGreenScreen && isVideo && videoBackground ? (
              <CameraTool icon="close-circle-outline" label="Remove video background"
                onPress={() => setVideoBackground(null)} />
            ) : null}
            {!storyMode && Platform.OS !== 'web' ? (
              <CameraTool icon="speedometer-outline" label={`Recording speed, ${speed}×`} badge={`${speed}×`}
                selected={speed !== 1} onPress={() => { if (canChangeSettings()) setSpeedOpen(true); }} />
            ) : null}
            <CameraTool icon="color-wand-outline" label={retouch ? 'Retouch on, glam glow' : 'Retouch off'} selected={retouch}
              onPress={() => { if (canChangeSettings()) setRetouch((value) => !value); }} />
            <CameraTool icon="color-filter-outline" label="Camera filters" selected={Boolean(captureFilter || onlineFilter)}
              onPress={openFilters} />
            <CameraTool icon="sparkles-outline" label="AR effects library" selected={Boolean(arPackage)}
              onPress={() => { if (canChangeSettings()) setEffectsOpen(true); }} />
            <CameraTool icon={toolsOpen ? 'chevron-up' : 'chevron-down'} label={toolsOpen ? 'Fewer camera tools' : 'More camera tools'}
              selected={toolsOpen} onPress={() => setToolsOpen((value) => !value)} />
            {toolsOpen ? <>
              <CameraTool icon="grid-outline" label="Framing grid" selected={grid} onPress={() => setGrid((value) => !value)} />
              {Platform.OS !== 'web' ? <CameraTool icon={zoom ? 'contract-outline' : 'expand-outline'}
                label={zoom ? 'Zoom out' : 'Zoom in'} selected={zoom > 0} onPress={() => { const next = zoomRef.current ? 0 : 0.12; zoomRef.current = next; setZoom(next); }} /> : null}
              <CameraTool icon="sparkles-outline" label={effectsTray ? 'Hide effect carousel' : 'Show effect carousel'} selected={effectsTray}
                onPress={() => setEffectsTray((value) => !value)} />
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
        {photoBackground && mode === 'photo' && !capturing ? (
          <View pointerEvents="none" style={styles.backgroundNotice}>
            <Text style={styles.hintText}>Background added after taking a photo</Text>
          </View>
        ) : null}
        {videoBackground && isVideo && !capturing ? (
          <View pointerEvents="none" style={styles.backgroundNotice}>
            <Text style={styles.hintText}>{videoBackground.kind === 'video' ? 'Video green screen added in the editor' : 'Green screen added in the editor'}</Text>
          </View>
        ) : null}
        {preparingPhoto ? (
          <View style={styles.countdownWrap} pointerEvents="auto" accessibilityLabel="Preparing photo background">
            <ActivityIndicator size="large" color={colors.text} />
          </View>
        ) : null}

        {recordedClips.length > 0 && !capturing ? (
          <View style={styles.recordedActions}>
            <TouchableOpacity style={styles.recordedButton} accessibilityRole="button" accessibilityLabel="Delete last recorded clip"
              onPress={() => { clipsRef.current = clipsRef.current.slice(0, -1); setRecordedClips(clipsRef.current); }}>
              <Ionicons name="trash-outline" size={24} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.recordedButton, styles.reviewButton]} accessibilityRole="button" accessibilityLabel={`Review ${recordedClips.length} recorded clips`}
              onPress={() => setReviewIndex(recordedClips.length - 1)}>
              <Ionicons name="play-circle-outline" size={22} color={colors.text} />
              <Text style={styles.recordedLabel}>{recordedClips.length} · {formatDuration(recordedSeconds)}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.recordedButton, styles.continueButton]} accessibilityRole="button" accessibilityLabel="Continue to editor"
              onPress={() => navigation.replace('Editor', { assets: clipsRef.current, type: 'reel', speed: 1, direct: true, storyMode, audio: audioPreset })}>
              <Ionicons name="checkmark" size={25} color={colors.text} />
            </TouchableOpacity>
          </View>
        ) : null}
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
            {recording || recordedClips.length > 0 ? <RecordingRing progress={(recording ? recordSeconds : recordedSeconds) / recordLimit} /> : null}
            <CameraEffectCarousel
              selected={effectId}
              selectedArId={arPackage?.effect.id}
              selectedSpecialId={specialEffect}
              loadingArId={quickArBusyId}
              onSelect={selectEffect}
              onSelectAr={(effect) => { void chooseQuickArEffect(effect); }}
              onSelectSpecial={selectGoldCoast}
              narrow={width < 340}
              showEffects={!capturing && !textMode && effectsTray}>
              {shutter}
            </CameraEffectCarousel>
          </View>
        </View>
      </View>

      {activeSaved && !textMode ? (
        <View pointerEvents="none" style={[styles.savedPill, { bottom: Math.round(height * 0.42) + 10 }]}>
          <Ionicons name="bookmark" size={14} color="#FFD60A" />
          <Text style={styles.savedPillText}>Saved</Text>
        </View>
      ) : null}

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
      {speedOpen ? (
        <Sheet visible onClose={() => setSpeedOpen(false)} title="Recording speed"
          description={mode === 'photo' ? 'Applies when you hold the shutter to record video.' : 'Applies to the next clip you record.'}>
          <View style={styles.speedOptions}>
            {CAMERA_SPEEDS.map((choice) => (
              <TouchableOpacity key={choice} style={[styles.speedOption, { borderColor: speed === choice ? theme.text : theme.border }]}
                accessibilityRole="button" accessibilityLabel={choice === 1 ? '1×, normal speed' : `${choice}× speed`}
                accessibilityState={{ selected: speed === choice }} onPress={() => { setSpeed(choice); setSpeedOpen(false); }}>
                <Text style={[styles.speedLabel, { color: theme.text }]}>{choice}×</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Sheet>
      ) : null}
      <Modal visible={reviewIndex !== null} animationType="slide" onRequestClose={() => setReviewIndex(null)}>
        <View style={styles.reviewScreen}>
          {reviewAsset ? (
            <View style={[StyleSheet.absoluteFill, reviewOnlineLook
              ? lookFilterStyle(reviewOnlineLook.look) as unknown as ViewStyle
              : reviewAsset.initialRetouch
                ? photoLookStyle(reviewAsset.initialFilter ?? 'Normal', 90, GLAM_GLOW_RETOUCH) as unknown as ViewStyle
                : reviewAsset.initialFilter
                  ? lookFilterStyle(filterLook(reviewAsset.initialFilter)) as unknown as ViewStyle : null]}>
              <Video key={reviewAsset.id} source={{ uri: reviewAsset.uri }} style={StyleSheet.absoluteFill}
                resizeMode={ResizeMode.CONTAIN} rate={reviewAsset.initialSpeed ?? 1} shouldPlay={appActive} isLooping useNativeControls />
              {reviewOnlineLook?.tint ? (
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: reviewOnlineLook.tint.color, opacity: reviewOnlineLook.tint.opacity }]} />
              ) : null}
              {reviewAsset.initialRetouch ? photoRetouchOverlays(GLAM_GLOW_RETOUCH).map((overlay, index) => (
                <View key={`review-retouch-${index}`} pointerEvents="none"
                  style={[StyleSheet.absoluteFill, { backgroundColor: overlay.color, opacity: overlay.opacity }]} />
              )) : null}
              {reviewAsset.initialEffectId && findReelEffect(reviewAsset.initialEffectId!)
                ? <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <EffectOverlay effect={findReelEffect(reviewAsset.initialEffectId!)!} frameWidth={width}
                      strength={reviewAsset.initialEffectStrength} />
                  </View> : null}
            </View>
          ) : null}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close recorded clip review" style={[styles.reviewClose, styles.recordedButton]} onPress={() => setReviewIndex(null)}>
            <Text style={styles.recordedLabel}>Done</Text>
          </TouchableOpacity>
          {reviewIndex !== null ? <View style={styles.reviewNavigation}>
            <TouchableOpacity style={styles.recordedButton} accessibilityRole="button" accessibilityLabel="Previous recorded clip" disabled={reviewIndex === 0}
              onPress={() => setReviewIndex(Math.max(0, reviewIndex - 1))}><Text style={styles.recordedLabel}>Previous</Text></TouchableOpacity>
            <Text style={styles.recordedLabel}>{reviewIndex + 1} / {recordedClips.length}</Text>
            <TouchableOpacity style={styles.recordedButton} accessibilityRole="button" accessibilityLabel="Next recorded clip" disabled={reviewIndex >= recordedClips.length - 1}
              onPress={() => setReviewIndex(Math.min(recordedClips.length - 1, reviewIndex + 1))}><Text style={styles.recordedLabel}>Next</Text></TouchableOpacity>
          </View> : null}
        </View>
      </Modal>
      {filtersOpen ? <CameraFilterPicker selected={onlineFilter ? null : filter} selectedOnlineId={onlineFilter?.filter.id}
        selectedOnlineName={onlineFilter?.filter.name}
        onSelect={chooseFilter} onSelectOnline={chooseOnlineFilter} onClearOnline={clearOnlineFilter}
        floatingAction={shutter} onClose={() => setFiltersOpen(false)} /> : null}
      {effectsOpen ? (
        <CameraEffectSheet visible effectId={effectId} arPackageId={arPackage?.effect.id}
          onClose={() => { setEffectsOpen(false); }}
          onSelectEffect={(id) => selectEffect(id)}
          onActivate={(pkg) => { setEffectsOpen(false); void activateArEffect(pkg); }}
          onDeleted={(id) => { if (arPackageRef.current?.effect.id === id) selectEffect('normal'); }}
          onSavedIdsChange={setSavedEffectIds}
          floatingAction={shutter} />
      ) : null}
      {greenScreenOpen ? (
        <Sheet visible onClose={() => setGreenScreenOpen(false)} title="Green screen"
          description="Choose a background behind you. It is added after you record, in the editor.">
          <View style={styles.greenScreenChoices}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Choose green-screen photo background"
              style={[styles.greenScreenChoice, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => { setGreenScreenOpen(false); void chooseVideoBackground('photo'); }}>
              <View style={[styles.greenScreenChoiceIcon, { backgroundColor: theme.elevated }]}>
                <Ionicons name="image-outline" size={24} color={theme.text} />
              </View>
              <Text style={[styles.greenScreenChoiceTitle, { color: theme.text }]}>Photo</Text>
              <Text style={[styles.greenScreenChoiceHint, { color: theme.textMuted }]}>A still image behind you</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Choose green-screen video background"
              accessibilityState={{ disabled: !supportsVideoBackgroundVideo() }}
              style={[styles.greenScreenChoice, { backgroundColor: theme.surface, borderColor: theme.border }, !supportsVideoBackgroundVideo() && styles.greenScreenChoiceDisabled]}
              onPress={() => { if (supportsVideoBackgroundVideo()) { setGreenScreenOpen(false); void chooseVideoBackground('video'); } }}>
              <View style={[styles.greenScreenChoiceIcon, { backgroundColor: theme.elevated }]}>
                <Ionicons name="videocam-outline" size={24} color={theme.text} />
              </View>
              <Text style={[styles.greenScreenChoiceTitle, { color: theme.text }]}>Video</Text>
              <Text style={[styles.greenScreenChoiceHint, { color: theme.textMuted }]}>
                {supportsVideoBackgroundVideo() ? 'A looping video behind you' : 'Needs a debug app build'}
              </Text>
            </TouchableOpacity>
          </View>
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
  permGalleryBtn: {
    borderColor: colors.secondary,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 22,
    minHeight: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permGalleryText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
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
  goldCoastSticker: {
    position: 'absolute', bottom: 214, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: 'rgba(17,94,170,0.82)',
    borderWidth: 1, borderColor: 'rgba(255,224,138,0.9)',
  },
  goldCoastStickerText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', fontStyle: 'italic' },
  captureRow: { alignItems: 'center', justifyContent: 'center', height: 118 },
  captureRowCompact: { height: 94 },
  capture: { width: 72, height: 72, borderRadius: 36, borderColor: '#FFFFFF', borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  captureCompact: { width: 62, height: 62, borderRadius: 31 },
  shutterEffect: { width: '88%', height: '88%', borderRadius: 36, backgroundColor: '#3B3544', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  tapPreview: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingBottom: 74 },
  tapLabel: { color: colors.text, fontSize: 17, fontWeight: '700', textShadowColor: '#333333', textShadowRadius: 4 },
  captureInner: { width: '88%', height: '88%', borderRadius: 36, backgroundColor: '#FE2C55' },
  captureVideo: { backgroundColor: colors.danger },
  captureStop: { width: 28, height: 28, borderRadius: 6, backgroundColor: colors.danger },
  ring: { position: 'absolute', width: 88, height: 88, alignItems: 'center', justifyContent: 'center' },
  ringSlot: { position: 'absolute', width: 88, height: 88, alignItems: 'center' },
  effectStrengthControl: { position: 'absolute', top: 65, left: 12, right: 60, minHeight: TOUCH,
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 10, borderRadius: radius.md, backgroundColor: colors.overlaySurface },
  effectStrengthLabel: { color: colors.text, fontSize: 12, fontWeight: '700' },
  effectStrengthSlider: { flex: 1 },
  effectStrengthClose: { minHeight: TOUCH, minWidth: TOUCH, alignItems: 'center', justifyContent: 'center' },
  recordedActions: { position: 'absolute', bottom: 196, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.7)' },
  arBadge: { position: 'absolute', top: 64, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.58)', zIndex: 15, maxWidth: '70%' },
  arBadgeText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  effectInfo: { position: 'absolute', top: 62, left: 12, right: 64, flexDirection: 'row', alignItems: 'center', gap: 9, zIndex: 24 },
  effectInfoThumb: { width: 42, height: 42, borderRadius: 9, overflow: 'hidden', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.85)', backgroundColor: '#2A2A2E' },
  effectInfoText: { flex: 1, gap: 1 },
  effectInfoName: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  effectInfoBy: { color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  savedPill: { position: 'absolute', left: 14, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(30,30,32,0.78)', zIndex: 66, elevation: 66 },
  savedPillText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  recordedButton: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  backgroundNotice: { position: 'absolute', top: 70, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.overlaySurface },
  reviewButton: { flexDirection: 'row' },
  continueButton: { backgroundColor: colors.danger, borderRadius: radius.pill },
  recordedLabel: { color: colors.text, fontSize: 14, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 8 },
  speedOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  speedOption: { borderWidth: 1, borderRadius: radius.pill, minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  speedLabel: { fontWeight: '700', fontSize: 15 },
  reviewScreen: { flex: 1, backgroundColor: '#000000' },
  reviewClose: { position: 'absolute', top: 45, right: 15, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12 },
  reviewNavigation: { position: 'absolute', bottom: 90, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12 },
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
  greenScreenChoices: { flexDirection: 'row', gap: 10 },
  greenScreenChoice: { flex: 1, minHeight: 124, borderWidth: 1, borderRadius: radius.md, padding: 14, justifyContent: 'center', gap: 3 },
  greenScreenChoiceDisabled: { opacity: 0.5 },
  greenScreenChoiceIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginBottom: 5 },
  greenScreenChoiceTitle: { fontSize: 15, fontWeight: '700' },
  greenScreenChoiceHint: { fontSize: 12, lineHeight: 16 },
});
