import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { gifPreview } from '@/lib/giphy';
import { Asset } from 'expo-asset';
import AudioMixer from '@esogram/audio-mixer';
import { transcribeClips } from '@/lib/media/studioCaptions';
import { Ionicons } from '@expo/vector-icons';
import {
  BottomSheetBackdrop,
  BottomSheetFlatList,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { Audio, ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import { readAsStringAsync } from 'expo-file-system/legacy';
import { Image } from 'expo-image';
import { captureRef } from 'react-native-view-shot';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import AnimatedReanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DraggableOverlay } from '../components/DraggableOverlay';
import { EditorToolbar, type EditorTool } from '../components/EditorToolbar';
import { Slider } from '../components/Slider';
import { router } from 'expo-router';
import { useCreateStore } from '@/store/createStore';
import { useStoryStore } from '@/store/storyStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { persistEditorExport } from '@/lib/media/persistEditorExport';
import { initialBrush, InkTools, StudioInk } from '../components/StudioInk';
import { deleteEditorTemp, makeTimelineExportPlan, renderEditorTimeline, timelineExportAvailability, type TimelineOverlay } from '@/lib/media/editorTimeline';
import { VideoTimeline } from '../components/VideoTimeline';
import {
  getAudiusStreamUrl,
  getTrendingAudiusTracks,
  searchAudiusTracks,
  type AudiusTrack,
} from '@/lib/audius';
import { isApiConfigured } from '@/lib/config';
import type { AudioTrack as LibraryTrack } from '@/lib/globalMusic';
import { useMusicStore } from '@/store/musicStore';
import {
  CAPTION_STYLES,
  EFFECT_NAMES,
  FILTER_PRESETS,
  LOG_PROFILES,
  OVERLAY_ANIMATIONS,
  RESTYLE_PRESETS,
  SOUND_EFFECTS,
  SOUND_EFFECT_FILES,
  STICKER_CATALOG,
  STICKER_CATEGORIES,
  TEXT_COLORS,
  TEXT_FONTS,
  type StickerCategory,
} from '../data/editorPresets';
import type { RootStackScreenProps } from '../navigation/types';
import {
  FIRST_DRAFT_MIN_CLIPS,
  clipIndexAtTime,
  clipOutputDuration,
  timelineDuration,
  timelineStartOf,
  useEditorStore,
} from '../store/editorStore';
import { colors, radius, TOUCH } from '../theme';
import type {
  AudioTrack,
  CaptionStyle,
  CaptionWord,
  EditorClip,
  EffectName,
  FilterName,
  OverlayAnimation,
  OverlayMedia,
  StickerOverlay,
  TextFont,
  TextOverlay,
} from '../types/create';
import { clamp, formatDuration, formatSpeed } from '../utils/format';
import { cubePreviewLook, parseCubeLut } from '../utils/lut';

type SheetKind = 'audio' | 'stickers' | 'export' | 'overlay' | 'drafts';

const SHEET_SNAP: Record<SheetKind, string[]> = {
  audio: ['90%'],
  stickers: ['84%'],
  export: ['66%'],
  overlay: ['36%'],
  drafts: ['60%'],
};

const SPEED_OPTIONS: number[] = [0.3, 0.5, 1, 1.5, 2, 3];

/** Maps a global Audius track to the editor's audio shape. */
function toEditorTrack(track: AudiusTrack): AudioTrack {
  return {
    id: track.id,
    title: track.name,
    artist: track.artist,
    duration: Math.max(1, Math.round(track.duration || 0)),
    previewUrl: getAudiusStreamUrl(track.id),
    artworkUrl: track.artworkUrl ?? null,
  };
}

/** Saved music store track in the editor's audio shape. */
function fromLibraryTrack(track: LibraryTrack): AudioTrack {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    duration: track.durationSec,
    previewUrl: track.previewUrl,
    artworkUrl: track.artworkUrl,
  };
}

/** Editor track in the saved music store shape. */
function toLibraryTrack(track: AudioTrack): LibraryTrack {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    durationSec: track.duration,
    mood: 'Trending',
    previewUrl: track.previewUrl,
    artworkUrl: track.artworkUrl ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Small building blocks                                                      */
/* -------------------------------------------------------------------------- */

function Chip({
  label,
  active,
  onPress,
  accent = colors.primary,
  badge,
  green = false,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  accent?: string;
  badge?: string | null;
  green?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        chipStyles.chip,
        active ? { backgroundColor: green ? colors.firstDraft : accent, borderColor: 'transparent' } : null,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}>
      <Text style={[chipStyles.label, active ? chipStyles.labelActive : null]}>{label}</Text>
      {badge ? (
        <View style={[chipStyles.badge, green ? { backgroundColor: colors.firstDraft } : null]}>
          <Text style={chipStyles.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

const chipStyles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  labelActive: {
    color: colors.text,
  },
  badge: {
    backgroundColor: colors.primary,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  badgeText: {
    color: colors.text,
    fontSize: 8,
    fontWeight: '900',
  },
});

function textFontStyle(font: TextFont): TextStyle {
  if (font === 'Classic') {
    return { fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontWeight: '600' };
  }
  if (font === 'Bold') return { fontWeight: '900' };
  if (font === 'Typewriter') {
    return { fontFamily: Platform.select({ ios: 'Courier', android: 'monospace' }), fontWeight: '700' };
  }
  return { fontWeight: '600' };
}

function effectFilterStyle(effect: EffectName): ViewStyle | undefined {
  switch (effect) {
    case '4K':
      return { filter: [{ contrast: 1.12 }, { saturate: 1.08 }] };
    case '8K':
      return { filter: [{ contrast: 1.22 }, { saturate: 1.15 }, { brightness: 1.04 }] };
    case 'Blur':
      return { filter: [{ brightness: 0.97 }, { contrast: 0.86 }, { saturate: 0.9 }] };
    case 'Glitch':
      return { filter: [{ contrast: 1.22 }, { saturate: 1.45 }] };
    default:
      return undefined;
  }
}

/** Applies the Zoom / Shake / Glitch motion while the reel plays. */
function EffectBox({
  effect,
  playing,
  style,
  children,
}: {
  effect: EffectName;
  playing: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const zoom = useRef(new Animated.Value(1)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const glitch = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    zoom.stopAnimation();
    shake.stopAnimation();
    glitch.stopAnimation();
    zoom.setValue(1);
    shake.setValue(0);
    glitch.setValue(1);
    if (!playing) return;
    let loop: Animated.CompositeAnimation | null = null;
    if (effect === 'Zoom') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(zoom, { toValue: 1.12, duration: 2400, useNativeDriver: true }),
          Animated.timing(zoom, { toValue: 1, duration: 2400, useNativeDriver: true }),
        ])
      );
    } else if (effect === 'Shake') {
      const step = (toValue: number) => Animated.timing(shake, { toValue, duration: 60, useNativeDriver: true });
      loop = Animated.loop(Animated.sequence([step(-6), step(6), step(-4), step(4), step(0), Animated.delay(220)]));
    } else if (effect === 'Glitch') {
      const step = (toValue: number) => Animated.timing(glitch, { toValue, duration: 70, useNativeDriver: true });
      loop = Animated.loop(Animated.sequence([step(0.35), step(1), step(0.6), step(1), Animated.delay(800)]));
    }
    if (loop) loop.start();
    return () => {
      loop?.stop();
    };
  }, [effect, playing, zoom, shake, glitch]);

  const motionStyle: Animated.WithAnimatedObject<ViewStyle> =
    effect === 'Zoom'
      ? { transform: [{ scale: zoom }] }
      : effect === 'Shake'
        ? { transform: [{ translateX: shake }] }
        : effect === 'Glitch'
          ? { opacity: glitch }
          : {};
  const filterStyle = effectFilterStyle(effect);

  return (
    <Animated.View style={[style, motionStyle]}>
      <View style={[styles.flex, filterStyle]}>{children}</View>
    </Animated.View>
  );
}

/** Text / sticker entrance animation (Fade In, Pop, Slide, Bounce). */
function AnimatedOverlayBox({
  animation,
  playing,
  children,
}: {
  animation: OverlayAnimation;
  playing: boolean;
  children: ReactNode;
}) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    value.stopAnimation();
    value.setValue(0);
    if (animation === 'None' || !playing) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: 420, useNativeDriver: true }),
        Animated.delay(160),
        Animated.timing(value, { toValue: 0, duration: 420, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [animation, playing, value]);

  let style: Animated.WithAnimatedObject<ViewStyle> = {};
  if (animation === 'Fade In') {
    style = { opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }) };
  } else if (animation === 'Pop') {
    style = { transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.08] }) }] };
  } else if (animation === 'Slide') {
    style = { transform: [{ translateX: value.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] };
  } else if (animation === 'Bounce') {
    style = { transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] };
  }
  return <Animated.View style={style}>{children}</Animated.View>;
}

function layerTransform(item: TextOverlay | StickerOverlay): Pick<ViewStyle, 'transform'> {
  return { transform: [{ rotate: (item.rotation ?? 0) + 'deg' }, { scale: item.scale ?? 1 }] };
}

function textOverlayStyle(item: TextOverlay): TextStyle {
  return {
    color: item.color,
    fontSize: 22,
    ...textFontStyle(item.font),
    ...(item.background
      ? {
          backgroundColor: 'rgba(0,0,0,0.62)',
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 6,
          overflow: 'hidden',
        }
      : {
          textShadowColor: 'rgba(0,0,0,0.85)',
          textShadowOffset: { width: 0, height: 1 },
          textShadowRadius: 4,
        }),
  };
}

function captionTextStyle(style: CaptionStyle): TextStyle {
  if (style === 'Bold') {
    return {
      color: '#FFFFFF',
      fontSize: 22,
      fontWeight: '900',
      textTransform: 'uppercase',
      textShadowColor: '#000000',
      textShadowOffset: { width: 0, height: 2 },
      textShadowRadius: 5,
    };
  }
  if (style === 'Karaoke') {
    return {
      color: '#FFD600',
      fontSize: 21,
      fontWeight: '900',
      backgroundColor: 'rgba(0,0,0,0.55)',
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 6,
      overflow: 'hidden',
    };
  }
  if (style === 'Typewriter') {
    return {
      color: '#FFFFFF',
      fontSize: 18,
      fontWeight: '700',
      fontFamily: Platform.select({ ios: 'Courier', android: 'monospace' }),
      backgroundColor: 'rgba(0,0,0,0.72)',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 4,
      overflow: 'hidden',
    };
  }
  return {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    textShadowColor: '#000000',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  };
}

function lutTint(logProfile: string | null): { color: string; opacity: number } {
  if (logProfile === 'S-Log') return { color: '#7A9CFF', opacity: 0.14 };
  if (logProfile === 'V-Log') return { color: '#FFB07A', opacity: 0.14 };
  if (logProfile === 'C-Log') return { color: '#7AFFD0', opacity: 0.12 };
  return { color: '#FFD9A0', opacity: 0.08 };
}

function filterOpacityFor(filter: FilterName, intensity: number): number {
  const preset = FILTER_PRESETS.find((item) => item.name === filter);
  if (!preset || preset.tint === 'transparent') return 0;
  return (preset.opacity * clamp(intensity, 0, 100)) / 100;
}

/* -------------------------------------------------------------------------- */
/* Editor screen                                                              */
/* -------------------------------------------------------------------------- */

export default function CreatorStudio({ navigation, route }: RootStackScreenProps<'Editor'>) {
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isTablet = winW >= 768 && winW > winH;

  /* ------------------------------ Store state ----------------------------- */
  const projectName = useEditorStore((state) => state.projectName);
  const clips = useEditorStore((state) => state.clips);
  const currentClip = useEditorStore((state) => state.currentClip);
  const texts = useEditorStore((state) => state.texts);
  const stickers = useEditorStore((state) => state.stickers);
  const overlay = useEditorStore((state) => state.overlay);
  const audio = useEditorStore((state) => state.audio);
  const voiceoverUri = useEditorStore((state) => state.voiceoverUri);
  const voiceoverVolume = useEditorStore((state) => state.voiceoverVolume);
  const soundEffect = useEditorStore((state) => state.soundEffect);
  const beatSync = useEditorStore((state) => state.beatSync);
  const cameraVolume = useEditorStore((state) => state.cameraVolume);
  const musicVolume = useEditorStore((state) => state.musicVolume);
  const savedTrackIds = useMusicStore((state) => state.savedIds);
  const libraryTracks = useMusicStore((state) => state.tracks);
  const filter = useEditorStore((state) => state.filter);
  const filterIntensity = useEditorStore((state) => state.filterIntensity);
  const restylePreset = useEditorStore((state) => state.restylePreset);
  const effect = useEditorStore((state) => state.effect);
  const lut = useEditorStore((state) => state.lut);
  const logSource = useEditorStore((state) => state.logSource);
  const logProfile = useEditorStore((state) => state.logProfile);
  const captions = useEditorStore((state) => state.captions);
  const captionsEnabled = useEditorStore((state) => state.captionsEnabled);
  const captionsStyle = useEditorStore((state) => state.captionsStyle);
  const captionsGenerating = useEditorStore((state) => state.captionsGenerating);
  const firstDraft = useEditorStore((state) => state.firstDraft);
  const drafts = useEditorStore((state) => state.drafts);
  const trimStart = useEditorStore((state) => state.trimStart);
  const trimEnd = useEditorStore((state) => state.trimEnd);
  const speed = useEditorStore((state) => state.speed);
  const playhead = useEditorStore((state) => state.playhead);
  const isPlaying = useEditorStore((state) => state.isPlaying);

  const initEditor = useEditorStore((state) => state.initEditor);
  const setProjectName = useEditorStore((state) => state.setProjectName);
  const trimActiveClip = useEditorStore((state) => state.trimActiveClip);
  const moveText = useEditorStore((state) => state.moveText);
  const moveSticker = useEditorStore((state) => state.moveSticker);
  const addSticker = useEditorStore((state) => state.addSticker);
  const updateText = useEditorStore((state) => state.updateText);
  const removeText = useEditorStore((state) => state.removeText);
  const removeSticker = useEditorStore((state) => state.removeSticker);
  const addText = useEditorStore((state) => state.addText);
  const updateOverlay = useEditorStore((state) => state.updateOverlay);
  const setOverlay = useEditorStore((state) => state.setOverlay);
  const removeOverlay = useEditorStore((state) => state.removeOverlay);
  const setAudio = useEditorStore((state) => state.setAudio);
  const setMusicVolume = useEditorStore((state) => state.setMusicVolume);
  const setCameraVolume = useEditorStore((state) => state.setCameraVolume);
  const toggleSavedTrack = useMusicStore((state) => state.toggleSave);
  const setVoiceoverUri = useEditorStore((state) => state.setVoiceoverUri);
  const setVoiceoverVolume = useEditorStore((state) => state.setVoiceoverVolume);
  const setSoundEffect = useEditorStore((state) => state.setSoundEffect);
  const applyBeatSync = useEditorStore((state) => state.applyBeatSync);
  const setFilter = useEditorStore((state) => state.setFilter);
  const setFilterIntensity = useEditorStore((state) => state.setFilterIntensity);
  const setEffect = useEditorStore((state) => state.setEffect);
  const applyRestyle = useEditorStore((state) => state.applyRestyle);
  const setLut = useEditorStore((state) => state.setLut);
  const setLutIntensity = useEditorStore((state) => state.setLutIntensity);
  const setLutLogProfile = useEditorStore((state) => state.setLutLogProfile);
  const setLogProfile = useEditorStore((state) => state.setLogProfile);
  const removeLut = useEditorStore((state) => state.removeLut);
  const setCaptionsEnabled = useEditorStore((state) => state.setCaptionsEnabled);
  const setCaptionsStyle = useEditorStore((state) => state.setCaptionsStyle);
  const clearCaptions = useEditorStore((state) => state.clearCaptions);
  const startFirstDraft = useEditorStore((state) => state.startFirstDraft);
  const saveDraft = useEditorStore((state) => state.saveDraft);
  const loadDraft = useEditorStore((state) => state.loadDraft);
  const deleteDraft = useEditorStore((state) => state.deleteDraft);
  const duplicateClip = useEditorStore((state) => state.duplicateClip);
  const reorderClip = useEditorStore((state) => state.reorderClip);
  const discardClip = useEditorStore((state) => state.discardClip);
  const replaceClip = useEditorStore((state) => state.replaceClip);
  const setSpeed = useEditorStore((state) => state.setSpeed);
  const setTextAnimation = useEditorStore((state) => state.setTextAnimation);
  const setStickerAnimation = useEditorStore((state) => state.setStickerAnimation);

  /* ------------------------------ Local state ----------------------------- */
  const [brush, setBrush] = useState(initialBrush);
  const ink = useEditorStore(state => state.ink);
  const photoView = useRef<View>(null);
  const [activeTool, setActiveTool] = useState<EditorTool | null>(null);
  const [sheetKind, setSheetKind] = useState<SheetKind | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [narrating, setNarrating] = useState(false);
  const narrate = async (text: string) => {
    if (!text || narrating) return;
    setNarrating(true);
    const original = useEditorStore.getState();
    try {
      const uri = await AudioMixer.narrate(text);
      const current = useEditorStore.getState();
      if (current.clips !== original.clips || current.voiceoverUri !== original.voiceoverUri) {
        await deleteEditorTemp(uri);
        return;
      }
      setVoiceoverUri(uri);
      Alert.alert('Speech added', 'Use Voiceover to preview or adjust the volume.');
    } catch (error) {
      Alert.alert('Text-to-speech', error instanceof Error ? error.message : 'Could not generate speech.');
    } finally {
      setNarrating(false);
    }
  };
  const [textModal, setTextModal] = useState<{
    id: string | null;
    text: string;
    font: TextFont;
    color: string;
    background: boolean;
  } | null>(null);
  const [clipMenuId, setClipMenuId] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [sharing, setSharing] = useState(false);
  const exportInFlight = useRef(false);
  const captureView = useRef<View>(null);
  const [captureLayer, setCaptureLayer] = useState<ReactNode>(null);
  const exportUnavailable = timelineExportAvailability();
  const [shareProgress, setShareProgress] = useState<{ value: number; label: string } | null>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });

  /* Audio sheet state */
  const [audioQuery, setAudioQuery] = useState('');
  const [audioTab, setAudioTab] = useState<'trending' | 'saved'>('trending');
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [audioResults, setAudioResults] = useState<AudioTrack[]>([]);
  const [seenTracks, setSeenTracks] = useState<Record<string, AudioTrack>>({});
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);

  /* Stickers sheet state */
  const [gifOpen, setGifOpen] = useState(false);
  const [stickerQuery, setStickerQuery] = useState('');
  const [stickerCategory, setStickerCategory] = useState<StickerCategory>('Trending');

  const soundRef = useRef<Audio.Sound | null>(null);
  const voiceoverPreviewRef = useRef<Audio.Sound | null>(null);
  const musicPlayerRef = useRef<Audio.Sound | null>(null);
  const musicPlayerUriRef = useRef<string | null>(null);
  const voiceoverPlayerRef = useRef<Audio.Sound | null>(null);
  const voiceoverPlayerUriRef = useRef<string | null>(null);
  const backingTokenRef = useRef(0);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sheetRef = useRef<BottomSheetModal>(null);
  const videoRef = useRef<Video>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const cameraVolumeRef = useRef(cameraVolume);
  cameraVolumeRef.current = cameraVolume;

  /* ------------------------------ Init / reset ---------------------------- */

  useEffect(() => {
    if (route.params?.assets && route.params.assets.length > 0) {
      initEditor(route.params.assets, route.params.type ?? 'reel', {
        speed: route.params.speed ?? 1,
      });
    }
    if (route.params?.audioId) {
      const id = route.params.audioId;
      setAudio({ id, title: route.params.audioName || id, artist: '', duration: 60, previewUrl: getAudiusStreamUrl(id) });
    }
    if (route.params?.filter) setFilter(route.params.filter);
    // Run once for the params this screen opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------- Video ---------------------------------- */

  const activeClip: EditorClip | undefined = clips[currentClip];

  const adjustments = activeClip?.adjustments ?? {};
  const adjustClip = (patch: NonNullable<EditorClip['adjustments']>) => {
    useEditorStore.setState(state => ({ clips: state.clips.map((clip, index) =>
      index === state.currentClip ? { ...clip, adjustments: { ...clip.adjustments, ...patch } } : clip) }));
  };
  const applyPendingVideo = useCallback(async (autoplay: boolean) => {
    const target = pendingSeekRef.current;
    pendingSeekRef.current = null;
    const video = videoRef.current;
    if (!video) return;
    try {
      await video.setVolumeAsync(cameraVolumeRef.current / 100);
      await video.setRateAsync(speedRef.current, true);
      if (target !== null) await video.setPositionAsync(target * 1000);
      if (autoplay) await video.playAsync();
    } catch {
      // The player may still be loading; the next load event retries.
    }
  }, []);

  const onVideoLoad = useCallback(() => {
    const state = useEditorStore.getState();
    const clip = state.clips[state.currentClip];
    if (pendingSeekRef.current === null && clip) pendingSeekRef.current = clip.start;
    void applyPendingVideo(state.isPlaying);
  }, [applyPendingVideo]);

  const onPlaybackStatusUpdate = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return;
      const state = useEditorStore.getState();
      if (!state.isPlaying) return;
      const clip = state.clips[state.currentClip];
      if (!clip) return;
      if (pendingSeekRef.current !== null) {
        void applyPendingVideo(true);
        return;
      }
      const positionSource = (status.positionMillis ?? 0) / 1000;
      const startT = timelineStartOf(state.clips, state.currentClip, state.speed);
      if (positionSource >= clip.end - 0.04) {
        if (state.currentClip + 1 < state.clips.length) {
          const index = state.currentClip + 1;
          const next = state.clips[index];
          const nextStartT = timelineStartOf(state.clips, index, state.speed);
          if (next.type === 'video') {
            const continuous = next.uri === clip.uri && Math.abs(next.start - clip.end) < 0.06;
            if (!continuous) pendingSeekRef.current = next.start;
          }
          state.setCurrentClip(index);
          state.setPlaying(true);
          state.setPlayhead(nextStartT);
        } else {
          const first = state.clips[0];
          state.setPlayhead(0);
          if (state.currentClip !== 0) {
            if (first.uri === clip.uri) {
              state.setCurrentClip(0);
              void videoRef.current?.setPositionAsync(first.start * 1000);
            } else {
              if (first.type === 'video') pendingSeekRef.current = first.start;
              state.setCurrentClip(0);
            }
          } else {
            state.setPlaying(false);
            void videoRef.current?.pauseAsync();
            void videoRef.current?.setPositionAsync(clip.start * 1000);
          }
        }
        return;
      }
      const totalT = timelineDuration(state.clips, state.speed);
      state.setPlayhead(
        clamp(startT + (positionSource - clip.start) / state.speed, 0, totalT)
      );
    },
    [applyPendingVideo]
  );

  const pausePlayback = useCallback(() => {
    useEditorStore.getState().setPlaying(false);
    void videoRef.current?.pauseAsync();
  }, []);

  const seekTo = useCallback((time: number) => {
    const state = useEditorStore.getState();
    if (state.clips.length === 0) return;
    const totalT = timelineDuration(state.clips, state.speed);
    const t = clamp(time, 0, totalT);
    const index = clipIndexAtTime(state.clips, t, state.speed);
    const clip = state.clips[index];
    const startT = timelineStartOf(state.clips, index, state.speed);
    const sourcePos = clip.start + (t - startT) * state.speed;
    const current = state.clips[state.currentClip];
    const uriChanged = current ? current.uri !== clip.uri : false;
    const wasPlaying = state.isPlaying;
    if (clip.type === 'video') {
      if (uriChanged) pendingSeekRef.current = sourcePos;
    }
    state.setCurrentClip(index);
    state.setPlayhead(t);
    if (wasPlaying) state.setPlaying(true);
    if (clip.type === 'video') {
      if (!uriChanged) {
        void videoRef.current?.setPositionAsync(sourcePos * 1000).then(() => {
          if (wasPlaying) void videoRef.current?.playAsync();
        });
      }
    } else {
      void videoRef.current?.pauseAsync();
    }
  }, []);

  const selectClip = useCallback((index: number) => {
    const state = useEditorStore.getState();
    if (!state.clips[index]) return;
    pausePlayback();
    seekTo(timelineStartOf(state.clips, index, state.speed));
  }, [pausePlayback, seekTo]);

  const togglePlay = useCallback(() => {
    const state = useEditorStore.getState();
    if (state.clips.length === 0) return;
    if (state.isPlaying) {
      pausePlayback();
      return;
    }
    const totalT = timelineDuration(state.clips, state.speed);
    let t = state.playhead;
    if (t >= totalT - 0.05) t = 0;
    const index = clipIndexAtTime(state.clips, t, state.speed);
    const clip = state.clips[index];
    const startT = timelineStartOf(state.clips, index, state.speed);
    const sourcePos = clip.start + (t - startT) * state.speed;
    const current = state.clips[state.currentClip];
    const sameVideo = Boolean(current && current.uri === clip.uri && clip.type === 'video');
    state.setCurrentClip(index);
    state.setPlayhead(t);
    state.setPlaying(true);
    if (clip.type === 'video') {
      if (sameVideo) {
        void videoRef.current
          ?.setPositionAsync(sourcePos * 1000)
          .then(async () => {
            await videoRef.current?.setRateAsync(state.speed, true);
            await videoRef.current?.playAsync();
          });
      } else {
        pendingSeekRef.current = sourcePos;
      }
    }
  }, [pausePlayback]);

  // Photo clips advance with a plain timer while playing.
  useEffect(() => {
    if (!isPlaying || !activeClip || activeClip.type !== 'photo') return;
    const id = setInterval(() => {
      const state = useEditorStore.getState();
      const clip = state.clips[state.currentClip];
      if (!clip) return;
      const totalT = timelineDuration(state.clips, state.speed);
      const startT = timelineStartOf(state.clips, state.currentClip, state.speed);
      const clipEndT = startT + clipOutputDuration(clip, state.speed);
      const nextT = state.playhead + 0.1;
      if (nextT >= totalT) {
        state.setPlayhead(totalT);
        state.setPlaying(false);
        return;
      }
      if (nextT >= clipEndT) {
        const index = state.currentClip + 1;
        if (index < state.clips.length) {
          const next = state.clips[index];
          const nextStart = timelineStartOf(state.clips, index, state.speed);
          if (next.type === 'video') pendingSeekRef.current = next.start;
          state.setCurrentClip(index);
          state.setPlaying(true);
          state.setPlayhead(nextStart);
        } else {
          state.setPlayhead(totalT);
          state.setPlaying(false);
        }
        return;
      }
      state.setPlayhead(nextT);
    }, 100);
    return () => clearInterval(id);
  }, [isPlaying, activeClip, currentClip]);

  // Volume and speed follow the store.
  useEffect(() => {
    if (activeClip?.type === 'video') void videoRef.current?.setVolumeAsync(cameraVolume / 100);
  }, [cameraVolume, activeClip?.type, activeClip?.uri]);

  useEffect(() => {
    if (activeClip?.type === 'video') void videoRef.current?.setRateAsync(speed, true);
  }, [speed, activeClip?.type, activeClip?.uri]);

  // Apply the music volume to the audio sheet preview and the project playback.
  useEffect(() => {
    if (soundRef.current) void soundRef.current.setVolumeAsync(musicVolume / 100);
    if (musicPlayerRef.current) void musicPlayerRef.current.setVolumeAsync(musicVolume / 100);
  }, [musicVolume]);

  // Apply the voiceover volume to its preview and the project playback.
  useEffect(() => {
    if (voiceoverPreviewRef.current) {
      void voiceoverPreviewRef.current.setVolumeAsync(voiceoverVolume / 100);
    }
    if (voiceoverPlayerRef.current) {
      void voiceoverPlayerRef.current.setVolumeAsync(voiceoverVolume / 100);
    }
  }, [voiceoverVolume]);

  // Audio sheet: restore saved bookmarks and load global Audius tracks.
  useEffect(() => {
    if (sheetKind !== 'audio') return;
    void useMusicStore.getState().hydrate();
    let active = true;
    const needle = audioQuery.trim();
    setAudioLoading(true);
    setAudioError('');
    const timer = setTimeout(async () => {
      try {
        if (!isApiConfigured) throw new Error('The live music catalogue is not configured.');
        const rows = needle
          ? await searchAudiusTracks(needle)
          : await getTrendingAudiusTracks('');
        if (!active) return;
        const mapped = rows.map(toEditorTrack);
        setAudioResults(mapped);
        setSeenTracks((previous) => {
          const next = { ...previous };
          mapped.forEach((track) => {
            next[track.id] = track;
          });
          return next;
        });
      } catch {
        if (!active) return;
        setAudioResults([]);
        setAudioError('Music is unavailable right now. Check your connection and try again.');
      } finally {
        if (active) setAudioLoading(false);
      }
    }, needle ? 400 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [audioQuery, sheetKind]);

  /* ------------------------------ Cleanup --------------------------------- */

  useEffect(
    () => () => {
      backingTokenRef.current += 1;
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      if (recordingRef.current) {
        const recording = recordingRef.current;
        recordingRef.current = null;
        void recording.stopAndUnloadAsync().catch(() => undefined);
      }
      const sounds = [
        soundRef.current,
        voiceoverPreviewRef.current,
        musicPlayerRef.current,
        voiceoverPlayerRef.current,
      ];
      soundRef.current = null;
      voiceoverPreviewRef.current = null;
      musicPlayerRef.current = null;
      voiceoverPlayerRef.current = null;
      musicPlayerUriRef.current = null;
      voiceoverPlayerUriRef.current = null;
      sounds.forEach((sound) => {
        if (!sound) return;
        void sound.stopAsync().catch(() => undefined);
        void sound.unloadAsync().catch(() => undefined);
      });
      useEditorStore.getState().setPlaying(false);
    },
    []
  );

  /* ------------------------------ Sheets ---------------------------------- */

  useEffect(() => {
    if (sheetKind) sheetRef.current?.present();
  }, [sheetKind]);

  const closeSheet = useCallback(() => {
    sheetRef.current?.dismiss();
  }, []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
        opacity={sheetKind === 'audio' ? 0.2 : 0.5}
      />
    ),
    [sheetKind]
  );

  /* ------------------------------ Tool tray ------------------------------- */

  const openTextEditor = (item: TextOverlay | null) => {
    setSelectedTextId(item ? item.id : null);
    setTextModal(
      item
        ? { id: item.id, text: item.text, font: item.font, color: item.color, background: item.background }
        : { id: null, text: '', font: 'Modern', color: '#FFFFFF', background: false }
    );
  };

  const generateCaptions = async () => {
    if (!clips.some(clip => clip.type === 'video')) return Alert.alert('Select a video with speech.');
    if (useEditorStore.getState().captionsGenerating) return;
    useEditorStore.setState({ captionsGenerating: true });
    try {
      const words = await transcribeClips(clips, speed);
      const state = useEditorStore.getState();
      if (state.clips !== clips || state.speed !== speed) return;
      if (!words.length) return Alert.alert('No speech detected');
      useEditorStore.setState({ captions: words, captionsEnabled: true });
    } catch (error) {
      Alert.alert('Captions', error instanceof Error ? error.message : 'Could not generate captions.');
    } finally {
      useEditorStore.setState({ captionsGenerating: false });
    }
  };

  const handleToolSelect = (tool: EditorTool) => {
    if (tool === 'voiceover') {
      pausePlayback();
      setActiveTool('voiceover');
      setSheetKind('audio');
      return;
    }
    if (tool === 'draw') pausePlayback();
    if (tool === 'first-draft') {
      if (firstDraft.status === 'working') {
        setActiveTool('first-draft');
        return;
      }
      if (clips.length < FIRST_DRAFT_MIN_CLIPS) {
        Alert.alert(
          'First Draft needs 3 or more clips',
          'Pick 3 or more clips in the gallery, or add clips, then tap First Draft again.'
        );
        return;
      }
      setActiveTool('first-draft');
      startFirstDraft();
      return;
    }
    if (tool === 'text') {
      setActiveTool('text');
      openTextEditor(null);
      return;
    }
    if (tool === 'audio' || tool === 'stickers' || tool === 'overlay') {
      if (sheetKind === tool) {
        closeSheet();
        return;
      }
      setActiveTool(tool);
      setSheetKind(tool);
      return;
    }
    setActiveTool((current) => (current === tool ? null : tool));
  };

  /* ----------------------------- Audio sheet ------------------------------ */

  const stopVoiceoverPreview = useCallback(async () => {
    const sound = voiceoverPreviewRef.current;
    voiceoverPreviewRef.current = null;
    setPreviewingVoice(false);
    if (!sound) return;
    try {
      await sound.stopAsync();
    } catch {
      // already stopped
    }
    try {
      await sound.unloadAsync();
    } catch {
      // already unloaded
    }
  }, []);

  const stopTrackPreview = useCallback(async () => {
    const sound = soundRef.current;
    soundRef.current = null;
    setPreviewTrackId(null);
    if (sound) {
      try {
        await sound.stopAsync();
      } catch {
        // already stopped
      }
      try {
        await sound.unloadAsync();
      } catch {
        // already unloaded
      }
    }
    await stopVoiceoverPreview();
  }, [stopVoiceoverPreview]);

  const startVoiceoverPreview = useCallback(async () => {
    const uri = useEditorStore.getState().voiceoverUri;
    if (!uri) return;
    await stopVoiceoverPreview();
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, allowsRecordingIOS: false });
      const { sound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true, volume: useEditorStore.getState().voiceoverVolume / 100 },
        (status) => {
          if (status.isLoaded && status.didJustFinish) void stopVoiceoverPreview();
        }
      );
      voiceoverPreviewRef.current = sound;
      setPreviewingVoice(true);
    } catch {
      Alert.alert('Voiceover', 'Could not play the voiceover.');
    }
  }, [stopVoiceoverPreview]);

  const toggleTrackPreview = async (track: AudioTrack) => {
    if (previewTrackId === track.id) {
      await stopTrackPreview();
      return;
    }
    await stopTrackPreview();
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, allowsRecordingIOS: false });
      const { sound } = await Audio.Sound.createAsync(
        { uri: track.previewUrl },
        { shouldPlay: true, volume: musicVolume / 100 },
        (status) => {
          if (status.isLoaded && status.didJustFinish) void stopTrackPreview();
        }
      );
      soundRef.current = sound;
      setPreviewTrackId(track.id);
    } catch {
      Alert.alert('Audio', 'Could not play this track.');
    }
    // The voiceover plays with the music preview at its own volume.
    if (useEditorStore.getState().voiceoverUri) void startVoiceoverPreview();
  };

  const startVoiceover = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone', 'Allow microphone access to record a voiceover.');
        return;
      }
      await stopTrackPreview();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      recordingRef.current = recording;
      setRecordingVoice(true);
      setVoiceSeconds(0);
      const started = Date.now();
      voiceTimerRef.current = setInterval(() => {
        setVoiceSeconds((Date.now() - started) / 1000);
      }, 200);
    } catch {
      Alert.alert('Voiceover', 'Could not start the recording.');
    }
  };

  const stopVoiceover = async () => {
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    const recording = recordingRef.current;
    recordingRef.current = null;
    setRecordingVoice(false);
    if (recording) {
      try {
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        if (uri) setVoiceoverUri(uri);
      } catch {
        // recording was already stopped
      }
    }
    try {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
    } catch {
      // audio mode is best effort
    }
  };

  /* ------------------------ Music + voiceover playback -------------------- */

  const effectSound = useRef<Audio.Sound | null>(null);
  const effectToken = useRef(0);
  const playEffect = useCallback(async (name: string | null, offset = 0) => {
    const token = ++effectToken.current;
    const previous = effectSound.current;
    effectSound.current = null;
    if (previous) await previous.unloadAsync().catch(() => {});
    if (!name || !SOUND_EFFECT_FILES[name] || offset >= 1400) return;
    try {
      const { sound, status } = await Audio.Sound.createAsync(SOUND_EFFECT_FILES[name]);
      if (token !== effectToken.current || !status.isLoaded || offset >= (status.durationMillis ?? 1400)) {
        await sound.unloadAsync();
        return;
      }
      effectSound.current = sound;
      await sound.playFromPositionAsync(offset);
    } catch {
      if (token === effectToken.current) Alert.alert('Could not play this sound effect.');
    }
  }, []);
  useEffect(() => () => { void playEffect(null); }, [playEffect]);

  const pauseBackingAudio = useCallback(async () => {
    backingTokenRef.current += 1;
    void playEffect(null);
    const sounds = [musicPlayerRef.current, voiceoverPlayerRef.current];
    for (const sound of sounds) {
      if (!sound) continue;
      try {
        await sound.pauseAsync();
      } catch {
        // not loaded yet
      }
    }
  }, [playEffect]);

  const startBackingAudio = useCallback(async () => {
    const token = backingTokenRef.current + 1;
    backingTokenRef.current = token;
    const state = useEditorStore.getState();
    const positionMs = Math.max(0, Math.round(state.playhead * 1000));
    void playEffect(state.soundEffect, positionMs);

    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, allowsRecordingIOS: false });
    } catch {
      // audio mode is best effort
    }

    // Music track: start at the playhead.
    const musicUri = state.audio?.previewUrl ?? null;
    let music = musicPlayerRef.current;
    if (!musicUri) {
      if (music) {
        musicPlayerRef.current = null;
        musicPlayerUriRef.current = null;
        void music.stopAsync().catch(() => undefined);
        void music.unloadAsync().catch(() => undefined);
      }
    } else {
      if (music && musicPlayerUriRef.current !== musicUri) {
        musicPlayerRef.current = null;
        musicPlayerUriRef.current = null;
        void music.stopAsync().catch(() => undefined);
        void music.unloadAsync().catch(() => undefined);
        music = null;
      }
      if (!music) {
        try {
          const created = await Audio.Sound.createAsync(
            { uri: musicUri },
            { shouldPlay: false, volume: state.musicVolume / 100 }
          );
          if (backingTokenRef.current !== token) {
            void created.sound.unloadAsync().catch(() => undefined);
            return;
          }
          music = created.sound;
          musicPlayerRef.current = music;
          musicPlayerUriRef.current = musicUri;
        } catch {
          music = null;
        }
      }
      if (music && backingTokenRef.current === token) {
        try {
          await music.setVolumeAsync(state.musicVolume / 100);
          await music.setPositionAsync(positionMs + (state.audio?.startSeconds ?? 0) * 1000);
          if (backingTokenRef.current === token) await music.playAsync();
        } catch {
          // playback is best effort
        }
      }
    }

    if (backingTokenRef.current !== token) return;

    // A short narration ends once, just as it does in the exported video.
    const voiceUri = state.voiceoverUri;
    let voice = voiceoverPlayerRef.current;
    if (!voiceUri) {
      if (voice) {
        voiceoverPlayerRef.current = null;
        voiceoverPlayerUriRef.current = null;
        void voice.stopAsync().catch(() => undefined);
        void voice.unloadAsync().catch(() => undefined);
      }
    } else {
      if (voice && voiceoverPlayerUriRef.current !== voiceUri) {
        voiceoverPlayerRef.current = null;
        voiceoverPlayerUriRef.current = null;
        void voice.stopAsync().catch(() => undefined);
        void voice.unloadAsync().catch(() => undefined);
        voice = null;
      }
      if (!voice) {
        try {
          const created = await Audio.Sound.createAsync(
            { uri: voiceUri },
            { shouldPlay: false, volume: state.voiceoverVolume / 100 }
          );
          if (backingTokenRef.current !== token) {
            void created.sound.unloadAsync().catch(() => undefined);
            return;
          }
          voice = created.sound;
          voiceoverPlayerRef.current = voice;
          voiceoverPlayerUriRef.current = voiceUri;
        } catch {
          voice = null;
        }
      }
      if (voice && backingTokenRef.current === token) {
        try {
          await voice.setVolumeAsync(state.voiceoverVolume / 100);
          const status = await voice.getStatusAsync();
          const durationMs = status.isLoaded ? status.durationMillis ?? 0 : 0;
          if (durationMs > 0 && positionMs >= durationMs) return;
          const startMs = positionMs;
          await voice.setPositionAsync(startMs);
          if (backingTokenRef.current === token) await voice.playAsync();
        } catch {
          // playback is best effort
        }
      }
    }
  }, [playEffect]);

  // Play music and voiceover with the video preview; pause them when playback stops.
  useEffect(() => {
    if (!isPlaying) {
      void pauseBackingAudio();
      return;
    }
    let cancelled = false;
    void stopTrackPreview().then(() => {
      if (!cancelled && useEditorStore.getState().isPlaying) void startBackingAudio();
    });
    return () => {
      cancelled = true;
    };
  }, [isPlaying, audio?.id, audio?.startSeconds, voiceoverUri, stopTrackPreview, startBackingAudio, pauseBackingAudio]);

  /* ------------------------------ LUT (Labs) ------------------------------ */

  const importLut = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || result.assets.length === 0) return;
      const file = result.assets[0];
      if (!file.name.toLowerCase().endsWith('.cube')) {
        Alert.alert('LUT', 'Pick a .cube LUT file.');
        return;
      }
      let name = file.name.replace(/\.cube$/i, '');
      let tint: string | undefined;
      let tintOpacity: number | undefined;
      try {
        const content = await readAsStringAsync(file.uri, { encoding: 'utf8' });
        const titleMatch = content.match(/TITLE\s+"([^"]+)"/i);
        if (titleMatch) name = titleMatch[1];
        const parsed = parseCubeLut(content);
        if (!parsed) {
          Alert.alert('LUT', 'This file is not a valid 3D .cube LUT.');
          return;
        }
        // The preview look comes from the LUT values: the output for a mid grey input.
        const look = cubePreviewLook(parsed);
        tint = look.tint;
        tintOpacity = look.opacity;
      } catch {
        // The file name is used when the content cannot be read.
      }
      setLut({
        name,
        uri: file.uri,
        intensity: 100,
        logProfile: lut?.logProfile ?? null,
        tint,
        tintOpacity,
      });
      setActiveTool('lut');
    } catch {
      Alert.alert('LUT', 'Could not open the file picker.');
    }
  };

  /* ------------------------------- Overlay -------------------------------- */

  const pickOverlay = async (kind: 'image' | 'video') => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: [kind === 'image' ? 'images' : 'videos'],
        quality: 1,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const aspect = (asset.height || 1920) / (asset.width || 1080);
      const width = 0.45;
      const height = clamp(width * (9 / 16) * aspect, 0.12, 0.5);
      setOverlay({
        uri: asset.uri,
        type: kind === 'video' ? 'video' : 'photo',
        x: 0.5,
        y: 0.5,
        width,
        height,
      });
      closeSheet();
    } catch {
      Alert.alert('Overlay', 'Could not open your library.');
    }
  };

  /* ------------------------------ Clip menu ------------------------------- */

  const [reversing, setReversing] = useState(false);
  const reverseClip = async () => {
    if (exportInFlight.current || !activeClip || activeClip.type !== 'video') return;
    exportInFlight.current = true;
    pausePlayback();
    setReversing(true);
    try {
      const result = await AudioMixer.exportTimeline({
        reverse: true, speed: 1, width: 1080, height: 1920, maxFrameRate: 30,
        cameraVolume: 0, overlays: [], segments: [{
          sourceUri: activeClip.uri, startMs: activeClip.start * 1000, endMs: activeClip.end * 1000,
        }],
      });
      if (useEditorStore.getState().clips[currentClip] !== activeClip) {
        await deleteEditorTemp(result.uri);
        return;
      }
      replaceClip(currentClip, result.uri, 'video', result.durationMs / 1000);
    } catch (error) {
      Alert.alert('Reverse', error instanceof Error ? error.message : 'Could not reverse this clip.');
    } finally {
      exportInFlight.current = false;
      setReversing(false);
    }
  };

  const replaceClipWithPicker = async (index: number) => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      // Web's image picker returns seconds; native returns milliseconds.
      const duration = asset.duration && asset.duration > 0
        ? asset.duration / (Platform.OS === 'web' ? 1 : 1000)
        : 10;
      replaceClip(index, asset.uri, 'video', duration);
    } catch {
      Alert.alert('Replace clip', 'Could not open your library.');
    }
  };

  const addVideoClips = async () => {
    if (exportInFlight.current) return;
    const slots = Math.max(0, 20 - useEditorStore.getState().clips.length);
    if (!slots) {
      Alert.alert('Timeline', 'This timeline can hold up to 20 clips.');
      return;
    }
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsMultipleSelection: slots > 1,
        selectionLimit: slots,
        quality: 1,
      });
      if (selection.canceled) return;
      const assets = selection.assets.map((item) => ({
        uri: item.uri,
        id: item.assetId ?? item.uri,
        type: 'video' as const,
        width: item.width,
        height: item.height,
        duration: (item.duration ?? 0) / (Platform.OS === 'web' ? 1 : 1000),
      })).filter((item) => Number.isFinite(item.duration) && item.duration > 0);
      if (!assets.length) throw new Error('Could not read the selected clip duration.');
      pausePlayback();
      useEditorStore.getState().appendVideos(assets);
      seekTo(useEditorStore.getState().playhead);
    } catch (error) {
      Alert.alert('Add videos', error instanceof Error ? error.message : 'Could not add the selected videos.');
    }
  };

  /* ------------------------------- Export --------------------------------- */

  const exportTimeline = async (destination: 'camera' | 'esogram' | 'story') => {
    if (exportInFlight.current) return;
    if (destination !== 'camera' && !guardRestrictedAction('post')) return;
    const useOriginal = Boolean(exportUnavailable && canUseOriginal);
    if (!still && exportUnavailable && (!useOriginal || (destination === 'camera' && Platform.OS === 'web'))) {
      Alert.alert('Export', exportUnavailable);
      return;
    }
    const state = useEditorStore.getState();
    exportInFlight.current = true;
    setSharing(true);
    setShareProgress({ value: 5, label: 'Preparing timeline' });
    pausePlayback();
    let output: Awaited<ReturnType<typeof renderEditorTimeline>> | undefined;
    const captured: TimelineOverlay[] = [];
    const deliver = async (uri: string, seconds: number, width: number, height: number) => {
      if (destination === 'camera') {
        await MediaLibrary.saveToLibraryAsync(uri);
        Alert.alert('Saved', 'Saved to Camera Roll.');
        return;
      }
      const saved = Platform.OS === 'web' || useOriginal ? uri :
        await persistEditorExport(uri, 'studio-' + Date.now() + (still ? '.jpg' : '.mp4'));
      if (destination === 'story') {
        const result = await useStoryStore.getState().addStory({
          kind: still ? 'photo' : 'video', image: saved, video: still ? undefined : saved,
          audience: 'everyone', durationMs: still ? 5000 : Math.round(seconds * 1000), filter: 'normal',
        });
        if (result.status === 'failed') throw new Error(result.message || 'Could not share story.');
        closeSheet();
        navigation.navigate('Main');
        return;
      }
      const create = useCreateStore.getState();
      create.clearCreate();
      create.setKind(still ? 'post' : 'reel');
      create.setMedia([{ uri: saved, type: still ? 'image' : 'video', width, height,
        duration: still ? undefined : seconds, editedExport: !useOriginal }]);
      create.setCaption(state.projectName === 'Untitled' ? '' : state.projectName);
      closeSheet();
      router.push('/create/reel/caption' as never);
    };
    try {
      const originalClip = state.clips[0];
      const durationMs = still ? 0 : useOriginal ? originalClip.sourceDuration * 1000 : makeTimelineExportPlan(state, []).durationMs;
      if (destination === 'esogram' && durationMs > 600_000) {
        throw new Error('Trim the timeline to 10 minutes or less to publish a Reel.');
      }
      if (destination === 'camera' && !(await MediaLibrary.requestPermissionsAsync(true)).granted) {
        throw new Error('Allow access to save to your Camera Roll.');
      }

      if (still) {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!photoView.current) throw new Error('Wait for your picture to load.');
        const uri = Platform.OS === 'web'
          ? (await (await import('html2canvas')).default(photoView.current as unknown as HTMLElement,
            { scale: 1080 / frame.w, logging: false, useCORS: true })).toDataURL('image/jpeg', 0.98)
          : await captureRef(photoView.current, { format: 'jpg', quality: 0.98, width: 1080, height: 1920 });
        try { await deliver(uri, 0, 1080, 1920); }
        finally { if (Platform.OS !== 'web') await deleteEditorTemp(uri); }
        return;
      }
      const center = (x: number, y: number, node: ReactNode) => (
        <View style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`,
          maxWidth: '90%', transform: [{ translateX: '-50%' }, { translateY: '-50%' }] }}>
          {node}
        </View>
      );
      const layers: (Omit<TimelineOverlay, 'uri'> & { node: ReactNode })[] = [];
      if (filterOpacity > 0) layers.push({ start: 0, end: durationMs / 1000, node: renderFilterTint() });
      if (lutOpacity > 0 && lutColor) layers.push({ start: 0, end: durationMs / 1000,
        node: <View style={[StyleSheet.absoluteFill, { backgroundColor: lutColor, opacity: lutOpacity }]} /> });
      if (state.ink.length) layers.push({ start: 0, end: durationMs / 1000, node: <StudioInk width={360} height={640} /> });
      state.texts.forEach((item) => {
        layers.push({ start: item.start, end: item.end, animation: item.animation, anchorX: item.x, anchorY: item.y, node: center(item.x, item.y,
          <Text style={[textOverlayStyle(item), layerTransform(item)]}>{item.text || 'Text'}</Text>) });
      });
      state.stickers.forEach((item) => {
        layers.push({ start: item.start, end: item.end, animation: item.animation, anchorX: item.x, anchorY: item.y, node: center(item.x, item.y,
          <View style={[styles.stickerBox, layerTransform(item)]}>
            <View style={styles.stickerContent}>
               {item.gifUri ? <Image source={{ uri: item.gifUri }} style={{ width: 108, aspectRatio: 1 }} contentFit="contain" /> :
                <Text style={styles.stickerEmoji}>{item.emoji}</Text>}
              {!item.gifUri && item.kind !== 'Emoji' ? <Text style={styles.stickerLabel}>{item.label}</Text> : null}
            </View>
          </View>) });
      });

      if (state.captionsEnabled) {
        for (const word of state.captions) {
          layers.push({ start: word.start, end: word.end, node: (
            <View style={styles.captionWrap}>
              <Text style={captionTextStyle(state.captionsStyle)}>{word.text}</Text>
              {word.text2 ? <Text style={styles.captionSecond}>{word.text2}</Text> : null}
            </View>
          ) });
        }
      }
      for (const { start, end, node, ...motion } of useOriginal ? [] : layers) {
        if (start >= durationMs / 1000 || end <= start) continue;
        setCaptureLayer(node);
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!captureView.current) throw new Error('Could not draw the video layers. Try again.');
        const uri = await captureRef(captureView.current, { format: 'png', result: 'tmpfile', width: 360, height: 640 });
        captured.push({ uri, start, end, ...motion });
      }
      setCaptureLayer(null);
      setShareProgress({ value: 20, label: 'Rendering timeline' });
      if (!useOriginal) {
        const sound = state.soundEffect ? await Asset.fromModule(SOUND_EFFECT_FILES[state.soundEffect]).downloadAsync() : null;
        if (sound && !sound.localUri) throw new Error('Could not prepare the sound effect.');
        output = await renderEditorTimeline({ ...state, effectUri: sound?.localUri }, captured);
      }
      const uri = output?.uri ?? originalClip.uri;

      await deliver(uri, output?.durationSec ?? originalClip.sourceDuration,
        output?.width ?? 1080, output?.height ?? 1920);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not export the edited media.';
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert('Export failed', message);
    } finally {
      setCaptureLayer(null);
      setShareProgress(null);
      setSharing(false);
      exportInFlight.current = false;
      await Promise.all([...captured.map((layer) => layer.uri), ...(output ? [output.uri] : [])].map(deleteEditorTemp));
    }
  };

  const requestTimelineExport = (destination: 'camera' | 'esogram' | 'story') => {
    if (!still && previewOnly.length) {
      Alert.alert('Some edits are preview only', `This video will omit: ${previewOnly.join(', ')}.`, [
        { text: 'Back', style: 'cancel' },
        { text: 'Continue', onPress: () => void exportTimeline(destination) },
      ]);
    } else {
      void exportTimeline(destination);
    }
  };

  const handleSaveDraft = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      await saveDraft();
      closeSheet();
      Alert.alert('Saved to Drafts', 'Your project is in Drafts.');
    } catch {
      Alert.alert('Draft not saved', 'Check your device storage and try again.');
    } finally {
      setSharing(false);
    }
  };

  const handleLoadDraft = (id: string) => {
    if (loadDraft(id)) {
      setActiveTool(null);
      setSelectedTextId(null);
      setSelectedStickerId(null);
      closeSheet();
    }
  };

  /* ------------------------------- Frame ---------------------------------- */

  const onStageLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStage((previous) =>
      Math.abs(previous.w - width) < 1 && Math.abs(previous.h - height) < 1 ? previous : { w: width, h: height }
    );
  };

  const frame = useMemo(() => {
    if (stage.w <= 0 || stage.h <= 0) return { w: 0, h: 0 };
    const reserved = isTablet ? 12 : 0;
    const maxW = Math.max(80, stage.w - reserved);
    const maxH = Math.max(80, stage.h - 10);
    const w = Math.min(maxW, (maxH * 9) / 16);
    return { w, h: (w * 16) / 9 };
  }, [stage.w, stage.h, isTablet]);

  /* --------------------------- Pinch to zoom ------------------------------ */

  const zoomScale = useSharedValue(1);
  const savedZoom = useSharedValue(1);
  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onUpdate((event) => {
          zoomScale.value = Math.min(3, Math.max(1, savedZoom.value * event.scale));
        })
        .onEnd(() => {
          savedZoom.value = zoomScale.value;
        }),
    [zoomScale, savedZoom]
  );
  const filterGesture = useMemo(() => Gesture.Simultaneous(pinch,
    Gesture.Pan().enabled(!activeTool && !selectedTextId && !selectedStickerId)
      .activeOffsetX([-50, 50]).failOffsetY([-20, 20]).maxPointers(1).runOnJS(true)
      .onEnd(({ translationX }) => {
        const i = FILTER_PRESETS.findIndex(preset => preset.name === filter);
        const count = FILTER_PRESETS.length;
        setFilter(FILTER_PRESETS[(i + count + (translationX < 0 ? 1 : -1)) % count].name);
      })), [pinch, activeTool, selectedTextId, selectedStickerId, setFilter, filter]);
  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ scale: zoomScale.value }],
  }));

  /* ------------------------- Draggable overlay media ---------------------- */

  const overlayDragStart = useRef({ x: 0.5, y: 0.5 });
  const overlayResizeStart = useRef({ w: 0.45, h: 0.3 });
  const overlayRef = useRef<{ overlay: OverlayMedia | null; fw: number; fh: number }>({
    overlay: null,
    fw: 0,
    fh: 0,
  });
  overlayRef.current = { overlay, fw: frame.w, fh: frame.h };

  const overlayDragPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const current = overlayRef.current.overlay;
          if (current) overlayDragStart.current = { x: current.x, y: current.y };
        },
        onPanResponderMove: (_event, gesture) => {
          const current = overlayRef.current;
          const item = current.overlay;
          if (!item || current.fw <= 0 || current.fh <= 0) return;
          const halfW = item.width / 2;
          const halfH = item.height / 2;
          updateOverlay({
            x: clamp(overlayDragStart.current.x + gesture.dx / current.fw, halfW, 1 - halfW),
            y: clamp(overlayDragStart.current.y + gesture.dy / current.fh, halfH, 1 - halfH),
          });
        },
      }),
    [updateOverlay]
  );

  const overlayResizePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const current = overlayRef.current.overlay;
          if (current) overlayResizeStart.current = { w: current.width, h: current.height };
        },
        onPanResponderMove: (_event, gesture) => {
          const current = overlayRef.current;
          const item = current.overlay;
          if (!item || current.fw <= 0 || current.fh <= 0) return;
          const nextW = clamp(overlayResizeStart.current.w + gesture.dx / current.fw, 0.15, 1);
          const nextH = clamp(overlayResizeStart.current.h + gesture.dy / current.fh, 0.1, 1);
          updateOverlay({
            width: nextW,
            height: nextH,
            x: clamp(item.x, nextW / 2, 1 - nextW / 2),
            y: clamp(item.y, nextH / 2, 1 - nextH / 2),
          });
        },
      }),
    [updateOverlay]
  );

  /* ----------------------------- Derived values --------------------------- */

  const totalT = timelineDuration(clips, speed);
  const filterPreset = FILTER_PRESETS.find((item) => item.name === filter) ?? FILTER_PRESETS[0];
  const filterOpacity = filterOpacityFor(filter, filterIntensity);
  const activeLogProfile = lut?.logProfile ?? logProfile;
  const lutLook = lut ? lutTint(activeLogProfile) : null;
  // Imported LUTs use the colour taken from the file; LOG-only clips use the conversion tint.
  const lutColor = lut?.tint ?? lutLook?.color ?? (logProfile ? lutTint(logProfile).color : null);
  const lutOpacity = lut
    ? (lut.tint ? lut.tintOpacity ?? 0.14 : (lutLook?.opacity ?? 0) * 1.6) * (lut.intensity / 100)
    : logProfile
      ? lutTint(logProfile).opacity * 1.4
      : 0;
  const activeCaption: CaptionWord | undefined = captions.find(
    (word) => playhead >= word.start && playhead < word.end
  );
  const currentCaption =
    activeCaption ?? (captionsEnabled && playhead >= totalT - 0.05 ? captions[captions.length - 1] : undefined);
  const clipMenuIndex = clipMenuId ? clips.findIndex((clip) => clip.id === clipMenuId) : -1;

  const previewOnly = [

    stickers.some(item => item.gifUri) && 'GIF motion',
    overlay && 'photo or video overlay',

  ].filter(Boolean);

  const firstClip = clips[0];
  const still = clips.length === 1 && firstClip.type === 'photo' && !audio && !voiceoverUri && !soundEffect;
  const canUseOriginal = !soundEffect && effect === 'Normal' && !lutOpacity && !ink.length && clips.length === 1 && firstClip.type === 'video'
    && firstClip.start === 0 && firstClip.end === firstClip.sourceDuration
    && !firstClip.adjustments && !voiceoverUri && speed === 1 && cameraVolume === 100 && (!audio || musicVolume === 0)
    && !(captionsEnabled && captions.length) && !previewOnly.length && !texts.length && !stickers.length && filterOpacity === 0;
  const canPublish = still || !exportUnavailable || canUseOriginal;
  const canSaveToCamera = (still && Platform.OS !== 'web') || !exportUnavailable || (canUseOriginal && Platform.OS !== 'web');

  const selectedAnimateText = selectedTextId ? texts.find((item) => item.id === selectedTextId) : undefined;
  const selectedAnimateSticker = selectedStickerId
    ? stickers.find((item) => item.id === selectedStickerId)
    : undefined;
  const layer = selectedAnimateText ?? selectedAnimateSticker;
  const adjustLayer = (patch: Partial<Pick<TextOverlay, 'scale' | 'rotation' | 'start' | 'end'>>) => {
    if (!layer) return;
    useEditorStore.setState(state => selectedAnimateText
      ? { texts: state.texts.map(item => item.id === layer.id ? { ...item, ...patch } : item) }
      : { stickers: state.stickers.map(item => item.id === layer.id ? { ...item, ...patch } : item) });
  };
  const animateTargetAnimation: OverlayAnimation | null = selectedAnimateText
    ? selectedAnimateText.animation
    : selectedAnimateSticker
      ? selectedAnimateSticker.animation
      : null;

  const trendingTracks = useMemo(() => {
    const needle = audioQuery.trim().toLowerCase();
    let source: AudioTrack[] = audioResults;
    if (audioTab === 'saved') {
      const savedSource: Record<string, AudioTrack> = {};
      for (const track of libraryTracks) savedSource[track.id] = fromLibraryTrack(track);
      for (const track of Object.values(seenTracks)) savedSource[track.id] = track;
      source = Object.values(savedSource).filter((track) => savedTrackIds.includes(track.id));
    }
    if (!needle) return source;
    return source.filter(
      (track) =>
        track.title.toLowerCase().includes(needle) || track.artist.toLowerCase().includes(needle)
    );
  }, [audioQuery, audioTab, audioResults, libraryTracks, savedTrackIds, seenTracks]);

  const stickerItems = useMemo(() => {
    const needle = stickerQuery.trim().toLowerCase();
    return STICKER_CATALOG.filter((item) => {
      if (catFilterMismatch(item.category, stickerCategory, needle)) return false;
      if (!needle) return true;
      return (
        item.name.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle)
      );
    });
  }, [stickerCategory, stickerQuery]);

  /* ------------------------------ Preview --------------------------------- */

  const renderFilterTint = () => {
    if (filterOpacity <= 0) return null;
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: filterPreset.tint, opacity: filterOpacity }]}
      />
    );
  };

  const renderOverlayMedia = () => {
    if (!overlay || frame.w <= 0 || frame.h <= 0) return null;
    const boxW = overlay.width * frame.w;
    const boxH = overlay.height * frame.h;
    const left = clamp(overlay.x * frame.w - boxW / 2, 0, Math.max(0, frame.w - boxW));
    const top = clamp(overlay.y * frame.h - boxH / 2, 0, Math.max(0, frame.h - boxH));
    return (
      <>
        <View
          style={[styles.overlayBox, { left, top, width: boxW, height: boxH }]}
          {...overlayDragPan.panHandlers}>
          {overlay.type === 'video' ? (
            <Video
              source={{ uri: overlay.uri }}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.COVER}
              shouldPlay={isPlaying}
              isLooping
              isMuted
              useNativeControls={false}
            />
          ) : (
            <Image source={{ uri: overlay.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          )}
        </View>
        <View
          style={[styles.overlayResize, { left: left + boxW - 14, top: top + boxH - 14 }]}
          {...overlayResizePan.panHandlers}
          accessibilityRole="adjustable"
          accessibilityLabel="Resize overlay">
          <Ionicons name="resize" size={12} color={colors.text} />
        </View>
      </>
    );
  };

  const renderTexts = () => {
    if (frame.w <= 0) return null;
    return texts.map((item) => {
      const inTime = playhead >= item.start && playhead <= item.end;
      const selected = selectedTextId === item.id;
      if (!inTime && !selected) return null;
      return (
        <DraggableOverlay
          key={item.id}
          x={item.x}
          y={item.y}
          containerWidth={frame.w}
          containerHeight={frame.h}
          onMove={(x, y) => moveText(item.id, x, y)}
          selected={selected && !sharing}
          style={layerTransform(item)}
          zIndex={8}>
          <Pressable onPress={() => openTextEditor(item)} accessibilityLabel={`Text: ${item.text}`}>
            <AnimatedOverlayBox animation={item.animation} playing={isPlaying}>
              <Text style={textOverlayStyle(item)}>{item.text || 'Text'}</Text>
            </AnimatedOverlayBox>
          </Pressable>
        </DraggableOverlay>
      );
    });
  };

  const renderStickers = () => {
    if (frame.w <= 0) return null;
    return stickers.map((item: StickerOverlay) => {
      const inTime = playhead >= item.start && playhead <= item.end;
      const selected = selectedStickerId === item.id;
      if (!inTime && !selected) return null;
      return (
        <DraggableOverlay
          key={item.id}
          x={item.x}
          y={item.y}
          containerWidth={frame.w}
          containerHeight={frame.h}
          onMove={(x, y) => moveSticker(item.id, x, y)}
          selected={selected && !sharing}
          style={layerTransform(item)}
          zIndex={9}>
          <View style={styles.stickerBox}>
            <Pressable
              onPress={() => { setSelectedTextId(null); setSelectedStickerId(selected ? null : item.id); }}
              accessibilityLabel={`Sticker ${item.label}`}>
              <AnimatedOverlayBox animation={item.animation} playing={isPlaying}>
                <View style={styles.stickerContent}>
                   {item.gifUri ? <Image source={{ uri: item.gifUri }} style={{ width: 108, aspectRatio: 1 }} contentFit="contain" /> :
                <Text style={styles.stickerEmoji}>{item.emoji}</Text>}
                  {!item.gifUri && item.kind !== 'Emoji' ? <Text style={styles.stickerLabel}>{item.label}</Text> : null}
                </View>
              </AnimatedOverlayBox>
            </Pressable>
            {selected && !sharing ? (
              <TouchableOpacity
                style={styles.stickerRemove}
                onPress={() => {
                  removeSticker(item.id);
                  setSelectedStickerId(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Remove sticker">
                <Ionicons name="close" size={12} color={colors.text} />
              </TouchableOpacity>
            ) : null}
          </View>
        </DraggableOverlay>
      );
    });
  };

  const renderCaptions = () => {
    if (!captionsEnabled || !currentCaption) return null;
    return (
      <View pointerEvents="none" style={styles.captionWrap}>
        <Text style={captionTextStyle(captionsStyle)}>{currentCaption.text}</Text>
        {currentCaption.text2 ? (
          <Text style={styles.captionSecond}>{currentCaption.text2}</Text>
        ) : null}
      </View>
    );
  };

  const renderPreview = () => (
    <View style={styles.stage} onLayout={onStageLayout}>
      {frame.w > 0 && activeClip ? (
        <GestureDetector gesture={filterGesture}>
          <View style={[styles.frame, { width: frame.w, height: frame.h }]}>
            <View ref={photoView} collapsable={false} style={StyleSheet.absoluteFill}>
            <EffectBox effect={effect} playing={isPlaying} style={StyleSheet.absoluteFill}>
              <View style={[StyleSheet.absoluteFill, {
                transform: [{ rotate: (adjustments.rotation ?? 0) + 'deg' }],
                filter: [{ brightness: 1 + (adjustments.brightness ?? 0) }, { contrast: 1 + (adjustments.contrast ?? 0) },
                  { saturate: 1 + (adjustments.saturation ?? 0) }],
                opacity: adjustments.fade ? clamp(Math.min(playhead - timelineStartOf(clips, currentClip, speed),
                  timelineStartOf(clips, currentClip + 1, speed) - playhead) * speed / 0.25, 0, 1) : 1,
              }]}>
              <AnimatedReanimated.View style={[StyleSheet.absoluteFill, zoomStyle]}>
                {activeClip.type === 'video' ? (
                  <Video
                    key={activeClip.uri}
                    ref={videoRef}
                    source={{ uri: activeClip.uri }}
                    style={StyleSheet.absoluteFill}
                    resizeMode={adjustments.crop ? ResizeMode.COVER : ResizeMode.CONTAIN}
                    shouldPlay={false}
                    useNativeControls={false}
                    onLoad={onVideoLoad}
                    onPlaybackStatusUpdate={onPlaybackStatusUpdate}
                  />
                ) : (
                  <Image
                    source={{ uri: activeClip.uri }}
                    style={StyleSheet.absoluteFill}
                    contentFit={adjustments.crop ? "cover" : "contain"}
                    cachePolicy="memory-disk"
                  />
                )}
              </AnimatedReanimated.View>
              </View>
            </EffectBox>

            {renderFilterTint()}

            {lutOpacity > 0 && lutColor ? (
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: lutColor, opacity: lutOpacity }]}
              />
            ) : null}

            {renderOverlayMedia()}

            <StudioInk width={frame.w} height={frame.h} brush={activeTool === 'draw' ? brush : undefined} />
            {renderCaptions()}
            {renderTexts()}
            {renderStickers()}

            </View>
            {!still && activeTool !== 'draw' && (
            <TouchableOpacity
              style={styles.playBtn}
              onPress={togglePlay}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? 'Pause' : 'Play'}>
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={24} color={colors.text} />
            </TouchableOpacity>

            )}
            {/* Background captions progress */}
            {captionsGenerating ? (
              <View style={styles.progressPill} pointerEvents="none">
                <ActivityIndicator size="small" color={colors.text} />
                <Text style={styles.progressText}>Generating captions…</Text>
              </View>
            ) : null}

            {/* First Draft progress */}
            {firstDraft.status === 'working' ? (
              <View style={styles.draftOverlay} pointerEvents="none">
                <ActivityIndicator color={colors.firstDraft} size="large" />
                <Text style={styles.draftProgressText}>
                  Creating First Draft... {Math.round(firstDraft.progress)}%
                </Text>
              </View>
            ) : null}
            {firstDraft.status === 'ready' && !captionsGenerating ? (
              <View style={styles.draftReady} pointerEvents="none">
                <Ionicons name="checkmark-circle" size={13} color={colors.firstDraft} />
                <Text style={styles.draftReadyText}>First Draft ready</Text>
              </View>
            ) : null}
          </View>
        </GestureDetector>
      ) : (
        <View style={styles.stageEmpty}>
          <Ionicons name="film-outline" size={34} color={colors.secondary} />
          <Text style={styles.stageEmptyText}>No clip yet. Pick media in the gallery.</Text>
        </View>
      )}
    </View>
  );

  /* ------------------------------ Tool panels ----------------------------- */

  const renderPanel = () => {
    if (activeTool === 'draw') return <InkTools brush={brush} change={setBrush} />;
    if (!activeTool || activeTool === 'voiceover') return null;
    if (
      activeTool === 'first-draft' ||
      activeTool === 'audio' ||
      activeTool === 'text' ||
      activeTool === 'stickers' ||
      activeTool === 'overlay'
    ) {
      return null;
    }

    let body: ReactNode = null;
    if (activeTool === 'trim') {
      body = (
        <View style={styles.panelColumn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {activeClip?.type === 'video' && Platform.OS !== 'web' && (
              <Chip label={reversing ? 'Reversing…' : 'Reverse'} active={reversing}
                onPress={() => !reversing && Alert.alert('Reverse clip?', 'Reverse the trimmed video without camera sound. Music and voiceover stay in place.', [
                  { text: 'Cancel', style: 'cancel' }, { text: 'Reverse', onPress: () => void reverseClip() },
                ])} />
            )}
            <Chip label="Crop" active={!!adjustments.crop} onPress={() => adjustClip({ crop: !adjustments.crop })} />
            <Chip label="Rotate" active={!!adjustments.rotation}
              onPress={() => adjustClip({ rotation: ((adjustments.rotation ?? 0) + 90) % 360 })} />
            <Chip label="Fade" active={!!adjustments.fade} onPress={() => adjustClip({ fade: !adjustments.fade })} />
            {(['brightness', 'contrast', 'saturation'] as const).map(key => (
              <View key={key} style={{ width: winW * 0.45 }}>
                <Text style={styles.panelHint}>{key} {Math.round((adjustments[key] ?? 0) * 100)}</Text>
                <Slider min={-0.8} max={0.8} value={adjustments[key] ?? 0} onChange={value => adjustClip({ [key]: value })} />
              </View>
            ))}
          </ScrollView>
          <Text style={styles.panelValue}>
            Clip {currentClip + 1} of {clips.length}: {formatDuration(trimStart)} – {formatDuration(trimEnd)}{' '}
            ({formatDuration(Math.max(0, (trimEnd - trimStart) / speed))} at {formatSpeed(speed)})
          </Text>
        </View>
      );
    } else if (activeTool === 'effects') {
      body = (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
          {EFFECT_NAMES.map((name) => (
            <Chip key={name} label={name} active={effect === name} onPress={() => setEffect(name)} />
          ))}
        </ScrollView>
      );
    } else if (activeTool === 'filters') {
      body = (
        <View style={styles.panelColumn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {FILTER_PRESETS.map((item) => (
              <Chip
                key={item.name}
                label={item.name}
                active={filter === item.name}
                badge={item.isNew ? 'NEW' : null}
                onPress={() => setFilter(item.name)}
              />
            ))}
          </ScrollView>
          <View style={styles.sliderRow}>
            <Text style={styles.sliderText}>Intensity</Text>
            <View style={styles.sliderFlex}>
              <Slider value={filterIntensity} min={0} max={100} onChange={setFilterIntensity} />
            </View>
            <Text style={styles.sliderValue}>{Math.round(filterIntensity)}</Text>
          </View>
        </View>
      );
    } else if (activeTool === 'captions') {
      body = (
        <ScrollView style={styles.panelScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.panelRow}>
            <TouchableOpacity
              style={[styles.primaryMini, captionsGenerating ? styles.disabled : null]}
              disabled={captionsGenerating}
              onPress={() => {
                Alert.alert('Generate captions', 'Send the full selected videos to Deepgram for speech recognition?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Generate', onPress: () => void generateCaptions() },
                ]);
              }}
              accessibilityRole="button">
              <Ionicons name="chatbox-ellipses-outline" size={15} color={colors.text} />
              <Text style={styles.primaryMiniText}>
                {captions.length > 0 ? 'Regenerate Captions' : 'Generate Captions'}
              </Text>
            </TouchableOpacity>
            {captions.length > 0 ? (
              <TouchableOpacity style={styles.ghostMini} onPress={clearCaptions} accessibilityRole="button">
                <Text style={styles.ghostMiniText}>Clear</Text>
              </TouchableOpacity>
            ) : null}
            {captions.length > 0 ? (
              <TouchableOpacity
                style={styles.ghostMini}
                onPress={() => setCaptionsEnabled(!captionsEnabled)}
                accessibilityRole="button">
                <Text style={styles.ghostMiniText}>{captionsEnabled ? 'Hide' : 'Show'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <Text style={styles.panelLabel}>Style</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {CAPTION_STYLES.map((style) => (
              <Chip
                key={style}
                label={style}
                active={captionsStyle === style}
                onPress={() => setCaptionsStyle(style)}
              />
            ))}
          </ScrollView>

        </ScrollView>
      );
    } else if (activeTool === 'lut') {
      body = (
        <View style={styles.panelColumn}>
          <View style={styles.panelRow}>
            <View style={styles.labsBadge}>
              <Ionicons name="flask-outline" size={11} color="#FFD600" />
              <Text style={styles.labsBadgeText}>Labs - Experimental</Text>
            </View>
            {!lut ? (
              <TouchableOpacity style={styles.primaryMini} onPress={() => void importLut()} accessibilityRole="button">
                <Ionicons name="download-outline" size={15} color={colors.text} />
                <Text style={styles.primaryMiniText}>Import .cube LUT</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {lut ? (
            <>
              <View style={styles.panelRow}>
                <Text style={styles.panelValue} numberOfLines={1}>
                  LUT: {lut.name}
                </Text>
                {lut.tint ? <Text style={styles.lutApplied}>Preview look</Text> : null}
                <TouchableOpacity style={styles.ghostMini} onPress={removeLut} accessibilityRole="button">
                  <Text style={styles.ghostMiniText}>Remove</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.sliderRow}>
                <Text style={styles.sliderText}>Intensity</Text>
                <View style={styles.sliderFlex}>
                  <Slider value={lut.intensity} min={0} max={100} onChange={setLutIntensity} />
                </View>
                <Text style={styles.sliderValue}>{Math.round(lut.intensity)}</Text>
              </View>
            </>
          ) : (
            <Text style={styles.panelHint}>
              Pick a .cube file from your device. The preview colour is read from the LUT values.
            </Text>
          )}
          {logSource ? (
            <Text style={styles.lutSourceText}>
              LOG footage detected from the camera. Pick the conversion that matches the recording.
            </Text>
          ) : null}
          <Text style={styles.panelLabel}>Log footage conversion</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {LOG_PROFILES.map((profile) => (
              <Chip
                key={profile}
                label={profile}
                active={activeLogProfile === profile}
                onPress={() => {
                  const next = activeLogProfile === profile ? null : profile;
                  if (lut) setLutLogProfile(next);
                  else setLogProfile(next);
                }}
              />
            ))}
          </ScrollView>
        </View>
      );
    } else if (activeTool === 'restyle') {
      body = (
        <View style={styles.panelColumn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {RESTYLE_PRESETS.map((preset) => (
              <Chip
                key={preset.id}
                label={preset.id}
                active={restylePreset === preset.id}
                onPress={() => applyRestyle(preset.id)}
              />
            ))}
          </ScrollView>
          <Text style={styles.panelHint}>
            One tap applies the colour, filter and text style to the whole Reel.
          </Text>
        </View>
      );
    } else if (activeTool === 'speed') {
      body = (
        <View style={styles.panelColumn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {SPEED_OPTIONS.map((option) => (
              <Chip
                key={option}
                label={formatSpeed(option)}
                active={Math.abs(speed - option) < 0.001}
                onPress={() => setSpeed(option)}
              />
            ))}
          </ScrollView>
          <Text style={styles.panelHint}>Playback rate changes the timeline length.</Text>
        </View>
      );
    } else if (activeTool === 'animate') {
      body = (
        <View style={styles.panelColumn}>
          <Text style={styles.panelHint}>
            {animateTargetAnimation !== null
              ? `Animation for the selected ${selectedAnimateText ? 'text' : 'sticker'}`
              : 'Tap a text or sticker on the preview to select it, then pick an animation.'}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {layer && <>
              <Chip label="Smaller" active={false} onPress={() => adjustLayer({ scale: Math.max(0.3, (layer.scale ?? 1) - 0.15) })} />
              <Chip label="Larger" active={false} onPress={() => adjustLayer({ scale: Math.min(4, (layer.scale ?? 1) + 0.15) })} />
              <Chip label="Rotate" active={false} onPress={() => adjustLayer({ rotation: ((layer.rotation ?? 0) + 15) % 360 })} />
              <Chip label="Start here" active={false} onPress={() => adjustLayer({ start: Math.max(0, Math.min(playhead, layer.end - 0.1)) })} />
              <Chip label="End here" active={false} onPress={() => adjustLayer({ end: Math.min(totalT, Math.max(playhead, layer.start + 0.1)) })} />
            </>}
            {OVERLAY_ANIMATIONS.map((animation) => (
              <Chip
                key={animation}
                label={animation}
                active={animateTargetAnimation === animation}
                onPress={() => {
                  if (selectedTextId) setTextAnimation(selectedTextId, animation);
                  else if (selectedStickerId) setStickerAnimation(selectedStickerId, animation);
                }}
              />
            ))}
          </ScrollView>
        </View>
      );
    }

    if (!body) return null;

    return (
      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>{TOOL_TITLES[activeTool]}</Text>
          <TouchableOpacity
            onPress={() => setActiveTool(null)}
            style={styles.panelClose}
            accessibilityRole="button"
            accessibilityLabel="Close panel">
            <Ionicons name="chevron-down" size={18} color={colors.secondary} />
          </TouchableOpacity>
        </View>
        {body}
      </View>
    );
  };

  /* ------------------------------ Sheet views ----------------------------- */

  const renderAudioSheet = () => (
    <BottomSheetScrollView
      style={styles.sheetFill}
      contentContainerStyle={[styles.sheetContent, styles.audioSheetContent]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled">
      {activeTool !== 'voiceover' && <>
      <View style={styles.searchBar}>
        <Ionicons name="search" size={19} color="rgba(255, 255, 255, 0.8)" />
        <TextInput
          style={styles.searchInput}
          value={audioQuery}
          onChangeText={setAudioQuery}
          placeholder="Search music"
          placeholderTextColor="rgba(255, 255, 255, 0.65)"
          autoCorrect={false}
          returnKeyType="search"
        />
        {audioQuery.length > 0 ? (
          <TouchableOpacity
            onPress={() => setAudioQuery('')}
            accessibilityRole="button"
            accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color="rgba(255, 255, 255, 0.65)" />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.audioTabs}>
        <TouchableOpacity
          style={styles.audioTab}
          onPress={() => setAudioTab('trending')}
          accessibilityRole="button"
          accessibilityLabel="For you">
          <Text
            style={[styles.audioTabText, audioTab === 'trending' ? styles.audioTabTextActive : null]}>
            For you
          </Text>
          {audioTab === 'trending' ? <View style={styles.audioTabUnderline} /> : null}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.audioTab}
          onPress={() => setAudioTab('saved')}
          accessibilityRole="button"
          accessibilityLabel="Saved">
          <Text
            style={[styles.audioTabText, audioTab === 'saved' ? styles.audioTabTextActive : null]}>
            Saved
          </Text>
          {audioTab === 'saved' ? <View style={styles.audioTabUnderline} /> : null}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.audioClose}
          onPress={closeSheet}
          accessibilityRole="button"
          accessibilityLabel="Close audio sheet">
          <Ionicons name="close" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {audioLoading && trendingTracks.length === 0 ? (
        <ActivityIndicator style={styles.audioHint} color={colors.text} />
      ) : trendingTracks.length === 0 ? (
        <Text style={styles.audioHint}>
          {audioError
            ? audioError
            : audioTab === 'saved'
              ? 'No saved tracks yet. Tap the bookmark on a track.'
              : audioQuery.trim()
                ? 'No tracks match your search.'
                : 'No tracks available right now.'}
        </Text>
      ) : (
        trendingTracks.map((track) => {
          const selected = audio?.id === track.id;
          const playing = previewTrackId === track.id;
          const saved = savedTrackIds.includes(track.id);
          return (
            <View key={track.id} style={[styles.trackRow, selected ? styles.trackRowSelected : null]}>
              <TouchableOpacity
                style={styles.trackText}
                onPress={() => setAudio(track)}
                accessibilityRole="button"
                accessibilityLabel={`Use ${track.title}`}>
                {track.artworkUrl ? (
                  <Image
                    source={{ uri: track.artworkUrl }}
                    style={styles.trackArtwork}
                    contentFit="cover"
                  />
                ) : (
                  <View style={[styles.trackArtwork, styles.trackArtworkFallback]}>
                    <Ionicons name="musical-notes" size={22} color="#FFFFFF" />
                  </View>
                )}
                <View style={styles.trackMeta}>
                  <View style={styles.trackTitleRow}>
                    <Text
                      style={[styles.trackTitle, selected ? { color: colors.primary } : null]}
                      numberOfLines={1}>
                      {track.title}
                    </Text>
                    {selected ? <Ionicons name="checkmark-circle" size={16} color={colors.primary} /> : null}
                  </View>
                  <Text style={styles.trackArtist} numberOfLines={1}>
                    {track.artist} · {formatDuration(track.duration)}
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.trackSave}
                onPress={() => toggleSavedTrack(track.id, toLibraryTrack(track))}
                accessibilityRole="button"
                accessibilityLabel={saved ? `Remove ${track.title} from saved` : `Save ${track.title}`}>
                <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.trackPlay}
                onPress={() => void toggleTrackPreview(track)}
                accessibilityRole="button"
                accessibilityLabel={playing ? `Pause ${track.title}` : `Play ${track.title}`}>
                <Ionicons
                  name={playing ? 'pause' : 'play'}
                  size={17}
                  color="#FFFFFF"
                  style={playing ? undefined : styles.trackPlayIcon}
                />
              </TouchableOpacity>
            </View>
          );
        })
      )}

      {audio ? (
        <TouchableOpacity style={styles.ghostMini} onPress={() => setAudio(null)} accessibilityRole="button">
          <Text style={styles.ghostMiniText}>Remove music</Text>
        </TouchableOpacity>
      ) : null}

      {audio && audio.duration > 1 ? <>
        <Text style={styles.sheetSection}>Music starts at {formatDuration(audio.startSeconds ?? 0)}</Text>
        <Slider min={0} max={audio.duration - 1} value={audio.startSeconds ?? 0}
          onChange={startSeconds => setAudio({ ...audio, startSeconds })} />
      </> : null}
      </>}
      <Text style={styles.sheetSection}>Voiceover</Text>
      <View style={styles.panelRow}>
        <TouchableOpacity
          style={[styles.primaryMini, recordingVoice ? styles.recordingMini : null]}
          onPress={() => void (recordingVoice ? stopVoiceover() : startVoiceover())}
          accessibilityRole="button">
          <Ionicons name={recordingVoice ? 'stop' : 'mic-outline'} size={15} color={colors.text} />
          <Text style={styles.primaryMiniText}>
            {recordingVoice ? `Stop · ${formatDuration(voiceSeconds)}` : 'Record voiceover'}
          </Text>
        </TouchableOpacity>
        {voiceoverUri ? (
          <TouchableOpacity
            style={styles.ghostMini}
            onPress={() => {
              if (recordingVoice) return;
              void (previewingVoice ? stopVoiceoverPreview() : startVoiceoverPreview());
            }}
            accessibilityRole="button"
            accessibilityLabel={previewingVoice ? 'Stop voiceover preview' : 'Play voiceover'}>
            <Ionicons name={previewingVoice ? 'pause' : 'play'} size={13} color={colors.text} />
            <Text style={styles.ghostMiniText}>{previewingVoice ? 'Stop voiceover' : 'Play voiceover'}</Text>
          </TouchableOpacity>
        ) : null}
        {voiceoverUri ? (
          <TouchableOpacity
            style={styles.ghostMini}
            onPress={() => {
              void stopVoiceoverPreview();
              setVoiceoverUri(null);
            }}
            accessibilityRole="button">
            <Text style={styles.ghostMiniText}>Remove voiceover</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {voiceoverUri ? (
        <>
          <View style={styles.sliderRow}>
            <Text style={styles.sliderText}>Voiceover</Text>
            <View style={styles.sliderFlex}>
              <Slider value={voiceoverVolume} min={0} max={100} onChange={setVoiceoverVolume} />
            </View>
            <Text style={styles.sliderValue}>{Math.round(voiceoverVolume)}</Text>
          </View>
          <Text style={styles.sheetHint}>
            The voiceover plays with the music preview and the video preview at its own volume.
          </Text>
        </>
      ) : null}

      <Text style={styles.sheetSection}>Sound Effects</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
        {SOUND_EFFECTS.map((name) => (
          <Chip
            key={name}
            label={name}
            active={soundEffect === name}
            onPress={() => {
              const next = soundEffect === name ? null : name;
              setSoundEffect(next);
              void playEffect(next);
            }}
          />
        ))}
      </ScrollView>

      <Text style={styles.sheetSection}>Beat Sync</Text>
      <View style={styles.panelRow}>
        <TouchableOpacity
          style={[styles.primaryMini, beatSync ? styles.beatOn : null]}
          onPress={() => {
            applyBeatSync();
          }}
          accessibilityRole="button">
          <Ionicons name="pulse-outline" size={15} color={colors.text} />
          <Text style={styles.primaryMiniText}>{beatSync ? 'Beat Synced · 120 BPM' : 'Auto cut to beat'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.sliderRow}>
        <Text style={styles.sliderText}>Camera</Text>
        <View style={styles.sliderFlex}>
          <Slider value={cameraVolume} min={0} max={100} onChange={setCameraVolume} />
        </View>
        <Text style={styles.sliderValue}>{Math.round(cameraVolume)}</Text>
      </View>
      <View style={styles.sliderRow}>
        <Text style={styles.sliderText}>Music</Text>
        <View style={styles.sliderFlex}>
          <Slider value={musicVolume} min={0} max={100} onChange={setMusicVolume} />
        </View>
        <Text style={styles.sliderValue}>{Math.round(musicVolume)}</Text>
      </View>
      <View style={{ height: 40 }} />
    </BottomSheetScrollView>
  );

  const renderStickersSheet = () => (
    <BottomSheetFlatList
      style={styles.sheetFill}
      data={stickerItems}
      keyExtractor={(item) => item.id}
      numColumns={5}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.stickerListContent}
      columnWrapperStyle={styles.stickerRow}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.stickerHeader}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Stickers</Text>
            <Text style={styles.stickerCount}>{STICKER_CATALOG.length}+ stickers</Text>
            <TouchableOpacity onPress={closeSheet} style={styles.sheetClose} accessibilityLabel="Close stickers sheet">
              <Ionicons name="close" size={22} color={colors.text} />
            </TouchableOpacity>
          </View>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={16} color={colors.secondary} />
            <TextInput
              style={styles.searchInput}
              value={stickerQuery}
              onChangeText={setStickerQuery}
              placeholder="Search stickers"
              placeholderTextColor={colors.secondary}
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
            {STICKER_CATEGORIES.map((category) => (
              <Chip
                key={category}
                label={category}
                active={stickerCategory === category}
                onPress={() => setStickerCategory(category)}
              />
            ))}
          </ScrollView>
        </View>
      }
      renderItem={({ item }) => (
        <TouchableOpacity
          style={styles.stickerCell}
          onPress={() => {
            if (item.kind === 'GIF') {
              closeSheet();
              setGifOpen(true);
              return;
            }
            setSelectedTextId(null);
            const id = addSticker(item.kind, item.label, item.emoji);
            setSelectedStickerId(id);
            closeSheet();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Add sticker ${item.name}`}>
          <Text style={styles.stickerCellEmoji}>{item.emoji}</Text>
          {item.kind !== 'Emoji' ? (
            <Text style={styles.stickerCellLabel} numberOfLines={1}>
              {item.label}
            </Text>
          ) : null}
        </TouchableOpacity>
      )}
    />
  );

  const renderExportSheet = () => (
    <BottomSheetScrollView
      style={styles.sheetFill}
      contentContainerStyle={[styles.sheetContent, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Export</Text>
        <TouchableOpacity onPress={closeSheet} style={styles.sheetClose} accessibilityLabel="Close export sheet">
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      {sharing && shareProgress ? (
        <View style={styles.shareProgress}>
          <ActivityIndicator size="small" color={colors.text} />
          <Text style={styles.shareProgressText}>
            {shareProgress.label}… {Math.round(shareProgress.value)}%
          </Text>
        </View>
      ) : null}
      <View style={styles.exportActions}>
        <TouchableOpacity
          style={[styles.exportSecondary, sharing ? styles.disabled : null]}
          disabled={sharing}
          onPress={handleSaveDraft}
          accessibilityRole="button">
          <Ionicons name="albums-outline" size={16} color={colors.text} />
          <Text style={styles.exportSecondaryText}>Save to Drafts</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.exportPrimary, sharing || !canPublish ? styles.disabled : null]}
          disabled={sharing || !canPublish}
          onPress={() => requestTimelineExport('esogram')}
          accessibilityRole="button">
          <Ionicons name="paper-plane-outline" size={16} color={colors.text} />
          <Text style={styles.exportPrimaryText}>Next</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.exportCamera, sharing || !canSaveToCamera ? styles.disabled : null]}
          disabled={sharing || !canSaveToCamera}
          onPress={() => requestTimelineExport('camera')}
          accessibilityRole="button">
          <Ionicons name="download-outline" size={16} color={colors.text} />
          <Text style={styles.exportCameraText}>{exportUnavailable && canSaveToCamera ? 'Save original clip' : 'Export to Camera Roll'}</Text>
        </TouchableOpacity>
      </View>
      {exportUnavailable ? <Text style={styles.exportNotice}>{exportUnavailable}</Text> : null}
      {previewOnly.length ? <Text style={styles.exportNotice}>Preview only: {previewOnly.join(', ')}.</Text> : null}
    </BottomSheetScrollView>
  );

  const renderOverlaySheet = () => (
    <BottomSheetView style={[styles.sheetFill, styles.sheetContent]}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Overlay</Text>
        <TouchableOpacity onPress={closeSheet} style={styles.sheetClose} accessibilityLabel="Close overlay sheet">
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>
      <Text style={styles.sheetHint}>Add a second photo or video over the main clip. Drag it to move, drag the corner to resize.</Text>
      <View style={styles.exportActions}>
        <TouchableOpacity style={styles.exportPrimary} onPress={() => void pickOverlay('image')} accessibilityRole="button">
          <Ionicons name="image-outline" size={16} color={colors.text} />
          <Text style={styles.exportPrimaryText}>Choose photo</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.exportPrimary} onPress={() => void pickOverlay('video')} accessibilityRole="button">
          <Ionicons name="videocam-outline" size={16} color={colors.text} />
          <Text style={styles.exportPrimaryText}>Choose video</Text>
        </TouchableOpacity>
        {overlay ? (
          <TouchableOpacity
            style={styles.exportSecondary}
            onPress={() => {
              removeOverlay();
              closeSheet();
            }}
            accessibilityRole="button">
            <Ionicons name="trash-outline" size={16} color={colors.danger} />
            <Text style={[styles.exportSecondaryText, { color: colors.danger }]}>Remove overlay</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </BottomSheetView>
  );

  const renderDraftsSheet = () => (
    <BottomSheetView style={[styles.sheetFill, styles.sheetContent]}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Drafts</Text>
        <TouchableOpacity onPress={closeSheet} style={styles.sheetClose} accessibilityLabel="Close drafts sheet">
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>
      {drafts.length === 0 ? (
        <Text style={styles.sheetHint}>No drafts yet. Tap Export then Save to Drafts.</Text>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          {drafts.map((draft) => (
            <View key={draft.id} style={styles.draftRow}>
              <View style={styles.draftText}>
                <Text style={styles.draftName} numberOfLines={1}>
                  {draft.name}
                </Text>
                <Text style={styles.draftMeta}>
                  {draft.clips.length} clip{draft.clips.length === 1 ? '' : 's'} ·{' '}
                  {new Date(draft.savedAt).toLocaleString()}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.ghostMini}
                onPress={() => handleLoadDraft(draft.id)}
                accessibilityRole="button"
                accessibilityLabel={`Load draft ${draft.name}`}>
                <Text style={styles.ghostMiniText}>Load</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.ghostMini}
                onPress={() => void deleteDraft(draft.id).catch(() => Alert.alert('Could not delete draft.'))}
                accessibilityRole="button"
                accessibilityLabel={`Delete draft ${draft.name}`}>
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}
    </BottomSheetView>
  );

  const snapPoints = useMemo(() => (sheetKind ? SHEET_SNAP[sheetKind] : ['50%']), [sheetKind]);

  /* -------------------------------- Render -------------------------------- */

  if (!activeClip) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.emptyRoot}>
          <Ionicons name="film-outline" size={44} color={colors.secondary} />
          <Text style={styles.emptyTitle}>No clips to edit yet</Text>
          <Text style={styles.emptyText}>
            Pick a photo or video first. The editor then opens it here.
          </Text>
          <TouchableOpacity
            style={styles.emptyBtn}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Text style={styles.emptyBtnText}>Go back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.topBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.projectName} onPress={() => handleToolSelect('audio')}
          onLongPress={() => { setNameDraft(projectName); setRenameOpen(true); }} accessibilityRole="button">
          <Ionicons name="musical-notes" size={18} color={colors.text} />
          <Text style={styles.projectNameText} numberOfLines={1}>{audio?.title ?? 'Add sound'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.draftsBtn}
          onPress={() => {
            setSheetKind('drafts');
          }}
          accessibilityRole="button"
          accessibilityLabel="Drafts">
          <Ionicons name="albums-outline" size={21} color={colors.text} />
          {drafts.length > 0 ? (
            <View style={styles.draftsBadge}>
              <Text style={styles.draftsBadgeText}>{drafts.length}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.exportBtn}
          onPress={() => setSheetKind('export')}
          accessibilityRole="button"
          accessibilityLabel="Export">
          <Text style={styles.exportBtnText}>Export</Text>
        </TouchableOpacity>
      </View>

      {isTablet ? (
        <View style={styles.tabletBody}>
          <View style={styles.tabletLeft}>{renderPreview()}</View>
          <View style={styles.tabletMiddle}>
            {renderPanel()}
            <VideoTimeline
              onSelectClip={selectClip}
              onAddClips={() => void addVideoClips()}
              onLongPressClip={(clipId) => setClipMenuId(clipId)}
              onSelectText={(id) => {
                setSelectedTextId(id);
                setSelectedStickerId(null);
                const item = useEditorStore.getState().texts.find((text) => text.id === id);
                if (item) openTextEditor(item);
              }}
              onSelectSticker={(id) => {
                setSelectedStickerId(id);
                setSelectedTextId(null);
              }}
              onSelectOverlay={() => setSheetKind('overlay')}
              onSeek={seekTo}
              onTrim={(start, end) => {
                if (isPlaying) pausePlayback();
                trimActiveClip(start, end);
              }}
              selectedTextId={selectedTextId}
              selectedStickerId={selectedStickerId}
            />
          </View>
          <View style={styles.tabletRight}>
            <EditorToolbar orientation="vertical" activeTool={activeTool} onSelect={handleToolSelect} />
          </View>
        </View>
      ) : (
        <>
          <View style={{ flex: 1 }}>
            {renderPreview()}
            <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0 }}>
              <EditorToolbar orientation="vertical" activeTool={activeTool} onSelect={handleToolSelect} />
            </View>
          </View>
          {renderPanel()}
          {(!still || activeTool === 'trim') && <VideoTimeline
            onSelectClip={selectClip}
            onAddClips={() => void addVideoClips()}
            onLongPressClip={(clipId) => setClipMenuId(clipId)}
            onSelectText={(id) => {
              setSelectedTextId(id);
              setSelectedStickerId(null);
              const item = useEditorStore.getState().texts.find((text) => text.id === id);
              if (item) openTextEditor(item);
            }}
            onSelectSticker={(id) => {
              setSelectedStickerId(id);
              setSelectedTextId(null);
            }}
            onSelectOverlay={() => setSheetKind('overlay')}
            onSeek={seekTo}
            onTrim={(start, end) => {
              if (isPlaying) pausePlayback();
              trimActiveClip(start, end);
            }}
            selectedTextId={selectedTextId}
            selectedStickerId={selectedStickerId}
          />}
        </>
      )}
      <View style={[styles.panelRow, { padding: 8 }]}>
        <TouchableOpacity style={[styles.ghostMini, { flex: 1 }]} disabled={sharing}
          onPress={() => requestTimelineExport('story')}>
          <Text style={styles.ghostMiniText}>Your Story</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.primaryMini, { flex: 1, backgroundColor: colors.danger }]}
          disabled={sharing} onPress={() => requestTimelineExport('esogram')}>
          <Text style={styles.primaryMiniText}>{sharing ? 'Preparing…' : 'Next'}</Text>
        </TouchableOpacity>
      </View>

      <GiphyPickerSheet mode="reel" visible={gifOpen} onClose={() => setGifOpen(false)}
        onPick={gif => {
          const id = addSticker('GIF', gif.title, '');
          useEditorStore.setState(state => ({ stickers: state.stickers.map(item =>
            item.id === id ? { ...item, gifUri: gifPreview(gif) } : item) }));
          setSelectedTextId(null);
          setSelectedStickerId(id);
          setGifOpen(false);
        }} />
      {/* Bottom sheet: audio / stickers / export / overlay / drafts */}
      <BottomSheetModal
        ref={sheetRef}
        snapPoints={snapPoints}
        enablePanDownToClose
        backdropComponent={renderBackdrop}
        backgroundStyle={sheetKind === 'audio' ? styles.audioSheetBg : styles.sheetBg}
        handleIndicatorStyle={sheetKind === 'audio' ? styles.audioSheetHandle : styles.sheetHandle}
        keyboardBlurBehavior="restore"
        onDismiss={() => {
          setSheetKind(null);
          setActiveTool((current) =>
            current === 'audio' || current === 'stickers' || current === 'overlay' ? null : current
          );
        }}>
        {sheetKind === 'audio' ? renderAudioSheet() : null}
        {sheetKind === 'stickers' ? renderStickersSheet() : null}
        {sheetKind === 'export' ? renderExportSheet() : null}
        {sheetKind === 'overlay' ? renderOverlaySheet() : null}
        {sheetKind === 'drafts' ? renderDraftsSheet() : null}
      </BottomSheetModal>

      {/* Text editor modal */}
      <Modal
        visible={textModal !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setTextModal(null)}>
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.modalBackdrop} onPress={() => setTextModal(null)} />
          {textModal ? (
            <View style={styles.textPanel}>
              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>{textModal.id ? 'Edit text' : 'Add text'}</Text>
                <TouchableOpacity
                  onPress={() => setTextModal(null)}
                  style={styles.sheetClose}
                  accessibilityLabel="Close text editor">
                  <Ionicons name="close" size={22} color={colors.text} />
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.textInput}
                value={textModal.text}
                onChangeText={(text) => setTextModal((current) => (current ? { ...current, text } : current))}
                placeholder="Add text"
                placeholderTextColor={colors.secondary}
                autoFocus
                multiline
                maxLength={120}
              />
              <Text style={styles.panelLabel}>Font</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panelRow}>
                {TEXT_FONTS.map((font) => (
                  <Chip
                    key={font}
                    label={font}
                    active={textModal.font === font}
                    onPress={() => setTextModal((current) => (current ? { ...current, font } : current))}
                  />
                ))}
              </ScrollView>
              <Text style={styles.panelLabel}>Color</Text>
              <View style={styles.panelRow}>
                {TEXT_COLORS.map((color) => (
                  <TouchableOpacity
                    key={color}
                    style={[
                      styles.swatch,
                      { backgroundColor: color },
                      textModal.color === color ? styles.swatchActive : null,
                    ]}
                    onPress={() => setTextModal((current) => (current ? { ...current, color } : current))}
                    accessibilityRole="button"
                    accessibilityLabel={`Text color ${color}`}
                  />
                ))}
              </View>
              <View style={styles.settingRow}>
                <Text style={styles.settingLabel}>Background</Text>
                <Switch
                  value={textModal.background}
                  onValueChange={(background) =>
                    setTextModal((current) => (current ? { ...current, background } : current))
                  }
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.text}
                />
              </View>
              {Platform.OS !== 'web' && (
                <TouchableOpacity style={styles.ghostMini} disabled={narrating || !textModal.text.trim()}
                  accessibilityRole="button" onPress={() => {
                    const generate = () => void narrate(textModal.text.trim());
                    if (!voiceoverUri) generate();
                    else Alert.alert('Replace voiceover?', 'This will replace the current voiceover with speech.', [
                      { text: 'Cancel', style: 'cancel' }, { text: 'Replace', onPress: generate },
                    ]);
                  }}>
                  <Text style={styles.ghostMiniText}>{narrating ? 'Generating speech…' : 'Text-to-speech'}</Text>
                </TouchableOpacity>
              )}
              <View style={styles.textActions}>
                {textModal.id ? (
                  <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={() => {
                      const id = textModal.id;
                      if (id) {
                        removeText(id);
                        if (selectedTextId === id) setSelectedTextId(null);
                      }
                      setTextModal(null);
                    }}
                    accessibilityRole="button">
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    <Text style={[styles.deleteBtnText]}>Delete</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={styles.ghostMini} onPress={() => setTextModal(null)} accessibilityRole="button">
                    <Text style={styles.ghostMiniText}>Cancel</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.primaryMini}
                  onPress={() => {
                    const value = textModal.text.trim();
                    if (!value) {
                      Alert.alert('Text', 'Type some text first.');
                      return;
                    }
                    if (textModal.id) {
                      updateText(textModal.id, {
                        text: value,
                        font: textModal.font,
                        color: textModal.color,
                        background: textModal.background,
                      });
                      setSelectedTextId(textModal.id);
                    } else {
                      const id = addText({
                        text: value,
                        font: textModal.font,
                        color: textModal.color,
                        background: textModal.background,
                      });
                      setSelectedTextId(id);
                    }
                    setTextModal(null);
                  }}
                  accessibilityRole="button">
                  <Text style={styles.primaryMiniText}>{textModal.id ? 'Done' : 'Add'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </Modal>

      {/* Rename project modal */}
      <Modal visible={renameOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setRenameOpen(false)}>
        <View style={styles.modalCenter}>
          <Pressable style={styles.modalBackdrop} onPress={() => setRenameOpen(false)} />
          <View style={styles.renameCard}>
            <Text style={styles.sheetTitle}>Project name</Text>
            <TextInput
              style={styles.textInput}
              value={nameDraft}
              onChangeText={setNameDraft}
              placeholder="Untitled"
              placeholderTextColor={colors.secondary}
              autoFocus
              maxLength={40}
            />
            <View style={styles.textActions}>
              <TouchableOpacity style={styles.ghostMini} onPress={() => setRenameOpen(false)}>
                <Text style={styles.ghostMiniText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryMini}
                onPress={() => {
                  setProjectName(nameDraft);
                  setRenameOpen(false);
                }}>
                <Text style={styles.primaryMiniText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {captureLayer ? (
        <View ref={captureView} collapsable={false} pointerEvents="none" style={{
          position: 'absolute', left: -5000, top: 0, width: frame.w || 216, height: frame.h || 384,
          backgroundColor: 'transparent',
        }}>
          {captureLayer}
        </View>
      ) : null}

      {/* Clip menu (long press on a clip) */}
      <Modal
        visible={clipMenuId !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setClipMenuId(null)}>
        <View style={styles.modalCenter}>
          <Pressable style={styles.modalBackdrop} onPress={() => setClipMenuId(null)} />
          <View style={styles.clipMenu}>
            <Text style={styles.clipMenuTitle}>Clip {clipMenuIndex >= 0 ? clipMenuIndex + 1 : ''}</Text>
            {([-1, 1] as const).map((direction) => (
              <TouchableOpacity
                key={direction}
                style={[styles.clipMenuRow, !clips[clipMenuIndex + direction] ? styles.disabled : null]}
                disabled={clipMenuIndex < 0 || !clips[clipMenuIndex + direction]}
                accessibilityRole="button"
                onPress={() => {
                  pausePlayback();
                  reorderClip(clipMenuIndex, clipMenuIndex + direction);
                  seekTo(useEditorStore.getState().playhead);
                  setClipMenuId(null);
                }}>
                <Ionicons name={direction < 0 ? 'arrow-back-outline' : 'arrow-forward-outline'} size={18} color={colors.text} />
                <Text style={styles.clipMenuText}>{direction < 0 ? 'Move earlier' : 'Move later'}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={styles.clipMenuRow}
              onPress={() => {
                const id = clipMenuId;
                setClipMenuId(null);
                if (id) {
                  const index = useEditorStore.getState().clips.findIndex((clip) => clip.id === id);
                  if (index >= 0) duplicateClip(index);
                }
              }}
              accessibilityRole="button">
              <Ionicons name="copy-outline" size={18} color={colors.text} />
              <Text style={styles.clipMenuText}>Duplicate</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.clipMenuRow}
              onPress={() => {
                const id = clipMenuId;
                setClipMenuId(null);
                if (id) {
                  const index = useEditorStore.getState().clips.findIndex((clip) => clip.id === id);
                  if (index >= 0) void replaceClipWithPicker(index);
                }
              }}
              accessibilityRole="button">
              <Ionicons name="swap-horizontal-outline" size={18} color={colors.text} />
              <Text style={styles.clipMenuText}>Replace</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.clipMenuRow}
              onPress={() => {
                const id = clipMenuId;
                setClipMenuId(null);
                if (id) {
                  const index = useEditorStore.getState().clips.findIndex((clip) => clip.id === id);
                  if (index >= 0 && !discardClip(index)) {
                    Alert.alert('Keep one clip', 'A reel needs at least one clip. Trim it instead.');
                  }
                }
              }}
              accessibilityRole="button">
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
              <Text style={[styles.clipMenuText, { color: colors.danger }]}>Discard</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

/** Helper used by the sticker list: the search covers every category. */
function catFilterMismatch(category: StickerCategory, selected: StickerCategory, needle: string): boolean {
  if (needle.length > 0) return false;
  return category !== selected;
}

const TOOL_TITLES: Record<EditorTool, string> = {
  'first-draft': 'First Draft',
  draw: 'Draw',
  voiceover: 'Voiceover',
  trim: 'Adjust clips',
  audio: 'Audio',
  text: 'Text',
  stickers: 'Stickers',
  effects: 'Effects',
  filters: 'Filters',
  captions: 'Captions',
  lut: 'LUT · Labs',
  restyle: 'Restyle',
  overlay: 'Overlay',
  speed: 'Speed',
  animate: 'Animate',
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    paddingHorizontal: 6,
    gap: 4,
  },
  topBtn: {
    width: TOUCH,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectName: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
  },
  projectNameText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    maxWidth: 150,
  },
  draftsBtn: {
    width: TOUCH,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftsBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftsBadgeText: {
    color: colors.text,
    fontSize: 9,
    fontWeight: '900',
  },
  exportBtn: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  exportBtnText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  tabletBody: {
    flex: 1,
    flexDirection: 'row',
  },
  tabletLeft: {
    flex: 1.15,
  },
  tabletMiddle: {
    flex: 1.2,
    justifyContent: 'flex-end',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tabletRight: {
    width: 200,
  },
  stage: {
    flex: 1,
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stageEmpty: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  stageEmptyText: {
    color: colors.secondary,
    fontSize: 13,
    textAlign: 'center',
  },
  frame: {
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  playBtn: {
    position: 'absolute',
    alignSelf: 'center',
    top: '44%',
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '72%',
  },
  progressText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  draftOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  draftProgressText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  draftReady: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  draftReadyText: {
    color: colors.firstDraft,
    fontSize: 10,
    fontWeight: '800',
  },
  overlayBox: {
    position: 'absolute',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: colors.card,
    zIndex: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  overlayResize: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  captionWrap: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: '37%',
    alignItems: 'center',
    gap: 4,
    zIndex: 7,
  },
  captionSecond: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  stickerBox: {
    position: 'relative',
  },
  stickerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  stickerEmoji: {
    fontSize: 22,
  },
  stickerLabel: {
    color: '#111111',
    fontSize: 13,
    fontWeight: '800',
  },
  stickerRemove: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* Panels */
  panel: {
    backgroundColor: '#111111',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
    maxHeight: 158,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  panelTitle: {
    color: colors.secondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  panelClose: {
    width: 30,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelColumn: {
    gap: 4,
  },
  panelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  panelScroll: {
    maxHeight: 128,
  },
  panelLabel: {
    color: colors.secondary,
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 4,
    marginBottom: 2,
  },
  panelHint: {
    color: colors.secondary,
    fontSize: 11,
    lineHeight: 15,
  },
  panelValue: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sliderFlex: {
    flex: 1,
  },
  sliderText: {
    color: colors.secondary,
    fontSize: 11,
    fontWeight: '700',
    width: 52,
  },
  sliderValue: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '800',
    width: 28,
    textAlign: 'right',
  },
  primaryMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  primaryMiniText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  emptyRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyText: {
    color: colors.secondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  emptyBtn: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBtnText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  ghostMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
  },
  ghostMiniText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.5,
  },
  recordingMini: {
    backgroundColor: colors.danger,
  },
  beatOn: {
    backgroundColor: '#0A7A45',
  },
  labsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#FFD600',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  labsBadgeText: {
    color: '#FFD600',
    fontSize: 10,
    fontWeight: '800',
  },
  lutApplied: {
    color: colors.firstDraft,
    fontSize: 10,
    fontWeight: '800',
  },
  lutSourceText: {
    color: '#FFD600',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
  },
  shareProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  shareProgressText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  bilingualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  smallSwitch: {
    transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }],
  },
  /* Sheets */
  sheetBg: {
    backgroundColor: colors.sheet,
  },
  audioSheetBg: {
    backgroundColor: 'rgba(18, 18, 20, 0.78)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  sheetHandle: {
    backgroundColor: '#444444',
    width: 40,
  },
  audioSheetHandle: {
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    width: 40,
  },
  audioSheetContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  sheetFill: {
    flex: 1,
  },
  sheetContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 4,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sheetTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  sheetClose: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetHint: {
    color: colors.secondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 6,
  },
  sheetSection: {
    color: colors.secondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginTop: 12,
    marginBottom: 4,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: radius.md,
    paddingHorizontal: 16,
    height: 48,
    marginBottom: 6,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    paddingVertical: 0,
  },
  audioTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.18)',
    marginBottom: 4,
  },
  audioTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
  },
  audioTabText: {
    color: 'rgba(255, 255, 255, 0.55)',
    fontSize: 16,
    fontWeight: '600',
  },
  audioTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  audioTabUnderline: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: '#FFFFFF',
  },
  audioClose: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  audioHint: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 14,
    lineHeight: 20,
    paddingVertical: 20,
    textAlign: 'center',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 68,
    paddingVertical: 6,
    borderRadius: 12,
  },
  trackRowSelected: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  trackText: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 4,
  },
  trackArtwork: {
    width: 52,
    height: 52,
    borderRadius: 8,
  },
  trackArtworkFallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackMeta: {
    flex: 1,
  },
  trackTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trackTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  trackArtist: {
    color: 'rgba(255, 255, 255, 0.68)',
    fontSize: 14,
    marginTop: 2,
  },
  trackSave: {
    width: 34,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackPlay: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  trackPlayIcon: {
    marginLeft: 2,
  },
  stickerHeader: {
    paddingTop: 2,
  },
  stickerCount: {
    color: colors.firstDraft,
    fontSize: 11,
    fontWeight: '800',
    flex: 1,
    marginLeft: 10,
  },
  stickerListContent: {
    paddingHorizontal: 10,
    paddingBottom: 40,
  },
  stickerRow: {
    gap: 6,
  },
  stickerCell: {
    width: '19%',
    aspectRatio: 1,
    borderRadius: radius.md,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  stickerCellEmoji: {
    fontSize: 26,
  },
  stickerCellLabel: {
    color: colors.secondary,
    fontSize: 8,
    fontWeight: '700',
    marginTop: 2,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  settingLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  exportActions: {
    marginTop: 14,
    gap: 10,
  },
  exportPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: TOUCH,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  exportPrimaryText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
  },
  exportSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: TOUCH,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.border,
  },
  exportSecondaryText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
  },
  exportCamera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: TOUCH,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  exportCameraText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
  },
  exportNotice: {
    color: colors.secondary,
    fontSize: 14,
    marginTop: 12,
  },
  draftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  draftText: {
    flex: 1,
  },
  draftName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  draftMeta: {
    color: colors.secondary,
    fontSize: 11,
    marginTop: 2,
  },
  /* Modals */
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim,
  },
  modalCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  textPanel: {
    backgroundColor: colors.sheet,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
  },
  textInput: {
    backgroundColor: colors.border,
    color: colors.text,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    minHeight: 48,
    marginBottom: 6,
  },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  swatchActive: {
    borderColor: colors.text,
    transform: [{ scale: 1.12 }],
  },
  textActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 14,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    marginRight: 'auto',
  },
  deleteBtnText: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '800',
  },
  renameCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.sheet,
    borderRadius: radius.md,
    padding: 16,
    gap: 8,
  },
  clipMenu: {
    width: 240,
    backgroundColor: colors.sheet,
    borderRadius: radius.md,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  clipMenuTitle: {
    color: colors.secondary,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  clipMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  clipMenuText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
});
