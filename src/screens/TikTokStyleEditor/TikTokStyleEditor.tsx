import { TimelineSfxSheet } from './TimelineSfxSheet';
import { MAX_SOUND_CUES, MAX_SOUND_DURATION_MS, TIMELINE_SOUND_EFFECTS } from '@/lib/media/timelineSoundEffects';
import { musicDuckingWindow, musicGainAt } from '@/lib/media/musicDucking';
import { MUSIC_FADE_OPTIONS, musicFadeGain, musicFadeLabel, normalizeMusicFade } from '@/lib/media/musicFade';
import { MagicArtwork, MagicSheet } from './MagicSheet';
import { buildMagicPlan, magicFrame, NO_MAGIC } from './magicStyles';
import { CLIP_ANIMATIONS, clipAnimationFrame } from '@/lib/media/clipAnimations';
import { useIsFocused } from '@react-navigation/native';
/**
 * TikTok-style media editor. Opened from the Create flow for videos, one photo,
 * or several photos (a carousel). Keeps its timeline in useEditorStore.
 *
 * The shared edit workspace holds the music and settings bar, icon rail,
 * media canvas, slide tray and publishing controls. Next opens the post form.
 *
 * Videos post through publishVideoReel; a timeline with edits is rendered first.
 * Photos and carousels post through publishSinglePhotoPost: each slide is drawn
 * with its filter, text and stickers and captured as one image.
 */
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import * as Clipboard from 'expo-clipboard';
import { generatePostLink, generateReelLink } from '@/utils/deepLink';
import { draftAudience, restorePostDetails, type PostDetails, type PostDraftState } from './postDraftState';
import { ActivityIndicator, Alert, Animated, AppState, Easing, InteractionManager, Keyboard, FlatList, LayoutAnimation, Linking, Modal, PanResponder, Platform, ScrollView, Share, StyleSheet, Text, TextInput, UIManager, View, useWindowDimensions, type GestureResponderEvent, type ImageStyle } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { STORY_TEXT_LIMIT, captionIssue, characterCount, limitTextEdit, mentionsIn } from '@/lib/textLimits';
import { lightHaptic } from '@/lib/haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { getLocales } from 'expo-localization';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { randomUUID } from 'expo-crypto';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system/legacy';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio, InterruptionModeAndroid, InterruptionModeIOS, ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { captureView as captureRenderedView } from '@/lib/media/captureView';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { publishSinglePhotoPost } from '@/lib/media/publishPost';
import { buildEditorData, DEFAULT_CAPTION_STYLE, type CaptionItem, type CaptionStyleSettings, type DrawStroke, type MusicChoice } from './editorData';
import { CaptionSheet } from './CaptionSheet';
import { activeCaptionWord, applyCaptionStyle, captionDefaultY, captionExportWindows, captionFontStyle, captionWords, removeFillerWords, retimeCaptionText } from './captionModel';
import { fetchGlobalTracks, formatTrackTime, type AudioTrack } from '@/lib/globalMusic';
import { fetchAudiusWaveformPeaks, isMusicSearchConfigured } from '@/lib/audius';
import { musicSheetDetents, nearestMusicDetent, type MusicDetent } from './musicSheetLayout';
import { editorMusicStreamUrl } from '@/lib/audioPlayback';
import { loadAutoMusic, rememberAutoMusic, reportAutoMusicDismissal } from '@/lib/autoMusic';
import { auth } from '@/lib/firebase';
import { useMusicStore } from '@/store/musicStore';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { publishVideoReel } from '@/lib/media/publishReel';
import { feedPostFromRow } from '@/lib/feed';
import { useFeedStore } from '@/store/feedStore';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { localSlideLayers, mixedSlideSpan } from '@/lib/media/mixedPost';
import { mixVideoAudio } from '@/lib/media/mixVideoAudio';
import { mixTimelineSoundEffects } from '@/lib/media/mixTimelineSoundEffects';
import { normalizeSoundCues, type TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import AudioMixer, { probeVideoAudio, readAudioEnvelope, supportsClipReverse, supportsFourEffect, supportsMotionBlur, supportsSpeedCurve, supportsVideoAdjustments, supportsVideoBackground, supportsVideoBackgroundTransform, supportsVideoBackgroundVideo, supportsVideoLayers, supportsVoiceFilter, supportsVoicePitch } from '@esogram/audio-mixer';
import { musicSegmentMaxStart, musicSegmentSelection, photoMusicSelection, restorePhotoBeatDraft, PHOTO_MUSIC_MAX_SECONDS } from '@/lib/media/photoMusic';
import { DEFAULT_PHOTO_RETOUCH, GLAM_GLOW_RETOUCH, normalizePhotoRetouch, photoRetouchOverlays, type PhotoRetouch } from '@/lib/media/photoRetouch';
import { photoAdjustmentDetail, photoAdjustmentOverlays, photoAdjustmentStyle } from '@/lib/media/photoAdjustments';
import { DEFAULT_QUALITY, optimizeMedia } from '@/lib/media';
import { STORY_VIDEO_SECONDS, storyClip, storyCutNotice } from '@/lib/media/storyCut';
import { exportStoryCut } from '@/lib/media/exportStoryCut';
import { uploadMessageFile, uploadStoryMedia, validateMedia } from '@/lib/uploads';
import { assertNoUnsupportedSpeedCurves } from '@/lib/media/curveAvailability';
import { assertNoUnsupportedVoiceEffects } from '@/lib/media/voiceEffectAvailability';
import { assertNoUnsupportedMotionBlur } from '@/lib/media/motionBlurAvailability';
import { assertNoUnsupportedReverse } from '@/lib/media/reverseAvailability';
import { clipCurveClock } from '@/lib/media/clipCurveTiming';
import { createCurveRateController, startCurveStatusPolling } from '@/lib/media/curvePreviewClock';
import { fetchThreads, postThreadMedia, type ThreadRow } from '@/lib/dmApi';
import { createStory } from '@/lib/storyApi';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import {
  DEFAULT_VIDEO_SIZE,
  VIDEO_SIZE_VALUES,
  VIDEO_SIZE_OPTIONS,
  makeTimelineExportPlan,
  renderEditorTimeline, deleteEditorTemp, makeVideoLayerOptions,
  type TimelineOverlay,
  type VideoSize,
} from '@/lib/media/editorTimeline';
import type { PostAudience } from '@/lib/api';
import { DEFAULT_POST_PRIVACY, loadRememberedPrivacy, normalizePostPrivacy, rememberPrivacy, type PostPrivacySettings } from '@/lib/postPrivacy';
import { PostPrivacySheet } from '@/components/posts/PostPrivacySheet';
import { fitTemplateClips, parseReusableEditorTemplate } from '@/lib/media/reusableEditorTemplate';
import { fetchEditorTemplates, makeEditorTemplate, type EditorTemplateChoice } from './templateApi';
import type { Location } from '@/lib/mockLocations';
import { searchLocations } from '@/lib/locationApi';
import { useCreateStore, type CreateAudience, type CreateMedia, type CreateSettings } from '@/store/createStore';
import {
  useEditorStore,
  MIN_CLIP_SECONDS,
  clipIndexAtTime,
  clipOutputDuration,
  effectiveClipSpeed,
  isFreezeFrameClip,
  photoSlideSpan,
  sourceAtTimeline,
  sourceForClipTime,
  timelineDuration,
  timelineAtSource,
  timelineStartOf,
} from '@/src/store/editorStore';
import type { EditorClip, FilterName, MediaAsset, StickerKind, StickerOverlay, TextOverlay, VideoOverlay } from '@/src/types/create';
import { TRANSITIONS, TRANSITION_DURATIONS, transitionStyle, type TransitionId, type TransitionStyle } from '@/lib/effects/transitions';
import { TIME_EFFECTS, type TimeEffectId } from '@/lib/effects/timeEffects';
import { analyzeAutoCutSong, autoCutExportClips, autoCutForClip, autoCutPunchCenters, autoCutPunchStrength, buildAutoCutPlanForRange, buildTemplateAutoCutPlan, detectAutoCutBeats, photoBeatPreviewBoundaries, type AutoCutPlan, type AutoCutPresetId } from '@/lib/media/autoCut';
import { buildEditorDraft, draftPublishMetadata } from './unifiedDraft';
import { CaptionTranscribeError, transcribeCaptions } from './captionTranscribe';
import MediaGalleryPicker from '@/src/components/MediaGalleryPicker';
import { removeDraft, useDraftOwner } from './DraftPill';
import { useNotificationStore } from '@/store/notificationStore';
import { saveSharedEditorDraft, writeEditorCheckpoint, type DraftAutoMusic, type SharedEditorDraft } from './editorDraft';
import { clipResumePosition, shouldReleaseEditorMedia } from '@/lib/editorResume';
import { AutoCutRailIcon, EditorDock, EditorIcon, EDITOR_PINK, FilterClusterIcon } from './editorChrome';
import { EditorWhiteSheet } from './editorSheets';
import { editorRailLayout } from './editorRailLayout';
import { attachSheetLayout, filterPanelMaxHeight, PHOTO_RAIL_COLLAPSED_TOOLS, PHOTO_RAIL_EXPANDED_TOOLS, PHOTO_RAIL_TOGGLE_HEIGHT } from './photoSheetLayout';
import { storyAudienceForPost } from './storyAudience';
import { EditorStickerPicker } from './stickerPicker';
import { EditorPhotoCrop, type PhotoRatio } from './photoCrop';
import { TemplateSelector, type EditorSheetMode, type TemplatePreset } from './templateSelector';

import { FisheyeView } from './FisheyeView';
import { FilterThumbnail } from '@/components/filters/FilterThumbnail';
import { OnlineFiltersPanel } from './OnlineFiltersPanel';
import { cubeToOnlineLook, type OnlineFilter, type OnlineLook } from '@/lib/onlineFilters';
import { parseCubeLut, type ParsedCube } from '@/src/utils/lut';
import { ShareEditorSheet } from './ShareEditorSheet';
import { GreenScreenSheet } from './GreenScreenSheet';
import { PhotoRetouchSheet } from './PhotoRetouchSheet';
import { VideoBackgroundPreview } from './VideoBackgroundPreview';
import { VideoGrain, VideoSharpenFilter, VideoVignette } from './VideoDetailPreview';
import { TimelineAdjustSheet } from './TimelineAdjustSheet';
import { GLAM_GLOW_ADJUSTMENTS, hasVideoAdjustments, normalizeVideoAdjustments, videoAdjustmentFilterArray, videoAdjustmentFilterString, videoDetailAdjustments, videoFilterMatrix, type VideoAdjustments } from '@/lib/media/videoAdjustments';
import { MultiTrackEditor } from './MultiTrackEditor';
import { VideoCropScreen } from './videoCrop';
import { VideoOverlayPreview } from './VideoOverlayPreview';
import { AutoCutSheet } from './AutoCutSheet';
import { BeatCutPreview } from './BeatCutPreview';
import { useTimelineAudioPreview } from './useTimelineAudioPreview';
import { useEditHistory } from './useEditHistory';
import { useCurveSpeedSession } from './useCurveSpeedSession';
import { EditorPostComposer } from './postComposer';
import { router } from 'expo-router';
import { useAiUploadStore } from '@/store/aiUploadStore';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { FILTER_PRESETS, FILTER_SECTIONS, FILTER_TABS, filterLook, type FilterTab } from '@/src/data/editorPresets';
import {
  centeredTabScrollX,
  filterTabAtOffset,
  filterTabScrollTarget,
  FILTER_RAIL_FALLBACK_ANCHOR,
  type FilterRailSection,
} from '@/lib/filterRail';
import { lookFilterStyle } from '@/src/utils/filters';
import { filterPickerLayout } from '@/lib/filterPickerLayout';
import EffectOverlay from '@/src/components/reel/EffectOverlay';
import { normalizeEffectStrength } from '@/lib/media/effectStrength';
import { clipEffect, clipEffectAt, clipEffects, effectTimelineWindows, replaceClipEffect } from '@/lib/media/timedEffect';
import { inheritClipFilter } from '@/lib/media/clipFilterEdits';
import { pauseForSplit } from '@/lib/media/pauseForSplit';
import { findReelEffect } from '@/lib/reelEffects';
import { EditorEffectPicker } from './EditorEffectPicker';
import { FourVideoPreview } from './FourVideoPreview';
import { editorChromeColors as chrome, useTheme, type ThemeColors } from '@/lib/theme';
import { TOUCH_TARGET as TOUCH } from '@/lib/layout';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { filterPickerStrings, useLanguage } from '@/lib/i18n';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { DraggableOverlay, OverlayPlacement, StickerOverlayNode, TextOverlayNode, TRASH_ZONE_HEIGHT } from './overlays';
import { TextEditor, type TextEditorPanel } from './TextEditor';
import { StickerDurationSheet } from './StickerDurationSheet';
import { EDITOR_TEXT_FONT_ASSETS } from './textEditorConfig';
import { fitMediaFrame, placeMediaFrame, stableTextEditorWindow } from './textEditorLayout';
import { COVER_ASPECT, DEFAULT_COVER_CROP, clampCoverCrop, coverCropStyle, dragCoverCrop, pinchCoverCrop, type CoverCrop } from './photoCoverCrop';

type PhotoSize = PhotoRatio;

// Corner radii; sizes and colours come from lib/layout.ts and lib/theme.tsx.
const radius = { md: 16, pill: 999 } as const;

const AUDIENCES: { value: PostAudience; label: string }[] = [
  { value: 'EVERYONE', label: 'Everyone' },
  { value: 'FRIENDS', label: 'Friends' },
  { value: 'SUBSCRIBERS', label: 'Subscribers' },
  { value: 'ONLY_ME', label: 'Only you' },
];

// The photo post flow names its audiences differently from the reel API.
const PHOTO_AUDIENCE: Record<PostAudience, CreateAudience> = {
  EVERYONE: 'Everyone',
  FRIENDS: 'Friends',
  SUBSCRIBERS: 'Subscribers',
  ONLY_ME: 'Only you',
  FOLLOWERS_ONLY: 'Followers only',
  CLOSE_FRIENDS: 'Close friends',
};

const PHOTO_SETTINGS: CreateSettings = { hideLikes: false, disableComments: false, hideFromFeed: false, allowRemix: false };

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
const TRIM_STEP_SECONDS = 0.5;
// Editor controls over media: solid white buttons, black ink, light grey chips.
const SOLID_WHITE = '#FFFFFF';
const SOLID_BLACK = '#000000';
const CHIP_GREY = '#EFEFEF';
const SHEET_MUTED = '#6B6B6B';

/** True when a picked sticker is an image URL or a local upload instead of a glyph. */
const isImageStickerValue = (value: string) => /^(https?:\/\/|file:\/\/|content:\/\/|data:image\/)/i.test(value.trim());
/** How long a photo with music becomes when it is downloaded as a video. */
const PHOTO_MUSIC_EXPORT_MS = 15000;

/** Photo post shapes: the whole photo by default, or square, portrait feed, tall story or landscape. */
const PHOTO_RATIOS: { id: Exclude<PhotoSize, 'original' | 'freeform'>; value: number }[] = [
  { id: '1:1', value: 1 },
  { id: '3:4', value: 3 / 4 },
  { id: '4:5', value: 4 / 5 },
  { id: '9:16', value: 9 / 16 },
  { id: '16:9', value: 16 / 9 },
];
/** Photo zoom and position inside its frame. x and y are shares of the frame size. */
type PhotoTransform = { scale: number; x: number; y: number; rotation?: number; flipX?: boolean; angle?: number; aspect?: number };

/** Mirrors the crop screen: rotate, straighten and flip on top of scale and position. */
function photoTransformStyle(imageTransform: PhotoTransform, width: number, height: number) {
  const angle = imageTransform.angle ?? 0;
  const boost = angle ? 1 / Math.max(0.2, Math.cos((Math.abs(angle) * Math.PI) / 180)) : 1;
  return [
    { translateX: imageTransform.x * width },
    { translateY: imageTransform.y * height },
    { rotate: `${(imageTransform.rotation ?? 0) + angle}deg` },
    { scale: imageTransform.scale * boost },
    { scaleX: imageTransform.flipX ? -1 : 1 },
  ];
}
const DEFAULT_PHOTO_TRANSFORM: PhotoTransform = { scale: 1, x: 0, y: 0 };

const TEXT_COLORS = ['#FFFFFF', '#000000', '#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#5AC8FA', '#007AFF', '#5856D6', '#FF2D55'];
/** A press at least this long is a hold: releasing it stops the recording. */
const VOICE_HOLD_MS = 350;
// Overlay layers are drawn at the export resolution (1080 px wide) so text and
// stickers stay sharp instead of being upscaled from a small preview bitmap.
const CAPTURE_WIDTH = 1080;
const CAPTURE_HEIGHT = 1920;
/** Photos are posted at this width; the height follows the screen's shape. */
const PHOTO_EXPORT_WIDTH = 1080;
/** A voiceover is at most a minute, and never longer than the video. */
const VOICE_MAX_SECONDS = 60;
/** Voiceover starts at 30% volume so it sits under the original sound. */
const DEFAULT_VOICE_VOLUME = 0.3;
const STORY_AUDIENCE_ERROR = 'Choose Everyone or Close friends before sharing a Story.';
type SoundTab = 'hot' | 'forYou' | 'favorites' | 'recent';
const SOUND_TABS: { id: SoundTab; labelKey: 'hot' | 'forYou' | 'favorites' | 'recent' }[] = [
  { id: 'hot', labelKey: 'hot' },
  { id: 'forYou', labelKey: 'forYou' },
  { id: 'favorites', labelKey: 'favorites' },
  { id: 'recent', labelKey: 'recent' },
];

/** Three bars that bounce in the playing colour while a song previews in the sound list. */
function PlayingBars({ color }: { color: string }) {
  const first = useRef(new Animated.Value(0.5)).current;
  const second = useRef(new Animated.Value(1)).current;
  const third = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const bounce = (value: Animated.Value, low: number, high: number, duration: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: high, duration, useNativeDriver: true }),
          Animated.timing(value, { toValue: low, duration, useNativeDriver: true }),
        ])
      );
    const loops = [bounce(first, 0.4, 1, 300), bounce(second, 0.5, 1, 420), bounce(third, 0.3, 0.95, 250)];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [first, second, third]);
  return (
    <View style={playingStyles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[playingStyles.bar, { backgroundColor: color, transform: [{ scaleY: first }] }]} />
      <Animated.View style={[playingStyles.bar, { backgroundColor: color, transform: [{ scaleY: second }] }]} />
      <Animated.View style={[playingStyles.bar, { backgroundColor: color, transform: [{ scaleY: third }] }]} />
    </View>
  );
}

const playingStyles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 16 },
  bar: { width: 3, height: 16, borderRadius: 2 },
});

/** Show the TikTok active state: an equalizer beside the title, without extra controls. */
function TrackTexts({
  active,
  playing,
  title,
  meta,
  styles,
}: {
  active: boolean;
  playing?: boolean;
  title: string;
  meta: string;
  styles: EditorStyles;
}) {
  return (
    <>
      <View style={styles.musicTitleRow}>
        {playing ? <PlayingBars color={chrome.text} /> : null}
        <Text style={[styles.musicTitle, active && styles.musicTitleActive]} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <Text style={styles.musicMeta} numberOfLines={1}>
        {meta}
      </Text>
    </>
  );
}

/** Square cover art with a light music-note fallback so a row is never a blank dark box. */
function MusicArtwork({
  uri,
  active,
  styles,
}: {
  uri?: string | null;
  active: boolean;
  styles: EditorStyles;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  return (
    <View style={[styles.musicArtwork, active && styles.musicArtworkPlaying]}>
      {uri && !failed ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setFailed(true)} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.musicArtworkFallback]}>
          <Ionicons name="musical-notes" size={24} color={EDITOR_PINK} />
        </View>
      )}
    </View>
  );
}

export type TikTokStyleEditorProps = {
  assets: MediaAsset[];
  draft?: SharedEditorDraft;
  /** Speed chosen on the camera (0.5, 1 or 2). Used only when the timeline starts. */
  initialSpeed?: number;
  /** Story mode starts with the story framing. */
  storyMode?: boolean;
  postMode?: boolean;
  initialAudience?: PostAudience;
  /** A sound chosen on an audio page, preselected and attached to the post. */
  initialAudio?: { id: string; title: string; artist: string; isOriginal?: boolean; streamUrl?: string; trackDuration?: number; trimStart?: number; trimDuration?: number; template?: EditorTemplateChoice } | null;
  onClose: () => void;
  onPosted: (postId?: string) => void;
  backHandler?: RefObject<(() => void) | null>;
};

type Progress = { value: number; label: string };
type Selection = { kind: 'text' | 'sticker'; id: string } | null;
type DeletedOverlay =
  | { kind: 'text'; item: TextOverlay; index: number }
  | { kind: 'sticker'; item: StickerOverlay; index: number };
type Panel = 'stickers' | 'filters' | 'effects' | null;
type AttachTab = 'stickers' | 'addYours' | 'mention' | 'poll' | 'link' | 'location' | 'hashtag';
type EditorRotation = 0 | 90 | 180 | 270;
type CaptionStatus = 'idle' | 'generating' | 'ready' | 'error';

/**
 * The transition style that applies to the visible clip at the playhead.
 *
 * Around a cut, the outgoing clip is on its "out" side while the playhead is
 * before the cut, and the incoming clip is on its "in" side after it. Each
 * side is evaluated at the progress across the cut's transition window.
 */
function activeTransitionStyle(
  transitionId: TransitionId,
  clips: EditorClip[],
  playhead: number,
  speed: number,
): TransitionStyle | null {
  // Fade, Flash and Zoom keep their dedicated dip/punch rendering.
  if (transitionId === 'none' || transitionId === 'fade' || transitionId === 'flash' || transitionId === 'zoom') return null;
  if (clips.length < 2) return null;
  if (!clips.every((item) => item.type === 'video')) return null;
  const duration = TRANSITION_DURATIONS[transitionId];
  if (!duration || duration <= 0) return null;
  let cursor = 0;
  for (let index = 0; index < clips.length - 1; index += 1) {
    cursor += clipOutputDuration(clips[index], speed);
    const cut = cursor;
    if (playhead > cut - duration && playhead < cut + duration) {
      if (playhead < cut) {
        const t = (playhead - (cut - duration)) / duration;
        return transitionStyle(transitionId, t, 'out');
      }
      const t = (playhead - cut) / duration;
      return transitionStyle(transitionId, t, 'in');
    }
  }
  return null;
}

function autoCutTitle(t: { editor: { autocut: { beat15s: string; fastPunch: string; slowCinematic: string; original: string } } }, id: AutoCutPresetId): string {
  if (id === 'beat_15s') return t.editor.autocut.beat15s;
  if (id === 'fast_punch') return t.editor.autocut.fastPunch;
  if (id === 'slow_cinematic') return t.editor.autocut.slowCinematic;
  return t.editor.autocut.original;
}

/** Playback speeds offered in the Time tool. The store keeps one speed for the whole timeline. */
const TIME_SPEEDS = [0.25, 0.3, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

/** Each transition ramps in over half this time before a cut, then out after it. */
const TRANSITION_HALF_SECONDS = 0.2;
/** The video tools that open a bottom editor from More. */
type VideoTool = 'trim' | 'split' | 'trans' | 'time' | 'speed' | 'reverse' | 'freeze' | 'flip' | 'anim';
const VIDEO_TOOL_TITLES: Record<VideoTool, string> = {
  trim: 'Trim',
  split: 'Split',
  trans: 'Trans',
  time: 'Time',
  speed: 'Speed',
  reverse: 'Reverse',
  freeze: 'Freeze',
  flip: 'Flip',
  anim: 'Animation',
};
const FREEZE_DURATIONS = [1, 2, 3];
const VIDEO_SIZE_PREFERENCE = 'esogram.editor.videoSize.v1';
const isDefaultPortraitAspect = (ratio: number | null) =>
  ratio !== null && Math.abs(ratio - VIDEO_SIZE_VALUES[DEFAULT_VIDEO_SIZE]) < 0.005;

const GLASS_CONTROL = 'rgba(0,0,0,0.55)';
const GLASS_LABEL = {
  color: '#FFFFFF',
  fontWeight: '800',
  textShadowColor: '#000000',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 4,
} as const;

/** Solid TikTok-dark surface behind editor panels; replaces the grey glass blur. */
function GlassBackdrop({ inline = false }: { inline?: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: inline ? chrome.surface : chrome.sheet }]}
      accessible={false}
    />
  );
}

type IoniconName = ComponentProps<typeof Ionicons>['name'];

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
type Layer = { color: string; opacity: number } | null;
/** The cover: a frame of the video, or a picture from the gallery. */
type CoverChoice = { kind: 'frame' | 'picture'; uri: string; crop?: CoverCrop; aspect?: number } | null;

/** Natural width / height of a clip, used to keep the cover crop inside the frame. */
function coverAspectOf(item?: EditorClip) {
  return item?.width && item.height ? item.width / item.height : undefined;
}

/** Drag direction and distance for two fingers, in page pixels. */
function touchDistance(touches: readonly { pageX: number; pageY: number }[]) {
  if (touches.length < 2) return 0;
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
}
function touchMidpoint(touches: readonly { pageX: number; pageY: number }[]) {
  if (touches.length < 2) return { x: 0, y: 0 };
  return { x: (touches[0].pageX + touches[1].pageX) / 2, y: (touches[0].pageY + touches[1].pageY) / 2 };
}

/** The colour laid over a picture or video for the chosen filter, or null for Normal. Fixed at 90%. */
function filterLayer(name: FilterName, intensity = 90): Layer {
  const preset = FILTER_PRESETS.find((item) => item.name === name);
  if (!preset || preset.tint === 'transparent') return null;
  const strength = Math.max(0, Math.min(1, intensity / 100));
  return { color: preset.tint, opacity: preset.opacity * strength };
}

/** The tone curve style for a picture or video at the chosen intensity (90% unless a slider changes it). */
function filterLookStyle(name: FilterName, intensity = 90) {
  return lookFilterStyle(filterLook(name, intensity)) as unknown as ImageStyle;
}

/** #RRGGBB with an alpha, as an rgba() string that the capture keeps. */
function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

const FILTER_PICKER_HIT_SLOP = { top: 8, bottom: 8, left: 6, right: 6 };
const onlineLutParseCache = new Map<string, ParsedCube | null>();
type SlideFilterEntry = { name: FilterName; intensity: number; online?: { id: string; name: string; lutText: string; licence: string; attribution: string } };
type OnlineFilterEntry = SlideFilterEntry | undefined;

/** Old drafts and templates keep their saved intensity; missing or invalid values load at 90%. */
function normalizeSlideFilters(filters: Record<string, SlideFilterEntry> | undefined): Record<string, SlideFilterEntry> {
  return Object.fromEntries(Object.entries(filters ?? {}).map(([id, entry]): [string, SlideFilterEntry] => [id, {
    ...entry,
    intensity: Number.isFinite(entry.intensity) ? Math.max(0, Math.min(100, entry.intensity)) : 90,
  }]));
}

/** Parse each downloaded LUT once and keep the cache small. */
function cachedParsedLut(text: string): ParsedCube | null {
  if (onlineLutParseCache.has(text)) return onlineLutParseCache.get(text) ?? null;
  const parsed = parseCubeLut(text);
  if (onlineLutParseCache.size >= 12) onlineLutParseCache.delete(onlineLutParseCache.keys().next().value as string);
  onlineLutParseCache.set(text, parsed);
  return parsed;
}

function onlineLookForEntry(entry: OnlineFilterEntry, _intensity?: number): OnlineLook | null {
  if (!entry?.online?.lutText) return null;
  const parsed = cachedParsedLut(entry.online.lutText);
  return parsed ? cubeToOnlineLook(parsed) : null;
}

function onlineStyleForEntry(entry: OnlineFilterEntry): ImageStyle | undefined {
  const look = onlineLookForEntry(entry);
  return look ? lookFilterStyle(look.look) as unknown as ImageStyle : undefined;
}

function onlineTintForEntry(entry: OnlineFilterEntry): Layer {
  const tint = onlineLookForEntry(entry)?.tint;
  return tint ? { color: tint.color, opacity: tint.opacity } : null;
}

function onlineOverlaysForEntry(entry: OnlineFilterEntry): { color: string; opacity: number }[] {
  const tint = onlineLookForEntry(entry)?.tint;
  return tint ? [tint] : [];
}

/** Put the online look after the built-in CSS filter / RN filter array. */
function mergeFilterStyles(base: unknown, extra?: unknown): ImageStyle {
  if (!extra) return base as ImageStyle;
  const a = base as { filter?: unknown };
  const b = extra as { filter?: unknown };
  if (typeof a?.filter === 'string' && typeof b?.filter === 'string') return { filter: `${a.filter} ${b.filter}` } as unknown as ImageStyle;
  if (Array.isArray(a?.filter) && Array.isArray(b?.filter)) return { filter: [...a.filter, ...b.filter] } as unknown as ImageStyle;
  return (extra ?? base) as ImageStyle;
}
const FILTER_PICKER_LABELS = new Map(FILTER_PRESETS.map((preset) => [preset.name, preset.label]));

const FilterPickerCard = memo(function FilterPickerCard({ name, cellKey, selected, width, busy, rtl, label, onSelect, styles }: {
  name: FilterName; cellKey: string; selected: boolean; width: number; busy: boolean; rtl: boolean;
  label: string; onSelect: (name: FilterName, cellKey: string) => void; styles: EditorStyles;
}) {
  const presetLabel = FILTER_PICKER_LABELS.get(name);
  if (!presetLabel) return null;
  const thumbSize = Math.min(72, width);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${presetLabel}`}
      accessibilityState={{ selected }} hitSlop={FILTER_PICKER_HIT_SLOP}
      onPress={() => onSelect(name, cellKey)} disabled={busy} style={[styles.tiktokFilterCell, { width: Math.max(48, width) }, rtl && styles.filterRtl]}>
      <View style={styles.tiktokFilterThumbWrap}>
        <FilterThumbnail
          presetName={name}
          size={thumbSize}
          borderRadius={10}
          selected={selected}
          selectedBorderColor="#FFFFFF"
        />
        {selected ? (
          <View pointerEvents="none" style={styles.tiktokFilterSelectedGlyph}>
            <Ionicons name="options" size={Math.max(18, Math.round(thumbSize * 0.42))} color="#FFFFFF" />
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={[styles.tiktokFilterName, selected && styles.tiktokFilterNameSelected]}>{presetLabel}</Text>
    </Pressable>
  );
});

/** Overlays that are on screen during a time range (a photo slide or the whole timeline). */
function overlaysIn<T extends { start: number; end: number }>(items: T[], span: { start: number; end: number }): T[] {
  return items.filter((item) => item.end > span.start && item.start < span.end);
}

type OrderedOverlay =
  | { kind: 'text'; item: TextOverlay; order: number; tie: number }
  | { kind: 'sticker'; item: StickerOverlay; order: number; tie: number };

/**
 * Texts and stickers in one draw order, lowest first. Higher z draws on top, so
 * a tapped text can sit above a sticker and the export uses the same order as
 * the preview. Older items without z fall back to their list position.
 */
function overlayDrawOrder(texts: TextOverlay[], stickers: StickerOverlay[]): OrderedOverlay[] {
  const rows: OrderedOverlay[] = [
    ...texts.map((item, index) => ({ kind: 'text' as const, item, order: item.z ?? index, tie: index })),
    ...stickers.map((item, index) => ({
      kind: 'sticker' as const,
      item,
      order: item.z ?? texts.length + index,
      tie: texts.length + index,
    })),
  ];
  rows.sort((a, b) => a.order - b.order || a.tie - b.tie);
  return rows;
}

/** A cover image with optional text in the middle. Used for the preview and for capture. */
function CoverArt({ uri, text, color, width, height, crop, aspect, onCropChange, onInteractChange }: {
  uri: string; text: string; color: string; width: number; height: number;
  crop?: CoverCrop; aspect?: number;
  onCropChange?: (crop: CoverCrop) => void;
  onInteractChange?: (active: boolean) => void;
}) {
  const safeAspect = aspect && aspect > 0 ? aspect : COVER_ASPECT;
  const cropScale = crop?.scale;
  const cropX = crop?.x;
  const cropY = crop?.y;
  const incoming = clampCoverCrop({
    scale: cropScale ?? DEFAULT_COVER_CROP.scale,
    x: cropX ?? DEFAULT_COVER_CROP.x,
    y: cropY ?? DEFAULT_COVER_CROP.y,
  }, safeAspect);
  const [liveCrop, setLiveCrop] = useState<CoverCrop>(incoming);
  const liveRef = useRef(liveCrop);
  const startRef = useRef<{ crop: CoverCrop; x: number; y: number; distance: number; midX: number; midY: number; changed: boolean } | null>(null);
  const touchingRef = useRef(false);
  const interactive = Boolean(onCropChange);
  const metrics = useRef({ width, height, aspect: safeAspect, interactive });
  metrics.current = { width, height, aspect: safeAspect, interactive };
  const onCropChangeRef = useRef(onCropChange);
  onCropChangeRef.current = onCropChange;
  const onInteractRef = useRef(onInteractChange);
  onInteractRef.current = onInteractChange;

  // A new picture or a restored cover replaces the live crop.
  useEffect(() => {
    const next = clampCoverCrop({
      scale: cropScale ?? DEFAULT_COVER_CROP.scale,
      x: cropX ?? DEFAULT_COVER_CROP.x,
      y: cropY ?? DEFAULT_COVER_CROP.y,
    }, safeAspect);
    liveRef.current = next;
    setLiveCrop(next);
  }, [uri, cropScale, cropX, cropY, safeAspect]);

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => metrics.current.interactive,
    onStartShouldSetPanResponderCapture: () => metrics.current.interactive,
    onMoveShouldSetPanResponder: () => metrics.current.interactive,
    onMoveShouldSetPanResponderCapture: () => metrics.current.interactive,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      if (!metrics.current.interactive) return;
      const touches = event.nativeEvent.touches;
      const first = touches[0];
      const px = first?.pageX ?? event.nativeEvent.pageX;
      const py = first?.pageY ?? event.nativeEvent.pageY;
      startRef.current = {
        crop: liveRef.current, x: px, y: py,
        distance: touchDistance(touches), midX: touchMidpoint(touches).x, midY: touchMidpoint(touches).y,
        changed: false,
      };
      touchingRef.current = true;
      onInteractRef.current?.(true);
    },
    onPanResponderMove: (event) => {
      const start = startRef.current;
      if (!start || !metrics.current.interactive) return;
      const { width: frameWidth, height: frameHeight, aspect: frameAspect } = metrics.current;
      const touches = event.nativeEvent.touches;
      let next: CoverCrop;
      if (touches.length >= 2) {
        const distance = touchDistance(touches);
        const mid = touchMidpoint(touches);
        if (start.distance <= 0) {
          // The second finger just landed: start the pinch from the current crop.
          start.crop = liveRef.current;
          start.distance = distance;
          start.midX = mid.x;
          start.midY = mid.y;
          return;
        }
        next = pinchCoverCrop(start.crop, distance / start.distance, frameAspect);
        next = dragCoverCrop(next, mid.x - start.midX, mid.y - start.midY, frameWidth, frameHeight, frameAspect);
      } else {
        const first = touches[0];
        const px = first?.pageX ?? event.nativeEvent.pageX;
        const py = first?.pageY ?? event.nativeEvent.pageY;
        if (start.distance > 0) {
          // One finger lifted after a pinch: continue the drag from here.
          start.crop = liveRef.current;
          start.x = px;
          start.y = py;
          start.distance = 0;
          start.midX = 0;
          start.midY = 0;
          return;
        }
        next = dragCoverCrop(start.crop, px - start.x, py - start.y, frameWidth, frameHeight, frameAspect);
      }
      const previous = liveRef.current;
      if (next.scale === previous.scale && next.x === previous.x && next.y === previous.y) return;
      liveRef.current = next;
      setLiveCrop(next);
      start.changed = true;
    },
    onPanResponderRelease: () => {
      const start = startRef.current;
      if (touchingRef.current) onInteractRef.current?.(false);
      touchingRef.current = false;
      if (start?.changed) onCropChangeRef.current?.(liveRef.current);
      startRef.current = null;
    },
    onPanResponderTerminate: () => {
      const start = startRef.current;
      if (touchingRef.current) onInteractRef.current?.(false);
      touchingRef.current = false;
      if (start?.changed) onCropChangeRef.current?.(liveRef.current);
      startRef.current = null;
    },
  })).current;

  return (
    <View style={{ width, height, backgroundColor: '#000', overflow: 'hidden' }} {...(interactive ? panResponder.panHandlers : {})}>
      <Image source={{ uri }} style={[StyleSheet.absoluteFill, { transform: coverCropStyle(liveCrop, width, height) }]} contentFit="cover" />
      {text.trim() ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: width * 0.06 }]}>
          <Text style={{ color, fontSize: width * 0.1, fontWeight: '700', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 6 }}>
            {text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Brush sizes are stored in px at this frame width, so the same stroke fits any capture size. */
const BRUSH_REFERENCE_WIDTH = 360;
const MIN_BRUSH = 2;
const MAX_BRUSH = 24;

/** Points along a stroke, spaced closely enough that the dots read as one line. */
function strokeDots(stroke: DrawStroke, width: number, height: number, scale: number) {
  const diameter = Math.max(2, stroke.size * scale);
  const spacing = Math.max(1, diameter / 3);
  const dots: { x: number; y: number }[] = [{ x: stroke.points[0][0], y: stroke.points[0][1] }];
  for (let index = 1; index < stroke.points.length; index += 1) {
    const [x0, y0] = stroke.points[index - 1];
    const [x1, y1] = stroke.points[index];
    const steps = Math.max(1, Math.ceil(Math.hypot((x1 - x0) * width, (y1 - y0) * height) / spacing));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      dots.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
    }
  }
  return { dots, diameter };
}

/** The finger strokes, drawn as round dots over a frame of the given width and height. */
function DrawingLayer({ strokes, width, height }: { strokes: DrawStroke[]; width: number; height: number }) {
  if (strokes.length === 0) return null;
  const scale = width / BRUSH_REFERENCE_WIDTH;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {strokes.map((stroke, strokeIndex) => {
        const { dots, diameter } = strokeDots(stroke, width, height, scale);
        return dots.map((dot, dotIndex) => (
          <View
            key={`${strokeIndex}-${dotIndex}`}
            style={{
              position: 'absolute',
              left: `${dot.x * 100}%`,
              top: `${dot.y * 100}%`,
              width: diameter,
              height: diameter,
              marginLeft: -diameter / 2,
              marginTop: -diameter / 2,
              borderRadius: diameter / 2,
              backgroundColor: stroke.color,
            }}
          />
        ));
      })}
    </View>
  );
}

/** A touch position as 0 to 1 of the drawing surface. */
function normalisedPoint(event: GestureResponderEvent, width: number, height: number): [number, number] {
  const { locationX, locationY } = event.nativeEvent;
  return [Math.min(1, Math.max(0, locationX / width)), Math.min(1, Math.max(0, locationY / height))];
}

/** Style fields for a new caption line, before its text and timing are added. */
function blankCaption(style: CaptionStyleSettings): Omit<CaptionItem, 'id' | 'text' | 'start' | 'end' | 'words'> {
  return {
    color: style.color,
    background: style.background,
    size: style.size,
    position: style.position,
    font: style.font,
    highlight: style.highlight,
    highlightColor: style.highlightColor,
  };
}

/** Caption sizes are a share of the frame's width, so they scale with the preview and the export. */
function captionFontSize(size: CaptionItem['size'], width: number) {
  return width * (size === 'S' ? 0.04 : size === 'L' ? 0.075 : 0.055);
}

/** The visible caption box: text, outline/shadow, optional word highlight and selection border. */
function CaptionBox({ caption, width, playhead, selected }: { caption: CaptionItem; width: number; playhead?: number; selected?: boolean }) {
  const fontSize = Math.round(captionFontSize(caption.size, width) * (caption.scale ?? 1));
  const words = captionWords(caption);
  const active = playhead === undefined || !caption.highlight
    ? -1
    : activeCaptionWord(caption, playhead);
  const highlightColor = caption.highlightColor ?? '#25F4EE';
  const hasShadow = !caption.background || caption.background === 'transparent';
  return (
    <View
      style={{
        maxWidth: width * 0.88,
        backgroundColor: caption.background,
        borderRadius: width * 0.02,
        paddingHorizontal: width * 0.025,
        paddingVertical: width * 0.012,
      }}>
      {selected ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
          borderRadius: width * 0.02, borderWidth: 2, borderStyle: 'dashed', borderColor: '#FFFFFF',
        }]} />
      ) : null}
      <Text
        style={{
          color: caption.color,
          fontSize,
          textAlign: 'center',
          ...captionFontStyle(caption.font, width),
          ...(hasShadow ? {
            textShadowColor: '#000000',
            textShadowOffset: { width: 0, height: Math.max(1, width * 0.004) },
            textShadowRadius: Math.max(2, width * 0.012),
          } : {}),
        }}>
        {caption.highlight ? words.map((word, index) => (
          <Text key={index} style={index === active ? { color: highlightColor } : undefined}>
            {word.text}{index < words.length - 1 ? ' ' : ''}
          </Text>
        )) : caption.text}
      </Text>
    </View>
  );
}

/** One caption, placed at its saved position. Not interactive. */
function CaptionNode({ caption, width, height, playhead, selected }: {
  caption: CaptionItem; width: number; height: number; playhead?: number; selected?: boolean;
}) {
  const x = caption.x ?? 0.5;
  const y = caption.y ?? captionDefaultY(caption.position);
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, {
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: (x - 0.5) * width }, { translateY: (y - 0.5) * height }],
      }]}>
      <CaptionBox caption={caption} width={width} playhead={playhead} selected={selected} />
    </View>
  );
}

/** A caption the user can tap, drag and pinch while captions are open. */
function InteractiveCaptionNode({ caption, width, height, playhead, selected, onSelect, onTransform }: {
  caption: CaptionItem; width: number; height: number; playhead?: number; selected?: boolean;
  onSelect: (id: string) => void; onTransform: (id: string, patch: Partial<CaptionItem>) => void;
}) {
  const latest = useRef({ x: caption.x ?? 0.5, y: caption.y ?? captionDefaultY(caption.position), scale: caption.scale ?? 1 });
  latest.current = { x: caption.x ?? 0.5, y: caption.y ?? captionDefaultY(caption.position), scale: caption.scale ?? 1 };
  const origin = useRef({ x: 0.5, y: 0.8, scale: 1 });
  const pan = useMemo(() => Gesture.Pan().runOnJS(true)
    .onBegin(() => { origin.current = { ...origin.current, ...latest.current }; onSelect(caption.id); })
    .onUpdate((event) => {
      onTransform(caption.id, {
        x: Math.min(0.95, Math.max(0.05, origin.current.x + event.translationX / Math.max(1, width))),
        y: Math.min(0.95, Math.max(0.05, origin.current.y + event.translationY / Math.max(1, height))),
      });
    }), [caption.id, height, onSelect, onTransform, width]);
  const pinch = useMemo(() => Gesture.Pinch().runOnJS(true)
    .onBegin(() => { origin.current = { ...origin.current, ...latest.current }; onSelect(caption.id); })
    .onUpdate((event) => {
      onTransform(caption.id, { scale: Math.min(3, Math.max(0.4, origin.current.scale * event.scale)) });
    }), [caption.id, onSelect, onTransform]);
  const gesture = useMemo(() => Gesture.Simultaneous(pan, pinch), [pan, pinch]);
  const x = latest.current.x;
  const y = latest.current.y;
  return (
    <View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, {
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: (x - 0.5) * width }, { translateY: (y - 0.5) * height }],
      }]}>
      <GestureDetector gesture={gesture}>
        <View collapsable={false}><CaptionBox caption={caption} width={width} playhead={playhead} selected={selected} /></View>
      </GestureDetector>
    </View>
  );
}

/** The captions drawn over a frame of the given width. */
function CaptionLayer({ captions, width, height = width * 16 / 9, playhead, selectedId, onSelectCaption, onTransformCaption }: {
  captions: CaptionItem[]; width: number; height?: number; playhead?: number; selectedId?: string | null;
  onSelectCaption?: (id: string) => void; onTransformCaption?: (id: string, patch: Partial<CaptionItem>) => void;
}) {
  if (captions.length === 0) return null;
  const interactive = Boolean(onSelectCaption && onTransformCaption);
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {captions.map((caption) => interactive && onSelectCaption && onTransformCaption ? (
        <InteractiveCaptionNode key={caption.id} caption={caption} width={width} height={height} playhead={playhead}
          selected={selectedId === caption.id} onSelect={onSelectCaption} onTransform={onTransformCaption} />
      ) : (
        <CaptionNode key={caption.id} caption={caption} width={width} height={height} playhead={playhead}
          selected={selectedId === caption.id} />
      ))}
    </View>
  );
}

/**
 * One picture as it is posted: the photo, the filter, and the text and stickers
 * that are on screen during the slide. Not interactive; used only for capture.
 */
function StaticFrame({
  uri,
  layer,
  lookStyle,
  retouchOverlays = [],
  vignette = 0,
  grain = 0,
  fisheye = false,
  texts,
  stickers,
  strokes,
  captions,
  effect,
  effectStrength = 100,
  watermark = false,
  imageTransform = DEFAULT_PHOTO_TRANSFORM,
  width,
  height,
}: {
  uri: string;
  layer: Layer;
  lookStyle?: object;
  retouchOverlays?: { color: string; opacity: number }[];
  vignette?: number;
  grain?: number;
  fisheye?: boolean;
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  strokes: DrawStroke[];
  captions: CaptionItem[];
  effect?: { id: string; name: string } | null;
  effectStrength?: number;
  watermark?: boolean;
  imageTransform?: PhotoTransform;
  width: number;
  height: number;
}) {
  const imageStyle = [
    StyleSheet.absoluteFill,
    {
      transform: photoTransformStyle(imageTransform, width, height),
    },
    lookStyle,
  ];
  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      {fisheye ? (
        <FisheyeView uri={uri} width={width} height={height} style={imageStyle} />
      ) : (
        <Image source={{ uri }} style={imageStyle} contentFit="cover" />
      )}
      {layer ? <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(layer.color, layer.opacity) }]} /> : null}
      {retouchOverlays.map((overlay, index) => (
        <View key={`retouch-${index}`} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(overlay.color, overlay.opacity) }]} />
      ))}
      <VideoVignette strength={vignette} />
      <VideoGrain amount={grain} />
      <DrawingLayer strokes={strokes} width={width} height={height} />
      {effect ? <EffectOverlay effect={effect} rounded={0} frameWidth={width} strength={effectStrength} /> : null}
      <CaptionLayer captions={captions} width={width} height={height} />
      {overlayDrawOrder(texts, stickers).map(({ kind, item }) => (
        <OverlayPlacement key={item.id} x={item.x} y={item.y} rotation={item.rotation}>
          {kind === 'text' ? <TextOverlayNode item={item} frameWidth={width} frameHeight={height} /> :
            <StickerOverlayNode item={item} frameWidth={width} />}
        </OverlayPlacement>
      ))}
      {watermark ? <EditorWatermark handle={useProfileStore.getState().me} /> : null}
    </View>
  );
}

function EditorWatermark({ handle }: { handle?: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', right: 12, bottom: 16 }}>
      <Text style={{ ...GLASS_LABEL, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
        {handle ? `Esogram · @${handle}` : 'Esogram'}
      </Text>
    </View>
  );
}

function formatVoiceTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** The HTML video element behind expo-av's Video component on web. */
function webVideoElement(player: Video | null): HTMLVideoElement | null {
  if (Platform.OS !== 'web' || !player) return null;
  const native = (player as unknown as {
    _nativeRef?: { current?: { getVideoElement?: () => HTMLVideoElement | null } };
  })._nativeRef?.current;
  return native?.getVideoElement?.() ?? null;
}

/** Build an expo-av status from the element, so web does not wait for slow timeupdate events. */
function webVideoStatus(media: HTMLVideoElement): AVPlaybackStatus | null {
  if (media.readyState < 1 || !Number.isFinite(media.duration)) return null;
  return {
    isLoaded: true,
    uri: media.src,
    progressUpdateIntervalMillis: 40,
    durationMillis: media.duration * 1000,
    positionMillis: media.currentTime * 1000,
    shouldPlay: !media.paused,
    isPlaying: media.currentTime > 0 && !media.paused && !media.ended && media.readyState > 2,
    isBuffering: media.readyState < 3,
    rate: media.playbackRate,
    shouldCorrectPitch: false,
    volume: media.volume,
    audioPan: 0,
    isMuted: media.muted,
    isLooping: media.loop,
    didJustFinish: media.ended,
  };
}

export default function TikTokStyleEditor({ assets, draft, initialSpeed = 1, storyMode = false, postMode = false, initialAudience = 'EVERYONE', initialAudio = null, onClose, onPosted: exitAfterPost, backHandler }: TikTokStyleEditorProps) {
  const colors = useTheme();
  const { t, language } = useLanguage();
  const { top: insetTop, bottom: insetBottom } = useSafeAreaInsets();
  // Android draws edge to edge and Modal windows ignore resize, so the window
  // does not move for the keyboard. Lift the editor by the keyboard height, so
  // the caption or text field being typed in stays above the keys.
  const keyboardPad = useKeyboardPadding();
  const keyboardHeight = useKeyboardHeight();
  const keyboardLift = Platform.OS === 'ios' ? Math.max(0, keyboardHeight - insetBottom) : keyboardPad;
  const styles = useMemo(() => makeStyles(colors, { top: insetTop, bottom: insetBottom }), [colors, insetTop, insetBottom]);
  // All picked media: several videos for a reel, or one or more photos for a photo post.
  const picked = useMemo(() => assets, [assets]);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  // Keep the window size from before the keyboard opens. The text-edit photo
  // canvas is laid out with this locked height, so Gboard never resizes it.
  const lockedWindow = useRef({ width: screenWidth, height: screenHeight });
  const [storySelected, setStorySelected] = useState(storyMode);
  const originalClips = useEditorStore((state) => state.clips);
  const [videoOverlays, setVideoOverlays] = useState<VideoOverlay[]>(draft?.videoOverlays ?? []);
  const [selectedVideoOverlay, setSelectedVideoOverlay] = useState<string | null>(null);
  const videoOverlayPicking = useRef(false);
  const clips = useMemo(() => storySelected ? originalClips.map(storyClip) : originalClips, [originalClips, storySelected]);
  const createType = useEditorStore((state) => state.createType);
  const currentClip = useEditorStore((state) => state.currentClip);
  const originalTrimStart = useEditorStore((state) => state.trimStart);
  const originalTrimEnd = useEditorStore((state) => state.trimEnd);
  const originalSpeed = useEditorStore((state) => state.speed);
  const trimStart = storySelected ? 0 : originalTrimStart;
  const trimEnd = storySelected ? clips[currentClip]?.end ?? 0 : originalTrimEnd;
  const speed = storySelected ? 1 : originalSpeed;
  const playhead = useEditorStore((state) => state.playhead);
  const texts = useEditorStore((state) => state.texts);
  const stickers = useEditorStore((state) => state.stickers);
  const setSpeed = useEditorStore((state) => state.setSpeed);
  const setCurrentClip = useEditorStore((state) => state.setCurrentClip);
  const setPlayhead = useEditorStore((state) => state.setPlayhead);
  const trimActiveClip = useEditorStore((state) => state.trimActiveClip);
  const splitAtPlayhead = useEditorStore((state) => state.splitAtPlayhead);
  const discardClip = useEditorStore((state) => state.discardClip);
  const addText = useEditorStore((state) => state.addText);
  const updateText = useEditorStore((state) => state.updateText);
  const removeText = useEditorStore((state) => state.removeText);
  const addSticker = useEditorStore((state) => state.addSticker);
  const updateSticker = useEditorStore((state) => state.updateSticker);
  const duplicateClip = useEditorStore((state) => state.duplicateClip);
  const setStickerSpan = useEditorStore((state) => state.setStickerSpan);
  const removeSticker = useEditorStore((state) => state.removeSticker);
  const bringOverlayToFront = useEditorStore((state) => state.bringOverlayToFront);
  const restoreOverlay = useEditorStore((state) => state.restoreOverlay);
  const setOverlayTransform = useEditorStore((state) => state.setOverlayTransform);
  const autoCutPlan = useEditorStore((state) => state.autoCutPlan);
  const setAutoCutPlan = useEditorStore((state) => state.setAutoCutPlan);
  const [slideFilters, setSlideFilters] = useState<Record<string, { name: FilterName; intensity: number; online?: { id: string; name: string; lutText: string; licence: string; attribution: string } }>>({});
  const [slideRetouch, setSlideRetouch] = useState<Record<string, PhotoRetouch>>({});
  const [retouchOpen, setRetouchOpen] = useState(false);
  const [slideAdjustments, setSlideAdjustments] = useState<Record<string, VideoAdjustments>>({});
  const [photoAdjustOpen, setPhotoAdjustOpen] = useState(false);
  const [photoAdjustPreview, setPhotoAdjustPreview] = useState<VideoAdjustments | null>(null);

  const videoRef = useRef<Video>(null);
  const curveRateController = useRef<ReturnType<typeof createCurveRateController> | null>(null);
  const captureView = useRef<View>(null);
  const photoCaptureView = useRef<View>(null);
  const [capture, setCapture] = useState<{ node: ReactNode; width: number; height: number } | null>(null);
  const [videoSize, setVideoSize] = useState<VideoSize>(DEFAULT_VIDEO_SIZE);
  const chosenVideoSize = useRef(false);
  const [hasVideoSizePreference, setHasVideoSizePreference] = useState(false);
  const firstAsset = picked[0];
  const freshPortrait = firstAsset?.type === 'video' && firstAsset.width && firstAsset.height
    ? isDefaultPortraitAspect(firstAsset.width / firstAsset.height) : false;
  useEffect(() => {
    // A new portrait clip starts in its original frame; a saved draft uses its own crop.
    if (freshPortrait || draft?.videoSize) return;
    let mounted = true;
    void AsyncStorage.getItem(VIDEO_SIZE_PREFERENCE).then((stored) => {
      const saved = VIDEO_SIZE_OPTIONS.find(({ id }) => id === stored);
      if (mounted && !chosenVideoSize.current && saved) {
        setVideoSize(saved.id);
        setHasVideoSizePreference(true);
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, [draft?.videoSize, freshPortrait]);
  const chooseVideoSize = (size: VideoSize) => {
    chosenVideoSize.current = true;
    setHasVideoSizePreference(true);
    setVideoSize(size);
    void AsyncStorage.setItem(VIDEO_SIZE_PREFERENCE, size).catch(() => {});
  };
  const [storyFooterHeight, setStoryFooterHeight] = useState(0);
  const [videoTransform, setVideoTransform] = useState<PhotoTransform>(DEFAULT_PHOTO_TRANSFORM);
  const [videoSizeOpen, setVideoSizeOpen] = useState(false);
  const [videoCropOpen, setVideoCropOpen] = useState(false);
  const [videoTool, setVideoTool] = useState<VideoTool | null>(null);
  const [freezeDuration, setFreezeDuration] = useState(3);
  const [freezeBusy, setFreezeBusy] = useState(false);
  const [greenScreenOpen, setGreenScreenOpen] = useState(false);
  const resumeTimeline = Boolean(draft?.draftId && !storyMode && draft.clips.every(c => c.type === 'video'));
  const [multiTrackOpen, setMultiTrackOpen] = useState(resumeTimeline);
  const { owner, username } = useDraftOwner();
  const [exitSheet, setExitSheet] = useState(false);
  const savingDraft = useRef(false);
  const onPosted = useCallback(async (postId?: string) => {
    if (draft?.draftId) {
      try { await removeDraft(owner, username, draft.draftId); }
      catch { useNotificationStore.getState().flash('Published, but the draft could not be removed.'); }
    }
    exitAfterPost(postId);
  }, [owner, username, draft?.draftId, exitAfterPost]);
  const [timelineMusic, setTimelineMusic] = useState(false);
  const [magicLook, setMagicLook] = useState(draft?.magicLook ?? NO_MAGIC);
  const [magicOpen, setMagicOpen] = useState(false);
  const [sfxOpen, setSfxOpen] = useState(false);
  const [selectedSfx, setSelectedSfx] = useState<string | null>(null);
  const [timelineAdjustOpen, setTimelineAdjustOpen] = useState(false);
  const [adjustments, setAdjustments] = useState(() => normalizeVideoAdjustments(draft?.adjustments));
  const [adjustmentPreview, setAdjustmentPreview] = useState<VideoAdjustments | null>(null);
  const [soundCues, setSoundCues] = useState<TimelineSoundCue[]>(() => normalizeSoundCues(draft?.soundCues));
  const [historyReady, setHistoryReady] = useState(false);
  const [timelineHistoryStarted, setTimelineHistoryStarted] = useState(resumeTimeline);
  const [historyGesture, setHistoryGesture] = useState(false);
  const returnToMultiTrack = useRef(false);
  const replaceClipIndex = useRef<number | null>(null);
  const returnFromMultiTool = useRef(false);
  const timelineSeekVersion = useRef(0);
  const timelineSeekInFlight = useRef(false);
  const pendingTimelineSeek = useRef<{ version: number; positionMs: number; player: Video } | null>(null);
  const [autoCutOpen, setAutoCutOpen] = useState(false);
  const [autoCutPreset, setAutoCutPreset] = useState<AutoCutPresetId>('original');
  const [autoCutPreviewPlan, setAutoCutPreviewPlan] = useState<AutoCutPlan | null>(null);
  const [autoCutAnalyzing, setAutoCutAnalyzing] = useState(false);
  const [beatCandidate, setBeatCandidate] = useState<{ source: EditorClip[]; clips: EditorClip[]; speed: number; plan: AutoCutPlan | null; musicKey: string; startMs: number; windowDurationMs: number } | null>(null);
  const [beatPreviewActive, setBeatPreviewActive] = useState(false);
  const [beatPreviewKey, setBeatPreviewKey] = useState(0);
  // Post slides normally loop independently. After beat sync, play one pass
  // through the selected videos so their cuts can be reviewed together.
  const beatPostPreview = useRef(false);
  const autoCutRequest = useRef<AbortController | null>(null);
  const captureAutoCutHistory = useRef<(() => void) | null>(null);
  const [rotationDeg, setRotationDeg] = useState<EditorRotation>(draft?.rotationDeg ?? 0);
  const [coverTimeMs, setCoverTimeMs] = useState(draft?.coverTimeMs ?? 0);
  const [duckingEnabled, setDuckingEnabled] = useState(draft?.duckingEnabled ?? true);
  const [musicFadeIn, setMusicFadeIn] = useState(() => normalizeMusicFade(draft?.musicFadeIn));
  const [musicFadeOut, setMusicFadeOut] = useState(() => normalizeMusicFade(draft?.musicFadeOut));
  const [drawerTab, setDrawerTab] = useState<AttachTab>('stickers');
  const [mentionQuery, setMentionQuery] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionA, setPollOptionA] = useState('');
  const [pollOptionB, setPollOptionB] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [hashtag, setHashtag] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState<Location[]>([]);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationFailed, setLocationFailed] = useState(false);
  const [trimOffset, setTrimOffset] = useState(initialAudio?.trimStart ?? 0);
  const [captionStatus, setCaptionStatus] = useState<CaptionStatus>('idle');
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [captionProgress, setCaptionProgress] = useState(0);
  const [captionNotice, setCaptionNotice] = useState<string | null>(null);
  const [captionLanguage, setCaptionLanguage] = useState('auto');
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleSettings>({ ...DEFAULT_CAPTION_STYLE });
  const [selectedCaptionId, setSelectedCaptionId] = useState<string | null>(null);
  const captionRequest = useRef<AbortController | null>(null);
  const captionProgressTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const rotateToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileUsers = useProfileStore((state) => state.users);
  const [photoNode, setPhotoNode] = useState<{ node: ReactNode; width: number; height: number } | null>(null);
  const [photoRatios, setPhotoRatios] = useState<Record<string, PhotoSize>>({});
  const [photoTransforms, setPhotoTransforms] = useState<Record<string, PhotoTransform>>({});
  const [photoPinching, setPhotoPinching] = useState(false);
  const [playing, setPlaying] = useState(!resumeTimeline);
  const playingRef = useRef(playing);
  useEffect(() => { playingRef.current = playing; }, [playing]);
  const webLoopPositionRef = useRef<number | null>(null);
  const [appActive, setAppActive] = useState(() => !shouldReleaseEditorMedia(AppState.currentState));
  const appActiveRef = useRef(appActive);
  const focused = useIsFocused();
  const mountedRef = useRef(true);
  const inFlightResumeRef = useRef<ReturnType<typeof InteractionManager.runAfterInteractions> | null>(null);
  const previewEpoch = useRef(0);
  const checkpointClosed = useRef(false);
  const checkpointOwner = useRef(auth?.currentUser?.uid);
  const previewRequests = useRef(new AbortController());
  const catalogRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    mountedRef.current = true;
    if (previewRequests.current.signal.aborted) previewRequests.current = new AbortController();
    return () => {
      mountedRef.current = false;
      previewEpoch.current++;
      previewRequests.current.abort();
    };
  }, []);
  const clearCheckpoint = useCallback(() => {
    checkpointClosed.current = true;
    if (checkpointOwner.current) void writeEditorCheckpoint(checkpointOwner.current, null);
  }, []);

  const wasPlayingBeforeBackground = useRef(false);
  const resumeWasPlayingRef = useRef(false);
  const resumePositionRef = useRef<number | null>(null);
  const cancelBeatPostPreview = useCallback(() => {
    if (!beatPostPreview.current) return;
    beatPostPreview.current = false;
    resumePositionRef.current = null;
    resumeWasPlayingRef.current = false;
  }, []);
  const latestDraftRef = useRef<SharedEditorDraft | null>(null);
  const [dragging, setDragging] = useState(false);
  const [trashHover, setTrashHover] = useState(false);
  const [overlayGesture, setOverlayGesture] = useState(false);
  const overlayGestureActive = useSharedValue(false);
  const [deletedOverlay, setDeletedOverlay] = useState<DeletedOverlay | null>(null);
  const deleteToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Media is projected from the timeline so its order and edits have one owner.
  const [details, setDetails] = useState(() => ({
    ...restorePostDetails(draft?.postDetails),
    description: draft?.caption ?? '',
    place: draft?.postLocation ?? null,
    privacySettings: normalizePostPrivacy({ ...draft?.privacy, audience: draft?.audience ?? initialAudience }),
  }));
  const { description: caption, place: postLocation, privacySettings: privacy } = details;
  const postDetails = useMemo<PostDetails>(() => ({ title: details.title, linkUrl: details.linkUrl, linkedPostId: details.linkedPostId, linkedPostLabel: details.linkedPostLabel, taggedUsers: details.taggedUsers, scheduledAt: details.scheduledAt, moreOptions: details.moreOptions, shareTo: details.shareTo }),
    [details.title, details.linkUrl, details.linkedPostId, details.linkedPostLabel, details.taggedUsers, details.scheduledAt, details.moreOptions, details.shareTo]);
  const setCaption = (description: string) => setDetails((previous) => ({ ...previous, description }));
  const setPostLocation = (place: Location | null) => setDetails((previous) => ({ ...previous, place }));
  const [publishKey] = useState(() => draft?.publishKey ?? randomUUID());
  const [postPreview, setPostPreview] = useState(false);
  const composerBack = useRef<(() => boolean) | null>(null);
  const audience = privacy.audience;
  const applyPrivacy = useCallback((patch: Partial<PostPrivacySettings>) => {
    setDetails((previous) => ({ ...previous, privacySettings: normalizePostPrivacy({ ...previous.privacySettings, ...patch }) }));
    void rememberPrivacy(patch);
    if (patch.audience) {
      useCreateStore.getState().setAudience(PHOTO_AUDIENCE[patch.audience]);
      setError((current) => current === STORY_AUDIENCE_ERROR ? null : current);
    }
  }, []);
  const setAudience = useCallback((value: PostAudience) => {
    applyPrivacy({ audience: value });
    setError((current) => current === STORY_AUDIENCE_ERROR ? null : current);
  }, [applyPrivacy]);
  useEffect(() => {
    if (draft) return;
    let active = true;
    void loadRememberedPrivacy().then((saved) => {
      if (!active || !saved) return;
      setDetails((previous) => ({ ...previous, privacySettings: normalizePostPrivacy({
        ...previous.privacySettings,
        audience: saved.audience,
        allowComments: true,
        allowReuse: saved.allowReuse,
      }) }));
    });
    return () => { active = false; };
  }, [draft]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [replaceStickerId, setReplaceStickerId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [favoriteStickers, setFavoriteStickers] = useState<string[]>([]);
  const [step, setStep] = useState<'edit' | 'post'>('edit');
  const [confirmation, setConfirmation] = useState<{ slideId: string } | null>(null);
  const [soundOpen, setSoundOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [liveStroke, setLiveStroke] = useState<DrawStroke | null>(null);
  const [brushColor, setBrushColor] = useState(TEXT_COLORS[0]);
  const [brushSize, setBrushSize] = useState(8);
  const activeStroke = useRef<DrawStroke | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab | 'Trending' | 'Online'>('Trending');
  const [effectId, setEffectId] = useState('normal');
  const [effectStrength, setEffectStrength] = useState(100);
  const [fourPreviewError, setFourPreviewError] = useState(false);
  const onFourPreviewError = useCallback(() => setFourPreviewError(true), []);
  const onVideoOverlayError = useCallback(() => setError('Could not preview the video overlay.'), []);
  const [motionEdit, setMotionEdit] = useState<{ clipId: string; uri: string; sourceDuration: number; value: number } | null>(null);
  const [motionPreviewError, setMotionPreviewError] = useState(false);
  const [motionPreviewReady, setMotionPreviewReady] = useState(false);
  const motionPreviewValue = useRef(0);
  const onMotionPreviewError = useCallback(() => setMotionPreviewError(true), []);
  const onMotionPreviewReady = useCallback((ready: boolean) => setMotionPreviewReady(ready), []);
  const [moreOpen, setMoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [photoRailExpanded, setPhotoRailExpanded] = useState(false);
  const [addYoursPrompt, setAddYoursPrompt] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareQuery, setShareQuery] = useState('');
  const [shareSearch, setShareSearch] = useState(false);
  const [shareThreads, setShareThreads] = useState<ThreadRow[] | null>(null);
  const [sentThreads, setSentThreads] = useState<ReadonlySet<string>>(() => new Set());
  const [cleanShareFiles, setCleanShareFiles] = useState<string[]>([]);
  const shareOwner = auth?.currentUser?.uid;
  useEffect(() => {
    if (!shareOpen) return;
    const controller = new AbortController();
    const key = shareOwner ? `esogram.share-recipients.v1:${shareOwner}` : null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    setShareThreads(null);
    void (async () => {
      if (key) {
        try {
          const value = JSON.parse(await AsyncStorage.getItem(key) ?? 'null');
          if (!controller.signal.aborted && auth?.currentUser?.uid === shareOwner && Array.isArray(value)) setShareThreads(value);
        } catch { /* A missing cache is an empty list. */ }
      }
      const refresh = async (retryOnce: boolean) => {
        if (controller.signal.aborted) return;
        const rows = await fetchThreads(40, controller.signal);
        if (controller.signal.aborted || auth?.currentUser?.uid !== shareOwner) return;
        if (rows) {
          const recent = rows.filter((row) => row.peer?.username).slice(0, 40);
          setShareThreads(recent);
          if (key && auth?.currentUser?.uid === shareOwner) void AsyncStorage.setItem(key, JSON.stringify(recent)).catch(() => {});
        } else if (retryOnce) retry = setTimeout(() => void refresh(false), 2200);
      };
      if (shareOwner) await refresh(true);
    })();
    return () => { controller.abort(); clearTimeout(retry); };
  }, [shareOpen, shareOwner]);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const photoBeatRequest = useRef<AbortController | null>(null);
  const photoBeatPreview = useRef<{ ids: string[]; uris: string[]; boundaries: number[]; startMs: number; durationMs: number; token: number } | null>(null);
  type PhotoBeatTiming = NonNullable<typeof photoBeatPreview.current> & { audioId: string };
  const [photoBeatCandidate, setPhotoBeatCandidate] = useState<PhotoBeatTiming | null>(null);
  const [appliedPhotoBeat, setAppliedPhotoBeat] = useState<PhotoBeatTiming | null>(null);
  const [photoBeatActive, setPhotoBeatActive] = useState(false);
  const [photoBeatLoading, setPhotoBeatLoading] = useState(false);
  const [photoBeatError, setPhotoBeatError] = useState<string | null>(null);
  const cancelPhotoBeat = useCallback(() => {
    photoBeatRequest.current?.abort();
    photoBeatRequest.current = null;
    photoBeatPreview.current = null;
    if (mountedRef.current) { setPhotoBeatActive(false); setPhotoBeatLoading(false); }
  }, []);
  const closeTemplates = useCallback(() => { cancelPhotoBeat(); setTemplatesOpen(false); }, [cancelPhotoBeat]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [photoCropOpen, setPhotoCropOpen] = useState(false);
  const [trayExpanded, setTrayExpanded] = useState(draft?.trayExpanded ?? true);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const avatar = useProfileStore((state) => state.users[state.me]?.avatar);
  const templateBaseline = useRef<{
    clips: EditorClip[]; texts: TextOverlay[]; stickers: StickerOverlay[]; speed: number; transition: TransitionId;
    filters: typeof slideFilters; ratios: typeof photoRatios; transforms: typeof photoTransforms;
    videoSize: VideoSize; videoTransform: PhotoTransform; music: MusicChoice | null; effectId: string; effectStrength: number; autoCutPlan: AutoCutPlan | null;
  } | null>(null);
  const appliedInitialTemplate = useRef(false);
  const [audioTemplates, setAudioTemplates] = useState<{ audioId: string; list: EditorTemplateChoice[] } | null>(null);
  const [templateError, setTemplateError] = useState(false);
  const [template, setTemplate] = useState<string | null>(null);
  const [transitionId, setTransitionId] = useState<TransitionId>('none');
  const [coverOpen, setCoverOpen] = useState(false);
  const [cover, setCover] = useState<CoverChoice>(null);
  const [coverCropping, setCoverCropping] = useState(false);
  const [coverFrames, setCoverFrames] = useState<{ uri: string; time: number }[]>([]);
  const [coverText, setCoverText] = useState('');
  const [coverColor, setCoverColor] = useState(TEXT_COLORS[0]);
  const [soundTab, setSoundTab] = useState<SoundTab>('forYou');
  const [soundView, setSoundView] = useState<'list' | 'volume' | 'trim' | 'fade'>('list');
  const [searchOpen, setSearchOpen] = useState(false);
  const [soundQuery, setSoundQuery] = useState('');
  const [soundRows, setSoundRows] = useState<AudioTrack[]>([]);
  const [soundLoading, setSoundLoading] = useState(false);
  const [music, setMusic] = useState<MusicChoice | null>(() =>
    initialAudio
      ? {
          id: initialAudio.id,
          title: initialAudio.isOriginal ? 'Original audio' : initialAudio.title,
          artist: initialAudio.artist,
          startTime: initialAudio.trimStart ?? 0,
          duration: initialAudio.trimDuration,
          trackDuration: initialAudio.trackDuration,
          trimStart: initialAudio.trimStart,
          trimDuration: initialAudio.trimDuration,
          previewUrl: initialAudio.streamUrl,
          isOriginal: initialAudio.isOriginal,
        }
      : null
  );
  const beatMusicRef = useRef(music);
  beatMusicRef.current = music;
  const [trimWaveform, setTrimWaveform] = useState<number[]>([]);
  const [trimWaveformLoading, setTrimWaveformLoading] = useState(false);
  useEffect(() => {
    let active = true;
    setTrimWaveform([]);
    if (!soundOpen || soundView !== 'trim' || !music?.id || music.isOriginal) {
      setTrimWaveformLoading(false);
      return () => { active = false; };
    }
    setTrimWaveformLoading(true);
    void fetchAudiusWaveformPeaks(music.id).then((peaks) => {
      if (active) setTrimWaveform(peaks);
    }).catch(() => {
      if (active) setTrimWaveform([]);
    }).finally(() => {
      if (active) setTrimWaveformLoading(false);
    });
    return () => { active = false; };
  }, [music?.id, music?.isOriginal, soundOpen, soundView]);
  const [chosenMusicLevel, setMusicVolume] = useState<number | null>(null);
  const [originalLevel, setVideoVolume] = useState(0.5);
  const lastOriginalVolume = useRef(0.5);
  const templateAudioId = music?.id;
  useEffect(() => {
    if (!templatesOpen || !templateAudioId) return;
    let active = true;
    setTemplateError(false);
    void fetchEditorTemplates(templateAudioId).then((list) => {
      if (active) setAudioTemplates({ audioId: templateAudioId, list });
    }).catch(() => { if (active) setTemplateError(true); });
    return () => { active = false; };
  }, [templatesOpen, templateAudioId]);
  // The top-bar sound icon mutes the music preview; tapping the song name opens the sound list.
  const [musicMuted, setMusicMuted] = useState(false);
  // The trim slider edits this draft; a throttled preview seeks the chosen song.
  // Bumped when the video preview loops, so the chosen music restarts at its start.
  const [playbackCycle, setPlaybackCycle] = useState(0);
  /** The chosen song preview, in the editor and on the Volume page. */
  const musicSound = useRef<Audio.Sound | null>(null);
  const musicSoundToken = useRef(0);
  const [pickerPlaying, setPickerPlaying] = useState(false);
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle');
  const [musicLoadAttempt, setMusicLoadAttempt] = useState(0);
  const committedMusicRef = useRef<MusicChoice | null>(null);
  const soundOpenRef = useRef(false);
  soundOpenRef.current = soundOpen;
  const autoMusicState = useRef<DraftAutoMusic>({
    evaluated: draft?.autoMusic?.evaluated ?? Boolean(draft),
    userHasSelectedAudio: Boolean(initialAudio || draft?.autoMusic?.userHasSelectedAudio || (draft?.music && !draft.autoMusic)),
    userDismissedAutoAudio: draft?.autoMusic?.userDismissedAutoAudio ?? false,
    autoTrackId: draft?.autoMusic?.autoTrackId,
  });
  const autoMusicSuppressed = useRef(false);
  const autoMusicRequest = useRef<ReturnType<typeof loadAutoMusic> | null>(null);
  const [musicAlternatives, setMusicAlternatives] = useState<AudioTrack[]>([]);
  const musicWindowRef = useRef({ startMs: 0, durationMs: 15000 });
  const savedIds = useMusicStore((state) => state.savedIds);
  const savedTracks = useMusicStore((state) => state.savedTracks);
  const recentIds = useMusicStore((state) => state.recentIds);
  const recentTracksMap = useMusicStore((state) => state.recentTracks);
  const libraryTracks = useMusicStore((state) => state.tracks);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const voiceStartPending = useRef(false);
  const voiceRequest = useRef(0);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [captions, setCaptions] = useState<CaptionItem[]>([]);
  const [editingCaption, setEditingCaption] = useState<string | null>(null);
  const [voiceUri, setVoiceUri] = useState<string | null>(null);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceDurationSec, setVoiceDurationSec] = useState(0);
  const [voiceStart, setVoiceStart] = useState(0);
  const [voiceSourceStart, setVoiceSourceStart] = useState(0);
  const beatTimedEdits = useRef({ captions, soundCues, videoOverlays, voiceUri, voiceStart, voiceDurationSec });
  beatTimedEdits.current = { captions, soundCues, videoOverlays, voiceUri, voiceStart, voiceDurationSec };
  const voiceRecordPosition = useRef(0);
  const voiceFromTimeline = useRef(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceImporting, setVoiceImporting] = useState(false);
  const voiceImportPending = useRef(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceVolume, setVoiceVolume] = useState(DEFAULT_VOICE_VOLUME);
  const [keepOriginalSound, setKeepOriginalSound] = useState(true);
  const voicePress = useRef<{ startedAt: number; releasedAt: number; wasRecording: boolean; pending: Promise<void> }>({
    startedAt: 0,
    releasedAt: 0,
    wasRecording: false,
    pending: Promise.resolve(),
  });
  // What the voiceover was when its screen opened, so Cancel can put it back.
  const voiceSnapshot = useRef<{ uri: string | null; seconds: number; volume: number; start: number; sourceStart: number; keepOriginalSound: boolean }>({ uri: null, seconds: 0, volume: 1, start: 0, sourceStart: 0, keepOriginalSound: true });
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const voiceRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const voiceStartedAt = useRef(0);
  const voiceRecordingRef = useRef(false);
  const voicePlayer = useRef<Audio.Sound | null>(null);
  const voicePlaybackRequest = useRef(0);
  const voicePlaybackPending = useRef(false);
  const [editorFontsReady, editorFontError] = useFonts(EDITOR_TEXT_FONT_ASSETS);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const textEditing = editingTextId !== null;
  lockedWindow.current = stableTextEditorWindow(lockedWindow.current, { width: screenWidth, height: screenHeight }, textEditing, keyboardHeight > 0);
  const [textSheetVisible, setTextSheetVisible] = useState(true);
  const [textPanel, setTextPanel] = useState<TextEditorPanel>('font');
  const lastTextColor = useRef('#FFFFFF');
  // State of the text before an edit started, so Cancel (back) can put it back exactly.
  const textEditStart = useRef<{ id: string; isNew: boolean; snapshot: TextOverlay | null } | null>(null);
  // The overlay sits inside the root, and the root ends at the keyboard top when typing.
  // The picture/video fits the exact space between the top toolbar and the two
  // style rows, so the whole media stays visible above the keys.
  useEffect(() => {
    if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true);
  }, []);
  const animateCanvasLayout = useCallback(() => {
    if (Platform.OS === 'web') return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  }, []);
  const [longPressOverlay, setLongPressOverlay] = useState<{ kind: 'text' | 'sticker'; id: string } | null>(null);
  const [stickerDurationId, setStickerDurationId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Clear the undo toast timer when the editor closes.
  useEffect(
    () => () => {
      if (deleteToastTimer.current) clearTimeout(deleteToastTimer.current);
    },
    []
  );

  // Start a fresh timeline from the picked media; the store is shared app-wide.
  useEffect(() => {
    if (picked.length) {
      useEditorStore.getState().initEditor(picked, postMode || draft?.postMode || picked.some((item) => item.type === 'photo') ? 'post' : 'reel', { speed: initialSpeed });
      if (!draft) {
        const initialClips = useEditorStore.getState().clips;
        setEffectId(findReelEffect(picked[0]?.initialEffectId)?.id ?? 'normal');
        setEffectStrength(normalizeEffectStrength(picked[0]?.initialEffectStrength));
        if (picked[0]?.initialText) {
          useEditorStore.getState().addText({
            text: picked[0].initialText, font: 'Classic', color: '#FFFFFF',
            background: false, backgroundStyle: 'none', align: 'center',
          }, 'slide');
        }
        setPhotoRatios(Object.fromEntries(initialClips.flatMap((item, index) =>
          picked[index].initialPhotoRatio ? [[item.id, picked[index].initialPhotoRatio]] : [])));
        setSlideFilters(Object.fromEntries(initialClips.flatMap((item, index) => {
          const asset = picked[index];
          const online = asset?.initialOnlineFilter;
          if (online) return [[item.id, { name: 'Normal' as FilterName, intensity: 90, online }]];
          return asset?.initialFilter ? [[item.id, { name: asset.initialFilter, intensity: 90 }]] : [];
        })));
        setSlideRetouch(Object.fromEntries(initialClips.flatMap((item, index) =>
          item.type === 'photo' && picked[index].initialRetouch ? [[item.id, { ...GLAM_GLOW_RETOUCH }]] : [])));
        if (initialClips.some((item, index) => item.type === 'video' && picked[index]?.initialRetouch)) {
          useEditorStore.setState({
            clips: initialClips.map((item, index) => item.type === 'video' && picked[index]?.initialRetouch
              ? { ...item, adjustments: { ...GLAM_GLOW_ADJUSTMENTS } } : item),
          });
        }
      }
    }
    setVideoOverlays(draft?.videoOverlays ?? []);
    setSelectedVideoOverlay(null);
    setSoundCues(normalizeSoundCues(draft?.soundCues));
    setAdjustments(normalizeVideoAdjustments(draft?.adjustments));
    // A new pick starts clean. Never carry overlays, drawings, captions or
    // audio from the previous editing session into fresh media.
    if (!draft) {
      setStrokes([]);
      setCaptions([]);
      setEditingCaption(null);
      setSelectedCaptionId(null);
      setCaptionStatus('idle');
      setCaptionError(null);
      setCaptionNotice(null);
      setCaptionLanguage('auto');
      setCaptionStyle({ ...DEFAULT_CAPTION_STYLE });
      setVoiceUri(null);
      setVoiceStart(0);
      setVoiceSourceStart(0);
      setVoiceDurationSec(0);
      setVoiceSeconds(0);
      setVoiceError(null);
      setKeepOriginalSound(true);
      setMusic(null);
      setMusicMuted(false);
      setMusicVolume(null);
      setAutoCutPlan(null);
      setAutoCutPreset('original');
      setAutoCutPreviewPlan(null);
    }
    if (draft) {
      const index = Math.max(0, Math.min(draft.clips.length - 1, draft.currentClip));
      useEditorStore.setState({ clips: draft.clips, texts: draft.texts, stickers: draft.stickers, speed: draft.speed, autoCutPlan: draft.autoCutPlan ?? null });
      setRotationDeg(draft.rotationDeg ?? 0);
      setDuckingEnabled(draft.duckingEnabled ?? true);
      setMusicFadeIn(normalizeMusicFade(draft.musicFadeIn));
      setMusicFadeOut(normalizeMusicFade(draft.musicFadeOut));
      setCoverTimeMs(draft.coverTimeMs ?? 0);
      useEditorStore.getState().setCurrentClip(index);
      if (draft.playhead !== undefined) {
        useEditorStore.getState().setPlayhead(draft.playhead);
        const clip = draft.clips[index];
        if (clip?.type === 'video') {
          const start = timelineStartOf(draft.clips, index, draft.speed);
          resumePositionRef.current = clip.speedCurve
            ? sourceForClipTime(clip, clampNumber(draft.playhead - start, 0, clipOutputDuration(clip, draft.speed)), draft.speed)
            : clipResumePosition({ clipStart: clip.start, clipEnd: clip.end, timelineStart: start,
                playhead: draft.playhead, clipSpeed: effectiveClipSpeed(clip, draft.speed) });
        }
      }
      chosenVideoSize.current = true;
      setHasVideoSizePreference(true);
      setPhotoRatios(draft.photoRatios);
      setSlideFilters(normalizeSlideFilters(draft.slideFilters));
      setSlideRetouch(Object.fromEntries(Object.entries(draft.retouches ?? {}).map(([id, value]) => [id, normalizePhotoRetouch(value)])));
      setSlideAdjustments(Object.fromEntries(Object.entries(draft.photoAdjustments ?? {}).map(([id, value]) => [id, normalizeVideoAdjustments(value)])));
      setMusic(draft.music);
      setAppliedPhotoBeat(restorePhotoBeatDraft(draft.photoBeat, draft.clips, draft.music?.id));
      setMusicVolume(draft.musicLevel);
      setMusicMuted(draft.musicMuted || draft.musicLevel <= 0);
      setVideoVolume(draft.videoVolume);
      setEffectId(draft.effectId);
      setEffectStrength(normalizeEffectStrength(draft.effectStrength));
      setStrokes(draft.strokes);
      setDetails((previous) => ({
        ...previous, ...restorePostDetails(draft.postDetails), description: draft.caption,
        place: draft.postLocation ?? null,
        privacySettings: normalizePostPrivacy({ ...draft.privacy, audience: draft.audience }),
      }));
      setCaptions(draft.captions);
      setCaptionLanguage(draft.captionLanguage ?? 'auto');
      setCaptionStyle(draft.captionStyle ? { ...DEFAULT_CAPTION_STYLE, ...draft.captionStyle } : { ...DEFAULT_CAPTION_STYLE });
      setVoiceUri(draft.voiceover?.uri ?? null);
      setVoiceStart(draft.voiceover?.start ?? 0);
      setVoiceSourceStart(draft.voiceover?.sourceStart ?? 0);
      setVoiceDurationSec(draft.voiceover?.seconds ?? 0);
      setVoiceVolume(draft.voiceover?.volume ?? DEFAULT_VOICE_VOLUME);
      setKeepOriginalSound(draft.voiceover?.keepsOriginal ?? true);
      if (draft.cover) {
        setCover({ uri: draft.cover.uri, kind: draft.cover.kind, crop: draft.cover.crop, aspect: draft.cover.aspect });
        setCoverText(draft.cover.text);
        setCoverColor(draft.cover.color);
      }
    }
    setPhotoTransforms(draft?.photoTransforms ?? {});
    setVideoTransform(draft?.videoTransform ?? DEFAULT_PHOTO_TRANSFORM);
    setVideoSize(draft?.videoSize ?? DEFAULT_VIDEO_SIZE);
    setMagicLook(draft?.magicLook ?? NO_MAGIC);
    setMagicOpen(false);
    setVideoSizeOpen(false);
    setVideoTool(null);
    setMoreOpen(false);
    setTransitionId(draft?.transition ?? 'none');
    setHistoryReady(true);
    return () => abortRef.current?.abort();
    // initialSpeed is only the starting value; changing it later must not reset the timeline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const clip = clips[currentClip];
  const animationFrame = clip
    ? clipAnimationFrame(clip.animation, (playhead - timelineStartOf(clips, currentClip, speed)) / Math.max(0.001, clipOutputDuration(clip, speed)))
    : { scale: 1, x: 0, y: 0 };
  const [audioTracks, setAudioTracks] = useState<Record<string, boolean>>({});
  const videoSources = JSON.stringify([...new Set(clips.filter((item) => item.type === 'video' && !item.initialMuted).map((item) => item.uri))]);
  useEffect(() => {
    let active = true;
    for (const uri of JSON.parse(videoSources) as string[]) {
      void probeVideoAudio(uri).then((hasAudio) => {
        if (active && hasAudio !== null) {
          setAudioTracks((previous) => previous[uri] === hasAudio ? previous : { ...previous, [uri]: hasAudio });
        }
      });
    }
    return () => { active = false; };
  }, [videoSources]);
  const hasOriginalAudio = (item: typeof clip) =>
    item?.type === 'video' && !item.initialMuted && audioTracks[item.uri] !== false;
  const originalAudioAvailable = hasOriginalAudio(clip);
  const videoVolume = clips.some(hasOriginalAudio) ? originalLevel : 0;
  const defaultMusicLevel = originalAudioAvailable ? 0.5 : 0.4;
  const musicLevel = chosenMusicLevel ?? defaultMusicLevel;
  const musicVolume = musicMuted ? 0 : musicLevel;
  // The editor buttons stay disabled until the active photo or video is ready.
  const mediaKey = clip ? `${clip.id}|${clip.uri}` : '';
  const [mediaState, setMediaState] = useState<{ key: string; status: 'loading' | 'ready' | 'error' }>(() => ({ key: mediaKey, status: 'loading' }));
  useEffect(() => {
    setMediaState((previous) => previous.key === mediaKey ? previous : { key: mediaKey, status: 'loading' });
  }, [mediaKey]);
  const markMedia = useCallback((key: string, ready: boolean) => {
    setMediaState((previous) => {
      if (previous.key === key) return previous.status === (ready ? 'ready' : 'error') ? previous : { key, status: ready ? 'ready' : 'error' };
      if (key === mediaKey) return { key, status: ready ? 'ready' : 'error' };
      return previous;
    });
  }, [mediaKey]);
  const mediaReady = Boolean(clip && mediaState.key === mediaKey && mediaState.status === 'ready' && (editorFontsReady || texts.length === 0));
  const playbackKey = `${mediaKey}|${multiTrackOpen ? 'timeline' : 'canvas'}|${postPreview ? 'post' : 'edit'}`;
  const [videoStatus, setVideoStatus] = useState<{ key: string; playing: boolean } | null>(null);
  const videoWaiting = clip?.type === 'video' && (videoStatus?.key !== playbackKey || !videoStatus.playing);
  const filter = clip ? slideFilters[clip.id]?.name ?? 'Normal' : 'Normal';
  const filterIntensity = clip ? slideFilters[clip.id]?.intensity ?? 90 : 90;
  const onlineSelection = clip ? slideFilters[clip.id]?.online : undefined;
  const onlineLook = useMemo(() => onlineLookForEntry(clip ? slideFilters[clip.id] : undefined, filterIntensity), [clip, slideFilters, filterIntensity]);
  const onlineStyle = useMemo(() => (onlineLook ? lookFilterStyle(onlineLook.look) as unknown as ImageStyle : undefined), [onlineLook]);
  const onlineTintLayer: Layer = onlineLook?.tint ? { color: onlineLook.tint.color, opacity: onlineLook.tint.opacity } : null;
  const selectedClipAdjustments = normalizeVideoAdjustments(clip?.adjustments ?? adjustments);
  const photoRatio = clip ? photoRatios[clip.id] ?? 'original' : 'original';
  const setFilter = (name: FilterName) => {
    if (clip) setSlideFilters((previous) => ({ ...previous, [clip.id]: { ...previous[clip.id], name, intensity: 90 } }));
  };
  const setFilterIntensity = (intensity: number) => {
    if (!clip) return;
    setSlideFilters((previous) => ({
      ...previous,
      [clip.id]: { ...previous[clip.id], intensity: Math.max(0, Math.min(100, intensity)) },
    }));
  };
  const selectOnlineFilter = useCallback((nextFilter: OnlineFilter, lutText: string) => {
    if (!clip) return;
    setFilterCell(null);
    setSlideFilters((previous) => ({
      ...previous,
      [clip.id]: {
        name: 'Normal',
        intensity: 90,
        online: {
          id: nextFilter.id,
          name: nextFilter.name,
          lutText,
          licence: nextFilter.licence.name,
          attribution: nextFilter.licence.attribution,
        },
      },
    }));
  }, [clip]);
  useEffect(() => {
    let live = true;
    const pending = clips.filter((item) => item.type === 'video' && !thumbnails[item.uri]);
    void Promise.all(pending.map(async (item) => {
      const frame = await VideoThumbnails.getThumbnailAsync(item.uri, { time: Math.round(item.start * 1000) }).catch(() => null);
      return [item.uri, frame?.uri ?? ''] as const;
    })).then((entries) => {
      if (live && entries.length) setThumbnails((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
    return () => { live = false; };
    // Work is keyed by clip URI and only scheduled when the timeline changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips]);
  const photoMode = clips.length > 0 && clips.every((item) => item.type === 'photo');
  const mixedPost = !storySelected && createType === 'post' && clips.some((item) => item.type === 'video');
  const totalSeconds = timelineDuration(clips, speed);
  const durationSticker = stickerDurationId ? stickers.find((item) => item.id === stickerDurationId) ?? null : null;
  const magicCuts = useMemo(() => clips.slice(1).map((_, i) => timelineStartOf(clips, i + 1, speed)), [clips, speed]);
  const magicPlan = useMemo(() => buildMagicPlan(magicLook, totalSeconds, magicCuts), [magicLook, totalSeconds, magicCuts]);
  const magicMotion = magicFrame(magicPlan, playhead, totalSeconds);
  const previewSoundCues = useMemo(() => [...soundCues, ...magicPlan.cues], [soundCues, magicPlan.cues]);
  const timelinePreviewCues = multiTrackOpen ? previewSoundCues : magicPlan.cues;
  const clipSeconds = clip ? clipOutputDuration(clip, speed) : 0;
  const busy = progress !== null;
  // A photo plays 15 s of music; a video plays a music segment as long as the video.
  const musicSegmentSeconds = photoMode ? PHOTO_MUSIC_MAX_SECONDS : Math.max(0.1, totalSeconds);
  const trimSelection = musicSegmentSelection(music?.trackDuration, trimOffset, musicSegmentSeconds);
  const trimTrackDuration = music?.trackDuration && music.trackDuration > 0
    ? music.trackDuration : Math.max(1, trimSelection.startTime + trimSelection.duration);
  const musicWindow = music?.trimDuration != null
    ? { startTime: music.trimStart ?? music.startTime, duration: Math.min(music.trimDuration, musicSegmentSeconds) }
    : music?.loopToFit
      ? { startTime: 0, duration: musicSegmentSeconds }
      : musicSegmentSelection(music?.trackDuration, music?.startTime, musicSegmentSeconds);
  musicWindowRef.current = {
    startMs: Math.round(musicWindow.startTime * 1000),
    durationMs: Math.max(1, Math.round(musicWindow.duration * 1000)),
  };
  const originalPreviewLevel = originalAudioAvailable ? originalLevel : 0;
  // Ducking lowers the original sound while a voiceover records or plays.
  const clipVolume = clip?.volume ?? 1;
  const duckedOriginalLevel = originalPreviewLevel * clipVolume * (duckingEnabled && (voiceRecording || voicePlaying) ? 0.3 : 1);
  const clipSpeed = clip ? effectiveClipSpeed(clip, speed) : speed;
  // Presets use a uniform playback rate in the export. Apply it to both preview surfaces.
  const currentAutoCut = autoCutForClip(autoCutOpen ? autoCutPreviewPlan : autoCutPlan, clip?.id);
  const activeClipSpeed = currentAutoCut && currentAutoCut.presetId !== 'original'
    ? currentAutoCut.segments[0]?.playbackRate ?? clipSpeed
    : clipSpeed;
  const freezePlayback = Boolean(clip?.type === 'video' && isFreezeFrameClip(clip));
  const reversePlayback = Boolean(clip?.type === 'video' && clip.reverse && !clip.speedCurve && !freezePlayback);
  // A full, untrimmed clip can use the browser's own loop on web. A manual seek
  // after 'ended' makes Chrome reload the decoder and hides frames at the loop point.
  const webNativeLoop = Platform.OS === 'web' && Boolean(clip && clip.type === 'video') && clips.length === 1 &&
    trimStart <= 0.02 && !clip?.speedCurve && !multiTrackOpen && !mixedPost && !reversePlayback && !freezePlayback &&
    !(currentAutoCut && currentAutoCut.presetId !== 'original') &&
    Boolean(clip?.sourceDuration && trimEnd >= clip.sourceDuration - 0.05);
  const reversePreviewActive = Boolean(reversePlayback && appActive && playing && (step === 'edit' || postPreview) &&
    !(currentAutoCut && currentAutoCut.presetId !== 'original'));
  const freezePreviewActive = Boolean(freezePlayback && appActive && playing && (step === 'edit' || postPreview) &&
    !(currentAutoCut && currentAutoCut.presetId !== 'original'));
  const manualPreviewActive = reversePreviewActive || freezePreviewActive;
  const syncWebVideoSettings = useCallback(() => {
    if (Platform.OS === 'web') {
      const media = webVideoElement(videoRef.current);
      if (media) media.loop = webNativeLoop;
      // Expo AV's web view does not apply the rate or volume props to the HTML video.
      // While the sound sheet is open the video stays silent so only the song is heard.
      // The Curve controller owns the rate; volume changes must not overwrite it.
      void videoRef.current?.setStatusAsync({ ...(clip?.speedCurve ? {} : { rate: activeClipSpeed }),
        volume: clip?.reverse || clip?.freezeFrameUri || soundOpen || (multiTrackOpen && voiceUri && !keepOriginalSound) ? 0 : duckedOriginalLevel }).catch(() => {});
    }
  }, [activeClipSpeed, clip?.freezeFrameUri, clip?.reverse, clip?.speedCurve, duckedOriginalLevel, keepOriginalSound, multiTrackOpen, soundOpen, voiceUri, webNativeLoop]);
  useEffect(syncWebVideoSettings, [syncWebVideoSettings]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !multiTrackOpen || !appActive) return;
    // HTML autoplay does not pause a video that is already playing.
    void videoRef.current?.setStatusAsync({ shouldPlay: playing && !reversePlayback && !freezePlayback }).catch(() => {});
  }, [appActive, freezePlayback, multiTrackOpen, playing, reversePlayback]);
  useEffect(() => {
    webLoopPositionRef.current = null;
  }, [appActive, clip?.id, playing, webNativeLoop]);
  const addedSoundMuted = musicMuted || musicVolume <= 0;
  const effectiveMusicVolume = addedSoundMuted ? 0 : musicVolume;
  const previewDuck = musicDuckingWindow(duckingEnabled, voiceUri ? {
    startMs: voiceStart * 1000, durationMs: voiceDurationSec * 1000, volume: voiceVolume,
  } : null);
  const previewFadeGain = musicFadeGain(playhead, totalSeconds, musicFadeIn, musicFadeOut);
  const previewMusicVolume = effectiveMusicVolume * (!soundOpen && playing && (multiTrackOpen || postPreview)
    ? musicGainAt(playhead * 1000, previewDuck) * previewFadeGain : 1);
  const effectiveMusicVolumeRef = useRef(effectiveMusicVolume);
  effectiveMusicVolumeRef.current = previewMusicVolume;
  // Both the picker and editor own the same selected track and player.
  // Music plays in the editor, or in the picker while a row previews. Tapping the
  // pill pauses it and opens the picker; closing the picker resumes the chosen song.
  const musicLive = Boolean(music) && (
    (soundOpen ? pickerPlaying : (step === 'edit' || postPreview) && !captionsOpen && !voiceOpen &&
      (clip?.type === 'video' ? playing : true)));
  const musicLiveRef = useRef(musicLive);
  musicLiveRef.current = musicLive;
  // One in-memory draft that every editor tool reads and writes.
  const draftClipEffect = clip?.type === 'video'
    ? clipEffect(clip, effectId !== 'normal' ? { id: effectId, strength: effectStrength } : null) : null;
  const editorDraft = clip ? buildEditorDraft({
    clip,
    clips,
    currentClip,
    autoCutPlan,
    isMultiClipDrawerOpen: videoTool === 'trim',
    rotationDeg,
    coverTimeMs,
    music,
    trackUri: music?.previewUrl,
    addedVolume: effectiveMusicVolume,
    originalVolume: originalPreviewLevel,
    voiceoverVolume: voiceVolume,
    musicFadeInMs: Math.round(musicFadeIn * 1000),
    musicFadeOutMs: Math.round(musicFadeOut * 1000),
    duckingEnabled,
    voiceovers: voiceUri
      ? [{ id: 'voiceover-1', uri: voiceUri, startMs: Math.round(voiceStart * 1000), endMs: Math.round((voiceStart + voiceDurationSec) * 1000), gain: voiceVolume }]
      : [],
    captionStatus,
    captions,
    captionLanguage,
    captionStyle,
    texts,
    stickers,
    filterId: filter,
    motionEffectId: clip.type === 'video' ? draftClipEffect?.id ?? 'normal' : effectId,
    motionEffectStrength: clip.type === 'video' ? draftClipEffect?.strength ?? 100 : effectStrength,
    audience,
    allowComments: privacy.allowComments,
    allowRemix: privacy.allowReuse,
    allowDuet: privacy.allowReuse,
    saveToDevice: postDetails.moreOptions.saveToDevice,
  }) : null;
  const selectedText = texts.find((item) => item.id === editingTextId);
  const slide = clip?.type === 'photo' ? photoSlideSpan(clips, currentClip, speed) : null;
  const layer: Layer = onlineTintLayer ?? filterLayer(filter, filterIntensity);
  const basePreviewLook = filterLook(filter, filterIntensity);
  const previewAdjustments = adjustmentPreview ?? selectedClipAdjustments;
  const sharpenFilterId = `video-sharpen-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { sharpen, vignette, grain } = videoDetailAdjustments(previewAdjustments);
  const baseFilterStyle = mergeFilterStyles(filterLookStyle(filter, filterIntensity), onlineStyle);
  // One stable source object so re-renders while typing do not reload the player.
  const videoPlayerSource = useMemo(() => ({ uri: clip?.uri ?? '' }), [clip?.uri]);
  const hasPreviewAdjustments = clip?.type === 'video' && hasVideoAdjustments(previewAdjustments);
  const adjustedPreviewLook = hasPreviewAdjustments
    ? Platform.OS === 'web'
      ? { filter: `${videoAdjustmentFilterString(previewAdjustments)} ${sharpen ? `url(#${sharpenFilterId}) ` : ''}${(lookFilterStyle(basePreviewLook) as { filter: string }).filter}` } as unknown as ImageStyle
      : { filter: [
          ...(((lookFilterStyle(basePreviewLook) as unknown as { filter?: unknown[] }).filter) ?? []),
          ...videoAdjustmentFilterArray(previewAdjustments),
        ] } as unknown as ImageStyle
    : baseFilterStyle;
  const previewLook = hasPreviewAdjustments && onlineStyle ? mergeFilterStyles(adjustedPreviewLook, onlineStyle) : adjustedPreviewLook;
  const filterRowRef = useRef<ScrollView>(null);
  const filterTabRowRef = useRef<ScrollView>(null);
  const filterSections = useRef<Partial<Record<FilterTab | 'Trending' | 'Online', FilterRailSection>>>({});
  const filterAnchor = useRef(FILTER_RAIL_FALLBACK_ANCHOR);
  const filterTabRef = useRef<FilterTab | 'Trending' | 'Online'>('Trending');
  const filterTabLock = useRef(false);
  const filterTabLockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filterTabViewport = useRef(0);
  const filterTabContent = useRef(0);
  const filterRowViewport = useRef(0);
  const filterRowContent = useRef(0);
  const [filterTabBoxes, setFilterTabBoxes] = useState<Record<string, { x: number; width: number }>>({});
  const filterUnderlineX = useRef(new Animated.Value(0)).current;
  const [filterCell, setFilterCell] = useState<string | null>(null);
  const railSections = (): FilterRailSection[] => (['Trending', 'Online', ...FILTER_TABS] as const)
    .map((tab) => filterSections.current[tab])
    .filter((section): section is FilterRailSection => Boolean(section));
  const filterRowOffset = useRef(0);
  const filterRowMax = () => Math.max(0, filterRowContent.current - filterRowViewport.current);
  const releaseFilterTabLock = () => {
    if (filterTabLockTimer.current) { clearTimeout(filterTabLockTimer.current); filterTabLockTimer.current = null; }
    filterTabLock.current = false;
  };
  const beginFilterRowDrag = () => {
    if (filterTabLockTimer.current) { clearTimeout(filterTabLockTimer.current); filterTabLockTimer.current = null; }
    filterTabLock.current = false;
  };
  const pickFilterTab = (tab: FilterTab | 'Trending' | 'Online') => {
    filterTabRef.current = tab;
    setFilterTab(tab);
    if (tab === 'Online') { filterTabLock.current = false; return; }
    filterTabLock.current = true;
    if (filterTabLockTimer.current) clearTimeout(filterTabLockTimer.current);
    filterTabLockTimer.current = setTimeout(() => { filterTabLockTimer.current = null; releaseFilterTabLock(); }, 900);
    const box = filterTabBoxes[tab];
    const x = box && filterTabViewport.current > 0
      ? centeredTabScrollX(box, filterTabViewport.current, filterTabContent.current)
      : Math.min(filterRowMax(), filterTabScrollTarget(tab, filterAnchor.current, railSections()));
    filterTabRowRef.current?.scrollTo({ x, animated: true });
  };
  // Scroll listener: the active tab follows the first category at the divider
  // line. A small dead band stops the tab flicking at a boundary.
  const onFilterRowScroll = (event: { nativeEvent: { contentOffset: { x: number } } }) => {
    const offsetX = event.nativeEvent.contentOffset.x;
    filterRowOffset.current = offsetX;
    if (filterTabLock.current) return;
    const sections = railSections();
    if (!sections.length) return;
    if (offsetX <= 1) {
      const first = sections[0].tab as FilterTab | 'Trending' | 'Online';
      if (first !== filterTabRef.current) { filterTabRef.current = first; setFilterTab(first); }
      return;
    }
    const next = filterTabAtOffset(offsetX, filterAnchor.current, sections, filterTabRef.current as FilterTab | 'Trending' | 'Online', undefined, filterRowMax()) as FilterTab | 'Trending' | 'Online';
    if (next !== filterTabRef.current) {
      filterTabRef.current = next;
      setFilterTab(next);
    }
  };
  // Center the active tab only after a tap. Manual swipes must not fight the finger.
  useEffect(() => {
    const box = filterTabBoxes[filterTab];
    if (!box) return;
    if (filterTabLock.current && filterTabViewport.current > 0) {
      const x = centeredTabScrollX(box, filterTabViewport.current, filterTabContent.current);
      filterTabRowRef.current?.scrollTo({ x, animated: true });
    }
    Animated.timing(filterUnderlineX, {
      toValue: box.x,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [filterTab, filterTabBoxes, filterUnderlineX]);
  // A filter changed from outside the row (template, draft) clears the tapped cell.
  const filterCellName = filterCell ? filterCell.slice(filterCell.indexOf(':') + 1) : null;
  useEffect(() => {
    if (filterCell && filterCellName !== filter) setFilterCell(null);
  }, [filter, filterCell, filterCellName]);
  useEffect(() => () => {
    if (filterTabLockTimer.current) clearTimeout(filterTabLockTimer.current);
  }, []);
  // The chosen reel effect, or null for None. Drawn over the picture or video and baked into the export.
  const activeEffect = effectId === 'normal' ? null : findReelEffect(effectId);
  const fallbackEffect = useMemo(() => activeEffect ? { id: activeEffect.id, strength: effectStrength } : null, [activeEffect, effectStrength]);
  const liveVideoEffect = clip?.type === 'video'
    ? clipEffectAt(clip, fallbackEffect, sourceAtTimeline(clips, playhead, speed).source) : null;
  const visibleEffect = clip?.type === 'video'
    ? (liveVideoEffect ? findReelEffect(liveVideoEffect.id) : null) : activeEffect;
  const visibleEffectStrength = clip?.type === 'video' ? liveVideoEffect?.strength ?? 100 : effectStrength;

  // Photo canvas: the whole photo by default, or the chosen shape (1:1, 4:5 or 9:16).
  // During text editing the picture keeps its exact editor size and position: the
  // keyboard, toolbar and font row sit over it and never resize or move it.
  const textScreenWidth = textEditing ? lockedWindow.current.width : screenWidth;
  const textScreenHeight = textEditing ? lockedWindow.current.height : screenHeight;
  const textMediaReserve = storyFooterHeight || 150;
  const textMediaTop = 56 + insetTop;
  const textPhotoBoxHeight = Math.max(1, textScreenHeight - textMediaReserve);
  const textStageHeight = Math.max(160, textScreenHeight - textMediaTop - textMediaReserve);
  const photoBottomAllowance = step === 'post' || textEditing || templatesOpen ? 0 : storyFooterHeight || 150;
  const filterPickerVisible = panel === 'filters' && step === 'edit' && !drawing;
  const keyboardOpen = keyboardHeight > 0;
  const filterPanelCap = filterPanelMaxHeight(screenHeight, keyboardLift, insetTop);
  const attachLayout = attachSheetLayout(screenHeight, keyboardLift, insetTop, insetBottom, keyboardOpen);
  const { cardWidth: filterCardWidth, bottomPadding: filterBottomPadding, stageHeight: filterStageHeight } =
    filterPickerLayout(screenWidth, Math.max(1, screenHeight - keyboardLift), insetTop, keyboardOpen ? 0 : insetBottom);
  const pickerLabels = filterPickerStrings(language.code);
  const pickerRtl = language.code === 'ar';
  const activeFilterSection = filterTab === 'Online'
    ? null
    : FILTER_SECTIONS.find((section) => section.tab === filterTab) ?? FILTER_SECTIONS[0];
  const selectFilterCard = useCallback((name: FilterName, cellKey: string) => {
    setFilterCell(cellKey);
    if (clip) setSlideFilters((previous) => ({ ...previous, [clip.id]: { ...previous[clip.id], name, intensity: 90 } }));
  }, [clip]);
  const photoStageHeight = filterPickerVisible ? filterStageHeight : textEditing
    ? textStageHeight
    : Math.max(160, screenHeight - (soundOpen ? 0 : keyboardLift) - (56 + insetTop) - (photoBottomAllowance + (step === 'post' ? insetBottom : 0)));
  const photoRatioForClip = useCallback(
    (item: EditorClip) => {
      const ratio = photoRatios[item.id] ?? 'original';
      if (ratio === 'freeform') {
        const aspect = photoTransforms[item.id]?.aspect;
        if (aspect && aspect > 0) return aspect;
        return item.width && item.height ? item.width / item.height : 4 / 5;
      }
      if (ratio === 'original' && item.width && item.height) return item.width / item.height;
      return PHOTO_RATIOS.find((entry) => entry.id === ratio)?.value ?? 4 / 5;
    },
    [photoRatios, photoTransforms]
  );
  const photoFrameForClip = useCallback(
    (item: EditorClip) => {
      const ratio = photoRatioForClip(item);
      const fitted = fitMediaFrame({ containerWidth: screenWidth, containerHeight: photoStageHeight, ratio });
      return { width: fitted.width, height: fitted.height, ratio };
    },
    [photoRatioForClip, photoStageHeight, screenWidth]
  );
  const photoActiveRatio = clip ? photoRatioForClip(clip) : 4 / 5;
  const fittedPhotoFrame = fitMediaFrame({ containerWidth: screenWidth, containerHeight: photoStageHeight, ratio: photoActiveRatio });
  const photoFrameWidth = fittedPhotoFrame.width;
  const photoFrameHeight = fittedPhotoFrame.height;
  const activePhotoTransform = (clip && photoTransforms[clip.id]) || DEFAULT_PHOTO_TRANSFORM;
  // Video canvas: vertical videos fill the screen edge to edge (9:16 default);
  // landscape media keeps its own aspect ratio inside the stage.
  const videoRatioValue = VIDEO_SIZE_VALUES[videoSize] ?? VIDEO_SIZE_VALUES[DEFAULT_VIDEO_SIZE];
  const musicViewport = Math.max(0, screenHeight - (searchOpen ? keyboardLift : 0));
  const musicFooterInset = Math.max(insetBottom, 12) + 8;
  const musicDetents = useMemo(() => musicSheetDetents(musicViewport, insetTop), [musicViewport, insetTop]);
  const [musicDetent, setMusicDetent] = useState<MusicDetent>(draft?.musicDetent ?? 'peek');
  const musicHeight = useRef(new Animated.Value(musicDetents.peek)).current;
  const musicScrollOffset = useRef(draft?.musicScrollOffset ?? 0);
  const pickerScrollToRestore = useRef(draft?.musicScrollOffset ?? 0);
  const musicListViewport = useRef<FlatList<AudioTrack>>(null);
  const [musicFooterHeight, setMusicFooterHeight] = useState(0);
  // Tall enough for every volume row and the ducking switch above the navigation bar.
  const volumeSheetHeight = Math.min(screenHeight, Math.max(Math.round(screenHeight * 0.52), 430 + musicFooterInset));
  useEffect(() => {
    if (!soundOpen || soundView !== 'list') {
      musicHeight.setValue(musicDetents[musicDetent]);
      return;
    }
    const spring = Animated.spring(musicHeight, {
      toValue: musicDetents[musicDetent], stiffness: 280, damping: 32, mass: 1,
      overshootClamping: true, useNativeDriver: false,
    });
    spring.start();
    return () => spring.stop();
  }, [musicDetent, musicDetents, musicHeight, soundOpen, soundView]);
  const sourceAspect = clip?.width && clip?.height ? clip.width / clip.height : null;
  const landscapeVideo = sourceAspect !== null && sourceAspect > 1;
  const useSourceLandscapeFrame = landscapeVideo &&
    videoSize === DEFAULT_VIDEO_SIZE && !hasVideoSizePreference;
  const originalPortrait = clip?.type === 'video' && isDefaultPortraitAspect(sourceAspect) &&
    videoSize === DEFAULT_VIDEO_SIZE && rotationDeg === 0;
  // Text editing, filters, stickers and sheets keep the exact main editor stage.
  // Text editing also keeps it when the keyboard opens, so the video never shrinks.
  const fullPortraitStage = originalPortrait && step === 'edit' &&
    (textEditing || (!soundOpen && !videoTool && keyboardLift === 0));
  const videoStageTop = fullPortraitStage ? 0 : 56 + insetTop;
  // The editor controls and dock hide under the music sheet.
  const railLayout = editorRailLayout(screenHeight - keyboardLift, insetTop, insetBottom, storyFooterHeight,
    clip?.type === 'video' ? 9 : clip?.type === 'photo' ? (photoRailExpanded ? PHOTO_RAIL_EXPANDED_TOOLS : PHOTO_RAIL_COLLAPSED_TOOLS) : undefined,
    clip?.type === 'photo' ? PHOTO_RAIL_TOGGLE_HEIGHT : 0, clip?.type === 'photo' && photoRailExpanded);
  const storyFooterVisible = step === 'edit' && !drawing && !textEditing && !captionsOpen && !voiceOpen && !coverOpen && !soundOpen && !templatesOpen && !retouchOpen;
  const videoStageInset = !fullPortraitStage && (storyFooterVisible || soundOpen || textEditing) ? storyFooterHeight : 0;
  const videoStageHeight = Math.max(1, (textEditing ? textScreenHeight : screenHeight) - (textEditing || soundOpen ? 0 : keyboardLift) - videoStageTop - videoStageInset);
  const fittedVideoFrame = fitMediaFrame({ containerWidth: screenWidth, containerHeight: videoStageHeight, ratio: sourceAspect && (useSourceLandscapeFrame || originalPortrait) ? sourceAspect : videoRatioValue });
  const videoFrameWidth = fittedVideoFrame.width;
  const videoFrameHeight = fittedVideoFrame.height;
  const previewFrameWidth = videoFrameWidth;
  const previewFrameHeight = videoFrameHeight;
  // The visible media rectangle during text editing. The editable text sits on
  // this rectangle at the same x/y share as the saved overlay.
  const editingMediaFrame = clip?.type === 'photo'
    ? placeMediaFrame({
        screenWidth: textScreenWidth,
        stageTop: 0,
        stageHeight: textPhotoBoxHeight,
        width: photoFrameWidth,
        height: photoFrameHeight,
      })
    : placeMediaFrame({
        screenWidth,
        stageTop: videoStageTop,
        stageHeight: videoStageHeight,
        width: previewFrameWidth,
        height: previewFrameHeight,
      });
  const videoCaptureWidth = CAPTURE_WIDTH;
  const videoCaptureHeight = Math.max(1, Math.round(CAPTURE_WIDTH / videoRatioValue));
  const drawWidth = clip?.type === 'photo' ? photoFrameWidth : videoFrameWidth;
  const drawHeight = clip?.type === 'photo' ? photoFrameHeight : videoFrameHeight;
  const photoCarouselRef = useRef<ScrollView>(null);
  const lastCarouselIndex = useRef(-1);

  useEffect(() => {
    if (lastCarouselIndex.current === currentClip) return;
    lastCarouselIndex.current = currentClip;
    const timer = setTimeout(() => {
      photoCarouselRef.current?.scrollTo({ x: currentClip * screenWidth, animated: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [currentClip, screenWidth]);

  // Two-finger pinch and move on a photo: resize and place the picture inside its frame.
  const photoGestureMeta = useRef({
    clipId: '',
    width: 0,
    height: 0,
    transform: DEFAULT_PHOTO_TRANSFORM,
    busy: false,
    drawing: false,
  });
  photoGestureMeta.current = {
    clipId: clip?.id ?? '',
    width: photoFrameWidth,
    height: photoFrameHeight,
    transform: activePhotoTransform,
    busy,
    drawing,
  };
  const pinchStart = useRef(DEFAULT_PHOTO_TRANSFORM);
  const pinchStartFocal = useRef({ x: 0, y: 0 });
  const panStart = useRef(DEFAULT_PHOTO_TRANSFORM);
  const photoZoomGesture = useMemo(() => {
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    const applyTransform = (next: PhotoTransform) => {
      const meta = photoGestureMeta.current;
      if (!meta.clipId || meta.busy || meta.drawing) return;
      meta.transform = next;
      const id = meta.clipId;
      setPhotoTransforms((previous) => ({ ...previous, [id]: next }));
    };
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onBegin((event) => {
        pinchStart.current = { ...photoGestureMeta.current.transform };
        pinchStartFocal.current = { x: event.focalX ?? photoGestureMeta.current.width / 2, y: event.focalY ?? photoGestureMeta.current.height / 2 };
      })
      .onUpdate((event) => {
        const meta = photoGestureMeta.current;
        if (meta.busy || meta.drawing || overlayGestureActive.value) return;
        const base = pinchStart.current;
        const scale = clamp(base.scale * event.scale, 1, 6);
        const ratio = scale / Math.max(0.0001, base.scale);
        const max = (scale - 1) / 2;
        // Keep the picture point under the pinch centre, so zoom does not jump.
        const fx = (event.focalX ?? meta.width / 2) - meta.width / 2;
        const fy = (event.focalY ?? meta.height / 2) - meta.height / 2;
        const sx = pinchStartFocal.current.x - meta.width / 2;
        const sy = pinchStartFocal.current.y - meta.height / 2;
        applyTransform({
          ...base,
          scale,
          x: clamp((fx - ratio * (sx - base.x * meta.width)) / Math.max(1, meta.width), -max, max),
          y: clamp((fy - ratio * (sy - base.y * meta.height)) / Math.max(1, meta.height), -max, max),
        });
      });
    const pan = Gesture.Pan()
      .runOnJS(true)
      .minPointers(2)
      .maxPointers(2)
      .onBegin(() => {
        panStart.current = { ...photoGestureMeta.current.transform };
      })
      .onUpdate((event) => {
        const meta = photoGestureMeta.current;
        if (meta.busy || meta.drawing || overlayGestureActive.value) return;
        const base = panStart.current;
        const max = (meta.transform.scale - 1) / 2;
        applyTransform({
          ...base,
          scale: meta.transform.scale,
          x: clamp(base.x + event.translationX / Math.max(1, meta.width), -max, max),
          y: clamp(base.y + event.translationY / Math.max(1, meta.height), -max, max),
        });
      });
    return Gesture.Simultaneous(pinch, pan);
  }, [overlayGestureActive]);

  // Pinch and drag the video inside its frame. Scale stays at 1 or more, so the frame is always covered and never stretched.
  const videoGestureMeta = useRef({
    width: 0,
    height: 0,
    transform: DEFAULT_PHOTO_TRANSFORM,
    busy: false,
    drawing: false,
    editStep: true,
    video: false,
  });
  videoGestureMeta.current = {
    width: videoFrameWidth,
    height: videoFrameHeight,
    transform: videoTransform,
    busy,
    drawing,
    editStep: step === 'edit',
    video: clip?.type === 'video',
  };
  const videoPinchStart = useRef(DEFAULT_PHOTO_TRANSFORM);
  const videoPinchFocal = useRef({ x: 0, y: 0 });
  const videoPanStart = useRef(DEFAULT_PHOTO_TRANSFORM);
  const videoZoomGesture = useMemo(() => {
    const applyTransform = (next: PhotoTransform) => {
      const meta = videoGestureMeta.current;
      if (!meta.video || !meta.editStep || meta.busy || meta.drawing) return;
      meta.transform = next;
      setVideoTransform(next);
    };
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onBegin((event) => {
        videoPinchStart.current = { ...videoGestureMeta.current.transform };
        videoPinchFocal.current = { x: event.focalX ?? videoGestureMeta.current.width / 2, y: event.focalY ?? videoGestureMeta.current.height / 2 };
      })
      .onUpdate((event) => {
        const meta = videoGestureMeta.current;
        if (!meta.video || !meta.editStep || meta.busy || meta.drawing || overlayGestureActive.value) return;
        const base = videoPinchStart.current;
        const scale = clampNumber(base.scale * event.scale, 1, 6);
        const ratio = scale / Math.max(0.0001, base.scale);
        const max = (scale - 1) / 2;
        // Keep the video point under the pinch centre, so zoom does not jump.
        const fx = (event.focalX ?? meta.width / 2) - meta.width / 2;
        const fy = (event.focalY ?? meta.height / 2) - meta.height / 2;
        const sx = videoPinchFocal.current.x - meta.width / 2;
        const sy = videoPinchFocal.current.y - meta.height / 2;
        applyTransform({
          scale,
          x: clampNumber((fx - ratio * (sx - base.x * meta.width)) / Math.max(1, meta.width), -max, max),
          y: clampNumber((fy - ratio * (sy - base.y * meta.height)) / Math.max(1, meta.height), -max, max),
        });
      });
    const pan = Gesture.Pan()
      .runOnJS(true)
      .minPointers(1)
      .maxPointers(1)
      .onBegin(() => {
        videoPanStart.current = { ...videoGestureMeta.current.transform };
      })
      .onUpdate((event) => {
        const meta = videoGestureMeta.current;
        if (!meta.video || !meta.editStep || meta.busy || meta.drawing || overlayGestureActive.value) return;
        const max = (meta.transform.scale - 1) / 2;
        if (max <= 0) return;
        const base = videoPanStart.current;
        applyTransform({
          scale: meta.transform.scale,
          x: clampNumber(base.x + event.translationX / Math.max(1, meta.width), -max, max),
          y: clampNumber(base.y + event.translationY / Math.max(1, meta.height), -max, max),
        });
      });
    return Gesture.Simultaneous(pinch, pan);
  }, [overlayGestureActive]);

  // The dip-to-black (or flash-to-white) transition at the playhead, as a 0..1 strength.
  const transitionAlpha = useMemo(() => {
    if (transitionId === 'none' || clips.length < 2 || !clips.every((item) => item.type === 'video')) return 0;
    const duration = TRANSITION_DURATIONS[transitionId];
    let cursor = 0;
    let strongest = 0;
    for (let index = 0; index < clips.length - 1; index += 1) {
      cursor += clipOutputDuration(clips[index], speed);
      const distance = Math.abs(playhead - cursor);
      if (distance < duration) {
        strongest = Math.max(strongest, 1 - distance / duration);
      }
    }
    return strongest;
  }, [clips, playhead, speed, transitionId]);
  // The transition style that applies to the visible clip at the playhead.
  const activeTransition = useMemo(
    () => activeTransitionStyle(transitionId, clips, playhead, speed),
    [transitionId, clips, playhead, speed],
  );
  const autoCutZoom = clip?.type === 'video'
    ? autoCutPunchStrength(currentAutoCut, clip.start * 1000, (sourceAtTimeline(clips, playhead, speed).source - clip.start) * 1000 / activeClipSpeed)
    : 0;

  // A photo slide shows its overlays for the whole slide; a video shows them at the playhead.
  const isVisible = useCallback(
    (item: { start: number; end: number }) =>
      slide ? item.end > slide.start && item.start < slide.end : playhead >= item.start && playhead < item.end,
    [playhead, slide]
  );

  // Timeline time = start of this clip on the timeline + how far into its trimmed part we are.
  const onPlaybackStatus = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return;
      const state = useEditorStore.getState();
      if (appActiveRef.current && state.currentClip === currentClip && state.clips[currentClip]?.id === clip?.id) {
        const actuallyPlaying = status.isPlaying && !status.isBuffering;
        setVideoStatus((previous) => previous?.key === playbackKey && previous.playing === actuallyPlaying
          ? previous : { key: playbackKey, playing: actuallyPlaying });
      }
      if (timelineSeekInFlight.current || pendingTimelineSeek.current) return;
      if (storySelected && status.durationMillis && state.clips[currentClip]?.sourceDuration <= 1 && status.durationMillis > 1000) {
        const duration = status.durationMillis / 1000;
        useEditorStore.setState({ clips: state.clips.map((item, index) => index === currentClip ? { ...item, sourceDuration: duration, end: duration } : item), trimEnd: duration });
        return;
      }
      // Ignore late status events from the clip that was just left.
      if (state.currentClip !== currentClip || state.clips[currentClip]?.id !== clip?.id) return;
      // The manual preview loop owns the playhead and source seeks; the native player stays paused.
      if ((reversePlayback || freezePlayback) && playingRef.current) return;
      const position = (status.positionMillis ?? 0) / 1000;
      if (clip?.speedCurve && status.isPlaying && playingRef.current) {
        const clock = clipCurveClock(clip, speed);
        if (clock) curveRateController.current?.request(clock.atSource(position * 1000).rate);
      }
      // AutoCut previews only the selected source clip and its current trim.
      const plan = storySelected ? null : autoCutForClip(autoCutOpen ? autoCutPreviewPlan : state.autoCutPlan, clip?.id);
      let previewStart = trimStart;
      let previewEnd = trimEnd;
      if (plan && plan.presetId !== 'original' && plan.segments.length > 0 && clip?.type === 'video') {
        const startMs = Math.max(clip.start * 1000, plan.segments[0].startMs);
        const endMs = Math.min(clip.end * 1000, plan.segments[plan.segments.length - 1].endMs);
        const posMs = Math.round(position * 1000);
        if (endMs > startMs) {
          previewStart = startMs / 1000;
          previewEnd = endMs / 1000;
          if (posMs < startMs) {
            void videoRef.current?.setStatusAsync({ positionMillis: startMs, shouldPlay: playingRef.current,
              rate: plan.segments[0].playbackRate }).catch(() => {});
            setPlayhead(timelineAtSource(clips, state.currentClip, previewStart, speed));
            return;
          }
          if (!status.didJustFinish && posMs < endMs - 50) {
            setPlayhead(timelineAtSource(clips, state.currentClip, position, speed));
            return;
          }
        }
      }
      const endsBeforeSource = !status.durationMillis || previewEnd * 1000 < status.durationMillis - 50;
      const nativeLoopActive = webNativeLoop && !endsBeforeSource;
      if (nativeLoopActive && playingRef.current) {
        const previous = webLoopPositionRef.current;
        if (previous !== null && previous > previewEnd - 0.75 && position < previewStart + 0.75 && position < previous - 0.5) {
          setPlaybackCycle((value) => value + 1);
        }
        webLoopPositionRef.current = position;
      }
      const loopAtEnd = playingRef.current && (status.didJustFinish ||
        (status.isPlaying && position >= previewEnd - 0.05 && (endsBeforeSource || previewStart > 0.05)));
      if (loopAtEnd) {
        if (nativeLoopActive) {
          if (status.didJustFinish) {
            const media = webVideoElement(videoRef.current);
            if (media) {
              media.loop = true;
              media.currentTime = previewStart;
              void media.play().catch(() => {});
            }
          }
          return;
        }
        if (mixedPost && beatPostPreview.current) {
          const next = clips[state.currentClip + 1];
          if (!next) {
            beatPostPreview.current = false;
            playingRef.current = false;
            setPlaying(false);
            void videoRef.current?.pauseAsync().catch(() => {});
            return;
          }
          const needsNewPlayer = multiTrackOpen || clip?.uri !== next.uri;
          resumePositionRef.current = needsNewPlayer ? next.start : null;
          resumeWasPlayingRef.current = needsNewPlayer;
          state.setCurrentClip(state.currentClip + 1);
          setPlaying(true);
          if (!needsNewPlayer) void videoRef.current?.setStatusAsync({ positionMillis: Math.round(next.start * 1000), shouldPlay: true }).catch(() => {});
          return;
        }
        if (mixedPost) {
          setPlaying(true);
          setPlaybackCycle((value) => value + 1);
          setPlayhead(timelineStartOf(clips, state.currentClip, speed));
          void videoRef.current?.setStatusAsync({ positionMillis: previewStart * 1000, shouldPlay: true }).catch(() => {});
          return;
        }
        const nextIndex = state.currentClip + 1 < clips.length ? state.currentClip + 1 : 0;
        if (nextIndex !== state.currentClip) {
          // A new source (or timeline player) must load before it can seek.
          const next = clips[nextIndex];
          const nextPlan = next?.type === 'video' && !storySelected
            ? autoCutForClip(autoCutOpen ? autoCutPreviewPlan : state.autoCutPlan, next.id) : null;
          const target = next?.type === 'video'
            ? Math.max(0, next.start * 1000, nextPlan?.segments[0]?.startMs ?? 0) : 0;
          const needsNewPlayer = next?.type === 'video' && (multiTrackOpen || clip?.uri !== next.uri);
          resumePositionRef.current = needsNewPlayer ? target / 1000 : null;
          resumeWasPlayingRef.current = Boolean(needsNewPlayer);
          state.setCurrentClip(nextIndex);
          setPlaying(true);
          if (nextIndex === 0) setPlaybackCycle((value) => value + 1);
          if (next?.type === 'video' && !needsNewPlayer) {
            void videoRef.current?.setStatusAsync({ positionMillis: target, shouldPlay: true }).catch(() => {});
          }
          return;
        }
        setPlaying(true);
        setPlaybackCycle((value) => value + 1);
        setPlayhead(timelineStartOf(clips, state.currentClip, speed));
        void videoRef.current?.setStatusAsync({ positionMillis: previewStart * 1000, shouldPlay: true }).catch(() => {});
        return;
      }
      // Loading, buffering and loop seeks can report isPlaying=false without a pause request.
      setPlayhead(timelineAtSource(clips, state.currentClip, Math.max(trimStart, position), speed));
    },
    [autoCutOpen, autoCutPreviewPlan, clip, clips, currentClip, freezePlayback, mixedPost, multiTrackOpen, playbackKey, reversePlayback, setPlayhead, speed, storySelected, trimEnd, trimStart, webNativeLoop]
  );

  useEffect(() => {
    // Chrome fires timeupdate about every 250 ms. Poll the element while playing
    // so trim ends restart on time and full clips drive the playhead smoothly.
    if (Platform.OS !== 'web' || !appActive || !playing || !clip || clip.type !== 'video' ||
      clip.speedCurve || manualPreviewActive) return;
    const timer = setInterval(() => {
      const media = webVideoElement(videoRef.current);
      if (!media) return;
      const status = webVideoStatus(media);
      if (status) onPlaybackStatus(status);
    }, 40);
    return () => clearInterval(timer);
  }, [appActive, clip?.id, clip?.speedCurve, clip?.type, manualPreviewActive, onPlaybackStatus, playing]);

  useEffect(() => {
    const player = videoRef.current;
    if (!appActive || !clip?.speedCurve || !player) return;
    const controller = createCurveRateController((rate) => player.setRateAsync(rate, true), () => {
      setPlaying(false);
      void player.pauseAsync().catch(() => {});
      setError('Could not preview this speed curve.');
    });
    curveRateController.current = controller;
    const stop = Platform.OS === 'web' && playing ? startCurveStatusPolling(async () => {
      const status = await player.getStatusAsync();
      if (videoRef.current === player) onPlaybackStatus(status);
    }, () => { setPlaying(false); setError('Could not preview this speed curve.'); }) : undefined;
    return () => {
      stop?.();
      controller.dispose();
      if (curveRateController.current === controller) curveRateController.current = null;
    };
  }, [appActive, clip?.id, clip?.speedCurve, multiTrackOpen, onPlaybackStatus, playing, postPreview, step]);

  // ExoPlayer cannot play backward or hold one frame. Step manual preview clips on the
  // timeline, seek reversed clips to each source frame, and keep freeze frames still.
  useEffect(() => {
    if (!manualPreviewActive || !clip || clip.type !== 'video') return;
    const player = videoRef.current;
    if (!player) return;
    const state = useEditorStore.getState();
    const clipStart = timelineStartOf(state.clips, state.currentClip, state.speed);
    const duration = Math.max(0.001, clipOutputDuration(clip, state.speed));
    const clipEnd = clipStart + duration;
    const startPlayhead = state.playhead < clipStart || state.playhead >= clipEnd - 0.001 ? clipStart : state.playhead;
    const startWall = Date.now();
    let stopped = false;
    let seeking = false;
    let lastSource = Number.NaN;
    void player.pauseAsync().catch(() => {});
    const tick = () => {
      if (stopped) return;
      const current = useEditorStore.getState();
      if (!appActiveRef.current || !playingRef.current || current.clips[current.currentClip]?.id !== clip.id) return;
      const local = startPlayhead - clipStart + (Date.now() - startWall) / 1000;
      if (local >= duration - 0.001) {
        stopped = true;
        clearInterval(timer);
        const nextIndex = current.currentClip + 1 < current.clips.length ? current.currentClip + 1 : 0;
        const next = current.clips[nextIndex];
        if (!next) return;
        if (nextIndex === current.currentClip) {
          current.setPlayhead(clipStart);
          setPlaybackCycle((value) => value + 1);
          return;
        }
        const nextTarget = next.type === 'video' ? sourceForClipTime(next, 0, current.speed) : 0;
        resumePositionRef.current = nextTarget;
        resumeWasPlayingRef.current = true;
        current.setCurrentClip(nextIndex);
        setPlaying(true);
        if (next.type === 'video' && !next.reverse && !next.freezeFrameUri && clip.uri === next.uri) {
          void player.setStatusAsync({ positionMillis: Math.round(nextTarget * 1000), shouldPlay: true }).catch(() => {});
        }
        return;
      }
      current.setPlayhead(clipStart + local);
      if (seeking || clip.freezeFrameUri) return;
      const source = sourceForClipTime(clip, local, current.speed);
      if (Math.abs(source - lastSource) < 0.002) return;
      lastSource = source;
      seeking = true;
      void player.setStatusAsync({ positionMillis: Math.round(source * 1000), shouldPlay: false })
        .catch(() => {})
        .finally(() => { seeking = false; });
    };
    const timer = setInterval(tick, 80);
    tick();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [manualPreviewActive, clip, currentClip, playbackCycle, speed]);

  const togglePlay = useCallback(() => {
    const player = videoRef.current;
    if (resumePositionRef.current !== null) resumeWasPlayingRef.current = !playing;
    if (playing) {
      setPlaying(false);
      void player?.pauseAsync().catch(() => {});
    } else {
      setPlaying(true);
      if (!reversePlayback && !freezePlayback) void player?.playAsync().catch(() => {});
    }
  }, [playing, reversePlayback, freezePlayback]);

  const pauseVideo = useCallback(() => {
    cancelBeatPostPreview();
    resumeWasPlayingRef.current = false;
    setPlaying(false);
    void videoRef.current?.pauseAsync().catch(() => {});
  }, [cancelBeatPostPreview]);

  useEffect(() => () => {
    captionRequest.current?.abort();
    if (rotateToastTimer.current) clearTimeout(rotateToastTimer.current);
  }, []);

  // Instant rotation cycle: preview and metadata update without leaving the screen.
  const rotateVideo = useCallback(() => {
    setRotationDeg((current) => {
      const next = ((current + 90) % 360) as EditorRotation;
      setNotice(`${t.editor.rotate.label} ${next}°`);
      if (rotateToastTimer.current) clearTimeout(rotateToastTimer.current);
      rotateToastTimer.current = setTimeout(() => {
        rotateToastTimer.current = null;
        setNotice(null);
      }, 1500);
      return next;
    });
    lightHaptic();
  }, [t]);

  const openVoiceover = useCallback((fromTimeline = false) => {
    voiceFromTimeline.current = fromTimeline;
    if (!fromTimeline) voiceRecordPosition.current = 0;
    setPanel(null);
    setSelection(null);
    pauseVideo();
    voiceSnapshot.current = { uri: voiceUri, seconds: voiceDurationSec, volume: voiceVolume, start: voiceStart, sourceStart: voiceSourceStart, keepOriginalSound };
    setVoiceOpen(true);
  }, [keepOriginalSound, pauseVideo, voiceDurationSec, voiceSourceStart, voiceStart, voiceUri, voiceVolume]);

  const openCaptions = useCallback(() => {
    setPanel(null);
    setSelection(null);
    setCaptionNotice(null);
    setEditingCaption(null);
    const active = captions.find((item) => playhead >= item.start && playhead < item.end) ?? captions[0] ?? null;
    setSelectedCaptionId(active?.id ?? null);
    setCaptionsOpen(true);
  }, [captions, playhead]);

  const previewAutoCut = useCallback((preset: AutoCutPresetId) => {
    if (clip?.type !== 'video') return;
    if (preset !== 'original' && clip.speedCurve) { setError('Reset the speed curve before applying AutoCut.'); return; }
    if (preset !== 'original' && clip.reverse) { setError('Turn off Reverse before applying AutoCut.'); return; }
    const plan = buildAutoCutPlanForRange(preset, clip.start * 1000, Math.min(clip.end, clip.sourceDuration) * 1000);
    if (!plan) { setError('Choose a valid video range before using AutoCut.'); return; }
    setError(null);
    setAutoCutPreset(preset);
    setAutoCutPreviewPlan(preset === 'original' ? null : { ...plan, clipId: clip.id });
    setPlaying(true);
    // The song and timed cues must restart when the selected clip restarts.
    setPlaybackCycle((value) => value + 1);
    void videoRef.current?.setStatusAsync({ positionMillis: plan.segments[0].startMs, shouldPlay: true }).catch(() => {});
  }, [clip?.id, clip?.sourceDuration, clip?.start, clip?.end, clip?.type, clip?.speedCurve, clip?.reverse]);

  const applyAutoCut = useCallback((preset: AutoCutPresetId) => {
    if (clip?.type !== 'video') return;
    if (preset !== 'original' && clip.speedCurve) { setError('Reset the speed curve before applying AutoCut.'); return; }
    if (preset !== 'original' && clip.reverse) { setError('Turn off Reverse before applying AutoCut.'); return; }
    const plan = buildAutoCutPlanForRange(preset, clip.start * 1000, Math.min(clip.end, clip.sourceDuration) * 1000);
    if (!plan) { setError('Choose a valid video range before using AutoCut.'); return; }
    setAutoCutPlan(preset === 'original' ? null : { ...plan, clipId: clip.id });
    setAutoCutPreset(preset);
    setAutoCutOpen(false);
    // Playback stays looping; restart from the first segment so the cut starts at once.
    if (clip?.type === 'video') {
      setPlaying(true);
      setPlaybackCycle((value) => value + 1);
      const positionMillis = preset === 'original' ? Math.round(clip.start * 1000) : plan.segments[0]?.startMs ?? 0;
      void videoRef.current?.setStatusAsync({ positionMillis, shouldPlay: true }).catch(() => {});
    }
  }, [clip?.id, clip?.sourceDuration, clip?.start, clip?.end, clip?.type, clip?.speedCurve, setAutoCutPlan]);

  const resetAutoCut = useCallback(() => {
    autoCutRequest.current?.abort();
    autoCutRequest.current = null;
    setAutoCutAnalyzing(false);
    setBeatCandidate(null);
    setBeatPreviewActive(false);
    setAutoCutPlan(null);
    setAutoCutPreset('original');
    setAutoCutOpen(false);
  }, [setAutoCutPlan]);

  const openAutoCut = useCallback(() => {
    cancelBeatPostPreview();
    closeCanvasSheet();
    autoCutRequest.current?.abort();
    autoCutRequest.current = null;
    setAutoCutAnalyzing(false);
    setBeatCandidate(null);
    setError(null);
    setAutoCutPreset(autoCutPlan?.presetId ?? 'original');
    setAutoCutPreviewPlan(autoCutPlan);
    setAutoCutOpen(true);
  }, [autoCutPlan, cancelBeatPostPreview]);

  const cancelBeatAnalysis = useCallback(() => {
    autoCutRequest.current?.abort();
    autoCutRequest.current = null;
    setAutoCutAnalyzing(false);
    setBeatCandidate(null);
    setBeatPreviewActive(false);
  }, []);

  useEffect(() => () => { autoCutRequest.current?.abort(); }, []);

  const previewPhotoBeat = useCallback(async () => {
    cancelPhotoBeat();
    setPhotoBeatError(null);
    const state = useEditorStore.getState();
    const source = editorMusicStreamUrl(music);
    if (Platform.OS !== 'android') { setPhotoBeatError('Beat preview is available in the Android app.'); return; }
    if (!music || !source || music.isOriginal || music.loopToFit) { setPhotoBeatError('Choose a catalogue sound with a continuous segment to match the beat.'); return; }
    if (state.clips.length < 2 || state.clips.length > 10 || state.clips.some((item) => item.type !== 'photo')) {
      setPhotoBeatError('Choose two or more photos for the beat preview.'); return;
    }
    const sound = musicSound.current;
    if (!sound) { setPhotoBeatError('Wait for the sound to load and try again.'); return; }
    const ids = state.clips.map((item) => item.id);
    const uris = state.clips.map((item) => item.uri);
    const { startMs, durationMs } = musicWindowRef.current;
    const token = musicSoundToken.current;
    const controller = new AbortController();
    photoBeatRequest.current = controller;
    setPhotoBeatCandidate(null);
    setPhotoBeatLoading(true);
    try {
      const envelope = await readAudioEnvelope(source, startMs, durationMs);
      if (controller.signal.aborted || !mountedRef.current) return;
      const current = useEditorStore.getState();
      if (!appActiveRef.current || musicSound.current !== sound || musicSoundToken.current !== token ||
          current.clips.length !== ids.length || current.clips.some((item, index) => item.type !== 'photo' || item.id !== ids[index] || item.uri !== uris[index]) ||
          musicWindowRef.current.startMs !== startMs || musicWindowRef.current.durationMs !== durationMs) {
        throw new Error('The sound or photos changed. Try the preview again.');
      }
      const grid = detectAutoCutBeats(envelope.levels, envelope.intervalMs);
      if (!grid) throw new Error('Could not find a steady beat in this sound.');
      const boundaries = photoBeatPreviewBoundaries(grid.beatsMs.filter((beat) => beat > 0 && beat < durationMs), ids.length, durationMs);
      current.setCurrentClip(0);
      await sound.setStatusAsync({ positionMillis: startMs, shouldPlay: true });
      if (controller.signal.aborted || !mountedRef.current) return;
      const latest = useEditorStore.getState();
      if (!appActiveRef.current || musicSound.current !== sound || musicSoundToken.current !== token ||
          latest.clips.length !== ids.length || latest.clips.some((item, index) => item.type !== 'photo' || item.id !== ids[index] || item.uri !== uris[index]) ||
          musicWindowRef.current.startMs !== startMs || musicWindowRef.current.durationMs !== durationMs) {
        throw new Error('The sound or photos changed. Try the preview again.');
      }
      // Ignore stale playback updates until the player has completed the seek.
      const timing = { ids, uris, boundaries, startMs, durationMs, token };
      photoBeatPreview.current = timing;
      setPhotoBeatCandidate({ ...timing, audioId: music.id });
      setPhotoBeatActive(true);
    } catch (cause) {
      if (!controller.signal.aborted && mountedRef.current) {
        photoBeatPreview.current = null;
        setPhotoBeatActive(false);
        setPhotoBeatError(cause instanceof Error ? cause.message : 'Could not preview this sound.');
      }
    } finally {
      if (photoBeatRequest.current === controller) {
        photoBeatRequest.current = null;
        if (mountedRef.current) setPhotoBeatLoading(false);
      }
    }
  }, [cancelPhotoBeat, music]);

  useEffect(() => {
    if (!templatesOpen || !appActive || !photoMode || storySelected) cancelPhotoBeat();
  }, [appActive, cancelPhotoBeat, photoMode, storySelected, templatesOpen]);

  useEffect(() => { cancelPhotoBeat(); setPhotoBeatError(null); }, [cancelPhotoBeat, music?.id, music?.previewUrl, musicWindow.startTime, musicWindow.duration]);

  useEffect(() => () => { photoBeatRequest.current?.abort(); photoBeatPreview.current = null; }, []);

  const matchesPhotoBeat = (timing: PhotoBeatTiming | null) =>
    Boolean(timing && music && !music.isOriginal && !music.loopToFit && timing.audioId === music.id &&
      timing.startMs === Math.round(musicWindow.startTime * 1000) &&
      timing.durationMs === Math.round(musicWindow.duration * 1000) &&
      clips.length === timing.ids.length &&
      clips.every((item, index) => item.type === 'photo' && item.id === timing.ids[index] && item.uri === timing.uris[index]));
  const savedPhotoBeat = matchesPhotoBeat(appliedPhotoBeat) ? appliedPhotoBeat : null;
  const readyPhotoBeat = matchesPhotoBeat(photoBeatCandidate) ? photoBeatCandidate : null;

  const beatSyncAffectsTimedEdits = useCallback((state: ReturnType<typeof useEditorStore.getState>, before: EditorClip[], after: EditorClip[]) => {
    let originalStart = 0;
    let firstRemoved = Infinity;
    for (let index = 0; index < before.length; index += 1) {
      if (!after[index] || after[index].id !== before[index].id || after[index].start !== before[index].start) return true;
      if (after[index].end < before[index].end - 0.000001) {
        firstRemoved = originalStart + clipOutputDuration(after[index], state.speed);
        break;
      }
      originalStart += clipOutputDuration(before[index], state.speed);
    }
    if (!Number.isFinite(firstRemoved)) return false;
    const { captions: lines, soundCues: cues, videoOverlays: layers, voiceUri: voice, voiceStart: start, voiceDurationSec: duration } = beatTimedEdits.current;
    return state.texts.some((item) => item.end > firstRemoved) || state.stickers.some((item) => item.end > firstRemoved) ||
      lines.some((item) => item.end > firstRemoved) || layers.some((item) => item.end > firstRemoved) ||
      cues.some((item) => item.startMs + (item.durationMs ?? TIMELINE_SOUND_EFFECTS[item.soundId].durationMs) > firstRemoved * 1000) ||
      Boolean(voice && start + duration > firstRemoved);
  }, []);

  const previewBeatSync = useCallback(async () => {
    cancelBeatAnalysis();
    setAutoCutPreset('beat_15s');
    setAutoCutPreviewPlan(null);
    const state = useEditorStore.getState();
    const source = editorMusicStreamUrl(music);
    if (Platform.OS !== 'android') { setError('Beat sync is available in the Android app.'); return; }
    if (!music || !source) { setError('Choose a sound before using beat sync.'); return; }
    if (state.autoCutPlan) { setError('Reset the current AutoCut before using beat sync.'); return; }
    if (state.clips.length === 0 || state.clips.some((item) => item.type !== 'video')) {
      setError('Choose a video timeline for beat sync.'); return;
    }
    const startMs = musicWindowRef.current.startMs;
    const windowDurationMs = musicWindowRef.current.durationMs;
    const musicKey = JSON.stringify(music);
    const availableMs = music.trackDuration != null ? Math.max(0, music.trackDuration * 1000 - startMs) : 15000;
    const durationMs = Math.floor(Math.min(15000, musicWindowRef.current.durationMs, availableMs, timelineDuration(state.clips, state.speed) * 1000));
    if (durationMs < 2000) { setError('Choose a sound segment at least two seconds long.'); return; }
    const controller = new AbortController();
    autoCutRequest.current = controller;
    setAutoCutAnalyzing(true);
    setAutoCutPreviewPlan(null);
    setError(null);
    try {
      const result = await analyzeAutoCutSong(state.clips.map((item) => ({ clip: item, speed: effectiveClipSpeed(item, state.speed) })),
        source, startMs, durationMs, readAudioEnvelope, controller.signal);
      const current = useEditorStore.getState();
      if (controller.signal.aborted || !mountedRef.current) return;
      if (current.clips !== state.clips || current.speed !== state.speed || current.autoCutPlan !== state.autoCutPlan) {
        setError('The timeline changed. Select beat sync again.'); return;
      }
      if (JSON.stringify(beatMusicRef.current) !== musicKey || musicWindowRef.current.startMs !== startMs ||
          musicWindowRef.current.durationMs !== windowDurationMs) {
        setError('The sound changed. Select beat sync again.'); return;
      }
      if (beatSyncAffectsTimedEdits(current, state.clips, result.clips)) {
        setError('Beat sync would shift timed edits. Apply it before adding text, captions, overlays or voiceover.'); return;
      }
      setBeatCandidate({ source: state.clips, clips: result.clips, speed: state.speed, plan: state.autoCutPlan, musicKey, startMs, windowDurationMs });
      setAutoCutPreset('beat_15s');
      setPlaying(false);
      void videoRef.current?.pauseAsync().catch(() => {});
      void musicSound.current?.pauseAsync().catch(() => {});
      setBeatPreviewActive(true);
      setBeatPreviewKey((value) => value + 1);
    } catch (error) {
      if (!controller.signal.aborted && mountedRef.current) setError(error instanceof Error ? error.message : 'Could not analyze this sound.');
    } finally {
      if (autoCutRequest.current === controller) {
        autoCutRequest.current = null;
        if (mountedRef.current) setAutoCutAnalyzing(false);
      }
    }
  }, [beatSyncAffectsTimedEdits, cancelBeatAnalysis, music]);

  const applyBeatSync = useCallback(() => {
    const candidate = beatCandidate;
    const state = useEditorStore.getState();
    if (!candidate || !music || JSON.stringify(music) !== candidate.musicKey || musicWindowRef.current.startMs !== candidate.startMs ||
        musicWindowRef.current.durationMs !== candidate.windowDurationMs ||
        state.clips !== candidate.source || state.speed !== candidate.speed || state.autoCutPlan !== candidate.plan || !appActiveRef.current) {
      setError('The sound or timeline changed. Select beat sync again.'); return;
    }
    if (beatSyncAffectsTimedEdits(state, candidate.source, candidate.clips)) {
      setError('Beat sync would shift timed edits. Apply it before adding text, captions, overlays or voiceover.'); return;
    }
    const first = candidate.clips[0];
    if (!first) return;
    captureAutoCutHistory.current?.();
    setTimelineHistoryStarted(true);
    timelineSeekVersion.current += 1;
    pendingTimelineSeek.current = null;
    const samePlayer = state.clips[state.currentClip]?.uri === first.uri;
    beatPostPreview.current = state.createType === 'post' && candidate.clips.length > 1;
    if (beatPostPreview.current) setNotice('Post shares separate slides; this previews their cut order.');
    resumePositionRef.current = samePlayer ? null : first.start;
    resumeWasPlayingRef.current = !samePlayer;
    useEditorStore.setState({ clips: candidate.clips, currentClip: 0, trimStart: first.start, trimEnd: first.end, playhead: 0, autoCutPlan: null });
    setAutoCutOpen(false);
    setBeatCandidate(null);
    setBeatPreviewActive(false);
    setPlaying(true);
    setPlaybackCycle((value) => value + 1);
    if (samePlayer) void videoRef.current?.setStatusAsync({ positionMillis: Math.round(first.start * 1000), shouldPlay: true }).catch(() => {});
  }, [beatCandidate, beatSyncAffectsTimedEdits, music]);

  useEffect(() => {
    if (drawerTab !== 'location' || panel !== 'stickers' || step !== 'edit') return;
    let cancelled = false;
    setLocationLoading(true);
    setLocationFailed(false);
    const timer = setTimeout(() => {
      void searchLocations(locationQuery).then((result) => {
        if (cancelled) return;
        setLocationResults(result.ok ? result.data : []);
        setLocationFailed(!result.ok);
        setLocationLoading(false);
      }).catch(() => {
        if (cancelled) return;
        setLocationResults([]);
        setLocationFailed(true);
        setLocationLoading(false);
      });
    }, locationQuery.trim() ? 250 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [drawerTab, panel, step, locationQuery]);

  // Adds an interactive pin (mention, poll, link, location or hashtag) as a free canvas layer.
  const addAttachmentSticker = useCallback((kind: StickerKind, label: string, emoji: string) => {
    const id = addSticker(kind, label, emoji);
    if (clip?.type === 'video') {
      const start = timelineStartOf(clips, currentClip, speed);
      setStickerSpan(id, start, start + clipSeconds);
    }
    setPanel(null);
    setSelection(null);
  }, [addSticker, clip?.type, clipSeconds, clips, currentClip, setStickerSpan, speed]);

  // Auto-CC: reads the original sound of each video clip and the voiceover, then adds timed lines with word timing.
  const generateAutoCaptions = useCallback((languageOverride?: string) => {
    if (captionStatus === 'generating') return;
    captionRequest.current?.abort();
    if (captionProgressTimer.current) { clearInterval(captionProgressTimer.current); captionProgressTimer.current = null; }
    const language = languageOverride ?? captionLanguage;
    const sources: { uri: string; duration: number; map: (start: number, end: number, words: { text: string; start: number; end: number }[]) => CaptionItem[]; label: string }[] = [];
    clips.forEach((item, index) => {
      if (item.type !== 'video') return;
      const clipStart = timelineStartOf(clips, index, speed);
      const clipEnd = clipStart + clipOutputDuration(item, speed);
      const clipSpeed = effectiveClipSpeed(item, speed);
      const sourceStart = item.start;
      const sourceEnd = Math.min(item.sourceDuration, item.end);
      const map = (t: number) => item.speedCurve
        ? timelineAtSource(clips, index, t, speed)
        : clipStart + Math.max(0, t - sourceStart) / clipSpeed;
      sources.push({
        uri: item.uri,
        duration: Math.max(item.sourceDuration, sourceEnd),
        label: 'clip',
        map: (start, end, words) => {
          const outStart = Math.max(clipStart, map(start));
          const outEnd = Math.min(clipEnd, map(end));
          if (!(outEnd > outStart)) return [];
          const mappedWords = words
            .map((word) => ({
              text: word.text,
              start: Math.max(outStart, Math.min(outEnd, map(word.start))),
              end: Math.max(outStart, Math.min(outEnd, map(word.end))),
            }))
            .filter((word) => word.end > word.start);
          return [{ ...blankCaption(captionStyle), id: 'pending', text: '', start: outStart, end: outEnd, words: mappedWords }];
        },
      });
    });
    if (voiceUri && voiceDurationSec > 0.1 && voiceSourceStart + voiceDurationSec > voiceSourceStart) {
      const voiceFrom = Math.max(0, voiceStart);
      const voiceTo = Math.min(totalSeconds, voiceStart + voiceDurationSec);
      const voiceFileEnd = voiceSourceStart + voiceDurationSec;
      const map = (t: number) => voiceFrom + (t - voiceSourceStart);
      sources.push({
        uri: voiceUri,
        duration: voiceFileEnd + 0.5,
        label: 'voiceover',
        map: (start, end, words) => {
          if (end <= voiceSourceStart || start >= voiceFileEnd) return [];
          const outStart = Math.max(voiceFrom, Math.min(voiceTo, map(Math.max(start, voiceSourceStart))));
          const outEnd = Math.min(voiceTo, Math.max(voiceFrom, map(Math.min(end, voiceFileEnd))));
          if (!(outEnd > outStart)) return [];
          const mappedWords = words
            .map((word) => ({
              text: word.text,
              start: Math.max(outStart, Math.min(outEnd, map(Math.max(word.start, voiceSourceStart)))),
              end: Math.max(outStart, Math.min(outEnd, map(Math.min(word.end, voiceFileEnd)))),
            }))
            .filter((word) => word.end > word.start);
          return [{ ...blankCaption(captionStyle), id: 'pending', text: '', start: outStart, end: outEnd, words: mappedWords }];
        },
      });
    }
    if (!sources.length) {
      setCaptionStatus('error');
      setCaptionError(t.editor.captions.noSpeech);
      return;
    }
    const controller = new AbortController();
    captionRequest.current = controller;
    setCaptionError(null);
    setCaptionNotice(null);
    setSelectedCaptionId(null);
    setEditingCaption(null);
    setCaptionStatus('generating');
    setCaptionProgress(5);
    captionProgressTimer.current = setInterval(() => {
      setCaptionProgress((value) => (value >= 92 ? value : Math.min(92, value + 3 + Math.round(Math.random() * 5))));
    }, 400);
    void Promise.allSettled(sources.map((source) => transcribeCaptions(source.uri, source.duration, controller.signal, language)))
      .then((results) => {
        if (controller.signal.aborted) return;
        const items: CaptionItem[] = [];
        const errors: unknown[] = [];
        let detected: string | null = null;
        results.forEach((result, sourceIndex) => {
          if (result.status === 'rejected') { errors.push(result.reason); return; }
          if (!detected && result.value.language && result.value.language !== 'auto') detected = result.value.language;
          const source = sources[sourceIndex];
          for (const cue of result.value.cues) {
            const mapped = source.map(cue.start, cue.end, cue.words);
            for (const entry of mapped) {
              items.push({
                ...entry,
                id: `caption-auto-${Date.now()}-${items.length}`,
                text: cue.text,
                start: Math.round(Math.max(0, entry.start) * 100) / 100,
                end: Math.round(Math.min(totalSeconds, Math.max(entry.start + 0.3, entry.end)) * 100) / 100,
              });
            }
          }
        });
        if (!items.length) {
          const speechError = errors.find((error) => error instanceof CaptionTranscribeError && error.code === 'no_speech');
          if (errors.length && !speechError) throw errors[0];
          throw new CaptionTranscribeError('no_speech', 'No speech was found in this clip.');
        }
        items.sort((a, b) => a.start - b.start);
        const trimmed = items.slice(0, 60).map((item) => applyCaptionStyle({
          ...item,
          start: Math.round(item.start * 10) / 10,
          end: Math.round(item.end * 10) / 10,
        }, captionStyle));
        setCaptions(trimmed);
        if (detected) setCaptionLanguage(detected);
        setSelectedCaptionId(trimmed[0]?.id ?? null);
        setCaptionProgress(100);
        setCaptionStatus('ready');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCaptionStatus('error');
        const details = error as { code?: string; status?: number };
        const code = error instanceof CaptionTranscribeError
          ? error.code
          : details.code === 'too_large' || details.status === 413
            ? 'too_large'
            : '';
        setCaptionError(
          code === 'too_large'
            ? t.editor.captions.tooLarge
            : code === 'no_speech'
              ? t.editor.captions.noSpeech
              : code === 'sign_in'
                ? t.editor.captions.signIn
                : code === 'unconfigured'
                  ? t.editor.captions.unconfigured
                  : code === 'unavailable'
                    ? t.editor.captions.unavailable
                    : t.editor.captions.error
        );
      })
      .finally(() => {
        if (captionProgressTimer.current) { clearInterval(captionProgressTimer.current); captionProgressTimer.current = null; }
        if (captionRequest.current === controller) captionRequest.current = null;
      });
  }, [captionLanguage, captionStatus, captionStyle, clips, speed, t, totalSeconds, voiceDurationSec, voiceSourceStart, voiceStart, voiceUri]);

  useEffect(() => () => { if (captionProgressTimer.current) clearInterval(captionProgressTimer.current); }, []);

  const previewSoundTrim = useCallback((seconds: number) => {
    const safe = musicSegmentSelection(music?.trackDuration, seconds, musicSegmentSeconds).startTime;
    setTrimOffset(safe);
    void musicSound.current?.setPositionAsync(Math.round(safe * 1000)).catch(() => {});
  }, [music?.trackDuration, musicSegmentSeconds]);

  const useSoundTrim = useCallback(() => {
    setMusic((current) => {
      if (!current) return current;
      const selection = musicSegmentSelection(current.trackDuration, trimOffset, musicSegmentSeconds);
      return { ...current, ...selection, trimStart: selection.startTime, trimDuration: selection.duration };
    });
    setSoundView('list');
  }, [trimOffset, musicSegmentSeconds]);

  const openVideoTool = useCallback(
    (tool: VideoTool) => {
      setMoreOpen(false);
      setVideoSizeOpen(false);
      setPanel(null);
      setSelection(null);
      setError(null);
      // Trim and Split hold the frame they edit; every other tool keeps playback running.
      if (tool === 'trim' || tool === 'split') pauseVideo();
      setVideoTool(tool);
    },
    [pauseVideo]
  );

  // Move the paused preview to any point of the finished timeline.
  const seekTimeline = useCallback((time: number, preservePlayback = false) => {
    const state = useEditorStore.getState();
    const total = timelineDuration(state.clips, state.speed);
    const targetTime = clampNumber(time, 0, total);
    const index = clipIndexAtTime(state.clips, targetTime, state.speed);
    const target = state.clips[index];
    if (!target) return;
    const source = sourceAtTimeline(state.clips, targetTime, state.speed).source;
    const version = ++timelineSeekVersion.current;
    const at = targetTime >= total - 0.001 ? Math.max(target.start, target.end - 0.05) : clampNumber(source, target.start, target.end);
    if (!preservePlayback) pauseVideo();
    if (index !== state.currentClip) {
      // The next clip seeks after its player mounts, never through the old ref.
      resumePositionRef.current = at;
      resumeWasPlayingRef.current = preservePlayback && playingRef.current;
      state.setCurrentClip(index);
    } else if (target.type === 'video') {
      const player = videoRef.current;
      if (player) {
        pendingTimelineSeek.current = { version, positionMs: at * 1000, player };
        if (!timelineSeekInFlight.current) {
          timelineSeekInFlight.current = true;
          void (async () => {
            try {
              while (pendingTimelineSeek.current && appActiveRef.current && mountedRef.current) {
                const request = pendingTimelineSeek.current;
                pendingTimelineSeek.current = null;
                if (request.version !== timelineSeekVersion.current || videoRef.current !== request.player) continue;
                let timer: ReturnType<typeof setTimeout> | undefined;
                try {
                  await Promise.race([
                    request.player.setPositionAsync(request.positionMs).catch(() => {}),
                    new Promise<void>((resolve) => { timer = setTimeout(resolve, 1500); }),
                  ]);
                } finally { clearTimeout(timer); }
              }
            } finally { timelineSeekInFlight.current = false; }
          })();
        }
      }
    }
    useEditorStore.getState().setPlayhead(targetTime);
  }, [pauseVideo]);

  const curveSession = useCurveSpeedSession(supportsSpeedCurve() && !storySelected, clips, currentClip, speed, playhead,
    seekTimeline, () => setError('Could not restore the previous speed edit.'));

  const nudgeTrim = useCallback(
    (edge: 'start' | 'end', direction: 1 | -1) => {
      if (!clip) return;
      const delta = TRIM_STEP_SECONDS * direction;
      if (edge === 'start') trimActiveClip(clip.start + delta, trimEnd);
      else trimActiveClip(trimStart, clip.end + delta);
    },
    [clip, trimActiveClip, trimEnd, trimStart]
  );

  // Trim handles read the latest values through refs, so a drag always starts from the current range.
  const trimInfoRef = useRef({ start: 0, end: 0, sourceDuration: 1 });
  trimInfoRef.current = {
    start: trimStart,
    end: trimEnd,
    sourceDuration: Math.max(MIN_CLIP_SECONDS, clip?.sourceDuration ?? 1),
  };
  const trimBarWidth = useRef(1);
  const trimDragOrigin = useRef({ start: 0, end: 0 });
  const trimStartPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderRelease: () => setHistoryGesture(false),
        onPanResponderTerminate: () => setHistoryGesture(false),
        onPanResponderGrant: () => {
          setHistoryGesture(true);
          trimDragOrigin.current = { start: trimInfoRef.current.start, end: trimInfoRef.current.end };
        },
        onPanResponderMove: (_event, gesture) => {
          const info = trimInfoRef.current;
          const delta = (gesture.dx / Math.max(1, trimBarWidth.current)) * info.sourceDuration;
          trimActiveClip(
            clampNumber(trimDragOrigin.current.start + delta, 0, info.end - MIN_CLIP_SECONDS),
            info.end
          );
        },
      }),
    [trimActiveClip]
  );
  const trimEndPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderRelease: () => setHistoryGesture(false),
        onPanResponderTerminate: () => setHistoryGesture(false),
        onPanResponderGrant: () => {
          setHistoryGesture(true);
          trimDragOrigin.current = { start: trimInfoRef.current.start, end: trimInfoRef.current.end };
        },
        onPanResponderMove: (_event, gesture) => {
          const info = trimInfoRef.current;
          const delta = (gesture.dx / Math.max(1, trimBarWidth.current)) * info.sourceDuration;
          trimActiveClip(
            info.start,
            clampNumber(trimDragOrigin.current.end + delta, info.start + MIN_CLIP_SECONDS, info.sourceDuration)
          );
        },
      }),
    [trimActiveClip]
  );

  // While Trim or Split is open, keep the paused preview on the chosen frame.
  useEffect(() => {
    if (videoTool !== 'trim' && videoTool !== 'split') return;
    const state = useEditorStore.getState();
    const active = state.clips[state.currentClip];
    if (active?.type !== 'video') return;
    const seconds =
      videoTool === 'trim'
        ? state.trimStart
        : clampNumber(
            sourceAtTimeline(state.clips, state.playhead, state.speed).source,
            active.start,
            active.end
          );
    void videoRef.current?.setPositionAsync(seconds * 1000).catch(() => {});
    const timer = setTimeout(() => {
      void videoRef.current?.setPositionAsync(seconds * 1000).catch(() => {});
    }, 120);
    return () => clearTimeout(timer);
  }, [videoTool, trimStart, trimEnd, playhead, currentClip]);

  const splitBusyRef = useRef(false);
  const split = useCallback(async (): Promise<'ok' | 'edge' | 'unavailable'> => {
    if (splitBusyRef.current) return 'unavailable';
    splitBusyRef.current = true;
    try {
      const before = useEditorStore.getState();
      const source = before.clips[before.currentClip];
      if (!source) return 'unavailable';
      if (playingRef.current || playing) {
        const player = videoRef.current;
        if (!player || timelineSeekInFlight.current || pendingTimelineSeek.current) {
          setError('Could not read the video position. Try again.');
          return 'unavailable';
        }
        const seekVersion = timelineSeekVersion.current;
        playingRef.current = false;
        setPlaying(false);
        const position = await pauseForSplit(() => player.pauseAsync(), () => {
          const current = useEditorStore.getState();
          return mountedRef.current && appActiveRef.current && videoRef.current === player &&
            current.clips[current.currentClip] === source && current.speed === before.speed &&
            timelineSeekVersion.current === seekVersion;
        });
        if (position === null) {
          setError('Could not read the video position. Try again.');
          return 'unavailable';
        }
        const current = useEditorStore.getState();
        const at = clampNumber(position, source.start, source.end);
        current.setPlayhead(timelineAtSource(current.clips, current.currentClip, at, current.speed));
      }
      if (!splitAtPlayhead()) {
        setError('Move the playhead inside the clip to split it.');
        return 'edge';
      }
      const after = useEditorStore.getState();
      const parts = after.clips.slice(after.currentClip - 1, after.currentClip + 1);
      playingRef.current = false;
      pauseVideo();
      const rightClip = after.clips[after.currentClip];
      resumePositionRef.current = rightClip ? sourceForClipTime(rightClip, 0, after.speed) : null;
      resumeWasPlayingRef.current = false;
      setSlideFilters((previous) => inheritClipFilter(previous, source.id, parts.map((part) => part.id)));
      setError(null);
      return 'ok';
    } finally {
      splitBusyRef.current = false;
    }
  }, [pauseVideo, playing, splitAtPlayhead]);

  const removeClipById = useCallback((id: string): boolean => {
    const before = useEditorStore.getState();
    if (before.clips[before.currentClip]?.id !== id || before.clips.length <= 1) return false;
    playingRef.current = false;
    pauseVideo();
    timelineSeekVersion.current += 1;
    pendingTimelineSeek.current = null;
    if (!discardClip(before.currentClip)) return false;
    const after = useEditorStore.getState();
    const nextClip = after.clips[after.currentClip];
    resumePositionRef.current = nextClip ? sourceForClipTime(nextClip, 0, after.speed) : null;
    resumeWasPlayingRef.current = false;
    setError(null);
    return true;
  }, [discardClip, pauseVideo]);

  const reorderClipAt = useCallback((from: number, to: number) => {
    const before = useEditorStore.getState();
    if (from === to || from < 0 || to < 0 || from >= before.clips.length || to >= before.clips.length) return;
    playingRef.current = false;
    pauseVideo();
    timelineSeekVersion.current += 1;
    pendingTimelineSeek.current = null;
    before.reorderClip(from, to);
    const after = useEditorStore.getState();
    resumePositionRef.current = after.clips[after.currentClip]?.start ?? null;
    resumeWasPlayingRef.current = false;
    setError(null);
  }, [pauseVideo]);

  const openClipSpeed = useCallback(async (): Promise<string | null> => {
    const before = useEditorStore.getState();
    const source = before.clips[before.currentClip];
    if (!source || source.type !== 'video') return 'Select a video clip first.';
    if (before.autoCutPlan && before.autoCutPlan.presetId !== 'original') return 'Reset AutoCut before changing speed.';
    if (timelineSeekInFlight.current || pendingTimelineSeek.current) return 'Wait for the video to finish seeking.';
    const player = videoRef.current;
    if (!player) return 'Could not read the video position. Try again.';
    const version = timelineSeekVersion.current;
    playingRef.current = false;
    setPlaying(false);
    const position = await pauseForSplit(() => player.pauseAsync(), () => {
      const current = useEditorStore.getState();
      return mountedRef.current && appActiveRef.current && player === videoRef.current &&
        current.clips[current.currentClip] === source && current.speed === before.speed && timelineSeekVersion.current === version;
    });
    if (position === null) return 'Could not read the video position. Try again.';
    const current = useEditorStore.getState();
    const at = clampNumber(position, source.start, source.end);
    current.setPlayhead(timelineAtSource(current.clips, current.currentClip, at, current.speed));
    return null;
  }, []);

  const changeClipSpeed = useCallback((id: string, value: number): boolean => {
    const state = useEditorStore.getState();
    const current = state.clips[state.currentClip];
    if (!current || current.id !== id || !Number.isFinite(value) || value < 0.25 || value > 4) return false;
    const combined = state.speed * (current.initialSpeed ?? 1) * value;
    if (combined < 0.25 || combined > 4) return false;
    return state.setActiveClipSpeed(id, value);
  }, []);

  const changeClipReverse = useCallback((id: string, reverse: boolean): boolean => {
    const state = useEditorStore.getState();
    const current = state.clips[state.currentClip];
    if (!current || current.id !== id || current.type !== 'video' || isFreezeFrameClip(current)) return false;
    if (reverse && current.speedCurve) { setError('Reset the speed curve before reversing this clip.'); return false; }
    const plan = autoCutForClip(autoCutOpen ? autoCutPreviewPlan : autoCutPlan, current.id);
    if (reverse && plan && plan.presetId !== 'original') { setError('Reset AutoCut before reversing this clip.'); return false; }
    if (!state.setActiveClipReverse(id, reverse)) { setError('Could not change the clip direction.'); return false; }
    setError(null);
    return true;
  }, [autoCutOpen, autoCutPreviewPlan, autoCutPlan]);
  const changeClipTimeEffect = useCallback((id: string, effect: TimeEffectId | null): boolean => {
    const state = useEditorStore.getState();
    const current = state.clips[state.currentClip];
    if (!current || current.id !== id || current.type !== 'video' || isFreezeFrameClip(current)) return false;
    if (!state.setActiveClipTimeEffect(id, effect)) { setError('Could not change the clip time effect.'); return false; }
    setError(null);
    return true;
  }, []);


  const addFreezeFrameAtPlayhead = useCallback(async (): Promise<void> => {
    if (busy || freezeBusy) return;
    const state = useEditorStore.getState();
    const current = state.clips[state.currentClip];
    if (!current || current.type !== 'video' || isFreezeFrameClip(current)) {
      setError('Select a video clip to add a freeze frame.');
      return;
    }
    const plan = autoCutForClip(autoCutOpen ? autoCutPreviewPlan : autoCutPlan, current.id);
    if (plan && plan.presetId !== 'original') {
      setError('Reset AutoCut before adding a freeze frame.');
      return;
    }
    const source = sourceAtTimeline(state.clips, state.playhead, state.speed).source;
    const frameTime = Math.max(current.start, Math.min(source, Math.max(current.start, current.end - 0.05)));
    pauseVideo();
    setFreezeBusy(true);
    setError(null);
    try {
      const frame = await VideoThumbnails.getThumbnailAsync(current.uri, { time: Math.round(frameTime * 1000) });
      if (!mountedRef.current) return;
      const latest = useEditorStore.getState();
      if (latest.clips[latest.currentClip]?.id !== current.id) {
        setError('The active clip changed while the frame loaded.');
        return;
      }
      const index = latest.addFreezeFrame(current.id, source, frame.uri, freezeDuration);
      if (index < 0) {
        setError('Could not add the freeze frame. The timeline may be full.');
        return;
      }
      const newClip = useEditorStore.getState().clips[index];
      if (newClip) setSlideFilters((previous) => inheritClipFilter(previous, current.id, [newClip.id]));
      setVideoTool(null);
      setNotice('Freeze frame added.');
    } catch {
      if (mountedRef.current) setError('Could not add the freeze frame.');
    } finally {
      if (mountedRef.current) setFreezeBusy(false);
    }
  }, [autoCutOpen, autoCutPreviewPlan, autoCutPlan, busy, freezeBusy, freezeDuration, pauseVideo]);

  const changeClipAnimation = useCallback((id: string, animation: NonNullable<typeof clip>['animation']): boolean => {
    const state = useEditorStore.getState();
    const current = state.clips[state.currentClip];
    if (!current || current.id !== id || current.type !== 'video') return false;
    if (!state.setActiveClipAnimation(id, animation ?? 'None')) {
      setError('Could not change the clip animation.');
      return false;
    }
    setError(null);
    return true;
  }, []);

  const changeClipMirror = useCallback((id: string, axis: 'x' | 'y', mirrored: boolean): boolean => {
    const state = useEditorStore.getState();
    const current = state.clips[state.currentClip];
    if (!current || current.id !== id || current.type !== 'video') return false;
    if (!state.setActiveClipMirror(id, axis, mirrored)) {
      setError('Could not flip this clip.');
      return false;
    }
    setError(null);
    return true;
  }, []);

  const remove = useCallback(() => {
    const state = useEditorStore.getState();
    const id = state.clips[state.currentClip]?.id;
    if (!id || !removeClipById(id)) setError('A timeline needs at least one clip.');
  }, [removeClipById]);

  const onDuplicateClip = useCallback(() => {
    const source = useEditorStore.getState().clips[currentClip];
    if (!source || !duplicateClip(currentClip)) {
      setError('Could not duplicate the clip.');
      return;
    }
    const after = useEditorStore.getState();
    const copy = after.clips[after.currentClip];
    if (copy) setSlideFilters((previous) => inheritClipFilter(previous, source.id, [copy.id]));
    setError(null);
  }, [currentClip, duplicateClip]);

  const onAddText = useCallback(() => {
    if (!editorFontsReady) return;
    setTextSheetVisible(true);
    animateCanvasLayout();
    setTextPanel('font');
    setPanel(null);
    const slot = useEditorStore.getState().texts.find((item) => item.id.startsWith('template-text-') && !item.text && item.start <= playhead && playhead < item.end);
    const id = slot?.id ?? addText({ text: '', font: 'Classic', color: lastTextColor.current, background: false, backgroundStyle: 'none', align: 'center' }, 'slide');
    const existing = useEditorStore.getState().texts.find((item) => item.id === id);
    textEditStart.current = { id, isNew: !slot, snapshot: existing ? { ...existing } : null };
    setSelection({ kind: 'text', id });
    setEditingTextId(id);
    // Keep the exact playback state: playing stays playing, paused stays paused.
  }, [addText, animateCanvasLayout, editorFontsReady, playhead]);

  const startTextEdit = useCallback((item: TextOverlay) => {
    if (!editorFontsReady) return;
    setTextSheetVisible(true);
    animateCanvasLayout();
    setTextPanel('font');
    setPanel(null);
    setLongPressOverlay(null);
    textEditStart.current = { id: item.id, isNew: false, snapshot: { ...item } };
    setSelection({ kind: 'text', id: item.id });
    // Keep the exact position, size and rotation relative to the picture.
    setEditingTextId(item.id);
    // Keep the exact playback state: playing stays playing, paused stays paused.
  }, [animateCanvasLayout, editorFontsReady]);

  // One picker serves adding and replacing. A new sticker lands centre picture as a free layer;
  // there is no sticker mode, box, Remove or Done step.
  const onPickSticker = useCallback(
    (emoji: string, label: string, art?: boolean, stickerKind?: StickerKind) => {
      const kind: StickerKind = stickerKind ?? 'Emoji';
      if (replaceStickerId) {
        // Replace keeps the exact position, size and rotation of the old sticker.
        updateSticker(replaceStickerId, { kind, label, emoji, ...(art ? { art: true } : {}) });
        if (isImageStickerValue(emoji)) updateSticker(replaceStickerId, { kind: 'GIF' });
        setReplaceStickerId(null);
        setPanel(null);
        setSelection(null);
        return;
      }
      const id = addSticker(kind, label, emoji);
      if (isImageStickerValue(emoji)) updateSticker(id, { kind: 'GIF', ...(art ? { art: true } : {}) });
      // Both photos and videos keep stickers on the selected slide.
      if (clip?.type === 'video') {
        const start = timelineStartOf(clips, currentClip, speed);
        setStickerSpan(id, start, start + clipSeconds);
      }
      setPanel(null);
      setSelection(null);
    },
    [addSticker, clip?.type, clips, currentClip, replaceStickerId, setStickerSpan, speed, clipSeconds, updateSticker]
  );

  const closeStickerPicker = useCallback(() => {
    setReplaceStickerId(null);
    setPanel(null);
  }, []);

  // Deletes one text or sticker, with haptic feedback and an Undo toast.
  const deleteOverlay = useCallback(
    (kind: 'text' | 'sticker', id: string) => {
      const state = useEditorStore.getState();
      const index = (kind === 'text' ? state.texts : state.stickers).findIndex((item) => item.id === id);
      if (index < 0) return;
      if (kind === 'text') {
        const item = state.texts[index];
        removeText(id);
        setDeletedOverlay({ kind: 'text', item, index });
      } else {
        const item = state.stickers[index];
        removeSticker(id);
        setDeletedOverlay({ kind: 'sticker', item, index });
      }
      setSelection((current) => (current && current.id === id ? null : current));
      setDragging(false);
      setTrashHover(false);
      lightHaptic();
      if (deleteToastTimer.current) clearTimeout(deleteToastTimer.current);
      deleteToastTimer.current = setTimeout(() => {
        setDeletedOverlay(null);
        deleteToastTimer.current = null;
      }, 6000);
    },
    [removeSticker, removeText]
  );

  // Delete from the text editor is final: no Undo toast, and the keyboard closes.
  const deleteTextWhileEditing = useCallback((id: string) => {
    textEditStart.current = null;
    Keyboard.dismiss();
    setTextPanel('font');
    setLongPressOverlay(null);
    setDragging(false);
    setTrashHover(false);
    removeText(id);
    setSelection((current) => (current && current.id === id ? null : current));
    setEditingTextId(null);
    lightHaptic();
  }, [removeText]);

  const undoDeleteOverlay = useCallback(() => {
    if (!deletedOverlay) return;
    restoreOverlay(deletedOverlay.kind, deletedOverlay.item, deletedOverlay.index);
    setSelection({ kind: deletedOverlay.kind, id: deletedOverlay.item.id });
    setDeletedOverlay(null);
    if (deleteToastTimer.current) {
      clearTimeout(deleteToastTimer.current);
      deleteToastTimer.current = null;
    }
    lightHaptic();
  }, [deletedOverlay, restoreOverlay]);

  // Draws one video overlay off-screen, captures it as a transparent PNG and returns it with its timing.
  const captureOverlay = useCallback(
    async (node: ReactNode, start: number, end: number, width = CAPTURE_WIDTH, height = CAPTURE_HEIGHT): Promise<TimelineOverlay> => {
      const operation = abortRef.current;
      const ownsCapture = () => mountedRef.current && abortRef.current === operation && !operation?.signal.aborted;
      setCapture({ node, width, height });
      try {
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!ownsCapture()) throw new Error('Cancelled.');
        if (!captureView.current) throw new Error('Could not draw the video layers. Try again.');
        const uri = await captureRenderedView(captureView.current, { format: 'png', result: 'tmpfile', width, height });
        if (!ownsCapture()) {
          await deleteEditorTemp(uri);
          throw new Error('Cancelled.');
        }
        return { uri, start, end };
      } finally {
        if (ownsCapture()) setCapture(null);
      }
    },
    []
  );

  // Draws one photo slide off-screen at the frame size and captures it as an image file.
  const capturePhoto = useCallback(
    async (node: ReactNode, renderWidth: number, renderHeight: number, outWidth: number, outHeight: number): Promise<string> => {
      const operation = abortRef.current;
      const ownsCapture = () => mountedRef.current && abortRef.current === operation && !operation?.signal.aborted;
      setPhotoNode({ node, width: renderWidth, height: renderHeight });
      try {
        // Give the picture a moment to decode before the capture reads it.
        await delay(250);
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!ownsCapture()) throw new Error('Cancelled.');
        if (!photoCaptureView.current) throw new Error('Could not draw the photo. Try again.');
        const uri = await captureRenderedView(photoCaptureView.current, {
          format: 'png', result: 'tmpfile', width: outWidth, height: outHeight,
        });
        if (!ownsCapture()) {
          await deleteEditorTemp(uri);
          throw new Error('Cancelled.');
        }
        return uri;
      } finally {
        if (ownsCapture()) setPhotoNode(null);
      }
    },
    []
  );

  // Draws the cover (picture or frame, with its text) at 1080 x 1920 for a video.
  const captureCoverVideo = useCallback(async (art: ReactNode): Promise<string> => {
    setCapture({ node: art, width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT });
    try {
      await delay(250);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (!captureView.current) throw new Error('Could not draw the cover. Try again.');
      return await captureRenderedView(captureView.current, { format: 'jpg', quality: 0.9, result: 'tmpfile', width: 1080, height: 1920 });
    } finally {
      setCapture(null);
    }
  }, []);

  const voiceover = useMemo(
    () => (voiceUri ? { uri: voiceUri, volume: voiceVolume, durationMs: voiceDurationSec * 1000, startMs: Math.round(voiceStart * 1000), sourceStartMs: Math.round(voiceSourceStart * 1000) } : null),
    [voiceDurationSec, voiceSourceStart, voiceStart, voiceUri, voiceVolume]
  );

  // Draws one edited photo slide with its filter, texts, stickers, captions, effect and zoom.
  // It is laid out at the export size, so text and stickers are rendered sharp
  // and every relative position and size matches the preview exactly.
  const captureEditedPhoto = useCallback(
    async (
      slideClip: EditorClip,
      span: { start: number; end: number },
      state: ReturnType<typeof useEditorStore.getState>,
      outWidth: number,
      outHeight: number,
      watermark = false
    ) => {
      const selectedFilter = slideFilters[slideClip.id];
      const stateLayer = onlineTintForEntry(selectedFilter) ?? filterLayer(selectedFilter?.name ?? 'Normal', selectedFilter?.intensity ?? 100);
      const retouch = slideRetouch[slideClip.id];
      const adjustments = slideAdjustments[slideClip.id];
      const detail = photoAdjustmentDetail(adjustments);
      return capturePhoto(
        <StaticFrame
          uri={slideClip.uri}
          layer={stateLayer}
          lookStyle={mergeFilterStyles(photoAdjustmentStyle(selectedFilter?.name ?? 'Normal', selectedFilter?.intensity ?? 100, retouch, adjustments), onlineStyleForEntry(selectedFilter))}
          retouchOverlays={[...photoRetouchOverlays(retouch), ...photoAdjustmentOverlays(adjustments), ...onlineOverlaysForEntry(selectedFilter)]}
          vignette={detail.vignette}
          grain={detail.grain}
          fisheye={selectedFilter?.name === 'Fisheye'}
          strokes={strokes}
          texts={overlaysIn(state.texts, span).filter((item) => item.text.trim())}
          stickers={overlaysIn(state.stickers, span)}
          captions={overlaysIn(captions, span).filter((item) => item.text.trim())}
          effect={activeEffect}
          effectStrength={effectStrength}
          watermark={watermark}
          imageTransform={photoTransforms[slideClip.id] ?? DEFAULT_PHOTO_TRANSFORM}
          width={outWidth}
          height={outHeight}
        />,
        outWidth,
        outHeight,
        outWidth,
        outHeight
      );
    },
    [activeEffect, effectStrength, captions, capturePhoto, photoTransforms, slideAdjustments, slideFilters, slideRetouch, strokes]
  );

  // Renders a video with all its edits (size, position, transitions, filter, text, stickers, drawings, speed, trim) into one file.
  // Post and Download both call this, so they save the same file as the preview.
  const exportEditedVideo = useCallback(
    async (
      state: ReturnType<typeof useEditorStore.getState>,
      controller: AbortController,
      report: (value: number, label: string) => void,
      watermark = false,
      slideSpan?: { start: number; end: number },
      storyReleases?: (() => void)[]
    ): Promise<CreateMedia> => {
      assertNoUnsupportedSpeedCurves(state.clips, supportsSpeedCurve());
      assertNoUnsupportedVoiceEffects(state.clips, { pitch: supportsVoicePitch(), filter: supportsVoiceFilter() });
      assertNoUnsupportedMotionBlur(state.clips, supportsMotionBlur());
      assertNoUnsupportedReverse(state.clips, supportsClipReverse());
      const original = state.clips[0];
      // AutoCut is applied on export: trim the active clip to the plan window and
      // use the preset playback rate. Mixed carousel slides keep their own trim.
      const plan = !slideSpan ? state.autoCutPlan : null;
      const autoCut = Boolean(plan && plan.presetId !== 'original');
      const exportClips = autoCutExportClips(state.clips, plan, state.currentClip, state.speed);
      const exportSpeed = state.speed;
      const total = timelineDuration(exportClips, exportSpeed);
      const exportVideoOverlays = slideSpan ? videoOverlays.flatMap((layer) => {
        const from = Math.max(layer.start, slideSpan.start);
        const to = Math.min(layer.end, slideSpan.end);
        return to - from >= 0.02 ? [{ ...layer, sourceStart: layer.sourceStart + from - layer.start,
          start: from - slideSpan.start, end: to - slideSpan.start }] : [];
      }) : videoOverlays;
      const effectWindows = effectTimelineWindows(exportClips, exportSpeed, fallbackEffect)
        .filter((window) => findReelEffect(window.id));
      const overlayEffectWindows = effectWindows.filter((window) => window.id !== 'four');
      const capW = videoCaptureWidth;
      const capH = videoCaptureHeight;
      const filterLooks = Object.fromEntries(exportClips.map((item) => {
        const selected = slideFilters[item.id];
        return [item.id, filterLook(selected?.name ?? 'Normal', selected?.intensity ?? 100)];
      }));
      const onlineFilterMatrices: Record<string, number[]> = {};
      for (const item of exportClips) {
        const look = onlineLookForEntry(slideFilters[item.id], slideFilters[item.id]?.intensity ?? 100);
        if (look && (slideFilters[item.id]?.intensity ?? 100) > 0) onlineFilterMatrices[item.id] = look.matrix;
      }
      const filterSpans = exportClips.flatMap((item, index) => {
        const filter = slideFilters[item.id];
        const layer = onlineTintForEntry(filter) ?? filterLayer(filter?.name ?? 'Normal', filter?.intensity ?? 100);
        const start = timelineStartOf(exportClips, index, exportSpeed);
        return layer ? [{ layer, start, end: start + clipOutputDuration(item, exportSpeed) }] : [];
      });
      const textLayers = state.texts.filter((item) => item.text.trim() && item.end > item.start && item.start < total);
      const stickerLayers = state.stickers.filter((item) => item.end > item.start && item.start < total);
      const visibleExportCaptions = slideSpan ? localSlideLayers(captions, slideSpan) : captions;
      const captionLayers = visibleExportCaptions.filter((item) => item.text.trim() && item.end > item.start && item.start < total);
      const transformMoved =
        videoTransform.scale !== 1 || videoTransform.x !== 0 || videoTransform.y !== 0;
      const transitionActive =
        transitionId !== 'none' && exportClips.length > 1 && exportClips.every((item) => item.type === 'video');
      const sourceWidth = original.width ?? 0;
      const sourceHeight = original.height ?? 0;
      const ratio = VIDEO_SIZE_VALUES[videoSize];
      const cropToSelectedSize = hasVideoSizePreference &&
        (sourceWidth <= 0 || sourceHeight <= 0 || Math.abs(sourceWidth - sourceHeight * ratio) > 1);
      const hasVisualEdits =
        watermark ||
        Boolean(original.initialMuted) ||
        cropToSelectedSize ||
        textLayers.length > 0 ||
        stickerLayers.length > 0 ||
        captionLayers.length > 0 ||
        exportVideoOverlays.length > 0 ||
        effectWindows.length > 0 || (!slideSpan && magicPlan.active) ||
        filterSpans.length > 0 ||
        Object.keys(onlineFilterMatrices).length > 0 ||
        Object.values(filterLooks).some((look) => Boolean(videoFilterMatrix(look))) ||
        exportClips.some((item) => hasVideoAdjustments(item.adjustments ?? adjustments)) ||
        strokes.length > 0 ||
        autoCut ||
        exportClips.length > 1 ||
        exportClips.some((item) => item.backgroundImageUri !== undefined || item.backgroundVideoUri !== undefined) ||
        exportClips.some((item) => item.speedCurve !== undefined || item.voicePitch !== undefined || item.voiceFilter !== undefined || item.motionBlur !== undefined || item.reverse === true || item.freezeFrameUri !== undefined || effectiveClipSpeed(item, exportSpeed) !== 1) ||
        videoSize !== DEFAULT_VIDEO_SIZE ||
        transformMoved ||
        transitionActive;
      const edited = hasVisualEdits || exportClips.some((item) => item.start > 0.01 || item.end < item.sourceDuration - 0.01);
      let media: CreateMedia = {
        uri: original.uri,
        type: 'video',
        width: sourceWidth,
        height: sourceHeight,
        duration: original.sourceDuration,
      };
      if (!edited) return media;
      if (storyReleases && !hasVisualEdits && original.start === 0 && original.end === STORY_VIDEO_SECONDS) {
        const cut = await exportStoryCut(original.uri, original.end, controller.signal);
        storyReleases.push(cut.release);
        return { ...media, uri: cut.uri, duration: cut.durationSec, mimeType: cut.mimeType, editedExport: true };
      }
      // Punch-zoom transitions peak at each AutoCut cut boundary in output time.
      const autoCutIndex = autoCut && plan ? (plan.clipId ? exportClips.findIndex((item) => item.id === plan.clipId) : state.currentClip) : -1;
      const punchZoomCentersMs: number[] = [];
      if (autoCut && plan && autoCutIndex >= 0) {
        const target = exportClips[autoCutIndex];
        punchZoomCentersMs.push(...autoCutPunchCenters(plan, target.start * 1000, target.end * 1000,
          timelineStartOf(exportClips, autoCutIndex, exportSpeed) * 1000));
      }
      // The Zoom transition uses the same native punch zoom at every clip cut.
      const zoomTransitionCentersMs: number[] = [];
      if (transitionId === 'zoom' && transitionActive) {
        let cursorMs = 0;
        for (let index = 0; index < exportClips.length - 1; index += 1) {
          cursorMs += clipOutputDuration(exportClips[index], exportSpeed) * 1000;
          zoomTransitionCentersMs.push(cursorMs);
        }
      }
      const zoomCentersMs = [...punchZoomCentersMs, ...zoomTransitionCentersMs];
      const timeline = {
        ...state,
        musicFadeIn,
        musicFadeOut,
        clips: exportClips,
        videoOverlays: exportVideoOverlays,
        speed: exportSpeed,
        cameraVolume: original.initialMuted ? 0 : state.cameraVolume,
        adjustments,
        filterLooks,
        onlineFilterMatrices,
        videoSize,
        videoTransform,
        magicZoomCentersMs: slideSpan ? [] : magicPlan.zoomCentersMs,
        magicZoomStrength: slideSpan ? 0 : magicPlan.zoomStrength,
        magicDriftStrength: slideSpan ? 0 : magicPlan.driftStrength,
        fourEffectWindows: effectWindows.filter((window) => window.id === 'four'),
        ...(zoomCentersMs.length > 0
          ? { punchZoomCentersMs: zoomCentersMs, punchZoomDurationMs: zoomTransitionCentersMs.length > 0 ? 400 : 320 }
          : {}),
      };
      makeTimelineExportPlan(timeline, []);
      // Layer order matches the live preview: filter, effect, drawing, captions, then texts and stickers in z order, then transitions.
      const layers: { start: number; end: number; node?: ReactNode; textAnimation?: string; frames?: { start: number; end: number; node: ReactNode }[] }[] = [];
      for (const { layer, start, end } of filterSpans) {
        layers.push({
          start,
          end,
          node: <View style={{ width: capW, height: capH, backgroundColor: withAlpha(layer.color, layer.opacity) }} />,
        });
      }
      for (const window of overlayEffectWindows) {
        const item = findReelEffect(window.id);
        if (!item) continue;
        layers.push({
          start: window.start,
          end: window.end,
          node: (
            <View style={{ width: capW, height: capH }}>
              <EffectOverlay effect={item} rounded={0} frameWidth={capW} strength={window.strength} />
            </View>
          ),
        });
      }
      if (!slideSpan && magicPlan.active) {
        layers.push({ start: 0, end: total, node: <View style={{ width: capW, height: capH }}><MagicArtwork look={magicLook} /></View> });
      }
      if (strokes.length > 0) {
        layers.push({
          start: 0,
          end: total,
          node: (
            <View style={{ width: capW, height: capH }}>
              <DrawingLayer strokes={strokes} width={capW} height={capH} />
            </View>
          ),
        });
      }
      for (const item of captionLayers) {
        const highlightOn = item.highlight ?? captionStyle.highlight;
        const windows = captionExportWindows(item, highlightOn);
        // One native overlay per caption line; it swaps the word-highlight images by time.
        layers.push({
          start: windows[0].start,
          end: windows[windows.length - 1].end,
          frames: windows.map((window) => ({
            start: window.start,
            end: window.end,
            node: (
              <View style={{ width: capW, height: capH }}>
                <CaptionLayer captions={[item]} width={capW} height={capH} playhead={window.playhead} />
              </View>
            ),
          })),
        });
      }
      for (const row of overlayDrawOrder(textLayers, stickerLayers)) {
        layers.push({
          start: row.item.start,
          end: row.item.end,
          ...(row.kind === 'text' ? { textAnimation: row.item.animation } : {}),
          node:
            row.kind === 'text' ? (
              <OverlayPlacement x={row.item.x} y={row.item.y} rotation={row.item.rotation}>
                <TextOverlayNode item={row.item} frameWidth={capW} frameHeight={capH} />
              </OverlayPlacement>
            ) : (
              <OverlayPlacement x={row.item.x} y={row.item.y} rotation={row.item.rotation}>
                <StickerOverlayNode item={row.item} frameWidth={capW} />
              </OverlayPlacement>
            ),
        });
      }
      const overlays: TimelineOverlay[] = [];
      const magicTimedOverlays: TimelineOverlay[] = [];
      if (!slideSpan && magicPlan.active) {
        if (magicPlan.flashCenters.length) {
          const art = await captureOverlay(<View style={{ width: capW, height: capH, opacity: magicPlan.flashOpacity,
            backgroundColor: magicLook.style === 'Glitch' ? '#98D9FF' : '#FFFFFF' }} />, 0, total, capW, capH);
          for (const center of magicPlan.flashCenters) {
            magicTimedOverlays.push({ ...art, start: Math.max(0, center - 0.12), end: center, fadeIn: true });
            magicTimedOverlays.push({ ...art, start: center, end: Math.min(total, center + 0.12), fadeOut: true });
          }
        }
        if (magicPlan.fade > 0) {
          const art = await captureOverlay(<View style={{ width: capW, height: capH, opacity: magicPlan.fadeOpacity, backgroundColor: '#000000' }} />, 0, total, capW, capH);
          magicTimedOverlays.push({ ...art, start: 0, end: magicPlan.fade, fadeOut: true });
          magicTimedOverlays.push({ ...art, start: total - magicPlan.fade, end: total, fadeIn: true });
        }
      }

      const totalSteps = layers.reduce((sum, layer) => sum + (layer.frames?.length ?? 1), 0);
      let step = 0;
      for (let index = 0; index < layers.length; index += 1) {
        const layer = layers[index];
        if (controller.signal.aborted) throw new Error('cancelled');
        if (layer.frames?.length) {
          const capturedFrames = [];
          for (const frame of layer.frames) {
            if (controller.signal.aborted) throw new Error('cancelled');
            report(Math.round((step / Math.max(1, totalSteps + (transitionActive ? 1 : 0))) * 10), 'Drawing overlays');
            step += 1;
            const captured = await captureOverlay(frame.node, frame.start, frame.end, capW, capH);
            capturedFrames.push({ uri: captured.uri, start: captured.start, end: captured.end });
          }
          overlays.push({
            uri: capturedFrames[0].uri,
            start: capturedFrames[0].start,
            end: capturedFrames[capturedFrames.length - 1].end,
            frames: capturedFrames,
          });
        } else if (layer.node) {
          report(Math.round((step / Math.max(1, totalSteps + (transitionActive ? 1 : 0))) * 10), 'Drawing overlays');
          step += 1;
          const captured = await captureOverlay(layer.node, layer.start, layer.end, capW, capH);
          overlays.push(layer.textAnimation === 'Fade' ? { ...captured, fadeIn: true } : captured);
        }
        if (index === filterSpans.length + overlayEffectWindows.length) overlays.push(...magicTimedOverlays);
      }
      if (transitionActive && (transitionId === 'fade' || transitionId === 'flash')) {
        if (controller.signal.aborted) throw new Error('cancelled');
        report(10, 'Drawing transition');
        const color = transitionId === 'flash' ? '#FFFFFF' : '#000000';
        const sheet = await captureOverlay(
          <View style={{ width: capW, height: capH, backgroundColor: color }} />,
          0,
          Math.max(0.2, total),
          capW,
          capH
        );
        let cursor = 0;
        for (let index = 0; index < exportClips.length - 1; index += 1) {
          cursor += clipOutputDuration(exportClips[index], exportSpeed);
          const half = Math.min(TRANSITION_HALF_SECONDS, cursor / 2, (total - cursor) / 2);
          if (half <= 0.02) continue;
          overlays.push({ uri: sheet.uri, start: Math.max(0, cursor - half), end: cursor, fadeIn: true });
          overlays.push({ uri: sheet.uri, start: cursor, end: Math.min(total, cursor + half), fadeOut: true });
        }
      }
      let rendered;
      try {
        if (watermark) {
          const stamp = await captureOverlay(<EditorWatermark handle={useProfileStore.getState().me} />, 0, total, capW, capH);
          overlays.push({ ...stamp, pulsePeriodMs: 2400 });
        }
        if (controller.signal.aborted) throw new Error('Cancelled.');
        report(12, 'Rendering timeline');
        // The native encoder has no progress callback. Move the label forward
        // while it works so a slow software export does not look stuck at 12%.
        let tick = 12;
        const progressTimer = setInterval(() => {
          if (controller.signal.aborted) return;
          tick = Math.min(90, tick + 1);
          report(tick, 'Rendering timeline');
        }, 1000);
        try {
          rendered = await renderEditorTimeline(timeline, overlays);
        } finally {
          clearInterval(progressTimer);
        }
        if (controller.signal.aborted) {
          await deleteEditorTemp(rendered.uri);
          throw new Error('Cancelled.');
        }
      } finally {
        void Promise.all([...new Set(overlays.map((overlay) => overlay.uri))].map(deleteEditorTemp));
      }
      media = {
        uri: rendered.uri,
        type: 'video',
        width: rendered.width,
        height: rendered.height,
        duration: rendered.durationSec,
        editedExport: true,
      };
      return media;
    },
    [fallbackEffect, adjustments, captions, captionStyle, captureOverlay, hasVideoSizePreference, magicLook, magicPlan, slideFilters, strokes, transitionId, videoCaptureHeight, videoCaptureWidth, videoSize, videoTransform, videoOverlays, musicFadeIn, musicFadeOut]
  );

  /** Render a mixed carousel slide in local timeline coordinates. */
  const renderMixedSlide = useCallback(async (
    state: ReturnType<typeof useEditorStore.getState>, index: number,
    controller: AbortController, report: (value: number, label: string) => void,
    watermark = false,
    storyReleases?: (() => void)[],
  ): Promise<{ media: CreateMedia; span: { start: number; end: number } }> => {
    const slideClip = state.clips[index];
    const span = mixedSlideSpan(state.clips, index, state.speed, clipOutputDuration);
    let media: CreateMedia;
    if (slideClip.type === 'photo') {
      const slideRatio = photoRatioForClip(slideClip);
      const exportWidth = PHOTO_EXPORT_WIDTH;
      const exportHeight = Math.round(PHOTO_EXPORT_WIDTH / slideRatio);
      const uri = await captureEditedPhoto(slideClip, span, state, exportWidth, exportHeight, watermark);
      const durationMs = Math.max(1, Math.round((span.end - span.start) * 1000));
      const slideOverlays = videoOverlays.flatMap((layer) => {
        const from = Math.max(layer.start, span.start);
        const to = Math.min(layer.end, span.end);
        return to - from >= 0.02 ? [{ ...layer,
          sourceStart: layer.photo ? 0 : layer.sourceStart + from - layer.start,
          start: from - span.start, end: to - span.start }] : [];
      });
      const videoLayers = slideOverlays.length ? makeVideoLayerOptions(slideOverlays, durationMs) : [];
      if (videoLayers.length) {
        const rendered = await AudioMixer.exportTimeline({
          segments: [{ sourceUri: uri, startMs: 0, endMs: durationMs, still: true }],
          videoLayers,
          overlays: [],
          speed: 1, maxFrameRate: 30, width: exportWidth, height: exportHeight, cameraVolume: 0,
        });
        await deleteEditorTemp(uri);
        if (controller.signal.aborted) { await deleteEditorTemp(rendered.uri); throw new Error('Cancelled.'); }
        media = { uri: rendered.uri, type: 'video', width: exportWidth, height: exportHeight,
          duration: rendered.durationMs > 0 ? rendered.durationMs / 1000 : span.end - span.start, editedExport: true };
      } else {
        media = { uri, type: 'image', width: exportWidth, height: exportHeight };
      }
    } else {
      // Overlay timings refer to the whole carousel, not this video alone.
      const localState = {
        ...state,
        clips: [{ ...slideClip, initialSpeed: undefined, editSpeed: undefined }],
        speed: effectiveClipSpeed(slideClip, state.speed),
        texts: localSlideLayers(state.texts, span),
        stickers: localSlideLayers(state.stickers, span),
      };
      media = await exportEditedVideo(localState, controller, (value) => {
        report(Math.round((index / state.clips.length) * 70 + value / state.clips.length), 'Drawing video');
      }, watermark, span, storyReleases);
    }
    const voiceOnSlide = Boolean(voiceover && span.start * 1000 < voiceover.startMs + voiceover.durationMs && span.end * 1000 > voiceover.startMs);
    if (voiceover && voiceOnSlide) {
      const durationMs = Math.max(1, Math.round((span.end - span.start) * 1000));
      const slideStartMs = Math.round(span.start * 1000);
      const delayMs = Math.max(0, voiceover.startMs - slideStartMs);
      const sourceOffsetMs = Math.max(0, slideStartMs - voiceover.startMs);
      const voiceDurationMs = Math.min(durationMs - delayMs, voiceover.durationMs - sourceOffsetMs);
      const mixed = await AudioMixer.mix(media.uri, voiceover.uri, {
        sourceIsPhoto: media.type === 'image', videoDurationMs: durationMs,
        musicStartMs: voiceover.sourceStartMs + sourceOffsetMs, musicDelayMs: delayMs, musicDurationMs: voiceDurationMs,
        videoVolume: keepOriginalSound ? videoVolume : 0, musicVolume: voiceover.volume,
      });
      if (controller.signal.aborted) throw new Error('cancelled');
      media = { ...media, uri: mixed.uri, type: 'video', duration: mixed.durationMs / 1000, editedExport: true };
    }
    const cues = storyReleases ? previewSoundCues : soundCues;
    const applyOriginalGain = media.type === 'video' && !voiceOnSlide &&
      (videoVolume !== 1 || Boolean(voiceover && !keepOriginalSound));
    if (cues.length || (voiceover && applyOriginalGain)) {
      const mixed = await mixTimelineSoundEffects({
        uri: media.uri, still: media.type === 'image',
        durationMs: Math.max(1, Math.round((span.end - span.start) * 1000)),
        offsetMs: Math.round(span.start * 1000), cameraGain: voiceOnSlide ? 1 : voiceover && !keepOriginalSound ? 0 : videoVolume,
        ensureGain: applyOriginalGain,
        cues, signal: controller.signal,
      });
      if (mixed) media = { ...media, uri: mixed.uri, type: 'video', duration: mixed.durationMs / 1000, editedExport: true };
    }
    return { media, span };
  }, [captureEditedPhoto, exportEditedVideo, keepOriginalSound, photoRatioForClip, previewSoundCues, soundCues, videoOverlays, videoVolume, voiceover]);

  const saveFilesToDevice = useCallback(async (files: string[]) => {
    if (!files.length) return;
    if (Platform.OS === 'web') {
      for (const file of files) {
        const link = document.createElement('a');
        link.href = file;
        link.download = `esogram-edit-${Date.now()}.${file.includes('.mp4') ? 'mp4' : 'png'}`;
        link.click();
      }
      return;
    }
    const permission = await MediaLibrary.requestPermissionsAsync(true);
    if (!permission.granted) throw new Error('Allow photo access to download.');
    for (const file of files) {
      const ext = /\.mp4(?:$|[?#])/i.test(file) ? 'mp4' : /\.png(?:$|[?#])/i.test(file) ? 'png' : 'jpg';
      // A content:// picker URI or a temp path without a clear extension makes
      // Android MediaStore guess the wrong collection. Copy to a clean cache
      // file name first, then save that file to the gallery.
      const clean = `${FileSystem.cacheDirectory}esogram-save-${Date.now()}-${randomUUID()}.${ext}`;
      try {
        await FileSystem.copyAsync({ from: file, to: clean });
        await MediaLibrary.saveToLibraryAsync(clean);
      } finally {
        await FileSystem.deleteAsync(clean, { idempotent: true }).catch(() => {});
      }
    }
  }, []);

  const post = useCallback(async (unlockClean?: (files: string[]) => void) => {
    const publishedCaption = caption.trim();
    if (!picked.length || busy || abortRef.current || captionIssue(publishedCaption)) return;
    if (useEditorStore.getState().clips.length > 10 && useEditorStore.getState().clips.some(({ type }) => type === 'photo')) {
      setError('Choose up to 10 photos and videos for a post.');
      return;
    }
    lightHaptic();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setSelection(null);
    setPanel(null);
    setProgress({ value: 0, label: 'Preparing' });
    const bgJobId = !unlockClean && !postDetails.scheduledAt
      ? `editor-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      : null;
    if (bgJobId) {
      const now = Date.now();
      useAiUploadStore.getState().upsertJob({
        id: bgJobId,
        characterId: 'me',
        characterName: 'Post',
        body: publishedCaption,
        scheduledAt: null,
        photos: [],
        video: null,
        previewUri: picked[0]?.uri ?? null,
        status: 'uploading',
        progress: 10,
        phase: 'Posting…',
        error: null,
        createdAt: now,
        updatedAt: now,
        resultId: null,
        resultScheduledAt: null,
      });
      router.replace('/home' as never);
    }
    try {
      const state = useEditorStore.getState();
      assertNoUnsupportedSpeedCurves(state.clips, supportsSpeedCurve());
      assertNoUnsupportedVoiceEffects(state.clips, { pitch: supportsVoicePitch(), filter: supportsVoiceFilter() });
      assertNoUnsupportedMotionBlur(state.clips, supportsMotionBlur());
      assertNoUnsupportedReverse(state.clips, supportsClipReverse());
      const metadata = { title: '', linkUrl: postDetails.linkUrl, linkedPostId: postDetails.linkedPostId,
        taggedUsers: postDetails.taggedUsers,
        highQualityUpload: postDetails.moreOptions.highQualityUpload };
      const finishPost = async (id: string | undefined, files: string[], reel: boolean, scheduled = false, scheduledAt?: string) => {
        if (bgJobId) {
          useAiUploadStore.getState().markCompleted(bgJobId, id ?? '', scheduled ? (scheduledAt ?? null) : null);
          useFeedStore.getState().showToast('Your post was shared');
          setTimeout(() => {
            useAiUploadStore.getState().removeJob(bgJobId);
          }, 2500);
        }
        if (controller.signal.aborted || !mountedRef.current) return;
        if (unlockClean && !id) throw new Error('Publishing must finish before you can download without a watermark.');
        const warnings: string[] = [];
        if (!unlockClean && !scheduled && postDetails.moreOptions.saveToDevice) {
          try { await saveFilesToDevice(files); } catch { warnings.push('Could not save the media to this device.'); }
        }
        if (!unlockClean && !scheduled && postDetails.shareTo && id) {
          const url = reel ? generateReelLink(id) : generatePostLink(id);
          try {
            if (postDetails.shareTo === 'copy_link') await Clipboard.setStringAsync(url);
            else if (postDetails.shareTo === 'whatsapp') await Linking.openURL(`whatsapp://send?text=${encodeURIComponent(url)}`);
            else if (Platform.OS === 'web' && navigator.share) await navigator.share({ url });
            else if (Platform.OS === 'web') {
              await Clipboard.setStringAsync(url);
              warnings.push('Link copied. Open Instagram to share it.');
            } else await Share.share({ message: url, url });
          } catch { warnings.push('Could not open the selected sharing option.'); }
        }
        setProgress(null);
        clearCheckpoint();
        if (scheduled) useFeedStore.getState().showToast(`Post scheduled for ${scheduledAt ? new Date(scheduledAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'later'}`);
        if (mountedRef.current && appActiveRef.current && !controller.signal.aborted) {
          if (unlockClean) unlockClean(files); else await onPosted(scheduled ? undefined : id);
        }
        if (warnings.length) Alert.alert('Post submitted', warnings.join(' '));
      };
      // An original sound from an audio page is attached by id; the clip keeps
      // its own recorded audio and is not mixed with a catalogue track.
      const usingOriginalAudio = Boolean(music?.isOriginal);
      const attachedAudio = usingOriginalAudio && music
        ? { audioId: music.id, audioName: 'Original audio', audioArtist: music.artist }
        : {};

      const reusableTemplate = makeEditorTemplate(state, {
        filters: slideFilters, photoRatios, photoTransforms, transition: transitionId, videoSize, videoTransform,
        musicStart: music?.startTime ?? 0,
      });
      const metadataClip = state.clips[state.currentClip];
      const metadataVideoEffect = metadataClip?.type === 'video' ? clipEffect(metadataClip, fallbackEffect) : null;
      const metadataEffect = metadataClip?.type === 'video'
        ? (metadataVideoEffect ? findReelEffect(metadataVideoEffect.id) : null) : activeEffect;
      const baseEditorData = buildEditorData({ ...state, drawings: strokes, music, musicVolume, musicFadeIn, musicFadeOut, musicMuted, videoVolume, voiceover, captions, effect: metadataEffect, transition: transitionId, videoSize, videoTransform });
      const draftMetadata = editorDraft ? draftPublishMetadata(editorDraft) : null;
      const publishBeat = savedPhotoBeat && !musicMuted && musicVolume > 0 && state.createType === 'post' &&
          state.clips.length === savedPhotoBeat.ids.length &&
          state.clips.every((item, index) => item.type === 'photo' && item.id === savedPhotoBeat.ids[index] && item.uri === savedPhotoBeat.uris[index])
          ? savedPhotoBeat : null;
      const withDraft = {
        ...baseEditorData,
        auto_cut_plan: autoCutPlan ?? null,
        ...(publishBeat ? { photo_beat_ms: publishBeat.boundaries } : {}),
        ...(soundCues.length ? { sound_effect_cues: soundCues } : {}),
        ...(draftMetadata ? { editor_draft: draftMetadata } : {}),
      };
      const withTemplate = reusableTemplate ? { ...withDraft, template_v1: reusableTemplate } : withDraft;
      const editorData = JSON.stringify(withTemplate).length <= 64 * 1024 ? withTemplate : withDraft;
      if (state.createType === 'post' || state.clips.some((item) => item.type === 'photo')) {
        // Render every slide separately, retaining its media type and overlays.
        const frames: CreateMedia[] = [];
        let customCoverUri: string | undefined;
        if (cover) {
          setProgress({ value: 0, label: 'Drawing cover' });
          const coverHeight = Math.round((PHOTO_EXPORT_WIDTH * screenHeight) / screenWidth);
          const coverUri = await capturePhoto(
            <CoverArt uri={cover.uri} text={coverText} color={coverColor} width={screenWidth} height={screenHeight} crop={cover.crop} aspect={cover.aspect} />,
            screenWidth,
            screenHeight,
            PHOTO_EXPORT_WIDTH,
            coverHeight
          );
          customCoverUri = coverUri;
        }
        for (let index = 0; index < state.clips.length; index += 1) {
          if (controller.signal.aborted) return;
          setProgress({ value: Math.round((index / state.clips.length) * 10), label: 'Drawing photos' });
          const { media } = await renderMixedSlide(state, index, controller, (value, label) => { if (!controller.signal.aborted && mountedRef.current) setProgress({ value, label }); });
          frames.push(media);
        }
        if (controller.signal.aborted) return;
        const result = await publishSinglePhotoPost({
          media: frames.length === 1 ? frames[0] : frames,
          coverUri: customCoverUri,
          ...metadata,
          caption: publishedCaption,
          tags: postDetails.taggedUsers.map((tag) => ({ id: `tag-${tag.username}`, username: tag.username, x: tag.x, y: tag.y })),
          scheduledAt: postDetails.scheduledAt,
          location: postLocation ? { id: postLocation.id, name: postLocation.name, subtitle: postLocation.address } : null,
          music: usingOriginalAudio
            ? null
            : music
              ? {
                  id: music.id,
                  title: music.title,
                  artist: music.artist,
                  ...(publishBeat
                    ? { startTime: publishBeat.startMs / 1000, duration: publishBeat.durationMs / 1000,
                        trimStart: publishBeat.startMs / 1000, trimDuration: publishBeat.durationMs / 1000 }
                    : music.trimDuration != null
                    ? {
                        startTime: music.trimStart ?? music.startTime,
                        duration: music.trimDuration,
                        trimStart: music.trimStart ?? music.startTime,
                        trimDuration: music.trimDuration,
                      }
                    : music.loopToFit
                      ? { startTime: 0, duration: PHOTO_MUSIC_MAX_SECONDS, loopToFit: true }
                      : photoMusicSelection(music.trackDuration, music.startTime)),
                  trackDuration: music.trackDuration,
                }
              : null,
          ...attachedAudio,
          videoVolume: soundCues.length || voiceover ? 1 : videoVolume,
          musicVolume,
          musicMuted,
          audience: PHOTO_AUDIENCE[audience],
          allowComments: privacy.allowComments,
          allowReuse: privacy.allowReuse,
          contentDisclosure: privacy.contentDisclosure,
          aiGenerated: privacy.aiGenerated,
          subscriberPreviewSeconds: privacy.subscriberPreviewSeconds,
          settings: PHOTO_SETTINGS,
          postKind: state.createType === 'reel' ? 'reel' : 'post',
          editorData,
          autoCutPlan: autoCutPlan ?? null,
          editorDraft: draftMetadata,
          publishKey,
          signal: controller.signal,
          onProgress: (value, label) => { if (!controller.signal.aborted && mountedRef.current) setProgress({ value, label }); },
        });
        await finishPost(result.scheduled ? undefined : (result.id ?? result.serverId), frames.map(({ uri }) => uri), state.createType === 'reel', result.scheduled === true, result.scheduledAt ?? postDetails.scheduledAt ?? undefined);
        return;
      }

      // One shared export pipeline for Post and Download: every size, tool and overlay is baked here.
      const exported = await exportEditedVideo(state, controller, (value, label) => { if (!controller.signal.aborted && mountedRef.current) setProgress({ value, label }); });
      if (controller.signal.aborted) return;
      const coverUri = cover ? await captureCoverVideo(<CoverArt uri={cover.uri} text={coverText} color={coverColor} width={CAPTURE_WIDTH} height={CAPTURE_HEIGHT} crop={cover.crop} aspect={cover.aspect} />) : null;
      let renderedUri = exported.uri;
      const result = await publishVideoReel({
        allowLongVideo: true,
        media: exported,
        cover: coverUri,
        ...metadata,
        caption: publishedCaption,
        taggedUsers: postDetails.taggedUsers,
        scheduledAt: postDetails.scheduledAt,
        music: usingOriginalAudio ? null : music,
        ...attachedAudio,
        musicVolume,
        musicMuted,
        videoVolume: voiceover && !keepOriginalSound ? 0 : videoVolume,
        voiceover,
        duckingEnabled,
        musicFadeInMs: Math.round(musicFadeIn * 1000),
        musicFadeOutMs: Math.round(musicFadeOut * 1000),
        soundCues: previewSoundCues,
        onRenderedMedia: (uri) => { renderedUri = uri; },
        audience,
        allowComments: privacy.allowComments,
        allowReuse: privacy.allowReuse,
        contentDisclosure: privacy.contentDisclosure,
        aiGenerated: privacy.aiGenerated,
        subscriberPreviewSeconds: privacy.subscriberPreviewSeconds,
        locationId: postLocation?.id,
        editorData,
        autoCutPlan: autoCutPlan ?? null,
        editorDraft: draftMetadata,
        publishKey,
        signal: controller.signal,
        onProgress: (value, label) => { if (!controller.signal.aborted && mountedRef.current) setProgress({ value, label }); },
        onPublish: () => { if (!controller.signal.aborted && mountedRef.current) setProgress({ value: 95, label: 'Publishing' }); },
      });
      if (result.moderation?.status === 'blocked') throw new Error('This video can’t be shared.');
      if (result.row?.id) useFeedStore.getState().prependPost(feedPostFromRow(result.row));
      await finishPost(result.scheduled ? undefined : result.row?.id, [renderedUri], true, result.scheduled === true, result.scheduledPost?.scheduled_at ?? postDetails.scheduledAt ?? undefined);
    } catch (cause) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setProgress(null);
      setError(cause instanceof Error ? cause.message : 'Could not post this post.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        if (mountedRef.current) { setCapture(null); setPhotoNode(null); }
      }
    }
  }, [savedPhotoBeat, duckingEnabled, musicFadeIn, musicFadeOut, clearCheckpoint, postDetails, saveFilesToDevice, renderMixedSlide, audience, privacy, busy, cover, coverColor, coverText, capturePhoto, caption, captureCoverVideo, exportEditedVideo, music, musicMuted, musicVolume, onPosted, picked, postLocation, publishKey, screenHeight, screenWidth, strokes, videoVolume, voiceover, captions, activeEffect, fallbackEffect, keepOriginalSound, transitionId, videoSize, videoTransform, slideFilters, photoRatios, photoTransforms, autoCutPlan, editorDraft, soundCues, previewSoundCues, videoOverlays]);

  // Eight frames across the first video, made once when the cover screen opens.
  useEffect(() => {
    const original = clips[0];
    if (!coverOpen || original?.type !== 'video' || coverFrames.length > 0) return;
    let cancelled = false;
    (async () => {
      const frames: { uri: string; time: number }[] = [];
      const count = 8;
      for (let index = 0; index < count; index += 1) {
        const time = ((index + 0.5) / count) * original.sourceDuration;
        try {
          const frame = await VideoThumbnails.getThumbnailAsync(original.uri, { time: Math.round(time * 1000) });
          frames.push({ uri: frame.uri, time });
        } catch {
          // A frame that cannot be read is skipped; the others still show.
        }
      }
      if (!cancelled) setCoverFrames(frames);
    })();
    return () => {
      cancelled = true;
    };
  }, [clips, coverOpen, coverFrames.length]);

  const uploadCoverPicture = useCallback(async () => {
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      setCover({ kind: 'picture', uri: asset.uri, aspect: asset.width && asset.height ? asset.width / asset.height : undefined });
    } catch {
      setError('Could not open your pictures.');
    }
  }, []);

  // The cover screen edits live; Cancel restores this saved copy, Save keeps it.
  const coverBackup = useRef<{ cover: CoverChoice; text: string; color: string; time: number } | null>(null);
  const coverScrollRef = useRef<ScrollView>(null);
  const openCoverEditor = useCallback(() => {
    coverBackup.current = { cover, text: coverText, color: coverColor, time: coverTimeMs };
    if (!cover && clips[0]?.type === 'photo') setCover({ kind: 'picture', uri: clips[0].uri, aspect: coverAspectOf(clips[0]) });
    setCoverOpen(true);
  }, [clips, cover, coverColor, coverText, coverTimeMs]);
  const cancelCoverEdit = useCallback(() => {
    const backup = coverBackup.current;
    if (backup) {
      setCover(backup.cover);
      setCoverText(backup.text);
      setCoverColor(backup.color);
      setCoverTimeMs(backup.time);
    }
    coverBackup.current = null;
    setCoverCropping(false);
    Keyboard.dismiss();
    setCoverOpen(false);
  }, []);
  const saveCoverEdit = useCallback(() => {
    if (!cover && clips[0]?.type === 'photo') setCover({ kind: 'picture', uri: clips[0].uri, aspect: coverAspectOf(clips[0]) });
    setCoverCropping(false);
    coverBackup.current = null;
    Keyboard.dismiss();
    setCoverOpen(false);
  }, [clips, cover]);

  const musicRelease = useRef<Promise<unknown>>(Promise.resolve());
  const cancelMusicTimeouts = useRef<(() => void) | null>(null);
  const stopMusicSound = useCallback(() => {
    cancelPhotoBeat();
    cancelMusicTimeouts.current?.();
    cancelMusicTimeouts.current = null;
    musicSoundToken.current += 1;
    const sound = musicSound.current;
    musicSound.current = null;
    if (sound) {
      sound.setOnPlaybackStatusUpdate(null);
      musicRelease.current = musicRelease.current.then(async () => {
        await sound.stopAsync().catch(() => {});
        await sound.unloadAsync().catch(() => {});
      });
    }
    return musicRelease.current;
  }, [cancelPhotoBeat]);

  const silenceFailedMusic = useCallback((phase: 'load' | 'play' | 'decode' | 'timeout', token: number) => {
    if (musicSoundToken.current !== token) return;
    void stopMusicSound();
    setPickerPlaying(false);
    setPreviewStatus('error');
  }, [stopMusicSound]);

  // The chosen song loads once per track. Play and pause reuse the loaded sound.
  const loopSound = music?.loopToFit === true;
  const musicSource = appActive ? editorMusicStreamUrl(music) : null;
  useEffect(() => {
    if (!musicSource) {
      setPreviewStatus('idle');
      return;
    }
    // A load that ends after a close or a track change must not start an old song.
    const token = musicSoundToken.current + 1;
    musicSoundToken.current = token;
    setPreviewStatus('loading');
    const timeout = setTimeout(() => silenceFailedMusic('timeout', token), 8000);
    let bufferingTimeout: ReturnType<typeof setTimeout> | undefined;
    cancelMusicTimeouts.current = () => { clearTimeout(timeout); clearTimeout(bufferingTimeout); };
    void (async () => {
      await musicRelease.current;
      if (musicSoundToken.current !== token) return;
      try {
        // Use the normal media stream and keep the audio session active while
        // previewing, so hardware volume keys control the song.
        await Audio.setAudioModeAsync({
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          interruptionModeIOS: InterruptionModeIOS.DoNotMix,
          interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
          shouldDuckAndroid: false,
          playThroughEarpieceAndroid: false,
        });
        const { sound } = await Audio.Sound.createAsync(
          { uri: musicSource },
          { shouldPlay: false, isLooping: loopSound, progressUpdateIntervalMillis: 50, volume: effectiveMusicVolumeRef.current },
          undefined,
          false
        );
        if (musicSoundToken.current !== token) {
          await sound.unloadAsync().catch(() => {});
          return;
        }
        musicSound.current = sound;
        let seeking = false;
        sound.setOnPlaybackStatusUpdate((status) => {
          if (musicSoundToken.current !== token) return;
          if (!status.isLoaded) {
            if (status.error) {
              silenceFailedMusic('decode', token);
            }
            return;
          }
          const photoPreview = photoBeatPreview.current;
          if (photoPreview && photoPreview.token === token) {
            const state = useEditorStore.getState();
            if (!appActiveRef.current || state.clips.length !== photoPreview.ids.length ||
                state.clips.some((item, index) => item.type !== 'photo' || item.id !== photoPreview.ids[index] || item.uri !== photoPreview.uris[index])) {
              cancelPhotoBeat();
            } else if (status.didJustFinish || (status.isPlaying && status.positionMillis - photoPreview.startMs >= photoPreview.durationMs - 60)) {
              cancelPhotoBeat();
            } else if (status.isPlaying) {
              const position = status.positionMillis - photoPreview.startMs;
              if (position >= 0) {
                const index = photoPreview.boundaries.filter((boundary) => position >= boundary).length;
                if (state.currentClip !== index) state.setCurrentClip(index);
              }
            }
          }
          // UI playing state comes only from the native player, never from the
          // selected row. A silent or failed stream therefore never shows bars.
          if (status.isPlaying || !status.isBuffering || !musicLiveRef.current) {
            clearTimeout(bufferingTimeout);
            bufferingTimeout = undefined;
          } else if (!bufferingTimeout) {
            bufferingTimeout = setTimeout(() => {
              bufferingTimeout = undefined;
              if (musicLiveRef.current) silenceFailedMusic('timeout', token);
            }, 8000);
          }
          if (status.isPlaying) {
            setPreviewStatus('playing');
          } else if (status.isBuffering) {
            setPreviewStatus('loading');
          } else {
            setPreviewStatus((previous) => previous === 'playing' ? 'paused' : previous);
          }
          if (seeking || !musicLiveRef.current) return;
          const { startMs, durationMs } = musicWindowRef.current;
          const passedEnd = durationMs > 0 && status.positionMillis >= startMs + durationMs - 60;
          if (status.didJustFinish || (passedEnd && status.isPlaying)) {
            seeking = true;
            void sound
              .setPositionAsync(startMs)
              .then(() => { if (musicSoundToken.current === token && musicLiveRef.current) return sound.playAsync(); })
              .catch(() => {})
              .finally(() => {
                seeking = false;
              });
          }
        });
        const { startMs } = musicWindowRef.current;
        if (startMs > 0) await sound.setPositionAsync(startMs).catch(() => {});
        if (musicSoundToken.current !== token) return;
        await sound.setVolumeAsync(effectiveMusicVolumeRef.current).catch(() => {});
        if (musicSoundToken.current !== token) return;
        if (musicLiveRef.current) {
          const result = await sound.playAsync();
          if (result?.isLoaded && result.isPlaying) setPreviewStatus('playing');
        } else {
          setPreviewStatus('paused');
        }
      } catch {
        silenceFailedMusic('load', token);
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      clearTimeout(timeout);
      clearTimeout(bufferingTimeout);
      void stopMusicSound();
    };
  }, [cancelPhotoBeat, loopSound, musicLoadAttempt, musicSource, silenceFailedMusic, stopMusicSound]);

  // Start, pause and restart the loaded song with the editor preview. While the
  // picker is open, row taps decide whether to start, resume or pause; a resume
  // keeps the current preview position instead of jumping to the trim start.
  useEffect(() => {
    const sound = musicSound.current;
    if (!sound) return;
    if (!musicLive) {
      void sound.pauseAsync().catch(() => {});
      return;
    }
    if (soundOpenRef.current) return;
    const { startMs } = musicWindowRef.current;
    const timelineMs = multiTrackOpen ? Math.round(useEditorStore.getState().playhead * 1000) : 0;
    const offset = timelineMs % musicWindowRef.current.durationMs;
    void sound.setPositionAsync(startMs + offset).then(() => {
      if (musicSound.current === sound && musicLiveRef.current) return sound.playAsync();
    }).catch(() => {});
  }, [musicLive, multiTrackOpen, playbackCycle]);

  // Gain changes never seek or pause the song.
  useEffect(() => {
    void musicSound.current?.setVolumeAsync(previewMusicVolume).catch(() => {});
  }, [previewMusicVolume]);

  useEffect(() => {
    // Only the editor owns sound while it is open; stop any floating music preview.
    useAudioPreviewStore.getState().stop();
    const player = videoRef.current;
    return () => {
      if (player) void player.pauseAsync().catch(() => {});
    };
  }, []);

  // Closing without Done discards the preview choice and restores the song that
  // was attached to the edit before the sheet opened.
  const closeSounds = useCallback(() => {
    const restored = committedMusicRef.current;
    setMusic((current) => (current === restored ? current : restored));
    setPickerPlaying(false);
    setSoundOpen(false);
    setSoundView('list');
    setSearchOpen(false);
    setSoundQuery('');
    setPreviewStatus('idle');
  }, []);

  // The check button / Done keeps the previewed song for the edit and posting.
  const commitSounds = useCallback(() => {
    if (music && (autoMusicState.current.userHasSelectedAudio || music.id !== autoMusicState.current.autoTrackId)) {
      autoMusicState.current.userHasSelectedAudio = true;
      autoMusicState.current.autoTrackId = undefined;
    }
    committedMusicRef.current = music;
    setPickerPlaying(false);
    setSoundOpen(false);
    setSoundView('list');
    setSearchOpen(false);
    setSoundQuery('');
    setPreviewStatus('idle');
  }, [music]);

  /** Select a track in the picker or attach it as the edit's sound. */
  const applySound = useCallback((track: AudioTrack, options?: { restart?: boolean; automaticPreview?: boolean }) => {
    if (!options?.automaticPreview) autoMusicState.current.userHasSelectedAudio = true;
    const remember = () => {
      const store = useMusicStore.getState();
      useMusicStore.setState({
        tracks: store.tracks.some((item) => item.id === track.id) ? store.tracks : [track, ...store.tracks],
      });
      store.remember(track.id, track);
    };
    if (soundOpen) {
      if (music?.id === track.id) {
        if (previewStatus === 'error') {
          setPreviewStatus('loading');
          setPickerPlaying(true);
          setMusicLoadAttempt((value) => value + 1);
          return;
        }
        if (options?.restart) {
          setPickerPlaying(true);
          const sound = musicSound.current;
          if (!sound) {
            setPreviewStatus('loading');
            setMusicLoadAttempt((value) => value + 1);
            return;
          }
          setPreviewStatus('loading');
          const token = musicSoundToken.current;
          void sound.setPositionAsync(0)
            .then(() => sound.playAsync())
            .then((result) => { if (result?.isLoaded && result.isPlaying) setPreviewStatus('playing'); })
            .catch(() => silenceFailedMusic('play', token));
          return;
        }
        if (pickerPlaying) {
          setPickerPlaying(false);
          setPreviewStatus('paused');
          void musicSound.current?.pauseAsync().catch(() => {});
          return;
        }
        setPickerPlaying(true);
        const sound = musicSound.current;
        if (!sound) {
          setPreviewStatus('loading');
          setMusicLoadAttempt((value) => value + 1);
          return;
        }
        setPreviewStatus('loading');
        const token = musicSoundToken.current;
        void sound.playAsync()
          .then((result) => { if (result?.isLoaded && result.isPlaying) setPreviewStatus('playing'); })
          .catch(() => silenceFailedMusic('play', token));
        return;
      }
      if (soundOpen) setPickerPlaying(true);
      setPreviewStatus('loading');
      setMusic({
        id: track.id,
        title: track.title,
        artist: track.artist,
        previewUrl: track.previewUrl,
        startTime: 0,
        duration: musicSegmentSeconds,
        loopToFit: true,
        trackDuration: track.durationSec,
      });
      if (!options?.automaticPreview) remember();
      return;
    }
    if (music?.id === track.id && music.loopToFit) {
      const sound = musicSound.current;
      void sound?.setPositionAsync(0).then(() => {
        if (musicSound.current === sound && musicLiveRef.current) return sound.playAsync();
      }).catch(() => {});
      return;
    }
    setMusic({
      id: track.id,
      title: track.title,
      artist: track.artist,
      previewUrl: track.previewUrl,
      startTime: 0,
      duration: musicSegmentSeconds,
      loopToFit: true,
      trackDuration: track.durationSec,
    });
    remember();
  }, [music?.id, music?.loopToFit, musicSegmentSeconds, pickerPlaying, previewStatus, silenceFailedMusic, soundOpen]);

  // Only the initial editor load requests an automatic soundtrack. Keep picker
  // autoplay separate from an explicit selection and never race the picker.
  useEffect(() => {
    const preference = autoMusicState.current;
    if (initialAudio || draft?.music || preference.userHasSelectedAudio ||
        preference.userDismissedAutoAudio || !picked.length) return;
    const userId = auth?.currentUser?.uid ?? 'anonymous';
    const signal = previewRequests.current.signal;
    if (!autoMusicRequest.current) {
      if (preference.evaluated) return;
      preference.evaluated = true;
      const library = useMusicStore.getState();
      const preferred = [...Object.values(library.savedTracks), ...Object.values(library.recentTracks)];
      const timeline = useEditorStore.getState();
      autoMusicRequest.current = loadAutoMusic({
        userId,
        mediaType: timeline.clips.some((item) => item.type === 'video') ? 'video' : 'image',
        durationSec: timelineDuration(timeline.clips, timeline.speed) || musicSegmentSeconds,
        dominantMood: picked.find((item) => item.dominantMood)?.dominantMood,
        tags: picked.flatMap((item) => item.tags ?? []).slice(0, 8),
        locale: getLocales()[0]?.languageTag ?? '',
        affinityAudioIds: [...library.savedIds, ...library.recentIds].slice(0, 20),
        affinityArtists: preferred.map((item) => item.artist).slice(0, 10),
      }, [...preferred, ...library.tracks], signal);
    }
    let active = true;
    void autoMusicRequest.current.then(({ primaryTrack, alternatives, reasonTag, confidence }) => {
      if (!active || !appActiveRef.current || signal.aborted || (auth?.currentUser?.uid ?? 'anonymous') !== userId) return;
      setMusicAlternatives(alternatives);
      if (!primaryTrack || autoMusicSuppressed.current || soundOpenRef.current ||
          preference.userHasSelectedAudio || preference.userDismissedAutoAudio) return;
      preference.autoTrackId = primaryTrack.id;
      setMusic({
        id: primaryTrack.id,
        title: primaryTrack.title,
        artist: primaryTrack.artist,
        previewUrl: primaryTrack.previewUrl,
        startTime: 0,
        duration: musicWindowRef.current.durationMs / 1000,
        loopToFit: true,
        trackDuration: primaryTrack.durationSec,
      });
      rememberAutoMusic(userId, primaryTrack);
    }).catch(() => {});
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the saved music clip matched to the current photo or video length.
  useEffect(() => {
    setMusic((current) => {
      if (!current || current.trimDuration != null) return current;
      const window = current.loopToFit
        ? { startTime: 0, duration: musicSegmentSeconds }
        : musicSegmentSelection(current.trackDuration, current.startTime, musicSegmentSeconds);
      if (current.startTime === window.startTime && current.duration === window.duration) return current;
      return { ...current, startTime: window.startTime, duration: window.duration };
    });
  }, [musicSegmentSeconds]);

  const removeSound = useCallback(() => {
    const preference = autoMusicState.current;
    autoMusicSuppressed.current = true;
    if (music && preference.autoTrackId === music.id) {
      preference.userDismissedAutoAudio = true;
      preference.autoTrackId = undefined;
      reportAutoMusicDismissal(auth?.currentUser?.uid ?? 'anonymous', music);
    }
    committedMusicRef.current = null;
    void stopMusicSound();
    setPickerPlaying(false);
    setMusic(null);
    setMusicMuted(false);
    setMusicVolume(null);
    setMusicFadeIn(0);
    setMusicFadeOut(0);
    setSoundOpen(false);
    setSoundView('list');
    setSearchOpen(false);
    setSoundQuery('');
    setPreviewStatus('idle');
  }, [music, stopMusicSound]);

  const toggleMusicMuted = useCallback(() => {
    lightHaptic();
    if (musicLevel <= 0) setMusicVolume(defaultMusicLevel);
    setMusicMuted(!addedSoundMuted);
  }, [addedSoundMuted, defaultMusicLevel, musicLevel]);

  const changeAddedVolume = useCallback((value: number) => {
    const level = Math.round(value) / 100;
    // Retain the last audible level so Sound can restore it after mute.
    if (level > 0) setMusicVolume(level);
    setMusicMuted(level <= 0);
  }, []);

  const sheetDragStartHeight = useRef(0);
  const ignoreMusicHeaderClick = useRef(false);
  const removeMusicPointerListeners = useRef<(() => void) | null>(null);
  useEffect(() => () => removeMusicPointerListeners.current?.(), [soundOpen, soundView]);
  const toggleMusicDetent = () => {
    if (ignoreMusicHeaderClick.current) return;
    setMusicDetent((previous) => previous === 'peek' ? 'expanded' : 'peek');
  };
  const musicHeaderRef = useRef<View>(null);
  const musicListRef = useRef<View>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !soundOpen || soundView !== 'list') return;
    const onPointerDown = (nativeEvent: PointerEvent) => {
        const target = nativeEvent.target as Node | null;
        const fromList = (musicListRef.current as unknown as HTMLElement | null)?.contains(target);
        if (!fromList && !(musicHeaderRef.current as unknown as HTMLElement | null)?.contains(target)) return;
        if (nativeEvent.pointerType !== 'mouse' || searchOpen ||
            (fromList && (musicDetent !== 'expanded' || musicScrollOffset.current > 0))) return;
        removeMusicPointerListeners.current?.();
        ignoreMusicHeaderClick.current = false;
        const start = nativeEvent.clientY;
        const startX = nativeEvent.clientX;
        const pointerId = nativeEvent.pointerId;
        let dragging = false;
        const move = (event: PointerEvent) => {
          if (event.pointerId !== pointerId) return;
          const dy = event.clientY - start;
          if (!dragging) {
            if (Math.abs(dy) <= 8 || Math.abs(dy) <= Math.abs(event.clientX - startX) || (fromList && dy < 0)) return;
            dragging = true;
            ignoreMusicHeaderClick.current = true;
            musicHeight.stopAnimation();
          }
          event.preventDefault();
          musicHeight.setValue(clampNumber(musicDetents[musicDetent] - dy, musicDetents.peek, musicDetents.expanded));
        };
        const end = (event: PointerEvent) => {
          if (event.pointerId !== pointerId) return;
          cleanup();
          if (!dragging) return;
          const next = event.type === 'pointercancel' ? musicDetent
            : nearestMusicDetent(musicDetents[musicDetent] - (event.clientY - start), 0, musicDetents);
          if (next !== musicDetent) setMusicDetent(next);
          else Animated.spring(musicHeight, { toValue: musicDetents[next], stiffness: 280, damping: 32,
            mass: 1, overshootClamping: true, useNativeDriver: false }).start();
          setTimeout(() => { ignoreMusicHeaderClick.current = false; }, 0);
        };
        function cleanup() {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', end);
          window.removeEventListener('pointercancel', end);
          removeMusicPointerListeners.current = null;
        }
        removeMusicPointerListeners.current = cleanup;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      removeMusicPointerListeners.current?.();
    };
  }, [musicDetent, musicDetents, musicHeight, searchOpen, soundOpen, soundView]);
  const [musicSheetPan, musicListPan] = useMemo(() => {
    const makePan = (fromList: boolean) => {
      const canDrag = (_event: GestureResponderEvent, gesture: { dy: number; dx: number }) =>
        !searchOpen && Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx) &&
        (!fromList || (musicDetent === 'expanded' && musicScrollOffset.current <= 0 && gesture.dy > 0));
      const settle = (next: MusicDetent) => {
        setMusicDetent(next);
        if (next === musicDetent) {
          Animated.spring(musicHeight, { toValue: musicDetents[next], stiffness: 280, damping: 32,
            mass: 1, overshootClamping: true, useNativeDriver: false }).start();
        }
      };
      return PanResponder.create({
        onMoveShouldSetPanResponderCapture: canDrag,
        onPanResponderGrant: () => {
          sheetDragStartHeight.current = musicDetents[musicDetent];
          musicHeight.stopAnimation((height) => { sheetDragStartHeight.current = height; });
        },
        onPanResponderMove: (_event, gesture) => {
          musicHeight.setValue(clampNumber(sheetDragStartHeight.current - gesture.dy, musicDetents.peek, musicDetents.expanded));
        },
        onPanResponderRelease: (_event, gesture) =>
          settle(nearestMusicDetent(sheetDragStartHeight.current - gesture.dy, gesture.vy, musicDetents)),
        onPanResponderTerminate: () => settle(musicDetent),
      });
    };
    return [makePan(false), makePan(true)];
  }, [musicDetent, musicDetents, musicHeight, searchOpen]);

  const favoriteTracks = useMemo(
    () =>
      savedIds
        .map((id) => libraryTracks.find((track) => track.id === id) ?? savedTracks[id])
        .filter((track): track is AudioTrack => Boolean(track)),
    [libraryTracks, savedIds, savedTracks]
  );

  const recentTracks = useMemo(
    () =>
      recentIds
        .map((id) => recentTracksMap[id] ?? libraryTracks.find((track) => track.id === id) ?? savedTracks[id])
        .filter((track): track is AudioTrack => Boolean(track)),
    [libraryTracks, recentIds, recentTracksMap, savedTracks]
  );
  // Remembering the previewed song updates recent/saved lists. Those updates
  // must never refetch or reorder the open picker, because a new row 0 would
  // auto-replace the song the user is listening to.
  const recentTracksRef = useRef(recentTracks);
  recentTracksRef.current = recentTracks;
  const favoriteTracksRef = useRef(favoriteTracks);
  favoriteTracksRef.current = favoriteTracks;

  // Hot is worldwide trending. For You mixes picks related to recent and saved
  // artists with trending tracks. Search runs live for the typed words. The
  // artist snapshot is read from refs so remembering the first row cannot
  // trigger a second fetch that changes row order.
  useEffect(() => {
    if (!soundOpen || soundView !== 'list') return;
    if (!searchOpen && (soundTab === 'favorites' || soundTab === 'recent')) {
      setSoundRows([]);
      setSoundLoading(false);
      return;
    }
    let active = true;
    const query = soundQuery.trim();
    if (searchOpen && !query) {
      setSoundRows([]);
      setSoundLoading(false);
      return;
    }
    const controller = new AbortController();
    catalogRequest.current = controller;
    setSoundLoading(true);
    setSoundRows([]);
    const timer = setTimeout(() => {
      const load = async () => {
        if (searchOpen) return fetchGlobalTracks(query, 0, undefined, controller.signal);
        const trending = await fetchGlobalTracks(undefined, 0, undefined, controller.signal);
        if (soundTab === 'hot') return trending;
        const artists = Array.from(
          new Set([...recentTracksRef.current, ...favoriteTracksRef.current].map((track) => track.artist).filter(Boolean))
        ).slice(0, 2);
        if (!artists.length) return trending;
        const related = await Promise.all(
          artists.map((artist) => fetchGlobalTracks(artist, 0, undefined, controller.signal).catch(() => [] as AudioTrack[]))
        );
        const seen = new Set<string>();
        const merged: AudioTrack[] = [];
        for (const track of [...related.flat(), ...trending]) {
          if (seen.has(track.id)) continue;
          seen.add(track.id);
          merged.push(track);
        }
        return merged;
      };
      load()
        .then((rows) => {
          if (active && appActiveRef.current) setSoundRows(rows);
        })
        .catch(() => {
          if (!active || !appActiveRef.current || controller.signal.aborted) return;
          if (!searchOpen) setSoundRows(useMusicStore.getState().tracks);
        })
        .finally(() => {
          if (active) setSoundLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      controller.abort();
      if (catalogRequest.current === controller) catalogRequest.current = null;
      clearTimeout(timer);
    };
  }, [searchOpen, soundOpen, soundQuery, soundTab, soundView]);

  const visibleRows = useMemo(() => {
    if (searchOpen) return soundQuery.trim() ? soundRows : [];
    if (soundTab === 'favorites') return favoriteTracks;
    if (soundTab === 'recent') return recentTracks;
    if (soundTab === 'hot') return [...soundRows].sort((left, right) => (right.postsCount ?? 0) - (left.postsCount ?? 0));
    return [...new Map([...musicAlternatives, ...soundRows].map((row) => [row.id, row])).values()];
  }, [favoriteTracks, musicAlternatives, recentTracks, searchOpen, soundQuery, soundRows, soundTab]);

  // Each open, tab or search context previews row 0 exactly once. Later row
  // refreshes (recent/saved updates, re-renders) never re-run this block, so
  // the selected song only changes when the user taps another row.
  const pickerAutoKey = `${soundOpen ? 1 : 0}|${soundView}|${soundTab}|${searchOpen ? 1 : 0}|${searchOpen ? soundQuery.trim().toLowerCase() : ''}`;
  useEffect(() => { musicScrollOffset.current = 0; }, [pickerAutoKey]);
  const autoPreviewKeyRef = useRef('');
  useEffect(() => {
    if (!soundOpen || soundView !== 'list') {
      autoPreviewKeyRef.current = '';
      return;
    }
    if (autoPreviewKeyRef.current === pickerAutoKey) return;
    const first = visibleRows[0];
    if (!first) {
      if (soundLoading) return;
      autoPreviewKeyRef.current = pickerAutoKey;
      setPickerPlaying(false);
      setPreviewStatus('idle');
      void musicSound.current?.pauseAsync().catch(() => {});
      return;
    }
    autoPreviewKeyRef.current = pickerAutoKey;
    applySound(first, { restart: true, automaticPreview: true });
    // applySound changes identity as playback state changes; the key guard above
    // is what makes this effect run once per open/tab/search context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickerAutoKey, soundLoading, soundOpen, soundView, visibleRows]);

  const voiceCap = Math.max(0, Math.min(VOICE_MAX_SECONDS, totalSeconds - voiceRecordPosition.current));

  const stopVoicePlayback = useCallback(async () => {
    voicePlaybackRequest.current += 1;
    voicePlaybackPending.current = false;
    const sound = voicePlayer.current;
    voicePlayer.current = null;
    setVoicePlaying(false);
    if (sound) {
      try { await sound.stopAsync(); } catch { /* It may already be stopped. */ }
      try { await sound.unloadAsync(); } catch { /* It may already be released. */ }
    }
  }, []);

  const stopVoice = useCallback(async () => {
    if (!voiceRecordingRef.current) return;
    voiceRecordingRef.current = false;
    const seconds = Math.min(voiceCap, (Date.now() - voiceStartedAt.current) / 1000);
    setVoiceRecording(false);
    const request = voiceRequest.current;
    try {
      await voiceRecorder.stop();
      if (!mountedRef.current || request !== voiceRequest.current) return;
      const uri = voiceRecorder.uri ?? null;
      if (uri) {
        setVoiceUri(uri);
        setVoiceStart(voiceRecordPosition.current);
        setVoiceSourceStart(0);
        setVoiceDurationSec(seconds);
      } else {
        setVoiceError('Could not save the recording. Try again.');
      }
    } catch {
      if (mountedRef.current && request === voiceRequest.current) setVoiceError('Could not save the recording. Try again.');
    } finally {
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  }, [voiceCap, voiceRecorder]);

  // Recording starts over any earlier voiceover, so re-recording replaces it.
  const startVoice = useCallback(async () => {
    if (voiceStartPending.current || !appActiveRef.current || voiceRecordingRef.current) return;
    if (voiceCap <= 0) { setVoiceError('Move the playhead before the end to record.'); return; }
    voiceStartPending.current = true;
    const request = ++voiceRequest.current;
    const epoch = previewEpoch.current;
    const isCurrent = () => mountedRef.current && appActiveRef.current &&
      request === voiceRequest.current && epoch === previewEpoch.current;
    setVoiceError(null);
    try {
      await stopVoicePlayback();
      if (!isCurrent()) return;
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!isCurrent()) return;
      if (!permission.granted) {
        setVoiceError('Allow microphone access to record a voiceover.');
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      if (!isCurrent()) return;
      await voiceRecorder.prepareToRecordAsync();
      if (!isCurrent()) {
        void voiceRecorder.stop().catch(() => {});
        return;
      }
      voiceRecorder.record();
      voiceStartedAt.current = Date.now();
      voiceRecordingRef.current = true;
      setVoiceSeconds(0);
      setVoiceRecording(true);
    } catch {
      if (isCurrent()) setVoiceError('Could not start the microphone.');
    } finally {
      voiceStartPending.current = false;
      if (!voiceRecordingRef.current) void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  }, [stopVoicePlayback, voiceCap, voiceRecorder]);

  // The timer runs while recording and stops the recording at the cap.
  useEffect(() => {
    if (!voiceRecording) return;
    const timer = setInterval(() => {
      const elapsed = (Date.now() - voiceStartedAt.current) / 1000;
      setVoiceSeconds(Math.min(elapsed, voiceCap));
      if (elapsed >= voiceCap) void stopVoice();
    }, 200);
    return () => clearInterval(timer);
  }, [stopVoice, voiceCap, voiceRecording]);

  useEffect(() => () => void stopVoicePlayback(), [stopVoicePlayback]);

  // Release resources once per inactive transition; render the UI before deferred work.
  const lifecycleRef = useRef<(active: boolean) => void>(() => {});
  lifecycleRef.current = (nextActive) => {
    if (appActiveRef.current === nextActive) return;
    // The Android microphone permission dialog briefly pauses the activity.
    // Keep the Voiceover screen open so recording can start once it closes.
    if (!nextActive && voiceStartPending.current) return;
    appActiveRef.current = nextActive;
    if (!nextActive) { timelineSeekVersion.current += 1; pendingTimelineSeek.current = null; setVideoStatus(null); }
    setAppActive(nextActive);
    if (nextActive) {
      previewRequests.current = new AbortController();
      const state = useEditorStore.getState();
      if (state.clips[state.currentClip]?.type !== 'video') setPlaying(wasPlayingBeforeBackground.current);
      if (!inFlightResumeRef.current) {
        inFlightResumeRef.current = InteractionManager.runAfterInteractions(() => {
          inFlightResumeRef.current = null;
        });
      }
      return;
    }
    previewEpoch.current++;
    inFlightResumeRef.current?.cancel();
    inFlightResumeRef.current = null;
    previewRequests.current.abort();
    cancelBeatAnalysis();
    catalogRequest.current?.abort();
    abortRef.current?.abort();
    abortRef.current = null;
    if (filterTabLockTimer.current) clearTimeout(filterTabLockTimer.current);
    filterTabLockTimer.current = null;
    filterTabLock.current = false;
    removeMusicPointerListeners.current?.();
    musicHeight.stopAnimation();
    musicHeight.setValue(musicDetents[musicDetent]);
    Keyboard.dismiss();

    const checkpoint = latestDraftRef.current;
    if (!checkpointClosed.current && checkpoint && checkpointOwner.current) {
      const musicToRestore = soundOpenRef.current ? committedMusicRef.current : checkpoint.music;
      void writeEditorCheckpoint(checkpointOwner.current, { ...checkpoint, music: musicToRestore,
        musicScrollOffset: musicScrollOffset.current, playhead: useEditorStore.getState().playhead });
    }
    wasPlayingBeforeBackground.current = playingRef.current;
    resumeWasPlayingRef.current = playingRef.current;
    const state = useEditorStore.getState();
    const clip = state.clips[state.currentClip];
    resumePositionRef.current = clip?.type === 'video' ? clipResumePosition({
      clipStart: clip.start, clipEnd: clip.end,
      timelineStart: timelineStartOf(state.clips, state.currentClip, state.speed),
      playhead: state.playhead, clipSpeed: effectiveClipSpeed(clip, state.speed),
    }) : null;
    setPlaying(false);
    setProgress(null);
    setCapture(null);
    setPhotoNode(null);
    void videoRef.current?.pauseAsync().catch(() => {});
    void stopMusicSound();
    void stopVoicePlayback();
    if (voiceRecordingRef.current) void stopVoice();
    if (soundOpenRef.current) {
      pickerScrollToRestore.current = musicScrollOffset.current;
      closeSounds();
    }
    setSettingsOpen(false);
    setShareOpen(false);
    setSearchOpen(false);
    setGalleryOpen(false);
    setPhotoCropOpen(false);
    setMoreOpen(false);
    setVideoTool(null);
    setTemplatesOpen(false);
    setAutoCutOpen(false);
    setVideoSizeOpen(false);
    setCoverOpen(false);
    setCaptionsOpen(false);
    if (!voiceImportPending.current) setVoiceOpen(false);
    setMotionEdit(null);
    setTimelineAdjustOpen(false);
    setAdjustmentPreview(null);
    setPhotoAdjustOpen(false);
    setPhotoAdjustPreview(null);
    setPostPreview(false);
    setPanel(null);
    setConfirmation(null);
    setDrawing(false);
    setDragging(false);
    setOverlayGesture(false);
    setPhotoPinching(false);
    setLongPressOverlay(null);
    setEditingTextId(null);
    setSelection(null);
  };
  useEffect(() => {
    const sync = (state: string | null) => lifecycleRef.current(focused && (state === 'active' || state == null));
    sync(AppState.currentState);
    const subscription = AppState.addEventListener('change', sync);
    return () => subscription.remove();
  }, [focused]);
  useEffect(() => () => inFlightResumeRef.current?.cancel(), []);

  const togglePlayVoice = useCallback(async () => {
    if (voicePlaying || voicePlaybackPending.current || voicePlayer.current) {
      await stopVoicePlayback();
      return;
    }
    if (!voiceUri || !appActiveRef.current) return;
    const request = ++voicePlaybackRequest.current;
    voicePlaybackPending.current = true;
    const epoch = previewEpoch.current;
    const isCurrent = () => mountedRef.current && appActiveRef.current &&
      epoch === previewEpoch.current && request === voicePlaybackRequest.current;
    setVoiceError(null);
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: false });
      if (!isCurrent()) return;
      const { sound } = await Audio.Sound.createAsync({ uri: voiceUri }, { positionMillis: voiceSourceStart * 1000, shouldPlay: false, volume: voiceVolume });
      if (!isCurrent()) {
        await sound.unloadAsync().catch(() => {});
        return;
      }
      voicePlayer.current = sound;
      sound.setOnPlaybackStatusUpdate((status) => {
        if (isCurrent() && voicePlayer.current === sound && status.isLoaded &&
          (status.didJustFinish || status.positionMillis >= (voiceSourceStart + voiceDurationSec) * 1000)) void stopVoicePlayback();
      });
      if (!isCurrent() || voicePlayer.current !== sound) return;
      await sound.playAsync();
      if (isCurrent() && voicePlayer.current === sound) setVoicePlaying(true);
    } catch {
      if (isCurrent()) {
        setVoiceError('Could not play the recording.');
        await stopVoicePlayback();
      }
    } finally {
      if (request === voicePlaybackRequest.current) voicePlaybackPending.current = false;
    }
  }, [stopVoicePlayback, voiceDurationSec, voicePlaying, voiceSourceStart, voiceUri, voiceVolume]);

  const deleteVoice = useCallback(() => {
    void stopVoicePlayback();
    setVoiceUri(null);
    setVoiceDurationSec(0);
    setVoiceSeconds(0);
  }, [stopVoicePlayback]);

  const closeVoice = useCallback(async () => {
    if (voiceStartPending.current) voiceRequest.current += 1;
    const playbackStop = stopVoicePlayback();
    await stopVoice();
    await playbackStop;
    setVoiceOpen(false);
  }, [stopVoice, stopVoicePlayback]);

  // Cancel drops anything recorded since the screen opened; Save keeps it.
  const cancelVoice = useCallback(async () => {
    voiceRequest.current += 1;
    const playbackStop = stopVoicePlayback();
    await stopVoice();
    voiceRequest.current += 1;
    await playbackStop;
    const snapshot = voiceSnapshot.current;
    setVoiceUri(snapshot.uri);
    setVoiceStart(snapshot.start);
    setVoiceSourceStart(snapshot.sourceStart);
    setVoiceDurationSec(snapshot.seconds);
    setVoiceVolume(snapshot.volume);
    setKeepOriginalSound(snapshot.keepOriginalSound);
    setVoiceSeconds(0);
    setVoiceError(null);
    setVoiceOpen(false);
  }, [stopVoice, stopVoicePlayback]);

  // Hold to record and release to stop. A quick tap starts a recording and the next tap stops it.
  const onVoicePressIn = useCallback(() => {
    const wasRecording = voiceRecordingRef.current;
    const pending = wasRecording ? Promise.resolve() : startVoice();
    voicePress.current = { startedAt: Date.now(), releasedAt: 0, wasRecording, pending };
  }, [startVoice]);

  const onVoicePressOut = useCallback(async () => {
    // Read the release time before awaiting mic setup. A permission dialog can
    // take longer than VOICE_HOLD_MS; that wait is not a long press.
    const releasedAt = Date.now();
    voicePress.current.releasedAt = releasedAt;
    const { startedAt, wasRecording, pending } = voicePress.current;
    await pending;
    const held = releasedAt - startedAt >= VOICE_HOLD_MS;
    if (wasRecording || held) await stopVoice();
  }, [stopVoice]);

  const importVoiceFile = useCallback(async (kind: 'audio' | 'video' = 'audio') => {
    if (voiceStartPending.current || voiceRecordingRef.current || !appActiveRef.current) return;
    if (voiceCap <= 0) { setVoiceError('Move the playhead before the end to add audio.'); return; }
    voiceStartPending.current = true;
    voiceImportPending.current = true;
    setVoiceImporting(true);
    setVoiceError(null);
    const request = ++voiceRequest.current;
    const isCurrent = () => mountedRef.current && request === voiceRequest.current;
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: kind === 'video' ? 'video/*' : 'audio/*', copyToCacheDirectory: true, multiple: false });
      if (!isCurrent() || picked.canceled || !picked.assets[0]?.uri) return;
      if (kind === 'video') {
        const hasAudio = await probeVideoAudio(picked.assets[0].uri);
        if (!isCurrent()) return;
        if (hasAudio !== true) {
          setVoiceError(hasAudio === false ? 'This video has no audio. Choose another video.' : 'Could not check this video’s audio. Try another video.');
          return;
        }
      }
      await stopVoicePlayback();
      if (!isCurrent()) return;
      const { sound, status } = await Audio.Sound.createAsync({ uri: picked.assets[0].uri }, { shouldPlay: false });
      try {
        if (!isCurrent()) return;
        const seconds = status.isLoaded ? (status.durationMillis ?? 0) / 1000 : 0;
        if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('Invalid audio duration');
        setVoiceUri(picked.assets[0].uri);
        setVoiceStart(voiceRecordPosition.current);
        setVoiceSourceStart(0);
        setVoiceDurationSec(Math.min(seconds, voiceCap));
        setVoiceSeconds(0);
      } finally {
        await sound.unloadAsync().catch(() => {});
      }
    } catch {
      if (isCurrent()) setVoiceError(kind === 'video' ? 'Could not import audio from this video. Try another video.' : 'Could not import this audio. Try another file.');
    } finally {
      voiceStartPending.current = false;
      voiceImportPending.current = false;
      if (mountedRef.current) setVoiceImporting(false);
    }
  }, [stopVoicePlayback, voiceCap]);

  // Captions: a new one starts at the playhead and lasts two seconds (or less, near the end).
  const visibleCaptions = captions.filter(isVisible);

  const tenth = (value: number) => Math.round(value * 10) / 10;

  const editCaptionText = useCallback((id: string, text: string) => {
    setCaptions((previous) => previous.map((item) => (item.id === id ? retimeCaptionText(item, text) : item)));
  }, []);

  const deleteCaptions = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const removed = new Set(ids);
    const next = captions.filter((item) => !removed.has(item.id));
    setCaptions(next);
    setEditingCaption((current) => (current && removed.has(current) ? null : current));
    setSelectedCaptionId((current) => (current && !removed.has(current) ? current : next[0]?.id ?? null));
    setCaptionNotice(next.length === 0
      ? 'Cleared all captions.'
      : ids.length === 1 ? 'Deleted caption line.' : `Deleted ${ids.length} caption lines.`);
  }, [captions]);

  const deleteCaption = useCallback((id: string) => deleteCaptions([id]), [deleteCaptions]);

  // A caption left with no text is dropped when its editor closes.
  const finishCaption = useCallback(() => {
    const id = editingCaption;
    setEditingCaption(null);
    if (id) setCaptions((previous) => previous.filter((item) => item.id !== id || item.text.trim()));
  }, [editingCaption]);

  const selectCaptionLine = useCallback((id: string) => {
    const item = captions.find((entry) => entry.id === id);
    if (!item) return;
    setSelectedCaptionId(id);
    setEditingCaption(id);
    seekTimeline(item.start);
  }, [captions, seekTimeline]);

  const selectCaptionFromPreview = useCallback((id: string) => {
    setSelectedCaptionId(id);
    setEditingCaption((current) => (current === id ? current : null));
  }, []);

  const transformCaption = useCallback((id: string, patch: Partial<CaptionItem>) => {
    setCaptions((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const splitCaptionLine = useCallback((id: string) => {
    const index = captions.findIndex((item) => item.id === id);
    const item = captions[index];
    if (!item) return;
    const at = useEditorStore.getState().playhead;
    if (at <= item.start + 0.15 || at >= item.end - 0.15) {
      setCaptionNotice('Move the playhead inside a caption line before you split it.');
      return;
    }
    const words = captionWords(item);
    const cut = words.findIndex((word) => at < word.end);
    if (cut <= 0 || cut >= words.length) {
      setCaptionNotice('Move the playhead inside a caption line before you split it.');
      return;
    }
    const leftText = words.slice(0, cut).map((word) => word.text).join(' ');
    const rightText = words.slice(cut).map((word) => word.text).join(' ');
    const left: CaptionItem = {
      ...item, id: `${item.id}-a-${Date.now()}`, text: leftText, start: item.start, end: at,
      words: words.slice(0, cut).map((word) => ({ ...word, end: Math.min(word.end, at) })),
    };
    const right: CaptionItem = {
      ...item, id: `${item.id}-b-${Date.now()}`, text: rightText, start: at, end: item.end,
      words: words.slice(cut).map((word) => ({ ...word, start: Math.max(word.start, at) })),
    };
    setCaptions((previous) => [...previous.slice(0, index), left, right, ...previous.slice(index + 1)]);
    setSelectedCaptionId(left.id);
    setEditingCaption(null);
    setCaptionNotice('Split caption line.');
  }, [captions]);

  const mergeCaptionNext = useCallback((id: string) => {
    const index = captions.findIndex((item) => item.id === id);
    const item = captions[index];
    const next = captions[index + 1];
    if (!item) return;
    if (!next || next.start - item.end > 1.5) {
      setCaptionNotice('There is no next caption line to merge.');
      return;
    }
    const merged: CaptionItem = {
      ...item,
      text: [item.text, next.text].filter(Boolean).join(' '),
      end: next.end,
      words: [...captionWords(item), ...captionWords(next)],
    };
    setCaptions((previous) => [...previous.slice(0, index), merged, ...previous.slice(index + 2)]);
    setSelectedCaptionId(merged.id);
    setEditingCaption(null);
    setCaptionNotice('Merged caption lines.');
  }, [captions]);

  const updateCaptionStyle = useCallback((patch: Partial<CaptionStyleSettings>) => {
    const next = { ...captionStyle, ...patch };
    setCaptionStyle(next);
    setCaptions((previous) => previous.map((item) => applyCaptionStyle(item, next, Boolean(patch.position))));
  }, [captionStyle]);

  const changeCaptionLanguage = useCallback((code: string) => {
    setCaptionLanguage(code);
    setCaptionNotice(null);
    if (captions.length > 0 || captionStatus === 'ready') generateAutoCaptions(code);
  }, [captionStatus, captions.length, generateAutoCaptions]);

  const removeFillerCaptions = useCallback(() => {
    if (!captions.length) return;
    const result = removeFillerWords(captions);
    setCaptions(result.captions);
    setEditingCaption(null);
    setSelectedCaptionId((current) => (result.captions.some((item) => item.id === current) ? current : result.captions[0]?.id ?? null));
    setCaptionNotice(result.removed
      ? `Removed ${result.removed} filler word${result.removed === 1 ? '' : 's'} from the caption text. The audio is not muted in this version, so the audio stays the same.`
      : 'No filler words were found.');
  }, [captions]);

  const closeCaptions = useCallback(() => {
    finishCaption();
    setCaptionNotice(null);
    setSelectedCaptionId(null);
    setCaptionsOpen(false);
  }, [finishCaption]);

  const startDrawing = useCallback(() => {
    setPanel(null);
    setSelection(null);
    setDrawing(true);
  }, []);

  const onDrawStart = useCallback(
    (event: GestureResponderEvent) => {
      const stroke: DrawStroke = { color: brushColor, size: brushSize, points: [normalisedPoint(event, drawWidth, drawHeight)] };
      activeStroke.current = stroke;
      setLiveStroke(stroke);
    },
    [brushColor, brushSize, drawHeight, drawWidth]
  );

  const onDrawMove = useCallback(
    (event: GestureResponderEvent) => {
      const stroke = activeStroke.current;
      if (!stroke) return;
      const point = normalisedPoint(event, drawWidth, drawHeight);
      const last = stroke.points[stroke.points.length - 1];
      // Skip tiny moves so a long stroke stays a short list of points.
      if (Math.hypot((point[0] - last[0]) * drawWidth, (point[1] - last[1]) * drawHeight) < 4) return;
      stroke.points = [...stroke.points, point];
      setLiveStroke({ ...stroke });
    },
    [drawHeight, drawWidth]
  );

  const onDrawEnd = useCallback(() => {
    const stroke = activeStroke.current;
    activeStroke.current = null;
    setLiveStroke(null);
    if (stroke) setStrokes((previous) => [...previous, stroke]);
  }, []);

  const undoStroke = useCallback(() => setStrokes((previous) => previous.slice(0, -1)), []);
  const clearStrokes = useCallback(() => setStrokes([]), []);

  // Download the edited photo(s) or video with all edits and the chosen music.
  const downloadEdited = useCallback(async (options: { watermark?: boolean; threadId?: string; external?: boolean } = {}) => {
    if (!picked.length || busy || abortRef.current || !appActiveRef.current) return false;
    setError(null);
    setNotice(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ value: 0, label: 'Exporting' });
    setPhotoNode(null);
    setCapture(null);
    const shareTemp = new Set<string>();
    let attachmentIndex = 0;
    const animatedStill = async (uri: string, width: number, height: number, durationMs = 3000) => {
      shareTemp.add(uri);
      const stamp = await captureOverlay(<EditorWatermark handle={useProfileStore.getState().me} />, 0, durationMs / 1000, width, height);
      shareTemp.add(stamp.uri);
      if (controller.signal.aborted || !mountedRef.current) throw new Error('Cancelled.');
      const result = await AudioMixer.exportTimeline({
        segments: [{ sourceUri: uri, startMs: 0, endMs: durationMs, still: true }],
        overlays: [{ imageUri: stamp.uri, startMs: 0, endMs: durationMs, pulsePeriodMs: 2400 }],
        speed: 1, maxFrameRate: 30, width: width - width % 2, height: height - height % 2, cameraVolume: 0,
      });
      shareTemp.add(result.uri);
      if (controller.signal.aborted || !mountedRef.current) throw new Error('Cancelled.');
      return result.uri;
    };
    const saveOrSend = async (files: string[], kind: 'photo' | 'video', durationMs?: number) => {
      if (controller.signal.aborted || !mountedRef.current) throw new Error('Cancelled.');
      if (options.watermark) for (const uri of files) shareTemp.add(uri);
      if (options.external) {
        setProgress({ value: 92, label: 'Opening another app' });
        if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing files is not available on this device.');
        for (const uri of files) {
          if (controller.signal.aborted || !mountedRef.current) throw new Error('Cancelled.');
          await Sharing.shareAsync(uri, {
            mimeType: kind === 'video' ? 'video/mp4' : 'image/jpeg',
            dialogTitle: kind === 'video' ? 'Open video in another app' : 'Open photo in another app',
          });
        }
        return;
      }
      if (!options.threadId) {
        await saveFilesToDevice(files);
        if (controller.signal.aborted || !mountedRef.current) throw new Error('Cancelled.');
        return;
      }
      setProgress({ value: 90, label: 'Sending edited media' });
      let sent = 0;
      for (const uri of files) {
        if (controller.signal.aborted || !mountedRef.current) throw new Error('Cancelled.');
        const file = kind === 'video' ? { name: 'esogram.mp4', mime: 'video/mp4' } : { name: 'esogram.jpg', mime: 'image/jpeg' };
        try {
          const uploaded = await uploadMessageFile(uri, file.name, file.mime, { signal: controller.signal });
          const message = await postThreadMedia(options.threadId, uploaded.key, kind, durationMs, undefined,
            `${publishKey}-share-${attachmentIndex++}`, controller.signal);
          if (controller.signal.aborted || !mountedRef.current) throw new Error('Cancelled.');
          if (!message) throw new Error('The conversation did not accept this attachment.');
          sent += 1;
        } catch (error) {
          if (sent) throw new Error(`Sent ${sent} of ${files.length} attachments before the connection failed.`);
          throw error;
        }
      }
    };
    try {
      const state = useEditorStore.getState();
      assertNoUnsupportedSpeedCurves(state.clips, supportsSpeedCurve());
      assertNoUnsupportedVoiceEffects(state.clips, { pitch: supportsVoicePitch(), filter: supportsVoiceFilter() });
      assertNoUnsupportedMotionBlur(state.clips, supportsMotionBlur());
      assertNoUnsupportedReverse(state.clips, supportsClipReverse());
      const allPhotos = state.clips.every((item) => item.type === 'photo');
      const allVideos = state.clips.every((item) => item.type === 'video');
      if (!allPhotos && (!allVideos || state.createType === 'post')) {
        for (let index = 0; index < state.clips.length; index += 1) {
          if (controller.signal.aborted) return;
          const { media, span } = await renderMixedSlide(state, index, controller,
            (value, label) => { if (!controller.signal.aborted && mountedRef.current) setProgress({ value, label }); }, options.watermark && (Platform.OS !== 'android' || state.clips[index].type === 'video'));
          if (options.watermark && media.uri !== state.clips[index].uri) shareTemp.add(media.uri);
          let output = media.uri;
          let kind: 'photo' | 'video' = media.type === 'image' ? 'photo' : 'video';
          const durationMs = Math.max(1, Math.round((span.end - span.start) * 1000));
          if (options.watermark && kind === 'photo' && Platform.OS === 'android') {
            output = await animatedStill(output, media.width || 1080, media.height || 1920, Math.max(1000, durationMs));
            kind = 'video';
          }
          if (music && !music.isOriginal && !musicMuted && musicVolume > 0) {
            const startMs = Math.max(0, Math.round(music.startTime * 1000));
            const remaining = music.trackDuration == null ? durationMs : Math.max(0, music.trackDuration * 1000 - startMs);
            const musicDurationMs = music.loopToFit ? durationMs : Math.min(durationMs, remaining);
            if (!musicDurationMs) throw new Error('Choose a valid music segment before downloading.');
            setProgress({ value: 75, label: 'Adding music' });
            const mixed = await mixVideoAudio(output, music.id, {
              sourceIsPhoto: kind === 'photo', videoDurationMs: durationMs,
              musicStartMs: startMs, musicDurationMs, loopMusic: music.loopToFit,
              videoVolume: kind === 'photo' ? 0 : soundCues.length ? 1 : videoVolume, musicVolume,
              musicFadeInMs: Math.round(musicFadeIn * 1000), musicFadeOutMs: Math.round(musicFadeOut * 1000),
            });
            output = mixed.uri;
            if (options.watermark) shareTemp.add(output);
            kind = 'video';
          }
          await saveOrSend([output], kind, durationMs);
        }
        setProgress(null);
        setNotice(options.external ? 'Share sheet closed. The other app can now import the file.' : options.threadId ? 'Sent in Messages.' : 'Edited media saved to your gallery.');
        return !controller.signal.aborted;
      }
      const files: string[] = [];
      if (allPhotos) {
        if (cover && !options.threadId && !options.watermark && !options.external) {
          setProgress({ value: 0, label: 'Drawing cover' });
          const coverHeight = Math.round((PHOTO_EXPORT_WIDTH * screenHeight) / screenWidth);
          const coverUri = await capturePhoto(
            <CoverArt uri={cover.uri} text={coverText} color={coverColor} width={screenWidth} height={screenHeight} crop={cover.crop} aspect={cover.aspect} />,
            screenWidth,
            screenHeight,
            PHOTO_EXPORT_WIDTH,
            coverHeight
          );
          files.push(coverUri);
        }
        for (let index = 0; index < state.clips.length; index += 1) {
          if (controller.signal.aborted) return;
          setProgress({ value: Math.round((index / state.clips.length) * 70), label: 'Drawing photos' });
          const slideClip = state.clips[index];
          const span = photoSlideSpan(state.clips, index, state.speed);
          if (!span) throw new Error('A photo slide has no timing. Try again.');
          const frame = photoFrameForClip(slideClip);
          const exportWidth = PHOTO_EXPORT_WIDTH;
          const exportHeight = Math.round(PHOTO_EXPORT_WIDTH / frame.ratio);
          const uri = await captureEditedPhoto(
            slideClip,
            span,
            state,
            exportWidth,
            exportHeight,
            options.watermark && Platform.OS !== 'android'
          );
          const musicWindow = music && !music.isOriginal && !musicMuted && musicVolume > 0 && Platform.OS === 'android'
            ? (music.loopToFit ? { startTime: 0, duration: PHOTO_MUSIC_MAX_SECONDS } : photoMusicSelection(music.trackDuration, music.startTime)) : null;
          const musicDurationMs = musicWindow ? Math.min(PHOTO_MUSIC_EXPORT_MS, Math.round(musicWindow.duration * 1000)) : 0;
          let output = options.watermark && Platform.OS === 'android'
            ? await animatedStill(uri, exportWidth, exportHeight, musicDurationMs || undefined) : uri;
          if (music && musicWindow && musicDurationMs > 0) {
            setProgress({ value: 72, label: 'Adding music' });
            const mixed = await mixVideoAudio(output, music.id, {
              sourceIsPhoto: !options.watermark,
              videoDurationMs: musicDurationMs,
              musicStartMs: Math.round(musicWindow.startTime * 1000),
              musicDurationMs,
              loopMusic: music.loopToFit,
              videoVolume: 0,
              musicVolume: musicMuted ? 0 : musicVolume,
              musicFadeInMs: musicMuted ? 0 : Math.round(musicFadeIn * 1000), musicFadeOutMs: musicMuted ? 0 : Math.round(musicFadeOut * 1000),
            });
            output = mixed.uri;
            if (options.watermark) shareTemp.add(output);
          }
          files.push(output);
        }
        if (controller.signal.aborted) return;
        setProgress({ value: 88, label: 'Saving download' });
        await saveOrSend(files, (options.watermark || (music && !music.isOriginal && !musicMuted && musicVolume > 0)) && Platform.OS === 'android' ? 'video' : 'photo');
        setProgress(null);
        const note = music && Platform.OS !== 'android' ? ' Music is attached to the post, not the photo file.' : '';
        if (options.external) { setNotice('Share sheet closed. The other app can now import the file.'); return !controller.signal.aborted; }
        if (options.threadId) { setNotice('Sent in Messages.'); return !controller.signal.aborted; }
        setNotice(allPhotos ? `${files.length === 1 ? 'Photo' : `${files.length} photos`} saved to your gallery.${note}` : 'Edited video saved to your gallery.');
        return;
      }
      setProgress({ value: 0, label: 'Exporting video' });
      const exported = await exportEditedVideo(state, controller, (value, label) => { if (!controller.signal.aborted && mountedRef.current) setProgress({ value, label }); }, options.watermark);
      if (options.watermark) shareTemp.add(exported.uri);
      if (controller.signal.aborted) return;
      let output = exported.uri;
      const videoDurationMs = Math.max(1, Math.round((exported.duration ?? state.clips[0].sourceDuration) * 1000));
      // The same mix rules as Post: a voiceover can replace the original sound.
      let videoTrackVolume = voiceover && !keepOriginalSound ? 0 : videoVolume;
      if (music && !music.isOriginal && musicVolume > 0) {
        setProgress({ value: 75, label: 'Adding music' });
        const musicStartMs = Math.max(0, Math.round(music.startTime * 1000));
        const remainingMs = music.trackDuration == null ? videoDurationMs : Math.max(0, music.trackDuration * 1000 - musicStartMs);
        const musicDurationMs = music.loopToFit ? videoDurationMs : Math.min(videoDurationMs, remainingMs);
        if (musicDurationMs <= 0) throw new Error('The selected music clip is outside the track duration. Choose the track again.');
        const mixed = await mixVideoAudio(output, music.id, {
          videoDurationMs,
          musicStartMs,
          musicDurationMs,
          loopMusic: music.loopToFit,
          videoVolume: videoTrackVolume,
          musicVolume: musicMuted ? 0 : musicVolume,
          musicFadeInMs: musicMuted ? 0 : Math.round(musicFadeIn * 1000),
          musicFadeOutMs: musicMuted ? 0 : Math.round(musicFadeOut * 1000),
          musicDucking: musicMuted ? undefined : musicDuckingWindow(duckingEnabled, voiceover),
        });
        if (controller.signal.aborted) return;
        output = mixed.uri;
        if (options.watermark) shareTemp.add(output);
        videoTrackVolume = 1;
      }
      if (voiceover && voiceover.startMs < videoDurationMs) {
        setProgress({ value: 82, label: 'Adding voiceover' });
        const voiceMs = Math.max(1, Math.min(voiceover.durationMs, videoDurationMs - voiceover.startMs));
        const voiced = await AudioMixer.mix(output, voiceover.uri, {
          musicStartMs: voiceover.sourceStartMs,
          musicDelayMs: voiceover.startMs,
          musicDurationMs: voiceMs,
          videoDurationMs,
          videoVolume: videoTrackVolume,
          musicVolume: voiceover.volume,
        });
        if (controller.signal.aborted) return;
        output = voiced.uri;
        if (options.watermark) shareTemp.add(output);
      }
      if (previewSoundCues.length) {
        setProgress({ value: 84, label: 'Adding sound effects' });
        const mixed = await mixTimelineSoundEffects({ uri: output, durationMs: videoDurationMs,
          cameraGain: voiceover ? 1 : videoTrackVolume, cues: previewSoundCues, signal: controller.signal });
        if (mixed) { output = mixed.uri; shareTemp.add(output); }
      }
      if (cover && !options.threadId && !options.watermark && !options.external) {
        setProgress({ value: 85, label: 'Drawing cover' });
        const coverUri = await captureCoverVideo(
          <CoverArt uri={cover.uri} text={coverText} color={coverColor} width={CAPTURE_WIDTH} height={CAPTURE_HEIGHT} crop={cover.crop} aspect={cover.aspect} />
        );
        if (controller.signal.aborted) return;
        files.push(coverUri);
      }
      files.push(output);
      setProgress({ value: 88, label: 'Saving download' });
      await saveOrSend(files, 'video', videoDurationMs);
      setProgress(null);
      if (options.external) { setNotice('Share sheet closed. The other app can now import the file.'); return !controller.signal.aborted; }
      if (options.threadId) { setNotice('Sent in Messages.'); return !controller.signal.aborted; }
      setNotice(cover ? 'Edited video and cover saved to your gallery.' : 'Edited video saved to your gallery.');
      return !controller.signal.aborted;
    } catch (cause) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setProgress(null);
      setError(cause instanceof Error ? cause.message : 'Could not download this edit. Try again.');
    } finally {
      void Promise.all([...shareTemp].map(deleteEditorTemp));
      if (abortRef.current === controller) {
        abortRef.current = null;
        if (mountedRef.current) { setCapture(null); setPhotoNode(null); }
      }
    }
  }, [duckingEnabled, musicFadeIn, musicFadeOut, busy, captureOverlay, publishKey, captureEditedPhoto, capturePhoto, captureCoverVideo, cover, coverColor, coverText, exportEditedVideo, keepOriginalSound, music, musicMuted, musicVolume, photoFrameForClip, picked.length, renderMixedSlide, saveFilesToDevice, screenHeight, screenWidth, videoVolume, voiceover, soundCues, previewSoundCues, videoOverlays, storySelected]);

  const importExternalEdit = useCallback(async () => {
    if (busy || abortRef.current || !appActiveRef.current) return;
    setError(null);
    setNotice(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: true, multiple: false });
      const asset = picked.assets?.[0];
      if (!mountedRef.current || picked.canceled || !asset?.uri) return;
      let duration = 15;
      try {
        const { sound, status } = await Audio.Sound.createAsync({ uri: asset.uri }, { shouldPlay: false });
        try {
          if (status.isLoaded && status.durationMillis) duration = status.durationMillis / 1000;
        } finally {
          await sound.unloadAsync().catch(() => {});
        }
      } catch {
        // A video without an audio track still imports with a safe default length.
      }
      if (!Number.isFinite(duration) || duration <= 0) duration = 15;
      const state = useEditorStore.getState();
      if (!state.clips.length) return;
      if (state.clips.every((item) => item.type === 'photo')) {
        setError('Import an edited video into a video reel or story.');
        return;
      }
      const index = Math.max(0, Math.min(state.currentClip, state.clips.length - 1));
      state.replaceClip(index, asset.uri, 'video', duration);
      useEditorStore.getState().setPlayhead(0);
      setNotice('Edited video imported. Review it, then post.');
    } catch {
      if (mountedRef.current) setError('Could not import this video. Try another file.');
    }
  }, [busy]);

  // Story posts the edited current photo, or the edited video, with its music and mix levels.
  const postedStoryClips = useRef(new Set<string>());
  const postStory = useCallback(async (targetAudience: 'EVERYONE' | 'CLOSE_FRIENDS', unlockClean?: (files: string[]) => void) => {
    if (abortRef.current || !appActiveRef.current) return;
    setError(null);
    setNotice(null);
    const first = picked[0];
    const storyEditor = useEditorStore.getState();
    const mentionUsernames = [...new Set(storyEditor.texts.flatMap((layer) => mentionsIn(layer.text)))];
    if (mentionUsernames.length > 20) {
      setError('A story can mention at most 20 people');
      return;
    }
    if (!first) {
      setError('Choose a photo or video first.');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ value: 5, label: 'Preparing story' });
    const releases: (() => void)[] = [];
    const publishedFiles: string[] = [];
    try {
      const original = useEditorStore.getState();
      assertNoUnsupportedSpeedCurves(original.clips, supportsSpeedCurve());
      assertNoUnsupportedVoiceEffects(original.clips, { pitch: supportsVoicePitch(), filter: supportsVoiceFilter() });
      assertNoUnsupportedMotionBlur(original.clips, supportsMotionBlur());
      assertNoUnsupportedReverse(original.clips, supportsClipReverse());
      const state = { ...original, clips: original.clips.map(storyClip), speed: 1, autoCutPlan: null };
      for (const [index, item] of state.clips.entries()) {
        if (postedStoryClips.current.has(item.id)) continue;
        if (controller.signal.aborted) throw new Error('Cancelled.');
        const storyDuration = item.freezeFrameUri ? clipOutputDuration(item, 1) : item.end;
        const { media: rendered } = await renderMixedSlide(state, index, controller, (value, label) => {
          if (!controller.signal.aborted && mountedRef.current) setProgress({ value, label });
        }, false, releases);
        if (rendered.type === 'video' && !(Math.abs((rendered.duration ?? 0) - storyDuration) <= 0.1)) {
          throw new Error('The exported video does not match the Story duration.');
        }
        const media = rendered.type === 'video' ? { ...rendered, duration: storyDuration } : rendered;
        const mediaType = media.type === 'image' ? 'IMAGE' : 'VIDEO';
        const storyVideoVolume = voiceover || previewSoundCues.length ? 1 : videoVolume;
        const preparedMedia = await preparePostMedia(media);
        publishedFiles.push(preparedMedia.uri);
        const invalid = validateMedia(preparedMedia);
        if (invalid) {
          throw new Error(
            invalid === 'tooLong' ? 'Videos must be 60 seconds or shorter.' : invalid === 'tooLarge' ? 'Choose a file under 8 MB / 60 MB.' : 'This file is not supported.'
          );
        }
        setProgress({ value: 40, label: 'Uploading story' });
        const optimized = await optimizeMedia(preparedMedia, media.editedExport ? 'original' : DEFAULT_QUALITY, { signal: controller.signal });
        const uploaded = await uploadStoryMedia(optimized.media, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setProgress({ value: 90, label: 'Publishing story' });
        const photoMusic = music && mediaType === 'IMAGE' ? photoMusicSelection(music.trackDuration, music.startTime) : null;
        const musicStart = music ? (photoMusic ? photoMusic.startTime : Math.max(0, music.startTime)) : 0;
        const storyMusic = music
          ? {
              trackId: music.id,
              title: music.title,
              artist: music.artist,
              startAt: musicStart,
              startTime: musicStart,
              duration: music.loopToFit ? storyDuration : photoMusic
                ? photoMusic.duration
                : Math.max(1, Math.min(15, Math.max(1, (music.trackDuration ?? 15) - musicStart))),
            }
          : null;
        const row = await createStory({
          mention_usernames: mentionUsernames,
          media_type: mediaType,
          media_key: uploaded.key,
          media_url: uploaded.url,
          duration: storyDuration,
          audience: targetAudience,
          video_volume: storyVideoVolume,
          music_volume: musicVolume,
          music_muted: musicMuted,
          music: storyMusic,
          editor_draft: editorDraft ? draftPublishMetadata(editorDraft) : null,
        }, controller.signal);
        if (controller.signal.aborted || !mountedRef.current) return;
        if (!row || row.moderation?.status === 'blocked' || (unlockClean && row.moderation?.status === 'review')) throw new Error('Could not post your story.');
        postedStoryClips.current.add(item.id);
        // Put the new story in the local ring at once, so Home shows it in the
        // tray as soon as the editor closes. The server row takes over on sync.
        const username = useProfileStore.getState().me;
        if (username && row.moderation?.status !== 'review') {
          const storyKind: 'photo' | 'video' = mediaType === 'IMAGE' ? 'photo' : 'video';
          const localMusic = storyMusic
            ? {
                id: storyMusic.trackId,
                title: storyMusic.title,
                artist: storyMusic.artist,
                startTime: storyMusic.startAt,
                duration: storyMusic.duration,
              }
            : undefined;
          useStoryStore.getState().receiveStory({
            id: `story-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            remoteId: row.id,
            username,
            kind: storyKind,
            image: storyKind === 'photo' ? uploaded.url : undefined,
            video: storyKind === 'video' ? uploaded.url : undefined,
            durationMs: Math.max(1000, storyDuration * 1000),
            createdAt: new Date().toISOString(),
            audience: targetAudience === 'CLOSE_FRIENDS' ? 'close_friends' : 'everyone',
            stickers: [],
            likes: 0,
            replies: 0,
            viewers: [],
            music: localMusic,
            videoVolume: storyVideoVolume,
            musicVolume,
            musicMuted,
          });
        }
      }
      setProgress(null);
      clearCheckpoint();
      if (mountedRef.current && appActiveRef.current && !controller.signal.aborted) {
        if (unlockClean) unlockClean(publishedFiles); else await onPosted();
      }
    } catch (cause) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setProgress(null);
      setError(cause instanceof Error ? cause.message : 'Could not post your story.');
    } finally {
      if (!unlockClean) releases.forEach((release) => release());
      if (abortRef.current === controller) {
        abortRef.current = null;
        if (mountedRef.current) { setCapture(null); setPhotoNode(null); }
      }
    }
  }, [clearCheckpoint, editorDraft, music, musicMuted, musicVolume, onPosted, picked, previewSoundCues.length, renderMixedSlide, videoVolume, voiceover, videoOverlays]);

  const exportWithWatermark = (options: { animated: true; source: 'share_sheet' }) => {
    return downloadEdited({ watermark: options.animated });
  };
  const downloadCleanShare = async () => {
    if (abortRef.current || !appActiveRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setNotice(null);
    setProgress({ value: 90, label: 'Saving download' });
    try {
      await saveFilesToDevice(cleanShareFiles);
      if (!controller.signal.aborted && mountedRef.current) setNotice('Edited media saved to your gallery.');
    } catch {
      if (!controller.signal.aborted && mountedRef.current) setError('Could not save the media to this device.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        if (mountedRef.current) setProgress(null);
      }
    }
  };

  const showSoundPicker = () => {
    setTimelineMusic(false);
    musicHeight.setValue(musicDetents[musicDetent]);
    musicScrollOffset.current = 0;
    autoMusicSuppressed.current = true;
    // Keep the song that was attached to the edit. The picker previews the
    // first row and only attaches it when the red check / Done is pressed.
    committedMusicRef.current = music;
    useAudioPreviewStore.getState().stop();
    void stopVoicePlayback();
    if (addedSoundMuted) {
      setMusicMuted(false);
      if (musicLevel <= 0) setMusicVolume(defaultMusicLevel);
    }
    closeCanvasSheet();
    setSoundView('list');
    setSearchOpen(false);
    setSoundQuery('');
    setSoundRows([]);
    setSoundLoading(true);
    setPreviewStatus('idle');
    setPickerPlaying(false);
    setSoundOpen(true);
    // Keep the visual preview alive behind the sheet, even when the timeline
    // was paused before the pill was tapped.
    if (clip?.type === 'video') {
      setPlaying(true);
      void videoRef.current?.playAsync().catch(() => {});
    }
  };

  const saveDraftAndClose = async () => {
    if (savingDraft.current || !latestDraftRef.current) return;
    savingDraft.current = true;
    setExitSheet(false);
    setProgress({ value: 0, label: 'Saving draft' });
    try {
      const snapshot = latestDraftRef.current;
      const legacy = draft?.draftId?.includes(':');
      await saveSharedEditorDraft(owner, { ...snapshot, playhead: useEditorStore.getState().playhead, draftId: legacy ? undefined : snapshot.draftId }, username);
      if (legacy && draft?.draftId) await removeDraft(owner, username, draft.draftId);
      clearCheckpoint();
      useNotificationStore.setState({ toast: { id: randomUUID(), text: 'Draft saved', route: '/create/drafts' } });
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Draft could not be saved.');
    } finally {
      savingDraft.current = false;
      setProgress(null);
    }
  };

  const savePreviewHandoff = (resume: boolean) => {
    const state = useEditorStore.getState();
    resumePositionRef.current = sourceAtTimeline(state.clips, state.playhead, state.speed).source;
    resumeWasPlayingRef.current = resume;
  };

  const requestClose = () => {
    if (savingDraft.current) return;
    if (exitSheet) { setExitSheet(false); return; }
    if (sfxOpen) { setSfxOpen(false); return; }
    if (magicOpen) { setMagicOpen(false); return; }
    if (timelineAdjustOpen) { setTimelineAdjustOpen(false); setAdjustmentPreview(null); return; }
    if (photoAdjustOpen) { setPhotoAdjustPreview(null); setPhotoAdjustOpen(false); return; }
    if (captionsOpen) { closeCaptions(); return; }
    if (voiceOpen) { void cancelVoice(); return; }
    if (multiTrackOpen) {
      if (panel === 'effects') { setPanel(null); return; }
      savePreviewHandoff(playing);
      setMultiTrackOpen(false);
      return;
    }
    if (busy) {
      abortRef.current?.abort();
      abortRef.current = null;
      setProgress(null);
      setCapture(null);
      setPhotoNode(null);
    }
    if (step === 'post') {
      if (postPreview) { setPostPreview(false); pauseVideo(); }
      else if (coverOpen) cancelCoverEdit();
      else if (!composerBack.current?.()) { setStep('edit'); setPlaying(true); }
      return;
    }
    if (textEditing) { cancelTextEdit(); return; }
    if (closeCanvasSheet()) return;
    setExitSheet(true);
  };
  useEffect(() => {
    if (!backHandler) return;
    backHandler.current = requestClose;
    return () => { backHandler.current = null; };
  });

  const sheetMode: EditorSheetMode = textEditing ? 'text' : panel === 'stickers' ? 'stickers' : templatesOpen ? 'templates' : 'closed';
  const canvasSheetOpen = Boolean(settingsOpen || shareOpen || sheetMode !== 'closed' || soundOpen ||
    panel || moreOpen || videoSizeOpen || videoTool || autoCutOpen || photoAdjustOpen);
  const railOpacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const animation = Animated.timing(railOpacity, {
      toValue: templatesOpen ? 0 : 1,
      duration: 150,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [railOpacity, templatesOpen]);
  function closeTextStyles() {
    textEditStart.current = null;
    animateCanvasLayout();
    Keyboard.dismiss();
    setTextPanel('font');
    if (editingTextId && !selectedText?.text.trim()) {
      removeText(editingTextId);
      if (selection?.id === editingTextId) setSelection(null);
    }
    setEditingTextId(null);
    setSelection(null);
  }
  function cancelTextEdit() {
    const start = textEditStart.current;
    const editing = editingTextId;
    textEditStart.current = null;
    animateCanvasLayout();
    Keyboard.dismiss();
    setTextPanel('font');
    if (start) {
      if (start.isNew) {
        removeText(start.id);
      } else if (start.snapshot) {
        const saved = start.snapshot;
        updateText(start.id, {
          text: saved.text, font: saved.font, color: saved.color, background: saved.background,
          backgroundStyle: saved.backgroundStyle, align: saved.align, appearance: saved.appearance,
          animation: saved.animation, start: saved.start, end: saved.end,
        });
        setOverlayTransform('text', start.id, { x: saved.x, y: saved.y, scale: saved.scale, rotation: saved.rotation });
      }
    }
    if (selection?.id === editing) setSelection(null);
    setEditingTextId(null);
  }
  function closeCanvasSheet(): boolean {
    if (soundOpen) {
      Keyboard.dismiss();
      closeSounds();
    } else if (settingsOpen) setSettingsOpen(false);
    else if (shareOpen) { Keyboard.dismiss(); setShareOpen(false); }
    else if (templatesOpen) setTemplatesOpen(false);
    else if (textEditing) closeTextStyles();
    else if (panel) { setPanel(null); setReplaceStickerId(null); }
    else if (moreOpen) setMoreOpen(false);
    else if (videoSizeOpen) setVideoSizeOpen(false);
    else if (videoTool) setVideoTool(null);
    else if (retouchOpen) setRetouchOpen(false);
    else if (photoAdjustOpen) { setPhotoAdjustPreview(null); setPhotoAdjustOpen(false); }
    else if (autoCutOpen) { cancelBeatAnalysis(); setAutoCutOpen(false); }
    else return false;
    return true;
  }

  const onCanvasPress = () => {
    if (closeCanvasSheet()) return;
    if (clip?.type === 'video') togglePlay();
  };

  const openPanel = (name: Panel) => {
    const wasOpen = panel === name;
    closeCanvasSheet();
    if (wasOpen) return;
    setPanel(name);
    if (name === 'effects' && clip?.type === 'video') pauseVideo();
  };

  const applyTemplate = (choice: TemplatePreset | null) => {
    const state = useEditorStore.getState();
    const baseline = templateBaseline.current ?? {
      clips: state.clips, texts: state.texts, stickers: state.stickers, speed: state.speed,
      transition: transitionId, filters: slideFilters, ratios: photoRatios, transforms: photoTransforms,
      videoSize, videoTransform, music, effectId, effectStrength, autoCutPlan: state.autoCutPlan,
    };
    if (!choice && !templateBaseline.current) return;
    templateBaseline.current = choice ? baseline : null;
    setTemplate(choice?.id ?? null);
    const baseClips = state.clips.map((item) => baseline.clips.find(({ id }) => id === item.id) ?? item);
    const structure = choice?.photoLook ? null : choice?.structure;
    const fitted = structure ? fitTemplateClips(baseClips, structure) : baseClips;
    const rate = structure?.speed ?? baseline.speed;
    const cutClip = fitted.length === 1 && fitted[0].type === 'video' ? fitted[0] : null;
    const templateCut = choice && cutClip
      ? buildTemplateAutoCutPlan(cutClip.start * 1000, cutClip.end * 1000, effectiveClipSpeed(cutClip, rate))
      : null;
    const length = timelineDuration(fitted, rate);
    const filters = { ...baseline.filters };
    const ratios = { ...baseline.ratios };
    const transforms = { ...baseline.transforms };
    fitted.forEach((item, index) => {
      const slot = choice?.photoLook ? choice.structure.slots[0] : structure?.slots[index];
      if (!slot || slot.kind !== item.type) return;
      filters[item.id] = { name: slot.filter, intensity: 90 };
      if (item.type === 'photo' && !choice?.photoLook) {
        ratios[item.id] = slot.ratio === '16:9' ? 'original' : slot.ratio;
        transforms[item.id] = slot.crop;
      }
    });
    const layoutTexts: TextOverlay[] = structure ? structure.texts.map((item, index) => ({
      ...item, id: `template-text-${index}`, start: item.start * length, end: item.end * length,
      text: baseline.texts[index]?.text ?? '',
    })) : [];
    const layoutStickers: StickerOverlay[] = structure ? structure.stickers.map((item, index) => ({
      ...item, id: `template-sticker-${index}`, start: item.start * length, end: item.end * length,
      kind: 'Emoji', label: 'Template sticker',
    })) : [];
    useEditorStore.setState({
      clips: fitted, speed: rate, autoCutPlan: choice && cutClip ? (templateCut ? { ...templateCut, clipId: cutClip.id } : null) : baseline.autoCutPlan,
      texts: [...layoutTexts, ...baseline.texts.slice(layoutTexts.length)],
      stickers: [...layoutStickers, ...baseline.stickers.slice(layoutStickers.length)],
    });
    state.setCurrentClip(state.currentClip);
    if (templateCut) {
      void videoRef.current?.setStatusAsync({ positionMillis: templateCut.segments[0].startMs, shouldPlay: playingRef.current }).catch(() => {});
    }
    setSelection(null);
    setTransitionId(structure?.transition ?? baseline.transition);
    setEffectId(choice?.effectId ?? baseline.effectId);
    setEffectStrength(choice?.effectId ? 100 : baseline.effectStrength);
    setSlideFilters(filters);
    setPhotoRatios(ratios);
    setPhotoTransforms(transforms);
    setVideoSize(structure?.videoRatio ?? baseline.videoSize);
    setVideoTransform(structure?.videoCrop ?? baseline.videoTransform);
    setMusic((current) => {
      if (!current) return current;
      if (current.trimDuration != null) return current;
      if (!structure) return baseline.music?.id === current.id ? { ...current, startTime: baseline.music.startTime, duration: baseline.music.duration } : current;
      if (current.loopToFit) return { ...current, startTime: 0, duration: length };
      const maxStart = Math.max(0, (current.trackDuration ?? length) - length);
      const startTime = current.isOriginal ? current.startTime : Math.min(structure.musicStart, maxStart);
      return { ...current, startTime, duration: Math.min(length, current.trackDuration ?? length) };
    });
  };

  useEffect(() => {
    const initial = initialAudio?.template;
    if (!initial || appliedInitialTemplate.current || !clip || !music || music.id !== initialAudio?.id) return;
    appliedInitialTemplate.current = true;
    if (initial.structure.slots[0]?.kind === clip.type) applyTemplate(initial);
  });

  const goNext = () => {
    if (!mediaReady) return;
    cancelBeatPostPreview();
    closeCanvasSheet();
    setError(null);
    setNotice(null);
    setPanel(null);
    setSelection(null);
    pauseVideo();
    setStorySelected(false);
    setStep('post');
  };

  const addVideoOverlay = async () => {
    if (videoOverlayPicking.current || !supportsVideoLayers() || videoOverlays.length >= 3) return;
    videoOverlayPicking.current = true;
    pauseVideo();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos', 'images'], allowsMultipleSelection: false });
      if (!mountedRef.current || result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const isPhoto = asset.type === 'image' || !asset.duration;
      const duration = isPhoto ? 3 : (asset.duration ?? 0) / 1000;
      const start = Math.max(0, Math.min(useEditorStore.getState().playhead, totalSeconds));
      const end = Math.min(totalSeconds, start + duration);
      if (!/^(file|content):\/\//.test(asset.uri) || !asset.width || !asset.height || !Number.isFinite(duration) || end - start < 0.02) {
        Alert.alert('Could not add overlay', 'Choose a photo or video before the end of the timeline.');
        return;
      }
      const layer: VideoOverlay = { id: randomUUID(), uri: asset.uri, ...(isPhoto ? { photo: true } : {}),
        sourceDuration: duration, sourceStart: 0, start, end, width: asset.width, height: asset.height,
        x: 0.5, y: 0.5, scale: 1, rotation: 0 };
      setVideoOverlays((current) => current.length < 3 ? [...current, layer] : current);
      setSelectedVideoOverlay(layer.id);
    } catch {
      if (mountedRef.current) Alert.alert('Could not add overlay', 'Choose the photo or video again.');
    } finally {
      videoOverlayPicking.current = false;
    }
  };

  const onGreenScreenPreviewError = useCallback(() =>
    setNotice('Could not preview the green screen. It will appear in the exported video.'), []);
  const chooseGreenScreenBackground = async (kind: 'photo' | 'video' = 'photo') => {
    if (busy || !clip || clip.type !== 'video') return;
    if (kind === 'video' && !supportsVideoBackgroundVideo()) {
      setError('Video green-screen backgrounds need an updated debug Android build.');
      return;
    }
    try {
      const result = kind === 'video'
        ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false });
      const asset = result.assets?.[0];
      if (!mountedRef.current || result.canceled || !asset?.uri) return;
      const uri = asset.uri;
      const duration = (asset.duration ?? 0) / 1000;
      if (!/^(file|content):\/\//.test(uri) || (kind === 'video' && (!Number.isFinite(duration) || duration <= 0))) {
        setError(kind === 'video' ? 'Choose a local video for the green screen.' : 'Choose a local photo for the green screen.');
        return;
      }
      const store = useEditorStore.getState();
      const stored = kind === 'video' ? store.setClipBackgroundVideo(clip.id, uri) : store.setClipBackgroundImage(clip.id, uri);
      if (!stored) {
        setError(kind === 'video' ? 'Choose a local video for the green screen.' : 'Choose a local photo for the green screen.');
        return;
      }
      setError(null);
      setGreenScreenOpen(false);
      setNotice(kind === 'video' ? 'Video green-screen background added.' : 'Green screen background added.');
    } catch {
      if (mountedRef.current) setError(kind === 'video' ? 'Could not open your videos.' : 'Could not open your pictures.');
    }
  };
  const removeGreenScreenBackground = () => {
    if (!clip) return;
    const store = useEditorStore.getState();
    store.setClipBackgroundImage(clip.id, null);
    store.setClipBackgroundVideo(clip.id, null);
    setGreenScreenOpen(false);
    setNotice('Green screen background removed.');
  };

  latestDraftRef.current = {
    draftId: draft?.draftId, trayExpanded,
    clips: originalClips, videoOverlays, currentClip, speed: originalSpeed, storyMode: storySelected, postMode: createType === 'post', audience, privacy, caption, postDetails, postLocation, publishKey, texts, stickers, music, musicMuted, musicLevel, autoMusic: { ...autoMusicState.current },
    videoVolume: originalLevel, videoSize, videoTransform, photoRatios, photoTransforms, slideFilters, retouches: slideRetouch, photoAdjustments: slideAdjustments, effectId, effectStrength,
    transition: transitionId, strokes, captions, captionLanguage, captionStyle, musicDetent, musicScrollOffset: musicScrollOffset.current,
    soundCues, adjustments, magicLook,
    voiceover: voiceUri ? { uri: voiceUri, seconds: voiceDurationSec, volume: voiceVolume, start: voiceStart, sourceStart: voiceSourceStart, keepsOriginal: keepOriginalSound } : undefined,
    cover: cover ? { ...cover, text: coverText, color: coverColor } : undefined,
    autoCutPlan, rotationDeg, duckingEnabled, musicFadeIn, musicFadeOut, coverTimeMs,
    photoBeat: savedPhotoBeat && originalClips.length === savedPhotoBeat.ids.length &&
      originalClips.every((item, index) => item.type === 'photo' && item.id === savedPhotoBeat.ids[index] && item.uri === savedPhotoBeat.uris[index])
      ? { audioId: savedPhotoBeat.audioId, clipIds: [...savedPhotoBeat.ids], boundaries: [...savedPhotoBeat.boundaries],
          startMs: savedPhotoBeat.startMs, durationMs: savedPhotoBeat.durationMs } : null,
  };

  useEffect(() => {
    if (!appActive || !checkpointOwner.current || checkpointClosed.current || !clips.length) return;
    const timer = setTimeout(() => {
      if (!mountedRef.current || !appActiveRef.current || checkpointClosed.current || !checkpointOwner.current) return;
      const draft = latestDraftRef.current;
      if (draft) void writeEditorCheckpoint(checkpointOwner.current, {
        ...draft, music: soundOpenRef.current ? committedMusicRef.current : draft.music,
        musicScrollOffset: musicScrollOffset.current, playhead: useEditorStore.getState().playhead,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [appActive, clips, videoOverlays, texts, stickers, slideFilters, slideRetouch, slideAdjustments, effectId, effectStrength, music, musicDetent, currentClip, caption, strokes, videoTransform, photoTransforms, autoCutPlan, savedPhotoBeat, rotationDeg, duckingEnabled, musicFadeIn, musicFadeOut, coverTimeMs, soundCues, adjustments, magicLook, voiceUri, voiceDurationSec, voiceSourceStart, voiceStart, voiceVolume, keepOriginalSound]);

  useTimelineAudioPreview({
    enabled: (multiTrackOpen || postPreview) && appActive && playing && mediaReady && !videoWaiting,
    cycle: playbackCycle, playhead, durationMs: Math.round(totalSeconds * 1000), cues: timelinePreviewCues,
    voiceUri, voiceStartMs: Math.round(voiceStart * 1000), voiceSourceStartMs: Math.round(voiceSourceStart * 1000), voiceDurationMs: Math.round(voiceDurationSec * 1000), voiceVolume,
  });

  const historyMusic = soundOpen ? committedMusicRef.current : music;
  // Resizing the timeline also resizes the fitted music. Capture them together,
  // before the music synchronization effect writes its derived duration.
  const fittedHistoryMusic = historyMusic && {
    ...historyMusic,
    ...(historyMusic.loopToFit
      ? { startTime: 0, duration: musicSegmentSeconds }
      : musicSegmentSelection(historyMusic.trackDuration, historyMusic.startTime, musicSegmentSeconds)),
  };
  const editHistory = useEditHistory({ clips: originalClips, videoOverlays, rotationDeg, videoSize, videoTransform, hasVideoSizePreference, duckingEnabled, musicFadeIn, musicFadeOut, texts, stickers, speed: originalSpeed, music: fittedHistoryMusic, musicMuted, musicLevel: chosenMusicLevel, videoVolume: originalLevel, filters: slideFilters, retouches: slideRetouch, photoAdjustments: slideAdjustments, effectId, effectStrength, template, adjustments, magicLook, autoCutPlan, captions, captionStyle, captionLanguage, soundCues, voiceUri, voiceDurationSec, voiceStart, voiceSourceStart, voiceVolume, keepOriginalSound, strokes, transition: transitionId }, (snapshot) => {
    const state = useEditorStore.getState();
    const timingChanged = state.clips !== snapshot.clips || state.speed !== snapshot.speed;
    if (timingChanged) {
      const sameClip = snapshot.clips.findIndex((item) => item.id === state.clips[state.currentClip]?.id);
      const targetTime = Math.min(state.playhead, timelineDuration(snapshot.clips, snapshot.speed));
      const current = sameClip >= 0 ? sameClip : clipIndexAtTime(snapshot.clips, targetTime, snapshot.speed);
      const active = snapshot.clips[current];
      if (!active) return;
      const start = timelineStartOf(snapshot.clips, current, snapshot.speed);
      const alignedTime = clampNumber(targetTime, start, start + clipOutputDuration(active, snapshot.speed));
      timelineSeekVersion.current += 1;
      pendingTimelineSeek.current = null;
      const needsNewPlayer = state.clips[state.currentClip]?.id !== active.id || state.clips[state.currentClip]?.uri !== active.uri;
      resumePositionRef.current = needsNewPlayer
        ? sourceForClipTime(active, alignedTime - start, snapshot.speed) : null;
      resumeWasPlayingRef.current = needsNewPlayer && playingRef.current;
      useEditorStore.setState({ clips: snapshot.clips, speed: snapshot.speed, currentClip: current,
        trimStart: active.start, trimEnd: active.end, playhead: alignedTime });
      if (!needsNewPlayer && clipIndexAtTime(snapshot.clips, alignedTime, snapshot.speed) === current) {
        seekTimeline(alignedTime, true);
      }
    }
    useEditorStore.setState({ texts: snapshot.texts, stickers: snapshot.stickers, autoCutPlan: snapshot.autoCutPlan });
    setVideoOverlays(snapshot.videoOverlays);
    setRotationDeg(snapshot.rotationDeg);
    setVideoSize(snapshot.videoSize);
    setVideoTransform(snapshot.videoTransform);
    setHasVideoSizePreference(snapshot.hasVideoSizePreference);
    setDuckingEnabled(snapshot.duckingEnabled);
    setMusicFadeIn(normalizeMusicFade(snapshot.musicFadeIn));
    setMusicFadeOut(normalizeMusicFade(snapshot.musicFadeOut));
    committedMusicRef.current = snapshot.music;
    setMusic(snapshot.music);
    setMusicMuted(snapshot.musicMuted);
    setMusicVolume(snapshot.musicLevel);
    setVideoVolume(snapshot.videoVolume);
    setSlideFilters(normalizeSlideFilters(snapshot.filters));
    setSlideRetouch(snapshot.retouches);
    setSlideAdjustments(snapshot.photoAdjustments);
    setTemplate(snapshot.template);
    setEffectId(snapshot.effectId);
    setEffectStrength(snapshot.effectStrength);
    setAdjustments(snapshot.adjustments);
    setMagicLook(snapshot.magicLook);
    setCaptions(snapshot.captions);
    setCaptionStyle(snapshot.captionStyle);
    setCaptionLanguage(snapshot.captionLanguage);
    setSoundCues(snapshot.soundCues);
    setVoiceUri(snapshot.voiceUri);
    setVoiceDurationSec(snapshot.voiceDurationSec);
    setVoiceStart(snapshot.voiceStart);
    setVoiceSourceStart(snapshot.voiceSourceStart);
    setVoiceVolume(snapshot.voiceVolume);
    setKeepOriginalSound(snapshot.keepOriginalSound);
    setStrokes(snapshot.strokes);
    setTransitionId(snapshot.transition);
  }, historyReady && timelineHistoryStarted, historyGesture || textEditing || voiceOpen);
  captureAutoCutHistory.current = editHistory.capture;

  useEffect(() => {
    if (!returnFromMultiTool.current || !appActive || multiTrackOpen || step !== 'edit' || soundOpen || videoTool ||
      panel || autoCutOpen || captionsOpen || voiceOpen || textEditing || galleryOpen) return;
    returnFromMultiTool.current = false;
    const state = useEditorStore.getState();
    resumePositionRef.current = sourceAtTimeline(state.clips, state.playhead, state.speed).source;
    resumeWasPlayingRef.current = playing;
    setMultiTrackOpen(true);
  }, [appActive, multiTrackOpen, step, soundOpen, videoTool, panel, autoCutOpen, captionsOpen, voiceOpen, textEditing, galleryOpen, playing]);

  if (!picked.length || !clip) {
  return (
      <View style={styles.root}>
        <Text style={styles.message}>Choose a video or photo to continue.</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.textButton}>
          <Text style={styles.textButtonLabel}>Back</Text>
        </Pressable>
      </View>
    );
  }

  const matchingTemplates = audioTemplates?.audioId === music?.id
    ? audioTemplates?.list.filter((item) => item.structure.slots[0]?.kind === clip.type) ?? [] : [];
  const starterPresets: { id: string; name: string; speed?: number; transition?: string; filter?: FilterName; effectId: string }[] = [
    ...(clip.type === 'video' ? [{ id: 'slow', name: 'Slow Motion', speed: 0.5, effectId: 'dreamy' }] : []),
    ...(clip.type === 'video' && clips.length > 1 ? [{ id: 'flash', name: 'Flash Transition', transition: 'flash', effectId: 'sparkle' }] : []),
    { id: 'vintage', name: 'Vintage Film', filter: 'Los Angeles', effectId: 'vintage' },
    ...(clip.type === 'photo' ? [
      { id: 'warm-fade', name: 'Warm Fade', filter: 'Cafuné', effectId: 'sunset' },
      { id: 'neon-pop', name: 'Neon Pop', filter: 'Borogodó', effectId: 'neon' },
      { id: 'cyber-dusk', name: 'Cyber Dusk', filter: 'Saudade', effectId: 'dreamy' },
      { id: 'cool-blue', name: 'Cool Blue', filter: 'Oslo', effectId: 'blur' },
    ] satisfies { id: string; name: string; filter: FilterName; effectId: string }[] : []),
  ];
  const starters: TemplatePreset[] = starterPresets.flatMap((item) => {
    const structure = parseReusableEditorTemplate({
      version: 1, speed: item.speed, transition: item.transition,
      slots: (clip.type === 'photo' ? [clip] : clips).map((entry) => ({
        kind: entry.type, filter: item.filter, intensity: 90,
      })),
    });
    return structure ? [{ id: item.id, name: item.name, artwork_url: null, structure, effectId: item.effectId, photoLook: clip.type === 'photo' }] : [];
  });
  const templateChoices = matchingTemplates.length && clip.type !== 'photo' ? matchingTemplates : [
    ...starters.filter((item) => !matchingTemplates.some((shared) => shared.id === item.id)), ...matchingTemplates,
  ];
  const visibleTexts = texts.filter((item) => item.text.trim() && isVisible(item) && (!textEditing || item.id !== selectedText?.id));
  // While the cover text is typed, keep the cover small so the field stays above the keys.
  const typingCover = keyboardLift > 0 && coverOpen;
  const coverPreviewWidth = Math.min(300, Math.round(screenWidth * (typingCover ? 0.32 : 0.68)));
  const coverPhotoClips = clips.map((item, index) => ({ item, index })).filter(({ item }) => item.type === 'photo');
  const currentPhotoUri = coverPhotoClips[0]?.item.uri ?? null;
  const coverPreviewUri = cover?.uri ?? currentPhotoUri;
  const coverPreviewAspect = cover?.aspect ?? coverAspectOf(coverPhotoClips[0]?.item);
  const coverCropScale = cover?.crop?.scale ?? 1;
  const visibleStickers = stickers.filter(isVisible);
  const syncPhotoCarousel = (offsetX: number) => {
    const next = Math.round(offsetX / Math.max(1, screenWidth));
    const clamped = Math.max(0, Math.min(clips.length - 1, next));
    if (clamped !== currentClip) {
      lastCarouselIndex.current = clamped;
      setCurrentClip(clamped);
    }
  };

  // Filter, effect, drawings, captions, text and stickers for one frame size.
  const overlayLayers = (frameWidth: number, frameHeight: number, effect = visibleEffect, strength = visibleEffectStrength) => (
    <>
      {layer ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(layer.color, layer.opacity) }]} />
      ) : null}
      {effect ? <EffectOverlay effect={effect} rounded={0} frameWidth={frameWidth} strength={strength} /> : null}
      <MagicArtwork look={magicLook} />
      {magicMotion.flash > 0 || magicMotion.fade > 0 ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        backgroundColor: magicMotion.fade > 0 ? '#000000' : magicLook.style === 'Glitch' ? '#98D9FF' : '#FFFFFF',
        opacity: Math.max(magicMotion.flash, magicMotion.fade),
      }]} /> : null}
      <DrawingLayer strokes={liveStroke ? [...strokes, liveStroke] : strokes} width={frameWidth} height={frameHeight} />
      <CaptionLayer captions={visibleCaptions} width={frameWidth} height={frameHeight} playhead={playhead}
        selectedId={captionsOpen ? selectedCaptionId : null}
        onSelectCaption={captionsOpen && !busy && !postPreview ? selectCaptionFromPreview : undefined}
        onTransformCaption={captionsOpen && !busy && !postPreview ? transformCaption : undefined} />
      {overlayDrawOrder(visibleTexts, visibleStickers).map(({ kind, item }) => {
        const selected = selection?.id === item.id;
        return (
          <DraggableOverlay
            key={item.id}
            x={item.x}
            y={item.y}
            scale={item.scale}
            rotation={item.rotation}
            selected={selected}
            disabled={busy || postPreview}
            unit={{ width: frameWidth, height: frameHeight }}
            onSelect={() => {
              // A tap without a drag opens the Edit/Delete popup; no delete circle.
              setSelection({ kind, id: item.id });
              bringOverlayToFront(kind, item.id);
              setLongPressOverlay({ kind, id: item.id });
            }}
            onCommit={(next) => {
              setOverlayTransform(kind, item.id, next);
              bringOverlayToFront(kind, item.id);
            }}
            onActivate={() => {
              setSelection({ kind, id: item.id });
            }}
            onDelete={() => deleteOverlay(kind, item.id)}
            onLongPress={() => {
              setSelection({ kind, id: item.id });
              setLongPressOverlay({ kind, id: item.id });
            }}
            gestureActive={overlayGestureActive}
            onGestureChange={setOverlayGesture}
            onTrashHoverChange={setTrashHover}
            onDragChange={setDragging}>
            {kind === 'text' ? <TextOverlayNode item={item} selected={selected} frameWidth={frameWidth} frameHeight={frameHeight} playAnimation /> :
              <StickerOverlayNode item={item} selected={selected} frameWidth={frameWidth} />}
          </DraggableOverlay>
        );
      })}
    </>
  );

  const renderVideoOverlays = (frameWidth: number, frameHeight: number) => videoOverlays
    .filter((item) => playhead >= item.start && playhead < item.end)
    .map((item) => <DraggableOverlay key={item.id} x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}
      selected={selectedVideoOverlay === item.id} disabled={busy || postPreview} unit={{ width: frameWidth, height: frameHeight }}
      onSelect={() => setSelectedVideoOverlay(item.id)} onActivate={() => setSelectedVideoOverlay(item.id)}
      onLongPress={() => Alert.alert('Overlay', undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => setVideoOverlays((current) => current.filter((layer) => layer.id !== item.id)) },
      ])}
      onDelete={() => setVideoOverlays((current) => current.filter((layer) => layer.id !== item.id))}
      onCommit={(next) => setVideoOverlays((current) => current.map((layer) => layer.id === item.id
        ? { ...layer, ...next, x: Math.max(0, Math.min(1, next.x)), y: Math.max(0, Math.min(1, next.y)) } : layer))}
      gestureActive={overlayGestureActive} onGestureChange={setOverlayGesture} onTrashHoverChange={setTrashHover} onDragChange={setDragging}>
      <VideoOverlayPreview layer={item} frameWidth={frameWidth} position={playhead} playing={appActive && playing && !videoWaiting}
        onError={onVideoOverlayError} />
    </DraggableOverlay>);

  const postDraft: PostDraftState = {
    ...postDetails,
    mediaItems: clips.map((item, index) => ({ uri: item.uri, type: item.type === 'photo' ? 'image' : 'video',
      coverUri: index === 0 && cover ? cover.uri : thumbnails[item.uri] })),
    description: caption, location: postLocation?.id ?? null, privacy: draftAudience(audience),
    allowComments: privacy.allowComments, allowReuse: privacy.allowReuse,
    contentDisclosure: { ownBrand: privacy.contentDisclosure === 'own_brand',
      brandedContent: privacy.contentDisclosure === 'third_party', aiGenerated: privacy.aiGenerated },
  };

  const renderEffectsPicker = () => {
    const span = clip.type === 'photo' ? photoSlideSpan(clips, currentClip, speed) : null;
    const effects = clip.type === 'video' ? clipEffects({ ...clip, start: 0, end: clip.sourceDuration }, fallbackEffect) : [];
    const location = sourceAtTimeline(clips, playhead, speed);
    const source = location.index === currentClip
      ? Math.max(clip.start, Math.min(Math.max(clip.start, clip.end - 0.001), location.source)) : clip.start;
    const selectedIndex = effects.findIndex((effect) => source >= effect.start && source < effect.end);
    const selectedEffect = selectedIndex >= 0 ? effects[selectedIndex] : null;
    const videoEffect = selectedEffect ? { ...selectedEffect, start: Math.max(clip.start, selectedEffect.start), end: Math.min(clip.end, selectedEffect.end) } : null;
    const selected = clip.type === 'video' ? videoEffect?.id ?? 'normal' : effectId;
    const strength = clip.type === 'video' ? videoEffect?.strength ?? 100 : effectStrength;
    const insertStart = Math.min(Math.max(clip.start, source), Math.max(clip.start, clip.end - 0.1));
    const insertRange = effects.length ? { start: insertStart, end: Math.min(clip.end, insertStart + 2) } : null;
    return (
      <EditorEffectPicker key={`${clip.id}:${selectedIndex}`} selected={selected} strength={strength} clip={clip} clipSpeed={activeClipSpeed}
        initialRange={videoEffect ? { start: videoEffect.start, end: videoEffect.end } : insertRange}
        initialPosition={source} existingEffects={effects} selectedIndex={selectedIndex}
        onSelectEffect={(index) => {
          const effect = effects[index];
          if (!effect) return;
          const start = Math.max(clip.start, effect.start), end = Math.min(clip.end, effect.end);
          if (end > start) seekTimeline(timelineAtSource(clips, currentClip, (start + end) / 2, speed));
        }}
        thumbnail={thumbnails[clip.uri]} disabled={busy} active={appActive} previewVolume={duckedOriginalLevel}
        onSave={(id, value, range, adding) => {
          if (clip.type === 'video') {
            const unchanged = !adding && id === selected && value === strength &&
              (id === 'normal' || (range?.start === videoEffect?.start && range?.end === videoEffect?.end));
            if (unchanged) { setPanel(null); return; }
            const replacement = id === 'normal' || !range ? null : { id, strength: value, ...range };
            const nextEffects = replaceClipEffect(clip, effects, adding ? -1 : selectedIndex, replacement);
            useEditorStore.setState((state) => ({
              clips: state.clips.map((item) => item.id === clip.id
                ? { ...item, effect: clipEffect({ ...item, effects: nextEffects }, null), effects: nextEffects }
                : item),
            }));
          } else { setEffectId(id); setEffectStrength(value); }
          setPanel(null);
        }}
        onCancel={() => setPanel(null)} videoStyle={(frameWidth, frameHeight) => ({
          ...previewLook,
          transform: [
            { translateX: (videoTransform.x + animationFrame.x) * frameWidth }, { translateY: (videoTransform.y + animationFrame.y) * frameHeight },
            { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
          ],
        })}
        renderOverlay={(id, value, frameWidth, frameHeight) => <>
          <VideoVignette strength={vignette} /><VideoGrain amount={grain} />
          {overlayLayers(frameWidth, frameHeight, id === 'normal' ? null : findReelEffect(id), value)}
        </>}
        renderPhoto={(id, value, frameWidth, frameHeight) => span ? <StaticFrame uri={clip.uri}
          layer={onlineTintForEntry(slideFilters[clip.id]) ?? filterLayer(slideFilters[clip.id]?.name ?? 'Normal', slideFilters[clip.id]?.intensity ?? 100)}
          lookStyle={mergeFilterStyles(photoAdjustmentStyle(slideFilters[clip.id]?.name ?? 'Normal', slideFilters[clip.id]?.intensity ?? 100, slideRetouch[clip.id], slideAdjustments[clip.id]), onlineStyleForEntry(slideFilters[clip.id]))}
          retouchOverlays={[...photoRetouchOverlays(slideRetouch[clip.id]), ...photoAdjustmentOverlays(slideAdjustments[clip.id]), ...onlineOverlaysForEntry(slideFilters[clip.id])]}
          vignette={photoAdjustmentDetail(slideAdjustments[clip.id]).vignette}
          grain={photoAdjustmentDetail(slideAdjustments[clip.id]).grain}
          fisheye={slideFilters[clip.id]?.name === 'Fisheye'}
          strokes={strokes} texts={overlaysIn(texts, span).filter((item) => item.text.trim())}
          stickers={overlaysIn(stickers, span)} captions={overlaysIn(captions, span).filter((item) => item.text.trim())}
          effect={id === 'normal' ? null : findReelEffect(id)} effectStrength={value}
          imageTransform={photoTransforms[clip.id] ?? DEFAULT_PHOTO_TRANSFORM} width={frameWidth} height={frameHeight} /> : null}
      />
    );
  };

  const photoAdjustmentsFor = (id: string) => (clip?.id === id && photoAdjustPreview ? photoAdjustPreview : slideAdjustments[id]);
  const closePhotoAdjust = () => { setPhotoAdjustPreview(null); setPhotoAdjustOpen(false); };
  const commitPhotoAdjustments = (next: VideoAdjustments) => {
    if (!clip) return;
    const normalized = normalizeVideoAdjustments(next);
    setSlideAdjustments((previous) => ({ ...previous, [clip.id]: normalized }));
    setPhotoAdjustPreview(null);
  };
  const captionSheetElement = (
    <CaptionSheet captions={captions} language={captionLanguage} style={captionStyle} status={captionStatus}
      progress={captionProgress} error={captionError} notice={captionNotice} selectedId={selectedCaptionId}
      editingId={editingCaption} busy={busy} onClose={closeCaptions} onDone={closeCaptions}
      onGenerate={(language) => generateAutoCaptions(language)} onSelectLine={selectCaptionLine}
      onEditText={editCaptionText} onEndEdit={finishCaption} onDeleteLine={deleteCaption} onDeleteLines={deleteCaptions}
      onSplitLine={splitCaptionLine} onMergeNext={mergeCaptionNext} onLanguageChange={changeCaptionLanguage}
      onStyleChange={updateCaptionStyle} onRemoveFillers={removeFillerCaptions} />
  );

  if (multiTrackOpen && clip.type === 'video') {
    const openSfx = (cueId: string | null) => {
      setMagicOpen(false);
      setPanel(null);
      pauseVideo();
      setSelectedSfx(cueId);
      setSfxOpen(true);
    };
    const leaveMultiTrack = (resume = playing) => {
      setMotionEdit(null);
      setSfxOpen(false);
      setMagicOpen(false);
      savePreviewHandoff(resume);
      setPanel(null);
      setMultiTrackOpen(false);
    };
    const openTimelineMusic = () => {
      returnFromMultiTool.current = true;
      leaveMultiTrack();
      showSoundPicker();
      setTimelineMusic(true);
    };
    const closeAdjust = () => { setAdjustmentPreview(null); setTimelineAdjustOpen(false); };
    const commitClipAdjustments = (next: VideoAdjustments, enhance?: boolean) => {
      if (!clip) return;
      const normalized = normalizeVideoAdjustments(next);
      useEditorStore.setState((state) => ({ clips: state.clips.map((item) => item.id === clip.id
        ? { ...item, adjustments: normalized, ...(enhance === undefined ? {} : { enhance }) }
        : item) }));
      setAdjustmentPreview(null);
    };
    const applyAdjustmentsToAll = (next: VideoAdjustments) => {
      const normalized = normalizeVideoAdjustments(next);
      useEditorStore.setState((state) => ({ clips: state.clips.map((item) => item.type === 'video'
        ? { ...item, adjustments: normalized }
        : item) }));
      setAdjustments(normalized);
      setAdjustmentPreview(null);
    };
    const selectClipFilter = (name: FilterName) => {
      if (clip) setSlideFilters((previous) => ({ ...previous, [clip.id]: { ...previous[clip.id], name, intensity: 90 } }));
    };
    const motionValue = motionEdit?.clipId === clip.id ? motionEdit.value : clip.motionBlur ?? 0;
    return <>
    <View style={{ flex: 1 }}><MultiTrackEditor clips={clips} currentClip={currentClip} adjustSheetOpen={timelineAdjustOpen} curveSession={curveSession}
      onReplace={() => {
        replaceClipIndex.current = currentClip;
        returnToMultiTrack.current = true;
        leaveMultiTrack(false);
        setGalleryOpen(true);
      }}
      onCrop={() => { pauseVideo(); setVideoCropOpen(true); }}
      onVolume={() => {
        returnFromMultiTool.current = true;
        leaveMultiTrack(false);
        showSoundPicker();
        setSoundView('volume');
      }}
      canAddVideoOverlay={supportsVideoLayers() && videoOverlays.length < 3}
      videoOverlays={videoOverlays} selectedVideoOverlay={selectedVideoOverlay}
      onSelectVideoOverlay={(id) => {
        const item = videoOverlays.find((layer) => layer.id === id);
        if (!item) return;
        setSelectedVideoOverlay(id);
        seekTimeline(item.start);
      }}
      onVideoOverlayEdit={(id, mode, delta) => {
        if (!Number.isFinite(delta)) return;
        setVideoOverlays((current) => current.map((item) => {
          if (item.id !== id || item.end > totalSeconds || item.end <= item.start) return item;
          const length = item.end - item.start;
          if (mode === 'move') {
            const shift = clampNumber(delta, -item.start, totalSeconds - item.end);
            return { ...item, start: item.start + shift, end: item.end + shift };
          }
          if (mode === 'start') {
            if (item.photo) {
              const shift = clampNumber(delta, -item.start, Math.max(0, length - 0.1));
              return { ...item, start: item.start + shift };
            }
            const shift = clampNumber(delta, -Math.min(item.start, item.sourceStart), Math.max(0, length - 0.1));
            return { ...item, start: item.start + shift, sourceStart: item.sourceStart + shift };
          }
          const shift = clampNumber(delta, -Math.max(0, length - 0.1), Math.min(totalSeconds - item.end, item.sourceDuration - item.sourceStart - length));
          return { ...item, end: item.end + shift };
        }));
      }}
      motionBlurSession={motionEdit ? {
        clipId: motionEdit.clipId, value: motionEdit.value,
        error: motionEdit.value > 0 && motionPreviewError ? 'Could not preview motion blur.'
          : motionEdit.value > 0 && !motionPreviewReady ? 'Preparing preview…' : null,
        onChange: (value) => {
          if (motionPreviewValue.current === value) return;
          motionPreviewValue.current = value;
          setMotionPreviewError(false); setMotionPreviewReady(false);
          setMotionEdit((current) => current ? { ...current, value } : null);
        },
        onFinish: (apply) => {
          const state = useEditorStore.getState();
          const active = state.clips[state.currentClip];
          if (apply && (motionEdit.value === 0 || (motionPreviewReady && !motionPreviewError)) && active?.id === motionEdit.clipId &&
              active.uri === motionEdit.uri && active.sourceDuration === motionEdit.sourceDuration) {
            state.setActiveClipMotionBlur(active.id, motionEdit.value);
          }
          setMotionEdit(null);
        },
      } : undefined}
      onOpenMotionBlur={supportsMotionBlur() ? (id) => {
        const state = useEditorStore.getState();
        const active = state.clips[state.currentClip];
        if (!active || active.id !== id || active.type !== 'video') return false;
        if (clipEffects({ ...active, start: 0, end: active.sourceDuration }, fallbackEffect).some((effect) => effect.id === 'four')) {
          setNotice('Remove the Four effect before adding motion blur.');
          return false;
        }
        pauseVideo();
        motionPreviewValue.current = active.motionBlur ?? 0;
        if (!active.motionBlur) { setMotionPreviewError(false); setMotionPreviewReady(false); }
        setMotionEdit({ clipId: id, uri: active.uri, sourceDuration: active.sourceDuration, value: active.motionBlur ?? 0 });
        return true;
      } : undefined}
      onSelectClip={(index) => {
        if (index !== currentClip) { setMotionEdit(null); seekTimeline(timelineStartOf(clips, index, speed)); }
      }} speed={speed} total={totalSeconds} playhead={playhead} playing={playing}
      music={music} soundCues={soundCues} voiceoverDuration={voiceDurationSec} voiceoverStart={voiceStart}
      onVoiceoverEdit={(mode, delta) => {
        const length = Math.min(voiceDurationSec, Math.max(0, totalSeconds - voiceStart));
        if (mode === 'move') setVoiceStart(clampNumber(voiceStart + delta, 0, Math.max(0, totalSeconds - length)));
        else {
          const trim = clampNumber(mode === 'start' ? delta : -delta, 0, Math.max(0, length - 0.1));
          if (mode === 'start') { setVoiceStart(voiceStart + trim); setVoiceSourceStart(voiceSourceStart + trim); }
          setVoiceDurationSec(length - trim);
        }
      }} muted={originalLevel <= 0} active={appActive}
      canUndo={editHistory.canUndo} canRedo={editHistory.canRedo} onUndo={editHistory.undo} onRedo={editHistory.redo}
      onSeek={seekTimeline} onPlay={togglePlay} onTrim={trimActiveClip} onTrimInteraction={setHistoryGesture}       onSplit={split} onDelete={removeClipById} onReorderClip={reorderClipAt} onOpenVoiceEffects={pauseVideo} onOpenSpeed={openClipSpeed} onChangeSpeed={changeClipSpeed}
      onMute={() => setVideoVolume((value) => { if (value > 0) { lastOriginalVolume.current = value; return 0; } return lastOriginalVolume.current; })}
      onBack={() => { if (captionsOpen) closeCaptions(); else if (magicOpen) setMagicOpen(false); else if (panel === 'effects') setPanel(null); else leaveMultiTrack(); }} onNext={() => { leaveMultiTrack(false); goNext(); }}
      onAdd={() => { returnToMultiTrack.current = true; leaveMultiTrack(); setGalleryOpen(true); }}
      onAudio={openTimelineMusic}
      onSfxClip={openSfx} selectedSfx={sfxOpen ? selectedSfx : null}
      captions={captions} selectedCaptionId={captionsOpen ? selectedCaptionId : null}
      onSelectCaptionClip={(id) => {
        const item = captions.find((entry) => entry.id === id);
        if (!item) return;
        if (!captionsOpen) openCaptions();
        setSelectedCaptionId(id);
        seekTimeline(item.start);
      }}
      captionSheet={captionsOpen ? captionSheetElement : undefined}
      onTool={(tool) => {
        if (tool === 'overlay') { void addVideoOverlay(); return; }
        if (tool === 'sfx') { openSfx(null); return; }
        if (tool === 'magic') { setPanel(null); setMagicOpen((value) => !value); return; }
        setMagicOpen(false);
        if (tool === 'effects') { openPanel('effects'); return; }
        setPanel(null);
        if (tool === 'sound') { openTimelineMusic(); return; }
        if (tool === 'voiceover') {
          voiceRecordPosition.current = useEditorStore.getState().playhead;
          returnFromMultiTool.current = true;
          leaveMultiTrack(false);
          openVoiceover(true);
          return;
        }
        if (tool === 'adjust') { setTimelineAdjustOpen(true); return; }
        if (tool === 'captions') { openCaptions(); return; }
        returnFromMultiTool.current = true;
        leaveMultiTrack();
        if (tool === 'text') onAddText();
      }}
      renderMagic={magicOpen ? (uri) => <MagicSheet uri={uri || thumbnails[clip.uri]} look={magicLook} onChange={setMagicLook}
        onClose={() => setMagicOpen(false)} onSliding={setHistoryGesture} /> : undefined}
      renderPreview={(frameWidth, frameHeight) => <>
        {appActive ? <Video key={clip.id} ref={videoRef} source={videoPlayerSource}
          style={[StyleSheet.absoluteFill, { transform: [
            { translateX: (videoTransform.x + animationFrame.x) * frameWidth }, { translateY: (videoTransform.y + animationFrame.y) * frameHeight },
            { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
          ] }, previewLook]}
          videoStyle={Platform.OS === 'web' ? styles.webVideoFill : undefined}
          resizeMode={ResizeMode.COVER} shouldPlay={playing && !reversePlayback && !freezePlayback} rate={activeClipSpeed}
          isLooping={webNativeLoop}
          {...(clip.speedCurve ? { progressUpdateIntervalMillis: 50 } : {})}
          volume={clip.reverse || clip.freezeFrameUri || (voiceUri && !keepOriginalSound) ? 0 : duckedOriginalLevel}
          onLoad={() => {
            markMedia(mediaKey, true);
            syncWebVideoSettings();
            const at = resumePositionRef.current;
            const resume = resumeWasPlayingRef.current;
            resumePositionRef.current = null;
            resumeWasPlayingRef.current = false;
            if (at !== null && appActiveRef.current) void videoRef.current?.setStatusAsync({ positionMillis: Math.round(at * 1000), shouldPlay: resume && !clip.reverse && !clip.freezeFrameUri }).catch(() => {});
          }}
          onError={() => markMedia(mediaKey, false)}
          onPlaybackStatusUpdate={onPlaybackStatus} /> : null}
        {appActive && clip.freezeFrameUri ? <Image source={{ uri: clip.freezeFrameUri }} pointerEvents="none"
          style={[StyleSheet.absoluteFill, { transform: [
            { translateX: (videoTransform.x + animationFrame.x) * frameWidth }, { translateY: (videoTransform.y + animationFrame.y) * frameHeight },
            { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
          ] }, previewLook]} contentFit="cover" /> : null}
        {appActive && (clip.backgroundImageUri || clip.backgroundVideoUri) && supportsVideoBackground() && (!clip.backgroundVideoUri || supportsVideoBackgroundVideo()) ? <VideoBackgroundPreview
          key={`${clip.id}-${clip.backgroundImageUri ?? ''}-${clip.backgroundVideoUri ?? ''}`} uri={clip.uri} backgroundUri={clip.backgroundImageUri} backgroundVideoUri={clip.backgroundVideoUri} clipStart={clip.start}
          transform={clip.backgroundTransform ?? { scale: 1, x: 0, y: 0 }}
          position={sourceAtTimeline(clips, playhead, speed).source} playing={playing} rate={activeClipSpeed}
          onError={onGreenScreenPreviewError} style={{ transform: [
            { translateX: (videoTransform.x + animationFrame.x) * frameWidth }, { translateY: (videoTransform.y + animationFrame.y) * frameHeight },
            { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
          ] }} /> : null}
        {appActive && panel !== 'effects' && (Platform.OS === 'web' || supportsFourEffect()) && clipEffects(clip, fallbackEffect).some((effect) => effect.id === 'four') ? <FourVideoPreview uri={clip.uri}
          position={sourceAtTimeline(clips, playhead, speed).source} playing={playing} rate={activeClipSpeed}
          strength={visibleEffect?.id === 'four' ? visibleEffectStrength : 0} onError={onFourPreviewError} style={{ transform: [
            { translateX: (videoTransform.x + animationFrame.x) * frameWidth }, { translateY: (videoTransform.y + animationFrame.y) * frameHeight },
            { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
          ] }} /> : null}
        {appActive && motionValue > 0 && supportsMotionBlur() ? <FourVideoPreview mode="motionBlur" uri={clip.uri}
          position={sourceAtTimeline(clips, playhead, speed).source} playing={playing} rate={activeClipSpeed}
          strength={motionValue * 100} onError={onMotionPreviewError} onReadyChange={onMotionPreviewReady} style={{ transform: [
            { translateX: (videoTransform.x + animationFrame.x) * frameWidth }, { translateY: (videoTransform.y + animationFrame.y) * frameHeight },
            { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
          ] }} /> : null}
        {visibleEffect?.id === 'four' && fourPreviewError ? <Text accessibilityRole="alert" style={styles.message}>Could not preview this effect.</Text> : null}
        <VideoSharpenFilter id={sharpenFilterId} strength={sharpen} />
        <VideoVignette strength={vignette} />
        <VideoGrain amount={grain} />
        {renderVideoOverlays(frameWidth, frameHeight)}
        {overlayLayers(frameWidth, frameHeight)}
        {magicOpen ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Close Magic" onPress={() => setMagicOpen(false)} style={StyleSheet.absoluteFill} />
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause Magic preview' : 'Play Magic preview'}
            onPress={togglePlay} style={styles.magicPlay}>
            <Ionicons name={playing ? 'pause' : 'play'} size={18} color={SOLID_WHITE} />
          </Pressable>
        </> : null}
      </>} />
      {panel === 'effects' ? renderEffectsPicker() : null}
      {sfxOpen && appActive ? <TimelineSfxSheet selected={selectedSfx} select={setSelectedSfx}
        durationMs={Math.min(MAX_SOUND_DURATION_MS, Math.round(totalSeconds * 1000))} cues={soundCues}
        close={() => setSfxOpen(false)} onSliding={setHistoryGesture}
        addCue={(soundId) => {
          const totalMs = Math.min(MAX_SOUND_DURATION_MS, Math.round(totalSeconds * 1000));
          const startMs = clampNumber(Math.round(useEditorStore.getState().playhead * 1000), 0, totalMs - 1);
          const id = randomUUID();
          const durationMs = Math.min(TIMELINE_SOUND_EFFECTS[soundId].durationMs, totalMs - startMs);
          if (durationMs <= 0) return;
          setSoundCues((current) => current.length >= MAX_SOUND_CUES ? current : [...current, { id, soundId, startMs, durationMs, gain: 0.7 }]);
          setSelectedSfx(id);
        }}
        update={(id, patch) => setSoundCues((current) => current.map((cue) => {
          if (cue.id !== id) return cue;
          const totalMs = Math.min(MAX_SOUND_DURATION_MS, Math.round(totalSeconds * 1000));
          const max = TIMELINE_SOUND_EFFECTS[cue.soundId].durationMs;
          const durationMs = clampNumber(patch.durationMs ?? cue.durationMs ?? max, 1, Math.min(max, totalMs));
          const startMs = clampNumber(patch.startMs ?? cue.startMs, 0, Math.max(0, totalMs - durationMs));
          return { ...cue, startMs, durationMs, gain: clampNumber(patch.gain ?? cue.gain, 0, 1) };
        }))}
        removeCue={(id) => setSoundCues((current) => current.filter((cue) => cue.id !== id))} /> : null}
      {timelineAdjustOpen && appActive && clip ? <TimelineAdjustSheet
        value={selectedClipAdjustments} thumbnailUri={thumbnails[clip.uri]}
        filter={filter} enhance={Boolean(clip.enhance)}
        onPreview={setAdjustmentPreview} onCommit={commitClipAdjustments} onApplyAll={applyAdjustmentsToAll}
        onSelectFilter={selectClipFilter} close={closeAdjust} /> : null}
    </View>
    <VideoCropScreen
      visible={videoCropOpen}
      thumbnailUri={thumbnails[clip.uri]}
      value={videoSize}
      currentTime={playhead}
      duration={totalSeconds}
      playing={playing}
      onPlay={() => { if (videoCropOpen) togglePlay(); }}
      onCancel={() => setVideoCropOpen(false)}
      onSave={(ratio) => {
        if (ratio !== 'freeform') chooseVideoSize(ratio);
        setVideoCropOpen(false);
      }}
    />
    </>;
  }

  return (
    <View style={styles.screen}>
    <View style={[styles.root, keyboardLift > 0 && !textEditing && !soundOpen && { marginBottom: keyboardLift }, textEditing && textSheetVisible && styles.textEditingClear]}>
      {/* The video preview: a solid stage holds a framed, cropped video and the overlays at the chosen size. */}
      {clip.type === 'video' ? (
        <View
          style={[
            styles.videoStage,
            { top: videoStageTop, bottom: videoStageInset },
          ]}
          pointerEvents="box-none">
          <View style={[
            styles.videoFrame,
            { width: previewFrameWidth, height: previewFrameHeight, borderRadius: useSourceLandscapeFrame ? 16 : 0 },
            textEditing && textSheetVisible && styles.textEditingClear,
          ]}>
            <GestureDetector gesture={videoZoomGesture}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={canvasSheetOpen ? 'Close editor sheet' : playing ? 'Pause video' : 'Play video'}
                disabled={autoCutOpen}
                aria-hidden={autoCutOpen}
                onPress={onCanvasPress}
                style={[
                  StyleSheet.absoluteFill,
                  previewLook,
                  ...(activeTransition ? [{ opacity: Math.max(0, Math.min(1, activeTransition.opacity)) }] : []),
                  (autoCutZoom > 0 || (transitionId === 'zoom' && transitionAlpha > 0))
                    ? { transform: [{ scale: 1 + 0.12 * Math.max(autoCutZoom, transitionId === 'zoom' ? transitionAlpha : 0) }] } : null,
                ]}>
                {appActive ? (
                  <Video
                    ref={videoRef}
                    source={videoPlayerSource}
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        transform: [
                          { translateX: (videoTransform.x + animationFrame.x) * previewFrameWidth + (activeTransition?.translateX ?? 0) * previewFrameWidth },
                          { translateY: (videoTransform.y + animationFrame.y) * previewFrameHeight + (activeTransition?.translateY ?? 0) * previewFrameHeight },
                          { rotate: `${rotationDeg + (activeTransition?.rotate ?? 0)}deg` },
                          { scale: (videoTransform.scale * magicMotion.scale * animationFrame.scale) * (activeTransition?.scale ?? 1) },
                          ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
                        ],
                      },
                    ]}
                    videoStyle={Platform.OS === 'web' ? styles.webVideoFill : undefined}
                    resizeMode={originalPortrait ? ResizeMode.CONTAIN : ResizeMode.COVER}
                    shouldPlay={playing && (step === 'edit' || postPreview) && !reversePlayback && !freezePlayback}
                    rate={activeClipSpeed}
                    isLooping={webNativeLoop}
                    {...(clip.speedCurve ? { progressUpdateIntervalMillis: 50 } : {})}
                    volume={clip.reverse || clip.freezeFrameUri || soundOpen ? 0 : duckedOriginalLevel}
                    onLoad={() => {
                      syncWebVideoSettings();
                      markMedia(mediaKey, true);
                      if (!appActiveRef.current || !mountedRef.current) return;
                      const at = resumePositionRef.current;
                      const shouldResume = resumeWasPlayingRef.current && !clip.reverse && !clip.freezeFrameUri;
                      resumePositionRef.current = null;
                      resumeWasPlayingRef.current = false;
                      if (at !== null) {
                        void videoRef.current?.setStatusAsync({ positionMillis: Math.round(at * 1000), shouldPlay: shouldResume }).catch(() => {});
                      }
                      if (shouldResume) {
                        setPlaying(true);
                        if (soundOpenRef.current && musicLiveRef.current) void musicSound.current?.playAsync().catch(() => {});
                      }
                    }}
                    onError={() => markMedia(mediaKey, false)}
                    onPlaybackStatusUpdate={onPlaybackStatus}
                  />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} pointerEvents="none" />
                )}
                {appActive && clip.freezeFrameUri ? <Image source={{ uri: clip.freezeFrameUri }} pointerEvents="none"
                  style={[StyleSheet.absoluteFill, { transform: [
                    { translateX: (videoTransform.x + animationFrame.x) * previewFrameWidth }, { translateY: (videoTransform.y + animationFrame.y) * previewFrameHeight },
                    { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
                  ] }, previewLook]} contentFit={originalPortrait ? 'contain' : 'cover'} /> : null}
                {appActive && soundOpen && thumbnails[clip.uri] && (!mediaReady || !playing) ? (
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <Image source={{ uri: thumbnails[clip.uri] }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  </View>
                ) : null}
              </Pressable>
            </GestureDetector>
            {appActive && (clip.backgroundImageUri || clip.backgroundVideoUri) && supportsVideoBackground() && (!clip.backgroundVideoUri || supportsVideoBackgroundVideo()) ? <VideoBackgroundPreview
              key={`${clip.id}-${clip.backgroundImageUri ?? ''}-${clip.backgroundVideoUri ?? ''}`} uri={clip.uri} backgroundUri={clip.backgroundImageUri} backgroundVideoUri={clip.backgroundVideoUri} clipStart={clip.start}
              transform={clip.backgroundTransform ?? { scale: 1, x: 0, y: 0 }}
              position={sourceAtTimeline(clips, playhead, speed).source} playing={playing && (step === 'edit' || postPreview)}
              rate={activeClipSpeed} fit={originalPortrait ? 'contain' : 'cover'} onError={onGreenScreenPreviewError}
              style={{ transform: [
                { translateX: (videoTransform.x + animationFrame.x) * previewFrameWidth }, { translateY: (videoTransform.y + animationFrame.y) * previewFrameHeight },
                { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
              ] }} /> : null}
            {appActive && panel !== 'effects' && (Platform.OS === 'web' || supportsFourEffect()) && clipEffects(clip, fallbackEffect).some((effect) => effect.id === 'four') ? <FourVideoPreview uri={clip.uri}
              position={sourceAtTimeline(clips, playhead, speed).source} playing={playing && (step === 'edit' || postPreview)}
              rate={activeClipSpeed} fit={originalPortrait ? 'contain' : 'cover'}
              strength={visibleEffect?.id === 'four' ? visibleEffectStrength : 0} onError={onFourPreviewError} style={{ transform: [
                { translateX: (videoTransform.x + animationFrame.x) * previewFrameWidth }, { translateY: (videoTransform.y + animationFrame.y) * previewFrameHeight },
                { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
              ] }} /> : null}
            {appActive && (clip.motionBlur ?? 0) > 0 && supportsMotionBlur() ? <FourVideoPreview mode="motionBlur" uri={clip.uri}
              position={sourceAtTimeline(clips, playhead, speed).source} playing={playing && (step === 'edit' || postPreview)}
              rate={activeClipSpeed} fit={originalPortrait ? 'contain' : 'cover'}
              strength={(clip.motionBlur ?? 0) * 100} onError={onMotionPreviewError} style={{ transform: [
                { translateX: (videoTransform.x + animationFrame.x) * previewFrameWidth }, { translateY: (videoTransform.y + animationFrame.y) * previewFrameHeight },
                { rotate: `${rotationDeg}deg` }, { scale: videoTransform.scale * magicMotion.scale * animationFrame.scale },
            ...(clip.mirrorX ? [{ scaleX: -1 }] : []), ...(clip.mirrorY ? [{ scaleY: -1 }] : []),
              ] }} /> : null}
            {visibleEffect?.id === 'four' && fourPreviewError ? <Text accessibilityRole="alert" style={styles.message}>Could not preview this effect.</Text> : null}
            <VideoSharpenFilter id={sharpenFilterId} strength={sharpen} />
            <VideoVignette strength={vignette} />
            <VideoGrain amount={grain} />
            {renderVideoOverlays(previewFrameWidth, previewFrameHeight)}
            {overlayLayers(previewFrameWidth, previewFrameHeight)}
            {transitionAlpha > 0 && (transitionId === 'fade' || transitionId === 'flash') ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: transitionId === 'flash' ? '#FFFFFF' : '#000000', opacity: transitionAlpha },
                ]}
              />
            ) : null}
            {drawing ? (
              <View
                style={StyleSheet.absoluteFill}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={onDrawStart}
                onResponderMove={onDrawMove}
                onResponderRelease={onDrawEnd}
                onResponderTerminate={onDrawEnd}
              />
            ) : null}
            {appActive && autoCutOpen && beatPreviewActive && beatCandidate && beatCandidate.source === originalClips && music &&
              JSON.stringify(music) === beatCandidate.musicKey && musicWindowRef.current.startMs === beatCandidate.startMs &&
              musicWindowRef.current.durationMs === beatCandidate.windowDurationMs && editorMusicStreamUrl(music) ? (
              <BeatCutPreview key={beatPreviewKey} clips={beatCandidate.clips} speed={beatCandidate.speed}
                song={editorMusicStreamUrl(music)!} songStartMs={beatCandidate.startMs}
                musicVolume={effectiveMusicVolume} videoVolume={originalLevel}
                onError={() => { setBeatPreviewActive(false); setError('Could not preview the cuts and sound. Try Replay.'); }} />
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Off-screen layers used only while overlays or photos are captured for posting. */}
      {capture ? (
        <View
          ref={captureView}
          collapsable={false}
          pointerEvents="none"
          style={[styles.captureLayer, { width: capture.width, height: capture.height }]}>
          {capture.node}
        </View>
      ) : null}
      {photoNode ? (
        <View pointerEvents="none" style={styles.photoCaptureLayer}>
          <View ref={photoCaptureView} collapsable={false} style={{ width: photoNode.width, height: photoNode.height }}>
            {photoNode.node}
          </View>
        </View>
      ) : null}

      {!drawing && !textEditing && step === 'edit' && !soundOpen && panel !== 'stickers' ? (
        <View style={[styles.topBar, settingsOpen && styles.hiddenChrome]} pointerEvents={autoCutOpen ? 'none' : 'box-none'}
          aria-hidden={autoCutOpen} accessibilityElementsHidden={autoCutOpen}
          importantForAccessibility={autoCutOpen ? 'no-hide-descendants' : 'auto'}>
          <EditorIcon label="Back" icon="chevron-back" onPress={requestClose} />
            <View style={styles.soundPillWrap} pointerEvents="box-none">
              <View style={styles.soundPill}>
                <Pressable accessibilityRole="button" accessibilityLabel={music ? `Change music, ${music.title}` : 'Add sound'}
                  disabled={busy} onPress={showSoundPicker} style={styles.soundPillMain}>
                  <View style={styles.soundPillNote}>
                    <Ionicons name="musical-note" size={17} color="#FFFFFF" />
                  </View>
                  <Text style={styles.soundPillTitle} numberOfLines={1} ellipsizeMode="tail">
                    {music ? music.title : 'Add sound'}
                  </Text>
                </Pressable>
                {music ? (
                  <>
                    <View style={styles.soundPillDivider} />
                    <Pressable accessibilityRole="button" accessibilityLabel="Remove music" onPress={removeSound} hitSlop={6}
                      disabled={busy} style={styles.soundPillRemove}>
                      <Ionicons name="close" size={19} color="#FFFFFF" />
                    </Pressable>
                  </>
                ) : null}
              </View>
            </View>
          {clip.type === 'photo'
            ? <View style={styles.topBarSpacer} />
            : <EditorIcon label="Settings" icon="settings-outline" onPress={() => { closeCanvasSheet(); setSettingsOpen(true); }} disabled={busy} />}
        </View>
      ) : null}
      {soundOpen ? <View pointerEvents="none" style={{ height: 56 + insetTop }} /> : null}
      {postPreview ? <View style={styles.topBar}>
        <EditorIcon label="Close post preview" icon="chevron-back" onPress={requestClose} />
        <Text style={styles.filterName}>Preview</Text>
        <View style={{ width: 46 }} />
      </View> : null}

      {/* Photo carousel: swipe left and right between picked photos. Pinch with two fingers to resize the active photo. */}
      {clip.type === 'photo' ? (
        <View
          style={[
            styles.photoStage,
            filterPickerVisible && { flex: 0, height: filterStageHeight },
            textEditing && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: textPhotoBoxHeight, backgroundColor: textSheetVisible ? 'transparent' : chrome.canvas },
          ]}
          pointerEvents="box-none">
          <ScrollView
            ref={photoCarouselRef}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            directionalLockEnabled
            keyboardShouldPersistTaps="always"
            showsHorizontalScrollIndicator={false}
            scrollEnabled={!textEditing && !photoPinching && !dragging && !overlayGesture && !drawing && !busy && clips.length > 1}
            scrollEventThrottle={16}
            onMomentumScrollEnd={(event) => syncPhotoCarousel(event.nativeEvent.contentOffset.x)}
            onScrollEndDrag={(event) => syncPhotoCarousel(event.nativeEvent.contentOffset.x)}
            onScrollBeginDrag={cancelPhotoBeat}
            style={{ width: screenWidth }}>
            {clips.map((item, index) => {
              if (item.type !== 'photo') return <View key={item.id} style={[styles.photoPage, { width: screenWidth, height: photoStageHeight }]} />;
              const frame = photoFrameForClip(item);
              const span = photoSlideSpan(clips, index, speed);
              const active = index === currentClip;
              const transform = photoTransforms[item.id] ?? DEFAULT_PHOTO_TRANSFORM;
              const itemAdjustments = photoAdjustmentsFor(item.id);
              const itemDetail = photoAdjustmentDetail(itemAdjustments);
              const pageFrame = active ? (
                <View
                  style={[styles.photoFrame, { width: frame.width, height: frame.height }, textEditing && textSheetVisible && styles.textEditingClear]}
                  onTouchStart={(event) => {
                    if (event.nativeEvent.touches.length >= 2) setPhotoPinching(true);
                  }}
                  onTouchEnd={(event) => {
                    if (event.nativeEvent.touches.length < 2) setPhotoPinching(false);
                  }}
                  onTouchCancel={() => setPhotoPinching(false)}>
                  {slideFilters[item.id]?.name === 'Fisheye' ? (
                    <FisheyeView
                      uri={item.uri}
                      width={frame.width}
                      height={frame.height}
                      style={[
                        StyleSheet.absoluteFill,
                        {
                          transform: photoTransformStyle(transform, frame.width, frame.height),
                        },
                        photoAdjustmentStyle('Normal', 100, slideRetouch[item.id], itemAdjustments) as object,
                        onlineStyleForEntry(slideFilters[item.id]),
                      ]}
                      onLoaded={() => markMedia(mediaKey, true)}
                    />
                  ) : (
                    <Image
                      source={{ uri: item.uri }}
                      style={[
                        StyleSheet.absoluteFill,
                        {
                          transform: photoTransformStyle(transform, frame.width, frame.height),
                        },
                        photoAdjustmentStyle(slideFilters[item.id]?.name ?? 'Normal', slideFilters[item.id]?.intensity ?? 100, slideRetouch[item.id], itemAdjustments) as object,
                        onlineStyleForEntry(slideFilters[item.id]),
                      ]}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      onLoad={() => markMedia(mediaKey, true)}
                      onError={() => markMedia(mediaKey, false)}
                    />
                  )}
                  {[...photoRetouchOverlays(slideRetouch[item.id]), ...photoAdjustmentOverlays(itemAdjustments), ...onlineOverlaysForEntry(slideFilters[item.id])].map((overlay, overlayIndex) => (
                    <View key={`retouch-preview-${overlayIndex}`} pointerEvents="none"
                      style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(overlay.color, overlay.opacity) }]} />
                  ))}
                  <VideoVignette strength={itemDetail.vignette} />
                  <VideoGrain amount={itemDetail.grain} />
                  {canvasSheetOpen || templatesOpen ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Close editor sheet"
                      style={StyleSheet.absoluteFill} onPress={onCanvasPress} />
                  ) : null}
                  {overlayLayers(frame.width, frame.height)}
                  {drawing ? (
                    <View
                      style={StyleSheet.absoluteFill}
                      onStartShouldSetResponder={() => true}
                      onMoveShouldSetResponder={() => true}
                      onResponderGrant={onDrawStart}
                      onResponderMove={onDrawMove}
                      onResponderRelease={onDrawEnd}
                      onResponderTerminate={onDrawEnd}
                    />
                  ) : null}
                </View>
              ) : (
                <View style={[styles.photoFrame, { width: frame.width, height: frame.height }, textEditing && textSheetVisible && styles.textEditingClear]}>
                  {span ? (
                    <StaticFrame
                      uri={item.uri}
                      layer={onlineTintForEntry(slideFilters[item.id]) ?? filterLayer(slideFilters[item.id]?.name ?? 'Normal', slideFilters[item.id]?.intensity ?? 100)}
                      lookStyle={mergeFilterStyles(photoAdjustmentStyle(slideFilters[item.id]?.name ?? 'Normal', slideFilters[item.id]?.intensity ?? 100, slideRetouch[item.id], itemAdjustments), onlineStyleForEntry(slideFilters[item.id]))}
                      retouchOverlays={[...photoRetouchOverlays(slideRetouch[item.id]), ...photoAdjustmentOverlays(itemAdjustments), ...onlineOverlaysForEntry(slideFilters[item.id])]}
                      vignette={itemDetail.vignette}
                      grain={itemDetail.grain}
                      fisheye={slideFilters[item.id]?.name === 'Fisheye'}
                      strokes={strokes}
                      texts={overlaysIn(texts, span).filter((entry) => entry.text.trim())}
                      stickers={overlaysIn(stickers, span)}
                      captions={overlaysIn(captions, span).filter((entry) => entry.text.trim())}
                      effect={activeEffect}
                      effectStrength={effectStrength}
                      imageTransform={transform}
                      width={frame.width}
                      height={frame.height}
                    />
                  ) : null}
                </View>
              );
              return (
                <View key={`${item.id}-${index}`} style={[styles.photoPage, { width: screenWidth, height: photoStageHeight }]}>

                  {active ? <GestureDetector gesture={photoZoomGesture}>{pageFrame}</GestureDetector> : pageFrame}
                </View>
              );
            })}
          </ScrollView>
          {clips.length > 1 && !textEditing ? (
            <View pointerEvents="none" style={styles.carouselDots}>
              {clips.map((item, index) => (
                <View key={`dot-${item.id}-${index}`} style={[styles.carouselDot, index === currentClip && styles.carouselDotActive]} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {step === 'edit' && !mediaReady ? (
        <View pointerEvents="none" style={styles.mediaStatus}>
          <ActivityIndicator color="#FFFFFF" />
          {editorFontError ? <Text accessibilityRole="alert" style={styles.editorError}>Could not load text fonts. Reopen the editor to try again.</Text> : null}
          {mediaState.status === 'error' ? <Text style={styles.mediaStatusText}>Could not load this media.</Text> : null}
        </View>
      ) : null}

      {step === 'edit' && !drawing && !textEditing && !soundOpen && !filterPickerVisible ? (
        <Animated.View pointerEvents={templatesOpen || autoCutOpen ? 'none' : 'box-none'}
          aria-hidden={templatesOpen || autoCutOpen} accessibilityElementsHidden={templatesOpen || autoCutOpen} importantForAccessibility={templatesOpen || autoCutOpen ? 'no-hide-descendants' : 'auto'}
          style={[styles.rightTools, clip.type === 'video' && styles.videoRightTools, clip.type === 'photo' && styles.photoRightTools, { top: railLayout.top, height: railLayout.height, opacity: railOpacity }, settingsOpen && styles.hiddenChrome]}>
          <ScrollView style={[styles.rightToolsScroll, clip.type === 'video' && styles.videoRightTools, clip.type === 'photo' && styles.photoRightToolsScroll]} contentContainerStyle={[styles.rightToolsContent, photoRailExpanded && styles.rightToolsContentCompact]}
            scrollEnabled={railLayout.scrollEnabled} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          {clip.type === 'video' ? (
            <>
              <EditorIcon rail iconOnly railTitle="Edit" label="Edit timeline" icon="scan-outline" selected={multiTrackOpen} disabled={templatesOpen || busy}
                onPress={() => { closeCanvasSheet(); setPanel(null); setSelection(null); setMultiTrackOpen(true); }} />
              <EditorIcon rail iconOnly railTitle="AutoCut" label="AutoCut" iconNode={<AutoCutRailIcon />} selected={autoCutOpen} disabled={templatesOpen || busy}
                onPress={() => { closeCanvasSheet(); openAutoCut(); }} />
              <EditorIcon rail iconOnly railTitle="Text" label="Add text" glyph="Aa" disabled={templatesOpen || busy || !editorFontsReady} onPress={() => { closeCanvasSheet(); onAddText(); }} />
              <EditorIcon rail iconOnly railTitle="Stickers" label="Stickers" icon="happy-outline" selected={panel === 'stickers'} disabled={templatesOpen || busy} onPress={() => { closeCanvasSheet(); setDrawerTab('stickers'); setReplaceStickerId(null); setPanel('stickers'); }} />
              <EditorIcon rail iconOnly railTitle="Effects" label="Effects" icon="sparkles-outline" selected={panel === 'effects'} disabled={templatesOpen || busy} onPress={() => openPanel('effects')} />
              <EditorIcon rail iconOnly railTitle="Filters" label="Filters" iconNode={<FilterClusterIcon />} selected={panel === 'filters'} disabled={templatesOpen || busy} onPress={() => openPanel('filters')} />
              <EditorIcon rail iconOnly railTitle="Crop" label="Crop" icon="crop-outline" disabled={templatesOpen || busy}
                onPress={() => { closeCanvasSheet(); pauseVideo(); setVideoCropOpen(true); }} />
              <EditorIcon rail iconOnly railTitle="More" label="Show more video tools" icon="chevron-down" disabled={templatesOpen || busy}
                onPress={() => { closeCanvasSheet(); setMoreOpen(true); }} />
            </>
          ) : (
            <>
              <EditorIcon compact={photoRailExpanded} rail railTitle="Text" label="Add text" glyph="Aa" disabled={templatesOpen || busy || !editorFontsReady}
                onPress={() => { closeCanvasSheet(); onAddText(); }} />
              <EditorIcon compact={photoRailExpanded} rail railTitle="Stickers" label="Stickers" icon="happy-outline" selected={panel === 'stickers'} disabled={templatesOpen || busy}
                onPress={() => { closeCanvasSheet(); setDrawerTab('stickers'); setReplaceStickerId(null); openPanel('stickers'); }} />
              <EditorIcon compact={photoRailExpanded} rail railTitle="Filters" label="Filters" icon="color-filter-outline" selected={panel === 'filters'} disabled={templatesOpen || busy}
                onPress={() => openPanel('filters')} />
              <EditorIcon compact={photoRailExpanded} rail railTitle="Crop" label="Crop" icon="crop-outline" disabled={templatesOpen || busy}
                onPress={() => { closeCanvasSheet(); setPhotoCropOpen(true); }} />
              <EditorIcon compact={photoRailExpanded} rail railTitle="Adjust" label="Adjust" icon="options-outline" selected={photoAdjustOpen} disabled={templatesOpen || busy}
                onPress={() => { const wasOpen = photoAdjustOpen; closeCanvasSheet(); setPhotoAdjustOpen(!wasOpen); }} />
              <EditorIcon compact={photoRailExpanded} rail railTitle="Retouch" label="Retouch" icon="color-wand-outline" selected={retouchOpen} disabled={templatesOpen || busy}
                onPress={() => { const wasOpen = retouchOpen; closeCanvasSheet(); setRetouchOpen(!wasOpen); }} />
              {photoRailExpanded ? (
                <>
                  <EditorIcon compact={photoRailExpanded} rail railTitle="Add Yours" label="Add Yours"
                    iconNode={<View style={styles.addYoursGlyph}><Ionicons name="add" size={20} color="#FFFFFF" /></View>}
                    disabled={templatesOpen || busy}
                    onPress={() => { closeCanvasSheet(); setReplaceStickerId(null); setDrawerTab('addYours'); openPanel('stickers'); }} />
                  <EditorIcon compact={photoRailExpanded} rail railTitle="Save" label="Save edited photo" icon="download-outline" disabled={templatesOpen || busy}
                    onPress={() => { closeCanvasSheet(); void downloadEdited(); }} />
                  <EditorIcon compact={photoRailExpanded} rail railTitle="Effects" label="Effects" icon="sparkles-outline" selected={panel === 'effects'} disabled={templatesOpen || busy}
                    onPress={() => openPanel('effects')} />
                  <EditorIcon compact={photoRailExpanded} rail railTitle="Templates" label="Templates" icon="albums-outline" selected={templatesOpen} disabled={templatesOpen || busy}
                    onPress={() => { closeCanvasSheet(); setTemplatesOpen(true); }} />
                  <EditorIcon compact={photoRailExpanded} rail railTitle="Share" label="Share" icon="arrow-redo-outline" disabled={templatesOpen || busy}
                    onPress={() => { closeCanvasSheet(); setShareQuery(''); setShareSearch(false); setError(null); setNotice(null); setShareOpen(true); }} />
                  <EditorIcon compact={photoRailExpanded} rail railTitle="More" label="More tools" icon="ellipsis-horizontal" disabled={templatesOpen || busy}
                    onPress={() => { closeCanvasSheet(); setMoreOpen(true); }} />
                </>
              ) : null}
            </>
          )}
          </ScrollView>
          {clip.type === 'photo' ? (
            <Pressable accessibilityRole="button" accessibilityLabel={photoRailExpanded ? 'Show fewer photo tools' : 'Show more photo tools'}
              accessibilityState={{ expanded: photoRailExpanded }} onPress={() => setPhotoRailExpanded((value) => !value)}
              hitSlop={8} style={styles.railToggle}>
              <Ionicons name={photoRailExpanded ? 'chevron-down' : 'chevron-up'} size={20} color="#FFFFFF" />
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}

      <PostPrivacySheet visible={settingsOpen} settings={privacy} onChange={applyPrivacy} onClose={() => setSettingsOpen(false)} />

      {shareOpen ? (
        <ShareEditorSheet close={() => { Keyboard.dismiss(); setShareOpen(false); }} searching={shareSearch}
          toggleSearch={() => {
            if (shareSearch) { Keyboard.dismiss(); setShareQuery(''); }
            setShareSearch(!shareSearch);
          }}
          query={shareQuery} setQuery={setShareQuery} recipients={shareThreads ?? []} avatar={avatar}
          busy={busy} sent={sentThreads} clean={cleanShareFiles.length > 0} status={progress?.label ?? error ?? notice ?? undefined}
          download={() => void exportWithWatermark({ animated: true, source: 'share_sheet' })}
          canExternal
          external={() => void downloadEdited({ external: true })}
          post={() => {
            if (cleanShareFiles.length) void downloadCleanShare();
            else void post(setCleanShareFiles);
          }}
          story={() => {
            const target = storyAudienceForPost(audience);
            if (!target) { setError(STORY_AUDIENCE_ERROR); return; }
            setError(null);
            void postStory(target, setCleanShareFiles);
          }}
          send={(id) => {
            if (sentThreads.has(id) || abortRef.current) return;
            void downloadEdited({ threadId: id }).then((sent) => {
              if (sent && mountedRef.current) setSentThreads((previous) => new Set([...previous, id]));
            });
          }}
        />
      ) : null}

      {sheetMode === 'templates' ? (
        <SwipeSheet inline variant="templates" styles={styles} topInset={56 + insetTop}
          allowCanvasSwipe={clip.type === 'photo'} bottomInset={insetBottom}
          closeLabel="Dismiss templates from canvas" onClose={closeTemplates}>
          <TemplateSelector presets={templateChoices} selectedId={template}
            asset={{ type: clip.type, uri: clip.uri, thumbnail: thumbnails[clip.uri] }}
            clipIndex={currentClip} width={screenWidth} height={screenHeight} busy={busy} failed={templateError}
            photoBeat={photoMode && !storySelected && clips.length > 1 ? {
              active: photoBeatActive, loading: photoBeatLoading, error: photoBeatError,
              onPreview: previewPhotoBeat, onStop: cancelPhotoBeat,
            } : undefined}
            beatApplied={Boolean(savedPhotoBeat)}
            onApplyBeat={readyPhotoBeat && readyPhotoBeat !== savedPhotoBeat ? () => setAppliedPhotoBeat(readyPhotoBeat) : undefined}
            onClearBeat={savedPhotoBeat ? () => setAppliedPhotoBeat(null) : undefined}
            onSelect={applyTemplate} onClose={closeTemplates}
            renderLook={(name) => {
              const layer = filterLayer(name);
              return { style: filterLookStyle(name), tint: layer ? withAlpha(layer.color, layer.opacity) : undefined };
            }} />
        </SwipeSheet>
      ) : null}

      {photoCropOpen && clip.type === 'photo' ? (
        <EditorPhotoCrop clip={clip} value={photoRatio} transform={activePhotoTransform} onClose={() => setPhotoCropOpen(false)}
          onSave={(source, ratio, transform) => {
            useEditorStore.setState((state) => ({ clips: state.clips.map((entry) => entry.id === source.id ? source : entry) }));
            setPhotoRatios((previous) => ({ ...previous, [source.id]: ratio }));
            setPhotoTransforms((previous) => ({ ...previous, [source.id]: transform }));
            setPhotoCropOpen(false);
          }} />
      ) : null}

      {clip.type === 'video' ? (
        <VideoCropScreen
          visible={videoCropOpen}
          thumbnailUri={thumbnails[clip.uri]}
          value={videoSize}
          currentTime={playhead}
          duration={totalSeconds}
          playing={playing}
          onPlay={() => { if (videoCropOpen) togglePlay(); }}
          onCancel={() => setVideoCropOpen(false)}
          onSave={(ratio) => {
            if (ratio !== 'freeform') chooseVideoSize(ratio);
            setVideoCropOpen(false);
          }}
        />
      ) : null}

      {galleryOpen ? (
        <Modal visible statusBarTranslucent animationType="slide" onRequestClose={() => {
          replaceClipIndex.current = null;
          setGalleryOpen(false);
          if (returnToMultiTrack.current) { returnToMultiTrack.current = false; setMultiTrackOpen(true); }
        }}>
          <MediaGalleryPicker maxSelect={replaceClipIndex.current !== null ? 1 : Math.max(1, (step === 'post' ? 10 : 20) - clips.length)}
            onClose={() => {
              replaceClipIndex.current = null;
              setGalleryOpen(false);
              if (returnToMultiTrack.current) { returnToMultiTrack.current = false; setMultiTrackOpen(true); }
            }}
            validate={(selected) => returnToMultiTrack.current ? (selected.every((item) => item.type === 'video') ? null : 'Choose videos for this timeline.') : (storySelected || (!storyMode && createType === 'post')) || selected.every((item) => item.type === clip.type) ? null :
              clip.type === 'photo' ? 'Choose photos for this carousel.' : 'Choose videos for this timeline.'}
            onPick={(selected) => {
              const replaceIndex = replaceClipIndex.current;
              replaceClipIndex.current = null;
              if (replaceIndex !== null) {
                const state = useEditorStore.getState();
                const asset = selected.find((item) => item.type === 'video');
                const index = Math.max(0, Math.min(state.clips.length - 1, replaceIndex));
                if (asset && state.clips[index]) {
                  const duration = Number.isFinite(asset.duration) && asset.duration > 0 ? asset.duration : 15;
                  state.replaceClip(index, asset.uri, 'video', duration);
                  const next = useEditorStore.getState();
                  resumePositionRef.current = next.clips[next.currentClip]?.start ?? null;
                  resumeWasPlayingRef.current = false;
                }
              } else if (returnToMultiTrack.current) {
                useEditorStore.getState().appendVideos(selected);
                const state = useEditorStore.getState();
                resumePositionRef.current = state.clips[state.currentClip]?.start ?? null;
                resumeWasPlayingRef.current = false;
              } else useEditorStore.getState().appendMedia(selected, { allowMixed: storySelected || (!storyMode && createType === 'post') });
              setSelection(null);
              setGalleryOpen(false);
              if (returnToMultiTrack.current) { returnToMultiTrack.current = false; setMultiTrackOpen(true); }
            }} />
        </Modal>
      ) : null}

      {/* Existing timeline and authoring tools remain available under Settings. */}
      {moreOpen && step === 'edit' && !drawing ? (
        <SwipeSheet inline styles={styles} bottomInset={storyFooterVisible ? storyFooterHeight : 0} onClose={() => setMoreOpen(false)} closeLabel="Close more tools">
          <View style={styles.gridRow}>
            <GridTool styles={styles} label="Draw" icon="pencil-outline" disabled={busy} onPress={() => { setMoreOpen(false); startDrawing(); }} />
            <GridTool styles={styles} label="Templates" icon="film-outline" disabled={busy} onPress={() => { setMoreOpen(false); setTemplatesOpen(true); }} />
            <GridTool styles={styles} label="Cover" icon="image-outline" disabled={busy} onPress={() => { setMoreOpen(false); setPanel(null); setSelection(null); openCoverEditor(); }} />
            <GridTool styles={styles} label="Voiceover" icon="mic-outline" disabled={busy} onPress={() => { setMoreOpen(false); openVoiceover(); }} />
            <GridTool styles={styles} label="Captions" glyph="CC" disabled={busy} onPress={() => { setMoreOpen(false); setPanel(null); setSelection(null); setCaptionsOpen(true); }} />
            {clip.type === 'video' ? (
              <>
                <GridTool styles={styles} label={t.editor.autocut.pill} icon="sparkles-outline" disabled={busy} onPress={() => { setMoreOpen(false); openAutoCut(); }} />
                <GridTool styles={styles} label={`Speed ${speed}x`} icon="timer-outline" disabled={busy || Boolean(clip.freezeFrameUri)} onPress={() => openVideoTool('speed')} />
                <GridTool styles={styles} label="Trim" icon="cut-outline" disabled={busy || Boolean(clip.freezeFrameUri)} onPress={() => openVideoTool('trim')} />
                <GridTool styles={styles} label="Split" icon="git-merge-outline" disabled={busy || Boolean(clip.freezeFrameUri)} onPress={() => openVideoTool('split')} />
                <GridTool styles={styles} label="Trans" icon="swap-horizontal-outline" disabled={busy} onPress={() => openVideoTool('trans')} />
                <GridTool styles={styles} label="Time" icon="time-outline" disabled={busy} onPress={() => openVideoTool('time')} />
                <GridTool styles={styles} label="Reverse" icon="swap-vertical-outline" disabled={busy || Boolean(clip.freezeFrameUri)} onPress={() => openVideoTool('reverse')} />
                <GridTool styles={styles} label="Freeze" icon="pause-circle-outline" disabled={busy || freezeBusy || Boolean(clip.freezeFrameUri)} onPress={() => { pauseVideo(); openVideoTool('freeze'); }} />
                <GridTool styles={styles} label="Flip" icon="git-compare-outline" disabled={busy} onPress={() => { pauseVideo(); openVideoTool('flip'); }} />
                <GridTool styles={styles} label="Animation" icon="sparkles-outline" disabled={busy} onPress={() => { pauseVideo(); openVideoTool('anim'); }} />
                <GridTool styles={styles} label="External app" icon="open-outline" disabled={busy} onPress={() => { setMoreOpen(false); void downloadEdited({ external: true }); }} />
                <GridTool styles={styles} label="Import edit" icon="cloud-upload-outline" disabled={busy} onPress={() => { setMoreOpen(false); void importExternalEdit(); }} />
                <GridTool styles={styles} label="Share" icon="arrow-redo-outline" disabled={busy} onPress={() => { closeCanvasSheet(); setShareQuery(''); setShareSearch(false); setError(null); setNotice(null); setShareOpen(true); }} />
                <GridTool styles={styles} label={t.editor.rotate.label} icon="refresh-outline" disabled={busy} onPress={rotateVideo} />
                <GridTool styles={styles} label="Crop" icon="crop-outline" disabled={busy} onPress={() => { closeCanvasSheet(); pauseVideo(); setVideoCropOpen(true); }} />
                {supportsVideoBackground() ? <GridTool styles={styles} label="Green screen" icon="images-outline" disabled={busy} onPress={() => { setMoreOpen(false); closeCanvasSheet(); setGreenScreenOpen(true); }} /> : null}
              </>
            ) : null}
            <GridTool styles={styles} label="Download" icon="download-outline" disabled={busy} onPress={() => { setMoreOpen(false); void downloadEdited(); }} />
            <GridTool styles={styles} label="Settings" icon="settings-outline" disabled={busy} onPress={() => { setMoreOpen(false); closeCanvasSheet(); setSettingsOpen(true); }} />
          </View>
        </SwipeSheet>
      ) : null}

      {/* Crop choices overlay the playing video and apply as soon as they are selected. */}
      {videoSizeOpen && step === 'edit' && !drawing ? (
        <View pointerEvents="box-none" style={[styles.cropOptions, {
          bottom: Math.max(storyFooterVisible ? storyFooterHeight : insetBottom,
            videoStageInset + (videoStageHeight - previewFrameHeight) / 2),
        }]}>
          <View style={styles.sizeRow}>
            {VIDEO_SIZE_OPTIONS.map((option) => {
              const selected = videoSize === option.id;
              const ratio = VIDEO_SIZE_VALUES[option.id];
              const outlineHeight = Math.min(38, (screenWidth - 88) / (VIDEO_SIZE_OPTIONS.length * 16 / 9));
              const outlineWidth = Math.max(12, Math.round(outlineHeight * ratio));
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Video size ${option.label}`}
                  accessibilityState={{ selected }}
                  onPress={() => chooseVideoSize(option.id)}
                  disabled={busy}
                  style={[styles.sizeOption, selected && styles.sizeOptionSelected]}>
                  <View style={[styles.sizeOutline, { width: outlineWidth, height: outlineHeight }, selected && styles.sizeOutlineSelected]} />
                  <Text style={[styles.sizeOptionLabel, selected && styles.sizeOptionLabelSelected]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {autoCutOpen && step === 'edit' && !drawing && clip.type === 'video' ? (
        <AutoCutSheet
          sourceDurationMs={Math.max(0, Math.round((Math.min(clip.end, clip.sourceDuration) - clip.start) * 1000))}
          sourceThumbnail={thumbnails[clip.uri]}
          selected={autoCutPreset} titleFor={(id) => autoCutTitle(t, id)}
          labels={{ ...t.editor.autocut, done: t.soundPicker.done }}
          bottomInset={insetBottom} busy={busy || autoCutAnalyzing} canReset={autoCutPlan !== null || autoCutPreviewPlan !== null || beatCandidate !== null} error={error}
          beatReady={beatCandidate !== null} analyzing={autoCutAnalyzing}
          beatDurationMs={beatCandidate ? Math.round(timelineDuration(beatCandidate.clips, beatCandidate.speed) * 1000) : undefined}
          canApply={autoCutPreset !== 'beat_15s' || beatCandidate !== null}
          onSelect={(preset) => { if (preset === 'beat_15s') void previewBeatSync(); else { cancelBeatAnalysis(); previewAutoCut(preset); } }}
          onClose={() => { cancelBeatAnalysis(); setAutoCutOpen(false); }}
          onApply={() => { if (beatCandidate && autoCutPreset === 'beat_15s') applyBeatSync(); else applyAutoCut(autoCutPreset); }} onReset={resetAutoCut}
          onReplayBeat={() => { setError(null); setBeatPreviewActive(true); setBeatPreviewKey((value) => value + 1); }}
        />
      ) : null}

      {/* Tool editors opened from More. Every change writes to the preview and the export at once. */}
      {videoTool && step === 'edit' && !drawing && clip.type === 'video' ? (
        <SwipeSheet inline styles={styles} bottomInset={storyFooterVisible ? storyFooterHeight : 0} onClose={() => setVideoTool(null)} closeLabel={`Close ${VIDEO_TOOL_TITLES[videoTool]} editor`}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{VIDEO_TOOL_TITLES[videoTool]}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Done with ${VIDEO_TOOL_TITLES[videoTool]}`} onPress={() => setVideoTool(null)} style={styles.sheetDone}>
              <Text style={styles.sheetDoneLabel}>Done</Text>
            </Pressable>
          </View>
          {clips.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sheetStrip}>
              {clips.map((item, index) => {
                const selected = index === currentClip;
                return (
                  <Pressable
                    key={`${item.id}-${index}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit clip ${index + 1}`}
                    accessibilityState={{ selected }}
                    onPress={() => { setCurrentClip(index); if (videoTool === 'trim' || videoTool === 'split') pauseVideo(); }}
                    disabled={busy}
                    style={[styles.sheetOption, selected && styles.sheetOptionSelected]}>
                    <Text style={[styles.sheetOptionLabel, selected && styles.sheetOptionLabelSelected]}>Clip {index + 1}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
          {videoTool === 'trim' ? (
            <>
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>Start {trimStart.toFixed(1)}s</Text>
                <Text style={styles.sheetReadout}>End {trimEnd.toFixed(1)}s</Text>
                <Text style={styles.sheetReadout}>Duration {clipSeconds.toFixed(1)}s</Text>
              </View>
              <View style={styles.trimTrackWrap}>
                <View style={styles.trimTrack} onLayout={(event) => { trimBarWidth.current = Math.max(1, event.nativeEvent.layout.width); }}>
                  <View
                    pointerEvents="none"
                    style={[
                      styles.trimRange,
                      {
                        left: `${(trimStart / Math.max(0.1, clip.sourceDuration)) * 100}%` as never,
                        right: `${Math.max(0, 100 - (trimEnd / Math.max(0.1, clip.sourceDuration)) * 100)}%` as never,
                      },
                    ]}
                  />
                  <View
                    {...trimStartPan.panHandlers}
                    accessibilityRole="adjustable"
                    accessibilityLabel="Trim start handle"
                    style={[styles.trimHandle, { left: `${(trimStart / Math.max(0.1, clip.sourceDuration)) * 100}%` as never }]}>
                    <View style={styles.trimHandleGrip} />
                  </View>
                  <View
                    {...trimEndPan.panHandlers}
                    accessibilityRole="adjustable"
                    accessibilityLabel="Trim end handle"
                    style={[styles.trimHandle, { left: `${(trimEnd / Math.max(0.1, clip.sourceDuration)) * 100}%` as never }]}>
                    <View style={styles.trimHandleGrip} />
                  </View>
                </View>
              </View>
              <View style={styles.sheetButtonRow}>
                <ToolButton label="Start −" accessibilityLabel="Move trim start left" disabled={busy || trimStart <= 0.01} onPress={() => nudgeTrim('start', -1)} />
                <ToolButton label="Start +" accessibilityLabel="Move trim start right" disabled={busy || trimStart + 0.01 >= trimEnd - MIN_CLIP_SECONDS} onPress={() => nudgeTrim('start', 1)} />
                <ToolButton label="End −" accessibilityLabel="Move trim end left" disabled={busy || trimEnd - MIN_CLIP_SECONDS <= trimStart + 0.01} onPress={() => nudgeTrim('end', -1)} />
                <ToolButton label="End +" accessibilityLabel="Move trim end right" disabled={busy || trimEnd >= clip.sourceDuration - 0.01} onPress={() => nudgeTrim('end', 1)} />
              </View>
              <Text style={styles.sheetHint}>Drag the handles or tap the buttons. The preview shows the exact trimmed start and end.</Text>
            </>
          ) : null}
          {videoTool === 'split' ? (
            <>
              <TimelineStrip clips={clips} speed={speed} total={totalSeconds} playhead={playhead} onSeek={seekTimeline} />
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>Playhead {playhead.toFixed(1)}s</Text>
                <Text style={styles.sheetReadout}>Duration {totalSeconds.toFixed(1)}s</Text>
                <Text style={styles.sheetReadout}>{clips.length} {clips.length === 1 ? 'clip' : 'clips'}</Text>
              </View>
              <View style={styles.sheetButtonRow}>
                <ToolButton label="−1s" accessibilityLabel="Move playhead back one second" disabled={busy} onPress={() => seekTimeline(playhead - 1)} />
                <ToolButton label="−0.1s" accessibilityLabel="Move playhead back 0.1 seconds" disabled={busy} onPress={() => seekTimeline(playhead - 0.1)} />
                <ToolButton label="+0.1s" accessibilityLabel="Move playhead forward 0.1 seconds" disabled={busy} onPress={() => seekTimeline(playhead + 0.1)} />
                <ToolButton label="+1s" accessibilityLabel="Move playhead forward one second" disabled={busy} onPress={() => seekTimeline(playhead + 1)} />
              </View>
              <View style={styles.sheetButtonRow}>
                <ToolButton label="Split at playhead" disabled={busy} onPress={split} />
                <ToolButton label="Duplicate" disabled={busy} onPress={onDuplicateClip} />
                <ToolButton label="Delete clip" disabled={busy || clips.length < 2} onPress={remove} />
              </View>
              <Text style={styles.sheetHint}>Tap the timeline or use the buttons to place the playhead, then split. The new clips appear at once.</Text>
            </>
          ) : null}
          {videoTool === 'trans' ? (
            <>
              <Text style={styles.sheetHint}>
                {clips.length < 2
                  ? 'Split a clip or add another clip first. The choice is saved and plays at every cut.'
                  : 'The transition plays at every cut between clips.'}
              </Text>
              <View style={styles.sheetButtonRow}>
                {TRANSITIONS.map((item) => (
                  <ToolButton key={item.id} label={item.label} accessibilityLabel={`Transition ${item.label}`} disabled={busy} selected={transitionId === item.id} onPress={() => setTransitionId(item.id)} />
                ))}
              </View>
              <Text style={styles.sheetHint}>Every transition plays at each cut between video clips: swipe, spin, dissolve, glitch, whip pan, zoom punch, blur, pixelate, RGB split, film burn, light leak, mirror, flip, roll and stretch, plus Fade, Flash and Zoom.</Text>
            </>
          ) : null}
          {videoTool === 'flip' ? (
            <>
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>Horizontal {clip.mirrorX ? 'on' : 'off'}</Text>
                <Text style={styles.sheetReadout}>Vertical {clip.mirrorY ? 'on' : 'off'}</Text>
              </View>
              <View style={styles.sheetButtonRow}>
                <ToolButton label="Flip horizontal" accessibilityLabel="Flip clip horizontally" disabled={busy} selected={Boolean(clip.mirrorX)}
                  onPress={() => { if (changeClipMirror(clip.id, 'x', !clip.mirrorX)) pauseVideo(); }} />
                <ToolButton label="Flip vertical" accessibilityLabel="Flip clip vertically" disabled={busy} selected={Boolean(clip.mirrorY)}
                  onPress={() => { if (changeClipMirror(clip.id, 'y', !clip.mirrorY)) pauseVideo(); }} />
              </View>
              <Text style={styles.sheetHint}>Flip mirrors this clip in the preview and the exported video. Horizontal swaps left and right. Vertical swaps top and bottom.</Text>
            </>
          ) : null}
          {videoTool === 'anim' ? (
            <>
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>Animation {clip.animation && clip.animation !== 'None' ? clip.animation : 'None'}</Text>
                <Text style={styles.sheetReadout}>Clip {clipSeconds.toFixed(1)}s</Text>
              </View>
              <View style={styles.sheetButtonRow}>
                {CLIP_ANIMATIONS.map((item) => (
                  <ToolButton key={item.id} label={item.label} accessibilityLabel={`Clip animation ${item.label}`} disabled={busy}
                    selected={(clip.animation ?? 'None') === item.id} onPress={() => { if (changeClipAnimation(clip.id, item.id)) pauseVideo(); }} />
                ))}
              </View>
              <Text style={styles.sheetHint}>The animation moves this clip across its full length. Zoom in and Zoom out push slowly. Pulse and Bounce move in and out. Shake adds a quick wobble.</Text>
            </>
          ) : null}
          {videoTool === 'freeze' ? (
            <>
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>Playhead {playhead.toFixed(1)}s</Text>
                <Text style={styles.sheetReadout}>Hold {freezeDuration}s</Text>
              </View>
              <View style={styles.sheetButtonRow}>
                {FREEZE_DURATIONS.map((value) => (
                  <ToolButton key={value} label={`${value}s`} accessibilityLabel={`Freeze frame ${value} seconds`} disabled={busy || freezeBusy} selected={freezeDuration === value} onPress={() => setFreezeDuration(value)} />
                ))}
              </View>
              <View style={styles.sheetButtonRow}>
                <ToolButton label="Add freeze frame" accessibilityLabel="Add freeze frame at playhead" disabled={busy || freezeBusy} onPress={() => { void addFreezeFrameAtPlayhead(); }} />
              </View>
              <Text style={styles.sheetHint}>Adds a still frame at the playhead and splits the clip around it. Original audio is muted during the freeze.</Text>
            </>
          ) : null}
          {videoTool === 'reverse' ? (
            <>
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>{clip.reverse ? 'Reverse' : 'Forward'}</Text>
                <Text style={styles.sheetReadout}>Clip {clipSeconds.toFixed(1)}s</Text>
              </View>
              <View style={styles.sheetButtonRow}>
                <ToolButton label="Forward" accessibilityLabel="Play clip forward" disabled={busy} selected={!clip.reverse}
                  onPress={() => { if (changeClipReverse(clip.id, false)) pauseVideo(); }} />
                <ToolButton label="Reverse" accessibilityLabel="Reverse clip" disabled={busy} selected={Boolean(clip.reverse)}
                  onPress={() => { if (changeClipReverse(clip.id, true)) pauseVideo(); }} />
              </View>
              <Text style={styles.sheetHint}>Reverse plays and saves this clip backward. Original clip audio is muted. Reset the speed curve before reversing.</Text>
              <View style={styles.sheetButtonRow}>
                <ToolButton label="None" accessibilityLabel="Time effect none" disabled={busy} selected={!clip.timeEffect}
                  onPress={() => { if (changeClipTimeEffect(clip.id, null)) pauseVideo(); }} />
                {TIME_EFFECTS.filter((item) => item.id !== 'none' && item.id !== 'reverse').map((item) => (
                  <ToolButton key={item.id} label={item.label} accessibilityLabel={`Time effect ${item.label}`} disabled={busy}
                    selected={clip.timeEffect === item.id}
                    onPress={() => { if (changeClipTimeEffect(clip.id, item.id)) pauseVideo(); }} />
                ))}
              </View>
              <Text style={styles.sheetHint}>Time effects remap the frames this clip plays (boomerang, slow motion, fast motion, ramps). Reverse stays on its own toggle.</Text>
            </>
          ) : null}
          {videoTool === 'time' ? (
            <>
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>Duration {totalSeconds.toFixed(1)}s</Text>
                <Text style={styles.sheetReadout}>Speed {speed}x</Text>
              </View>
              <View style={styles.sheetButtonRow}>
                {TIME_SPEEDS.map((value) => (
                  <ToolButton key={value} label={`${value}x`} accessibilityLabel={`Time speed ${value}x`} disabled={busy} selected={speed === value} onPress={() => setSpeed(value)} />
                ))}
              </View>
              <Text style={styles.sheetHint}>Speed changes the whole timeline and the exported video length.</Text>
            </>
          ) : null}
          {videoTool === 'speed' ? (
            <>
              <View style={styles.sheetReadoutRow}>
                <Text style={styles.sheetReadout}>Speed {speed}x</Text>
                <Text style={styles.sheetReadout}>Duration {totalSeconds.toFixed(1)}s</Text>
              </View>
              <View style={styles.sheetButtonRow}>
                {SPEEDS.map((value) => (
                  <ToolButton key={value} label={`${value}x`} accessibilityLabel={`Speed ${value}x`} disabled={busy} selected={speed === value} onPress={() => setSpeed(value)} />
                ))}
              </View>
              <Text style={styles.sheetHint}>Speed changes the preview and the exported video.</Text>
            </>
          ) : null}
          {error ? <Text style={styles.sheetError}>{error}</Text> : null}
        </SwipeSheet>
      ) : null}

      {/* Drawing bar: solid white sheet with black readable labels. */}
      {drawing ? (
          <View style={clip.type === 'photo' ? styles.drawBarFlow : styles.drawBar}>
            <View style={styles.swatchRow}>
              {TEXT_COLORS.map((color) => (
                <Pressable
                  key={color}
                  accessibilityRole="button"
                  accessibilityLabel={`Brush colour ${color}`}
                  accessibilityState={{ selected: brushColor === color }}
                  onPress={() => setBrushColor(color)}
                  style={[styles.swatch, { backgroundColor: color }, brushColor === color && styles.swatchSelected]}
                />
              ))}
            </View>
            <View style={styles.sliderRow}>
              <Text style={styles.sheetLabel}>Brush {brushSize}</Text>
              <CustomSlider value={brushSize} min={MIN_BRUSH} max={MAX_BRUSH} onChangeEnd={(value) => setBrushSize(Math.round(value))} trackColor={CHIP_GREY} fillColor={SOLID_BLACK} thumbColor={SOLID_BLACK} />
            </View>
            <View style={styles.trimRow}>
              <ToolButton label="Undo" disabled={strokes.length === 0} onPress={undoStroke} />
              <ToolButton label="Clear" disabled={strokes.length === 0} onPress={clearStrokes} />
              <ToolButton label="Done" onPress={() => setDrawing(false)} />
            </View>
          </View>
      ) : null}

      {postPreview && (caption.trim() || postDetails.linkUrl || postDetails.linkedPostLabel) ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: insetBottom + 16, zIndex: 5 }}>
          <Text style={styles.sectionLabel} numberOfLines={4}>{caption.trim()}</Text>
          {postDetails.linkUrl ? <Text style={styles.hint} numberOfLines={1}>{postDetails.linkUrl}</Text> : null}
          {postDetails.linkedPostLabel ? <Text style={styles.hint} numberOfLines={1}>Linked video: {postDetails.linkedPostLabel}</Text> : null}
        </View>
      ) : null}

      {step === 'post' && !postPreview && !coverOpen ? (
        <EditorPostComposer backHandler={composerBack} draft={postDraft} onDetails={(patch) => setDetails((previous) => ({ ...previous, ...patch }))} caption={caption} onCaption={setCaption} audience={audience} choices={AUDIENCES}
          privacy={privacy} onPrivacy={applyPrivacy} onAudience={setAudience} location={postLocation} onLocation={setPostLocation}
          video={clip.type === 'video'} cover={cover?.uri || (clips[0].type === 'photo' ? clips[0].uri : thumbnails[clips[0].uri])}
          editableCover onCover={openCoverEditor}
          canAdd={clips.length < 10} onAdd={() => setGalleryOpen(true)} onBack={requestClose}
          onPreview={() => { setPostPreview(true); setPlaying(true); void videoRef.current?.playAsync().catch(() => {}); }}
          onDraft={() => void saveDraftAndClose()} onPost={() => void post()} progress={progress} error={error} soundTitle={music?.title} />
      ) : null}

      {/* Captions sheet: generate, edit lines, style and remove filler words. */}
      {captionsOpen && step === 'edit' && !drawing ? (
        <View style={[styles.captionSheetHost, { height: Math.min(screenHeight * 0.58, 640) }]}>
          {captionSheetElement}
        </View>
      ) : null}

      {/* Voiceover screen: record, play back, delete or re-record, and the voiceover volume. */}
      {voiceOpen && step === 'edit' && !drawing ? (
        <View style={[styles.textScreen, { bottom: storyFooterVisible ? storyFooterHeight : 0 }]}>
          <GlassBackdrop inline />
          <View style={styles.textScreenTop}>
            <ToolButton label="Cancel" onPress={() => void cancelVoice()} />
            <ToolButton label={t.soundPicker.done} accessibilityLabel={t.soundPicker.done} disabled={voiceImporting} onPress={() => void closeVoice()} />
          </View>
          {clips[0]?.type === 'photo' ? <Text style={styles.hint}>Voiceover is added to videos only.</Text> : null}
          <View style={styles.voiceCenter}>
            <Text style={styles.voiceTimer}>
              {formatVoiceTime(voiceRecording ? voiceSeconds : voiceDurationSec)} / {formatVoiceTime(voiceCap)}
            </Text>
            <View style={styles.voiceProgressTrack}>
              <View style={[styles.voiceProgressFill, { width: `${Math.min(100, ((voiceRecording ? voiceSeconds : voiceDurationSec) / voiceCap) * 100)}%` }]} />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={voiceRecording ? 'Stop recording' : voiceUri ? 'Record again' : 'Start recording'}
              onPress={voiceFromTimeline.current ? () => void (voiceRecordingRef.current ? stopVoice() : startVoice()) : undefined}
              onPressIn={voiceFromTimeline.current ? undefined : onVoicePressIn}
              onPressOut={voiceFromTimeline.current ? undefined : () => void onVoicePressOut()}
              disabled={busy || voiceImporting}
              style={[styles.recordButton, voiceRecording && styles.recordButtonActive]}>
              <Text style={styles.recordLabel}>{voiceRecording ? '■' : '●'}</Text>
            </Pressable>
            <Text style={styles.hint}>
              {voiceFromTimeline.current ? (voiceRecording ? 'Tap to stop' : voiceUri ? 'Tap to record again' : 'Tap to record at the playhead')
                : voiceRecording ? 'Release or tap to stop' : voiceUri ? 'Tap or long press to record again' : 'Tap or long press to record'}
            </Text>
            {Platform.OS === 'android' && clips.every((item) => item.type === 'video') ? <>
              <ToolButton label={voiceImporting ? 'Importing audio…' : 'Import audio'}
                accessibilityLabel="Import audio as voiceover" disabled={busy || voiceRecording || voiceImporting}
                onPress={() => void importVoiceFile()} />
              <ToolButton label="Import audio from video"
                accessibilityLabel="Import audio from video as voiceover" disabled={busy || voiceRecording || voiceImporting}
                onPress={() => void importVoiceFile('video')} />
              <Text style={styles.hint}>Importing replaces the current voiceover. Audio is limited to 60 seconds and the available video time.</Text>
            </> : null}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: keepOriginalSound }}
              aria-checked={keepOriginalSound}
              accessibilityLabel="Keep original sound"
              onPress={() => setKeepOriginalSound((value) => !value)}
              style={styles.keepRow}>
              <View style={[styles.checkBox, keepOriginalSound && styles.checkBoxOn]}>
                <Text style={styles.checkMark}>{keepOriginalSound ? '✓' : ''}</Text>
              </View>
              <Text style={styles.sectionLabel}>Keep original sound</Text>
            </Pressable>
          </View>
          {voiceUri && !voiceRecording ? (
            <View style={styles.trimRow}>
              <ToolButton label={voicePlaying ? 'Pause' : 'Play'} disabled={voiceImporting} onPress={() => void togglePlayVoice()} />
              <ToolButton label="Delete" disabled={voiceImporting} onPress={deleteVoice} />
            </View>
          ) : null}
          <View style={styles.sliderRow}>
            <Text style={styles.sectionLabel}>Voiceover volume {Math.round(voiceVolume * 100)}</Text>
            <CustomSlider
              value={voiceVolume * 100}
              min={0}
              max={100}
              onChange={(value) => setVoiceVolume(Math.round(value) / 100)}
              onChangeEnd={(value) => setVoiceVolume(Math.round(value) / 100)}
              trackColor={chrome.surfaceRaised}
              fillColor={chrome.primary}
              thumbColor={chrome.primary}
            />
          </View>
          {voiceError ? <Text style={styles.error}>{voiceError}</Text> : null}
        </View>
      ) : null}

      {/* Cover screen: a 3:4 crop preview, photo or frame strip, upload, text and colours. */}
      {coverOpen && !drawing ? (
        <View style={[styles.coverEditor, { bottom: storyFooterVisible ? storyFooterHeight : 0 }]}>
          <View style={[styles.coverEditorHeader, { paddingTop: insetTop + 6 }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel cover editing" onPress={cancelCoverEdit} style={styles.coverHeaderButton}>
              <Ionicons name="chevron-back" size={26} color={SOLID_WHITE} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.coverEditorTitle}>Edit cover</Text>
            <View style={styles.coverHeaderButton} />
          </View>
          <ScrollView ref={coverScrollRef} scrollEnabled={!coverCropping} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.coverEditorContent, { paddingBottom: insetBottom + 14 }]}>
            <View style={styles.coverStage}>
              {coverPreviewUri ? (
                <View style={[styles.coverCropFrame, { width: coverPreviewWidth, height: Math.round((coverPreviewWidth * 4) / 3) }]}>
                  <CoverArt uri={coverPreviewUri} text={coverText} color={coverColor}
                    width={coverPreviewWidth} height={Math.round((coverPreviewWidth * 4) / 3)}
                    crop={cover?.crop} aspect={coverPreviewAspect}
                    onCropChange={(next) => setCover((current) => current
                      ? { ...current, crop: next }
                      : currentPhotoUri ? { kind: 'picture', uri: currentPhotoUri, aspect: coverAspectOf(coverPhotoClips[0]?.item), crop: next } : current)}
                    onInteractChange={setCoverCropping} />
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <View style={[styles.coverCropTag, { top: coverPreviewWidth * 0.05, left: coverPreviewWidth * 0.05 }]}>
                      <Ionicons name="crop-outline" size={12} color={SOLID_WHITE} />
                      <Text style={styles.coverCropTagLabel}>3:4 cover</Text>
                    </View>
                    {coverCropScale > 1.02 ? (
                      <View style={[styles.coverCropTag, { top: coverPreviewWidth * 0.05, right: coverPreviewWidth * 0.05, left: undefined }]}>
                        <Text style={styles.coverCropTagLabel}>{coverCropScale.toFixed(1)}×</Text>
                      </View>
                    ) : null}
                    <View style={[styles.coverCorner, styles.coverCornerTL]} />
                    <View style={[styles.coverCorner, styles.coverCornerTR]} />
                    <View style={[styles.coverCorner, styles.coverCornerBL]} />
                    <View style={[styles.coverCorner, styles.coverCornerBR]} />
                    <View style={[styles.coverCropTick, styles.coverCropTickTop]} />
                    <View style={[styles.coverCropTick, styles.coverCropTickBottom]} />
                    <View style={[styles.coverCropTickV, styles.coverCropTickLeft]} />
                    <View style={[styles.coverCropTickV, styles.coverCropTickRight]} />
                  </View>
                </View>
              ) : (
                <View style={[styles.coverEmptyPreview, { width: coverPreviewWidth, height: Math.round((coverPreviewWidth * 4) / 3) }]}>
                  <Ionicons name="image-outline" size={32} color={chrome.subtle} />
                  <Text style={styles.coverEmptyText}>Choose a frame or upload a picture</Text>
                </View>
              )}
              {!typingCover ? (
                <View style={styles.coverStageHint}>
                  <Ionicons name="scan-outline" size={14} color={chrome.muted} />
                  <Text style={styles.coverStageHintText}>{coverPreviewUri ? 'Drag the photo to adjust the cover' : '3:4 cover preview'}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.coverSheet}>
              <View style={styles.coverSheetHandle} />
              <View style={styles.coverSheetHead}>
                <Text style={styles.coverSheetTitle}>Choose cover photo</Text>
                <View style={styles.coverSheetActions}>
                  {currentPhotoUri && !(cover?.kind === 'picture' && cover.uri === currentPhotoUri) ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Use current photo" disabled={busy}
                      onPress={() => setCover({ kind: 'picture', uri: currentPhotoUri, aspect: coverAspectOf(coverPhotoClips[0]?.item) })} style={styles.coverTextAction}>
                      <Text style={styles.coverTextActionLabel}>Use current photo</Text>
                    </Pressable>
                  ) : null}
                  {cover ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Reset cover" disabled={busy}
                      onPress={() => setCover(null)} style={styles.coverTextAction}>
                      <Text style={styles.coverResetActionLabel}>Reset cover</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.coverThumbs}>
                {clips[0]?.type === 'video' && !typingCover ? coverFrames.map((frame) => (
                  <Pressable key={frame.time} accessibilityRole="button" accessibilityLabel="Use this frame as the cover"
                    accessibilityState={{ selected: cover?.uri === frame.uri }}
                    onPress={() => { setCover({ kind: 'frame', uri: frame.uri, aspect: coverAspectOf(clips[0]) }); setCoverTimeMs(Math.round(frame.time * 1000)); }}
                    style={[styles.coverThumb, cover?.uri === frame.uri && styles.coverThumbSelected]}>
                    <Image source={{ uri: frame.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  </Pressable>
                )) : null}
                {clips[0]?.type !== 'video' ? coverPhotoClips.map(({ item, index }) => {
                  const selected = cover?.kind === 'picture' && cover.uri === item.uri;
                  return (
                    <Pressable key={`${index}:${item.uri}`} accessibilityRole="button"
                      accessibilityLabel={`Use photo ${index + 1} as the cover`} accessibilityState={{ selected }}
                      onPress={() => setCover({ kind: 'picture', uri: item.uri, aspect: coverAspectOf(item) })}
                      style={[styles.coverThumb, selected && styles.coverThumbSelected]}>
                      <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                    </Pressable>
                  );
                }) : null}
                <Pressable accessibilityRole="button" accessibilityLabel="Upload picture" disabled={busy}
                  onPress={uploadCoverPicture} style={styles.coverUploadThumb}>
                  <Ionicons name="arrow-up-circle-outline" size={24} color={SOLID_WHITE} />
                  <Text style={styles.coverUploadLabel}>Upload</Text>
                </Pressable>
              </ScrollView>

              <View style={styles.coverInputRow}>
                <Ionicons name="pencil-outline" size={18} color={chrome.subtle} />
                <TextInput value={coverText} onChangeText={setCoverText}
                  onFocus={() => setTimeout(() => coverScrollRef.current?.scrollToEnd({ animated: true }), 180)}
                  placeholder="Add text on cover" placeholderTextColor={chrome.subtle} maxLength={60}
                  accessibilityLabel="Cover text" style={styles.coverInput} />
                <Text style={styles.coverCount}>{characterCount(coverText)} / 60</Text>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.coverSwatches}>
                {TEXT_COLORS.map((color) => (
                  <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Cover text colour ${color}`}
                    accessibilityState={{ selected: coverColor === color }} onPress={() => setCoverColor(color)}
                    style={[styles.coverSwatch, { backgroundColor: color }, color === '#FFFFFF' && styles.coverSwatchLight,
                      coverColor === color && styles.coverSwatchSelected]} />
                ))}
              </ScrollView>

              <View style={styles.coverDock}>
                <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={cancelCoverEdit}
                  style={[styles.coverDockButton, styles.coverCancel]}>
                  <Text style={styles.coverDockLabel}>Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Save cover" disabled={busy} onPress={saveCoverEdit}
                  style={[styles.coverDockButton, styles.coverSave, busy && styles.coverDockDisabled]}>
                  <Text style={styles.coverDockLabel}>Save cover</Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      ) : null}

      {panel === 'stickers' && step === 'edit' && !drawing ? (
        <View style={styles.stickerSheetPosition}>
          {drawerTab === 'stickers' ? (
            <EditorStickerPicker favorites={favoriteStickers} onPick={onPickSticker}
              onClose={closeStickerPicker}
              onFavorite={(emoji) => setFavoriteStickers((previous) => previous.includes(emoji) ?
                previous.filter((value) => value !== emoji) : [...previous, emoji])} />
          ) : (
            <View style={[styles.attachSheet, { paddingBottom: attachLayout.paddingBottom, maxHeight: attachLayout.maxHeight }]}>
              <View style={styles.sheetHeader}>
                <Text style={styles.attachTitle}>
                  {drawerTab === 'addYours' ? 'Add Yours' : drawerTab === 'mention' ? t.editor.attach.mention : drawerTab === 'poll' ? t.editor.attach.poll : drawerTab === 'link' ? t.editor.attach.link : drawerTab === 'location' ? t.editor.attach.location : t.editor.attach.hashtag}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t.soundPicker.done} onPress={closeStickerPicker} style={styles.attachDone}>
                  <Text style={styles.attachDoneLabel}>{t.soundPicker.done}</Text>
                </Pressable>
              </View>
              <ScrollView style={styles.attachSheetBody} contentContainerStyle={styles.attachSheetBodyContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {drawerTab === 'addYours' ? (
                <>
                  <Text style={styles.attachHint}>Ask people to add their photo or answer your prompt.</Text>
                  <TextInput
                    value={addYoursPrompt}
                    onChangeText={setAddYoursPrompt}
                    placeholder="Add yours…"
                    placeholderTextColor={chrome.subtle}
                    maxLength={80}
                    style={styles.attachInput}
                  />
                  <ToolButton label="Add to photo" disabled={busy || !addYoursPrompt.trim()} onPress={() => {
                    const prompt = addYoursPrompt.trim();
                    if (!prompt) return;
                    addAttachmentSticker('Question', `Add yours: ${prompt}`, '+');
                    setAddYoursPrompt('');
                  }} />
                </>
              ) : null}
              {drawerTab === 'mention' ? (
                <>
                  <TextInput
                    value={mentionQuery}
                    onChangeText={setMentionQuery}
                    placeholder={t.editor.attach.mentionHint}
                    placeholderTextColor={chrome.subtle}
                    autoCorrect={false}
                    style={styles.attachInput}
                  />
                  <View>
                    {Object.values(profileUsers)
                      .map((user) => user.username)
                      .filter((name) => name.toLowerCase().includes(mentionQuery.trim().replace(/^@/, '').toLowerCase()))
                      .slice(0, 30)
                      .map((name) => (
                        <Pressable key={name} accessibilityRole="button" accessibilityLabel={`Mention ${name}`}
                          onPress={() => { addAttachmentSticker('Mention', `@${name}`, '@'); setMentionQuery(''); }}
                          style={styles.attachRow}>
                          <Text style={styles.attachRowLabel}>@{name}</Text>
                          <Ionicons name="add-circle-outline" size={22} color="#FFFFFF" />
                        </Pressable>
                      ))}
                    {Object.values(profileUsers).length === 0 ? <Text style={styles.attachHint}>{t.editor.attach.mentionEmpty}</Text> : null}
                  </View>
                </>
              ) : null}
              {drawerTab === 'poll' ? (
                <>
                  <TextInput value={pollQuestion} onChangeText={setPollQuestion} placeholder={t.editor.attach.pollQuestion} placeholderTextColor={chrome.subtle} style={styles.attachInput} />
                  <TextInput value={pollOptionA} onChangeText={setPollOptionA} placeholder={t.editor.attach.pollOptionA} placeholderTextColor={chrome.subtle} style={styles.attachInput} />
                  <TextInput value={pollOptionB} onChangeText={setPollOptionB} placeholder={t.editor.attach.pollOptionB} placeholderTextColor={chrome.subtle} style={styles.attachInput} />
                  <ToolButton label={t.editor.attach.addPoll} disabled={busy || !pollQuestion.trim()} onPress={() => {
                    const optionA = pollOptionA.trim() || t.editor.attach.pollOptionA;
                    const optionB = pollOptionB.trim() || t.editor.attach.pollOptionB;
                    addAttachmentSticker('Poll', `${pollQuestion.trim()} · ${optionA} / ${optionB}`, '📊');
                    setPollQuestion('');
                    setPollOptionA('');
                    setPollOptionB('');
                  }} />
                </>
              ) : null}
              {drawerTab === 'link' ? (
                <>
                  <TextInput value={linkUrl} onChangeText={setLinkUrl} placeholder={t.editor.attach.linkUrl} placeholderTextColor={chrome.subtle} autoCapitalize="none" keyboardType="url" style={styles.attachInput} />
                  <TextInput value={linkLabel} onChangeText={setLinkLabel} placeholder={t.editor.attach.linkLabel} placeholderTextColor={chrome.subtle} style={styles.attachInput} />
                  <ToolButton label={t.editor.attach.addLink} disabled={busy || !/^https?:\/\//i.test(linkUrl.trim())} onPress={() => {
                    addAttachmentSticker('Link', linkLabel.trim() || linkUrl.trim(), '🔗');
                    setLinkUrl('');
                    setLinkLabel('');
                  }} />
                </>
              ) : null}
              {drawerTab === 'location' ? (
                <>
                  <TextInput value={locationQuery} onChangeText={setLocationQuery} placeholder={t.editor.attach.locationHint} placeholderTextColor={chrome.subtle} autoCorrect={false} style={styles.attachInput} />
                  {locationLoading ? <ActivityIndicator color={SOLID_WHITE} style={{ paddingVertical: 12 }} /> : null}
                  <View>
                    {locationResults.slice(0, 30).map((place) => (
                      <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`Add location ${place.name}`}
                        onPress={() => addAttachmentSticker('Location', place.name, '📍')}
                        style={styles.attachRow}>
                        <View style={{ flex: 1, paddingRight: 12 }}>
                          <Text style={styles.attachRowLabel}>{place.name}</Text>
                          <Text numberOfLines={1} style={styles.attachRowSub}>{place.address}</Text>
                        </View>
                        <Ionicons name="add-circle-outline" size={22} color="#FFFFFF" />
                      </Pressable>
                    ))}
                    {!locationLoading && !locationResults.length ? (
                      <Text style={styles.attachHint}>{locationFailed ? t.editor.attach.locationFailed : t.editor.attach.locationEmpty}</Text>
                    ) : null}
                  </View>
                </>
              ) : null}
              {drawerTab === 'hashtag' ? (
                <>
                  <TextInput value={hashtag} onChangeText={setHashtag} placeholder={t.editor.attach.hashtagHint} placeholderTextColor={chrome.subtle} autoCapitalize="none" autoCorrect={false} maxLength={60} style={styles.attachInput} />
                  <ToolButton label={t.editor.attach.addHashtag} disabled={busy || !hashtag.trim().replace(/^#+/, '').replace(/\s+/g, '')} onPress={() => {
                    const tag = hashtag.trim().replace(/^#+/, '').replace(/\s+/g, '');
                    if (!tag) return;
                    addAttachmentSticker('Hashtag', `#${tag}`, '#');
                    setHashtag('');
                  }} />
                </>
              ) : null}
              </ScrollView>
            </View>
          )}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            style={[styles.attachTabs, { top: insetTop + 8 }]} contentContainerStyle={styles.attachTabsContent}>
            {([
              { id: 'stickers', label: t.editor.attach.stickers }, { id: 'addYours', label: 'Add Yours' },
              { id: 'mention', label: t.editor.attach.mention },
              { id: 'poll', label: t.editor.attach.poll }, { id: 'link', label: t.editor.attach.link },
              { id: 'location', label: t.editor.attach.location }, { id: 'hashtag', label: t.editor.attach.hashtag },
            ] as const).map(({ id: tab, label }) => {
              const active = drawerTab === tab;
              return (
                <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: active }}
                  accessibilityLabel={label} onPress={() => setDrawerTab(tab)}
                  style={[styles.attachTab, active && styles.attachTabActive]}>
                  <Text style={[styles.attachTabLabel, active && styles.attachTabLabelActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {panel === 'effects' && step === 'edit' && !drawing
        ? renderEffectsPicker()
        : null}

      {/* TikTok-style filters panel: dark sheet, icon tabs + labels with underline, one horizontal tile row and a strength slider. */}
      {filterPickerVisible ? (
        <View style={[styles.tiktokFilterPanel, { paddingBottom: keyboardOpen ? 8 : filterBottomPadding, maxHeight: filterPanelCap }]}>
          <View style={styles.tiktokFilterHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pickerLabels.none}
              accessibilityState={{ selected: filter === 'Normal' && !onlineSelection }}
              hitSlop={FILTER_PICKER_HIT_SLOP}
              disabled={busy}
              onPress={() => { setFilterCell(null); setFilter('Normal'); }}
              style={styles.tiktokFilterHeaderIcon}>
              <Ionicons name="ban-outline" size={24} color={filter === 'Normal' && !onlineSelection ? '#FFFFFF' : 'rgba(255,255,255,0.65)'} />
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Saved and online filters"
              accessibilityState={{ selected: filterTab === 'Online' }}
              hitSlop={FILTER_PICKER_HIT_SLOP}
              disabled={busy}
              onPress={() => pickFilterTab('Online')}
              style={styles.tiktokFilterHeaderIcon}>
              <Ionicons name={filterTab === 'Online' ? 'bookmark' : 'bookmark-outline'} size={22} color={filterTab === 'Online' ? '#FFFFFF' : 'rgba(255,255,255,0.75)'} />
            </Pressable>
            <ScrollView
              ref={filterTabRowRef}
              style={[styles.tiktokFilterTabScroll, pickerRtl && styles.filterRtl]}
              horizontal
              showsHorizontalScrollIndicator={false}
              onScroll={onFilterRowScroll}
              scrollEventThrottle={16}
              onScrollBeginDrag={beginFilterRowDrag}
              onMomentumScrollEnd={releaseFilterTabLock}
              onLayout={(event) => {
                filterTabViewport.current = event.nativeEvent.layout.width;
                filterRowViewport.current = event.nativeEvent.layout.width;
              }}
              onContentSizeChange={(width) => {
                filterTabContent.current = width;
                filterRowContent.current = width;
              }}
              contentContainerStyle={styles.tiktokFilterTabs}>
              <View pointerEvents="none" style={styles.filterTabAnchor} onLayout={(event) => {
                const { x, width } = event.nativeEvent.layout;
                filterAnchor.current = x + width;
              }} />
              {(['Trending', 'Online', ...FILTER_TABS] as const).map((tab) => {
                const active = filterTab === tab;
                const tabLabel = tab === 'Online' ? 'Online Filters' : tab === 'Trending' ? pickerLabels.tabs[0] : pickerLabels.tabs[FILTER_TABS.indexOf(tab) + 1];
                return (
                  <Pressable
                    key={tab}
                    accessibilityRole="tab"
                    accessibilityLabel={tabLabel}
                    hitSlop={FILTER_PICKER_HIT_SLOP}
                    accessibilityState={{ selected: active }}
                    onPress={() => pickFilterTab(tab)}
                    onLayout={(event) => {
                      const { x, width } = event.nativeEvent.layout;
                      const section = { tab };
                      filterSections.current[section.tab] = { tab: section.tab, start: x, end: x + width };
                      setFilterTabBoxes((previous) => previous[tab]?.x === x && previous[tab]?.width === width
                        ? previous : { ...previous, [tab]: { x, width } });
                    }}
                    disabled={busy}
                    style={[styles.tiktokFilterTab, pickerRtl && styles.filterRtl]}>
                    <Text style={[styles.tiktokFilterTabText, active && styles.tiktokFilterTabTextActive]}>{tabLabel}</Text>
                  </Pressable>
                );
              })}
              <Animated.View
                pointerEvents="none"
                style={[styles.tiktokFilterUnderline, { width: filterTabBoxes[filterTab]?.width ?? 0, transform: [{ translateX: filterUnderlineX }] }]} />
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close filters"
              hitSlop={FILTER_PICKER_HIT_SLOP}
              disabled={busy}
              onPress={() => { setPanel(null); setFilterCell(null); }}
              style={styles.tiktokFilterClose}>
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
          {filterTab === 'Online' ? (
            <>
              <View style={styles.tiktokFilterDividerLine} />
              <OnlineFiltersPanel
                selectedId={onlineSelection?.id}
                busy={busy}
                initialSource={clip?.type === 'photo' ? 'open' : undefined}
                compact={keyboardOpen}
                onSelect={selectOnlineFilter}
                onClear={() => { setFilterCell(null); setFilter('Normal'); }}
              />
            </>
          ) : (
            <>
              <View style={styles.tiktokFilterDividerLine} />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={[styles.tiktokFilterRowScroll, pickerRtl && styles.filterRtl]}
                contentContainerStyle={styles.tiktokFilterRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={pickerLabels.none}
                  hitSlop={FILTER_PICKER_HIT_SLOP}
                  accessibilityState={{ selected: filter === 'Normal' && !onlineSelection }}
                  onPress={() => { setFilterCell(null); setFilter('Normal'); }}
                  disabled={busy}
                  style={[styles.tiktokFilterCell, { width: Math.max(48, filterCardWidth) }, pickerRtl && styles.filterRtl]}>
                  <View style={styles.tiktokFilterThumbWrap}>
                    <FilterThumbnail
                      noFilter
                      size={Math.min(72, filterCardWidth)}
                      borderRadius={10}
                      selected={filter === 'Normal' && !onlineSelection}
                      selectedBorderColor="#FFFFFF"
                    />
                  </View>
                  <Text numberOfLines={1} style={[styles.tiktokFilterName, filter === 'Normal' && !onlineSelection && styles.tiktokFilterNameSelected]}>{pickerLabels.none}</Text>
                </Pressable>
                {activeFilterSection?.names.filter((name) => name !== 'Fisheye').map((name) => {
                  const cellKey = `${activeFilterSection.tab}:${name}`;
                  const selected = filter === name && (!filterCell || filterCell === cellKey);
                  return (
                    <FilterPickerCard key={cellKey} name={name} cellKey={cellKey} selected={selected}
                      width={filterCardWidth} busy={busy} rtl={pickerRtl} label={pickerLabels.filter}
                      onSelect={selectFilterCard} styles={styles} />
                  );
                })}
              </ScrollView>
              {filter !== 'Normal' && !onlineSelection ? (
                <View style={styles.tiktokFilterSlider}>
                  <CustomSlider
                    value={filterIntensity}
                    min={0}
                    max={100}
                    label={pickerLabels.filter}
                    trackColor="rgba(255,255,255,0.28)"
                    fillColor="#FFFFFF"
                    thumbColor="#FFFFFF"
                    onChange={(value) => setFilterIntensity(value)}
                    onChangeEnd={(value) => setFilterIntensity(value)}
                  />
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}

      {soundOpen ? (
        <View pointerEvents="box-none" style={[styles.musicScrim, searchOpen && { bottom: keyboardLift }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close music sheet"
            style={StyleSheet.absoluteFill}
            onPress={() => { Keyboard.dismiss(); commitSounds(); }}
          />
          <Animated.View
            style={[
              soundView === 'volume' || soundView === 'fade' ? styles.volumeSheet : styles.musicSheet,
              { height: soundView === 'volume' || soundView === 'fade' ? volumeSheetHeight : musicHeight, zIndex: 60, elevation: 60 },
              (soundView === 'volume' || soundView === 'fade') && { paddingBottom: musicFooterInset },
            ]}>
            {timelineMusic ? <Text accessibilityRole="header" style={styles.sectionLabel}>Music</Text> : null}
            {soundView === 'list' ? (
              <>
                <View ref={musicHeaderRef} {...musicSheetPan.panHandlers}>
                  {!searchOpen ? <>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={musicDetent === 'peek' ? 'Expand music sheet' : 'Collapse music sheet'}
                    onPress={toggleMusicDetent} style={styles.musicHandleArea}>
                    <View style={styles.musicHandle} />
                  </Pressable>
                  <Pressable accessible={false} onPress={toggleMusicDetent} style={styles.musicHeaderRow}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.musicTabsScroll} contentContainerStyle={styles.musicTabRow}>
                      {SOUND_TABS.map((tab) => {
                        const active = !searchOpen && soundTab === tab.id;
                        return (
                          <Pressable
                            key={tab.id}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                            onPress={(event) => {
                              event.stopPropagation();
                              setSearchOpen(false);
                              setSoundQuery('');
                              setSoundTab(tab.id);
                              setSoundLoading(true);
                            }}
                            style={styles.musicTab}>
                            <Text style={[styles.musicTabLabel, active && styles.musicTabLabelActive]}>{t.soundPicker[tab.labelKey]}</Text>
                            {active ? <View style={styles.musicTabUnderline} /> : null}
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                    {music && !timelineMusic ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t.editor.soundTrim.trim}
                        onPress={() => { setTrimOffset(musicSegmentSelection(music.trackDuration, music.startTime, musicSegmentSeconds).startTime); setSoundView('trim'); }}
                        style={styles.musicSearchButton}>
                        <Ionicons name="cut-outline" size={22} color={chrome.text} />
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Search music"
                      onPress={(event) => {
                        event.stopPropagation();
                        setSearchOpen((value) => !value);
                        setSoundQuery('');
                        setSoundLoading(true);
                      }}
                      style={styles.musicSearchButton}>
                      <Ionicons name="search" size={24} color={chrome.text} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Close music sheet"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={(event) => { event.stopPropagation(); Keyboard.dismiss(); commitSounds(); }}
                      style={styles.musicCloseButton}>
                      <Ionicons name="close" size={18} color={chrome.text} />
                    </Pressable>
                  </Pressable>
                  </> : (
                    <View style={styles.musicSearchRow}>
                      <View style={[styles.musicSearchBar, { flex: 1 }]}>
                        <Ionicons name="search" size={18} color={chrome.panelMuted} />
                        <TextInput
                          value={soundQuery}
                          onChangeText={setSoundQuery}
                          placeholder={t.soundPicker.searchPlaceholder}
                          placeholderTextColor={chrome.subtle}
                          autoFocus
                          autoCorrect={false}
                          returnKeyType="search"
                          style={styles.musicSearchInput}
                        />
                      </View>
                      <Pressable accessibilityRole="button" onPress={() => {
                        Keyboard.dismiss();
                        setSearchOpen(false);
                        setSoundQuery('');
                        setSoundLoading(true);
                      }} style={styles.musicSearchCancel}>
                        <Text style={styles.volumeDoneLabel}>{t.soundPicker.cancel}</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
                <View ref={musicListRef} style={styles.musicList} {...musicListPan.panHandlers}>
                  <FlatList
                    ref={musicListViewport}
                    onContentSizeChange={(_width, height) => {
                      if (pickerScrollToRestore.current > 0 && height > 0) {
                        musicListViewport.current?.scrollToOffset({ offset: pickerScrollToRestore.current, animated: false });
                        pickerScrollToRestore.current = 0;
                      }
                    }}
                    key={pickerAutoKey}
                    data={visibleRows}
                    keyExtractor={(row) => row.id}
                    contentContainerStyle={{ paddingBottom: searchOpen || musicDetent !== 'expanded' ? 16 : musicFooterHeight + 16 }}
                    onScroll={(event) => { musicScrollOffset.current = event.nativeEvent.contentOffset.y; }}
                    scrollEventThrottle={16}
                    bounces={false}
                    keyboardShouldPersistTaps="handled"
                    ListEmptyComponent={soundLoading ? <ActivityIndicator color={EDITOR_PINK} style={styles.musicLoader} /> : (
                      <Text style={styles.musicEmpty}>
                      {searchOpen
                        ? soundQuery.trim()
                          ? t.soundPicker.noSounds
                          : t.soundPicker.searchPrompt
                        : soundTab === 'favorites'
                          ? t.soundPicker.noSaved
                          : soundTab === 'recent'
                            ? t.soundPicker.noRecent
                            : !isMusicSearchConfigured()
                              ? t.soundPicker.musicNotConfigured
                              : t.soundPicker.noMusic}
                    </Text>
                    )}
                    renderItem={({ item: track }) => {
                    const favourite = savedIds.includes(track.id);
                    const active = music?.id === track.id;
                    const playingNow = active && previewStatus === 'playing';
                    const posts = track.postsCount ?? 0;
                    return (
                      <View key={`${searchOpen ? 'search' : soundTab}-${track.id}`} style={[styles.musicRow, active && styles.musicRowChosen]}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Preview ${track.title}`}
                          onPress={() => applySound(track)}
                          style={styles.musicArtworkButton}>
                          <MusicArtwork uri={track.artworkUrl} active={active} styles={styles} />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Play ${track.title}`}
                          accessibilityState={{ selected: active }}
                          onPress={() => applySound(track)}
                          style={styles.musicInfo}>
                          <TrackTexts
                            active={active}
                            playing={playingNow}
                            title={track.title}
                            meta={`${track.artist} \u00B7 ${posts} ${posts === 1 ? t.soundPicker.post : t.soundPicker.posts} \u00B7 ${formatTrackTime(track.durationSec)}`}
                            styles={styles}
                          />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={favourite ? `Remove ${track.title} from favorites` : `Save ${track.title} to favorites`}
                          onPress={() => useMusicStore.getState().toggleSave(track.id, track)}
                          style={styles.musicSaveButton}>
                          <Ionicons name={favourite ? 'bookmark' : 'bookmark-outline'} size={24} color={chrome.text} />
                        </Pressable>
                      </View>
                    );

                    }}
                  />
                </View>
                {!searchOpen && musicDetent === 'expanded' ? <View style={[styles.musicFooter, { paddingBottom: musicFooterInset }]}
                  onLayout={(event) => setMusicFooterHeight(event.nativeEvent.layout.height)}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={addedSoundMuted ? 'Unmute added sound' : 'Mute added sound'}
                    accessibilityState={{ selected: !addedSoundMuted }}
                    onPress={toggleMusicMuted}
                    style={styles.musicFooterButton}>
                    <MaterialCommunityIcons
                      name={addedSoundMuted ? 'music-off' : 'music-note'}
                      size={25}
                      color={chrome.text}
                    />
                    <Text style={styles.musicFooterLabel}>{t.soundPicker.sound}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.soundPicker.volume}
                    onPress={() => setSoundView('volume')}
                    style={styles.musicFooterButton}>
                    <Ionicons name="volume-high-outline" size={24} color={chrome.text} />
                    <Text style={styles.musicFooterLabel}>{t.soundPicker.volume}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Music fades"
                    onPress={() => setSoundView('fade')}
                    style={styles.musicFooterButton}>
                    <Ionicons name="pulse-outline" size={24} color={chrome.text} />
                    <Text style={styles.musicFooterLabel}>Fade</Text>
                  </Pressable>
                </View> : null}
              </>
            ) : soundView === 'trim' ? (
              <>
                <View style={styles.volumeHeader}>
                  <Text style={styles.trimTitle}>{t.editor.soundTrim.title}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={t.editor.soundTrim.use} onPress={useSoundTrim} style={styles.volumeDone}>
                    <Text style={styles.volumeDoneLabel}>{t.editor.soundTrim.use}</Text>
                  </Pressable>
                </View>
                <View style={styles.volumePage}>
                  <Text style={styles.trimHint}>{t.editor.soundTrim.windowHint}</Text>
                  <View style={styles.trimProgressTrack}>
                    <View style={[styles.trimProgressWindow, {
                      left: `${(trimSelection.startTime / trimTrackDuration) * 100}%`,
                      width: `${(trimSelection.duration / trimTrackDuration) * 100}%`,
                    }]} />
                  </View>
                  {trimWaveformLoading ? <ActivityIndicator color={colors.danger} accessibilityLabel="Loading waveform" /> : trimWaveform.length ? (
                    <View style={styles.waveformRow} accessibilityLabel="Music waveform">
                      {trimWaveform.map((peak, index) => {
                        const time = index * trimTrackDuration / trimWaveform.length;
                        const selected = time >= trimSelection.startTime && time < trimSelection.startTime + trimSelection.duration;
                        return <View key={index} style={[styles.waveformBar, { height: Math.max(3, Math.min(1, Math.max(0, peak)) * 40), opacity: selected ? 1 : 0.35 }]} />;
                      })}
                    </View>
                  ) : <Text style={styles.trimHint}>Waveform data is unavailable for this track, so no waveform is shown.</Text>}
                  <CustomSlider pill label={t.editor.soundTrim.title} value={trimOffset} min={0}
                    max={musicSegmentMaxStart(music?.trackDuration, musicSegmentSeconds)} step={0.1}
                    fillColor={colors.danger} onChange={previewSoundTrim} onChangeEnd={previewSoundTrim} />
                  <Text style={styles.trimReadout}>{formatVoiceTime(trimSelection.startTime)} – {formatVoiceTime(trimSelection.startTime + trimSelection.duration)} / {formatVoiceTime(trimTrackDuration)}</Text>
                </View>
              </>
            ) : soundView === 'fade' ? (
              <>
                <View style={styles.volumeHeader}>
                  <Pressable accessibilityRole="button" onPress={commitSounds} style={styles.volumeDone}>
                    <Text style={styles.volumeDoneLabel}>{t.soundPicker.done}</Text>
                  </Pressable>
                </View>
                <View style={styles.volumePage}>
                  <Text style={styles.trimHint}>Fade in starts the added music softly. Fade out lowers it at the end of the video.</Text>
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelLeft}>
                      <Ionicons name="trending-up-outline" size={22} color={chrome.text} />
                      <Text style={styles.volumeLabel}>Fade in</Text>
                    </View>
                    <View style={styles.fadeOptionsRow}>
                      {MUSIC_FADE_OPTIONS.map((option) => (
                        <Pressable key={`in-${option}`} accessibilityRole="button" accessibilityLabel={`Fade in ${musicFadeLabel(option)}`}
                          accessibilityState={{ selected: musicFadeIn === option }} onPress={() => setMusicFadeIn(normalizeMusicFade(option))}
                          style={[styles.fadeOption, musicFadeIn === option && styles.fadeOptionSelected]}>
                          <Text style={[styles.fadeOptionLabel, musicFadeIn === option && styles.fadeOptionLabelSelected]}>{musicFadeLabel(option)}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelLeft}>
                      <Ionicons name="trending-down-outline" size={22} color={chrome.text} />
                      <Text style={styles.volumeLabel}>Fade out</Text>
                    </View>
                    <View style={styles.fadeOptionsRow}>
                      {MUSIC_FADE_OPTIONS.map((option) => (
                        <Pressable key={`out-${option}`} accessibilityRole="button" accessibilityLabel={`Fade out ${musicFadeLabel(option)}`}
                          accessibilityState={{ selected: musicFadeOut === option }} onPress={() => setMusicFadeOut(normalizeMusicFade(option))}
                          style={[styles.fadeOption, musicFadeOut === option && styles.fadeOptionSelected]}>
                          <Text style={[styles.fadeOptionLabel, musicFadeOut === option && styles.fadeOptionLabelSelected]}>{musicFadeLabel(option)}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                  <Text style={styles.trimReadout}>The added music fades across the {totalSeconds.toFixed(1)}s timeline.</Text>
                </View>
              </>
            ) : (
              <>
                <View style={styles.volumeHeader}>
                  <Pressable accessibilityRole="button" onPress={commitSounds} style={styles.volumeDone}>
                    <Text style={styles.volumeDoneLabel}>{t.soundPicker.done}</Text>
                  </Pressable>
                </View>
                <View style={styles.volumePage}>
                  {clip?.type === 'video' ? (
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelLeft}>
                      <Ionicons name="film-outline" size={22} color={clipVolume > 0 ? chrome.text : chrome.panelMuted} />
                      <Text style={[styles.volumeLabel, clipVolume <= 0 && styles.volumeZero]}>This clip</Text>
                    </View>
                    <CustomSlider
                      pill
                      label="This clip volume"
                      value={clipVolume * 100}
                      min={0}
                      max={100}
                      fillColor={colors.danger}
                      onChange={(value) => useEditorStore.setState((state) => ({
                        clips: state.clips.map((item, index) => index === currentClip ? { ...item, volume: Math.round(value) / 100 } : item),
                      }))}
                      onInteractionChange={setHistoryGesture}
                      onChangeEnd={(value) => useEditorStore.setState((state) => ({
                        clips: state.clips.map((item, index) => index === currentClip ? { ...item, volume: Math.round(value) / 100 } : item),
                      }))}
                    />
                  </View>
                  ) : null}
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelLeft}>
                      <Ionicons name="mic-outline" size={22} color={originalPreviewLevel > 0 ? chrome.text : chrome.panelMuted} />
                      <Text style={[styles.volumeLabel, originalPreviewLevel <= 0 && styles.volumeZero]}>{t.soundPicker.original}</Text>
                    </View>
                    <CustomSlider
                      pill
                      label={t.soundPicker.original}
                      disabled={!originalAudioAvailable}
                      value={originalPreviewLevel * 100}
                      min={0}
                      max={100}
                      trackColor={!originalAudioAvailable ? chrome.hairline : chrome.panelRaised}
                      fillColor={colors.danger}
                      onChange={(value) => setVideoVolume(Math.round(value) / 100)}
                      onInteractionChange={setHistoryGesture}
                      onChangeEnd={(value) => setVideoVolume(Math.round(value) / 100)}
                    />
                  </View>
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelLeft}>
                      <Ionicons name="musical-notes" size={22} color={effectiveMusicVolume > 0 ? chrome.text : chrome.panelMuted} />
                      <Text style={[styles.volumeLabel, effectiveMusicVolume <= 0 && styles.volumeZero]}>{t.soundPicker.sound}</Text>
                    </View>
                    <CustomSlider
                      pill
                      label={t.soundPicker.sound}
                      value={effectiveMusicVolume * 100}
                      min={0}
                      max={100}
                      fillColor={colors.danger}
                      onChange={changeAddedVolume}
                      onInteractionChange={setHistoryGesture}
                      onChangeEnd={changeAddedVolume}
                    />
                  </View>
                  {!timelineMusic ? <>
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelLeft}>
                      <Ionicons name="mic" size={22} color={voiceVolume > 0 ? chrome.text : chrome.panelMuted} />
                      <Text style={[styles.volumeLabel, voiceVolume <= 0 && styles.volumeZero]}>{t.editor.volume.voiceover}</Text>
                    </View>
                    <CustomSlider
                      pill
                      label={t.editor.volume.voiceover}
                      value={voiceVolume * 100}
                      min={0}
                      max={100}
                      fillColor={colors.danger}
                      onChange={(value) => setVoiceVolume(Math.round(value) / 100)}
                      onChangeEnd={(value) => setVoiceVolume(Math.round(value) / 100)}
                    />
                  </View>
                  <Pressable accessibilityRole="switch" accessibilityState={{ checked: duckingEnabled }}
                    accessibilityLabel={t.editor.volume.ducking} onPress={() => setDuckingEnabled((value) => !value)} style={styles.duckingRow}>
                    <Text style={styles.volumeLabel}>{t.editor.volume.ducking}</Text>
                    <View style={[styles.checkBox, duckingEnabled && styles.checkBoxOn]}>
                      <Text style={styles.checkMark}>{duckingEnabled ? '✓' : ''}</Text>
                    </View>
                  </Pressable>
                  </> : null}
                </View>
              </>
            )}
          </Animated.View>
        </View>
      ) : null}

      {textEditing && selectedText ? (
        <TextEditor
          key={selectedText.id}
          item={selectedText}
          width={textScreenWidth}
          topInset={insetTop}
          bottomInset={insetBottom}
          frame={editingMediaFrame}
          totalDuration={totalSeconds}
          panel={textPanel}
          mediaBackdrop={clip.type === 'photo' ? (
            <Image
              source={{ uri: clip.uri }}
              style={[
                StyleSheet.absoluteFill,
                { transform: photoTransformStyle(activePhotoTransform, editingMediaFrame.width, editingMediaFrame.height) },
                photoAdjustmentStyle(slideFilters[clip.id]?.name ?? 'Normal', slideFilters[clip.id]?.intensity ?? 100, slideRetouch[clip.id], photoAdjustmentsFor(clip.id)) as object,
                onlineStyleForEntry(slideFilters[clip.id]),
              ]}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : null}
          onPanelChange={setTextPanel}
          onChangeText={(value) => {
            const text = limitTextEdit(selectedText.text, value, storyMode ? STORY_TEXT_LIMIT : 120);
            const center = storyMode && characterCount(text) > 120 && characterCount(selectedText.text) <= 120;
            updateText(selectedText.id, { text, ...(center ? { x: 0.5, y: 0.5, rotation: 0 } : {}) });
          }}
          onUpdate={(patch) => {
            if (patch.color) lastTextColor.current = patch.color;
            updateText(selectedText.id, patch);
          }}
          onDone={closeTextStyles}
          onCancel={cancelTextEdit}
          onSheetVisibilityChange={(visible) => { animateCanvasLayout(); setTextSheetVisible(visible); }}
          onDelete={() => deleteTextWhileEditing(selectedText.id)}
        />
      ) : null}

      {durationSticker && !textEditing ? (
        <StickerDurationSheet
          item={durationSticker}
          totalDuration={totalSeconds}
          onUpdate={(patch) => setStickerSpan(
            durationSticker.id,
            patch.start ?? durationSticker.start,
            patch.end ?? durationSticker.end,
          )}
          onClose={() => setStickerDurationId(null)}
        />
      ) : null}

      {soundOpen ? <View pointerEvents="none" style={{ height: storyFooterHeight, marginTop: 'auto' }} /> : null}
      {captionStatus === 'generating' && step === 'edit' && !drawing ? (
        <View pointerEvents="none" style={[styles.captionProgressPill, { top: 64 + insetTop }]}>
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.captionProgressText}>{t.editor.captions.generating}</Text>
        </View>
      ) : null}
      {storyFooterVisible && !dragging && panel !== 'stickers' && !filterPickerVisible ? (
        !autoCutOpen ? <EditorDock clips={clips} thumbnails={thumbnails} current={currentClip}
          expanded={!storySelected && clip.type === 'video' ? videoTool === 'trim' : trayExpanded} busy={busy}
          trayToggle={storySelected || clip.type === 'photo' || videoTool === 'trim'}
          storySelected={storySelected}
          showTray={storySelected || clip.type === 'photo' || videoTool === 'trim'}
          disabled={!mediaReady} avatar={avatar} transparent={fullPortraitStage} photo={clip.type === 'photo'} bottom={insetBottom} onLayout={setStoryFooterHeight}
          collapseSheet={templatesOpen}
          video={clip.type === 'video'}
          storyLabel="Your Story"
          onToggle={() => {
            if (templatesOpen) setTemplatesOpen(false);
            else setTrayExpanded((value) => !value);
          }} onAdd={() => { cancelBeatPostPreview(); closeCanvasSheet(); setGalleryOpen(true); }}
          onSelect={(index) => { cancelBeatPostPreview(); setSelection(null); setCurrentClip(index); }}
          onDelete={(index) => { cancelBeatPostPreview(); const slideId = clips[index]?.id; if (slideId) setConfirmation({ slideId }); }}
          onStory={() => {
            if (!mediaReady) return;
            cancelBeatPostPreview();
            const storyAudience = storyAudienceForPost(audience);
            if (!storyAudience) {
              setError(STORY_AUDIENCE_ERROR);
              return;
            }
            setError(null);
            if (!storySelected) {
              pauseVideo();
              void videoRef.current?.setPositionAsync(0).catch(() => {});
              setPlayhead(0);
              setStorySelected(true);
              return;
            }
            void postStory(storyAudience);
          }} onNext={goNext}>
          {storySelected && storyCutNotice(clip.type, clip.sourceDuration) ? <Text accessibilityLiveRegion="polite" style={styles.filterName}>{storyCutNotice(clip.type, clip.sourceDuration)}</Text> : null}
          {editorFontError ? <Text accessibilityRole="alert" style={styles.editorError}>Could not load text fonts. Reopen the editor to try again.</Text> : null}
          {mediaState.status === 'error' ? <Text accessibilityRole="alert" style={styles.editorError}>Could not load this media. Go back and choose it again.</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.editorError}>{error}</Text> : null}
          {notice ? <Text style={styles.filterName}>{notice}</Text> : null}
          {busy ? <View style={styles.progressRow}><ActivityIndicator color="#FFFFFF" />
            <Text style={styles.filterName}>{progress?.label} {Math.round(progress?.value ?? 0)}%</Text></View> : null}
        </EditorDock> : null
      ) : null}

      {retouchOpen && clip.type === 'photo' ? <PhotoRetouchSheet
        value={slideRetouch[clip.id] ?? DEFAULT_PHOTO_RETOUCH}
        onChange={(next) => setSlideRetouch((previous) => ({ ...previous, [clip.id]: next }))}
        onInteractionChange={setHistoryGesture}
        onClose={() => setRetouchOpen(false)} /> : null}

      {photoAdjustOpen && clip.type === 'photo' ? <TimelineAdjustSheet
        variant="photo"
        value={normalizeVideoAdjustments(photoAdjustPreview ?? slideAdjustments[clip.id])}
        thumbnailUri={thumbnails[clip.uri]}
        onPreview={setPhotoAdjustPreview}
        onCommit={commitPhotoAdjustments}
        close={closePhotoAdjust} /> : null}

      {greenScreenOpen && clip.type === 'video' && supportsVideoBackground() ? <GreenScreenSheet
        backgroundUri={clip.backgroundImageUri} backgroundVideoUri={clip.backgroundVideoUri} busy={busy}
        transform={clip.backgroundTransform} canTransform={supportsVideoBackgroundTransform()}
        canVideo={supportsVideoBackgroundVideo()}
        onTransform={(next) => { useEditorStore.getState().setClipBackgroundTransform(clip.id, next); }}
        onChoose={(kind) => void chooseGreenScreenBackground(kind)} onRemove={removeGreenScreenBackground}
        onClose={() => setGreenScreenOpen(false)} /> : null}

      {exitSheet && <EditorWhiteSheet title="Save your edits?" close={() => setExitSheet(false)}>
        <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => void saveDraftAndClose()}>
          <Text style={{ fontSize: 17, fontWeight: '700' }}>Save draft</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => { clearCheckpoint(); onClose(); }}>
          <Text style={{ fontSize: 17, color: EDITOR_PINK }}>Discard</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => setExitSheet(false)}>
          <Text style={{ fontSize: 17 }}>Cancel</Text>
        </Pressable>
      </EditorWhiteSheet>}

      {confirmation ? (
        <SwipeSheet styles={styles} bottomInset={storyFooterHeight} closeLabel="Keep editing" onClose={() => setConfirmation(null)}>
          <Text style={styles.sheetTitle}>Remove slide?</Text>
          <View style={styles.trimRow}>
            <ToolButton label="Remove" onPress={() => {
              const state = useEditorStore.getState();
              state.discardClip(state.clips.findIndex(({ id }) => id === confirmation.slideId));
              setSelection(null);
              setConfirmation(null);
            }} />
            <ToolButton label="Cancel" onPress={() => setConfirmation(null)} />
          </View>
        </SwipeSheet>
      ) : null}

      {/* Undo toast after an overlay is deleted. */}
      {deletedOverlay && !dragging && !overlayGesture && !textEditing && !drawing && !captionsOpen && !voiceOpen && !coverOpen ? (
        <View pointerEvents="box-none" style={styles.undoToastWrap}>
          <View style={styles.undoToast}>
            <Text style={styles.undoToastLabel}>{deletedOverlay.kind === 'text' ? 'Text deleted' : 'Sticker deleted'}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Undo delete"
              onPress={undoDeleteOverlay}
              style={styles.undoToastButton}>
              <Text style={styles.undoToastAction}>Undo</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Long-press menu: one Delete action for a text or sticker overlay. */}
      {longPressOverlay ? (
        <View pointerEvents="box-none" style={styles.overlayMenuBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close overlay menu"
            onPress={() => setLongPressOverlay(null)}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.overlayMenu}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={longPressOverlay.kind === 'text' ? 'Edit overlay' : 'Replace sticker'}
              onPress={() => {
                const target = longPressOverlay;
                setLongPressOverlay(null);
                if (target.kind === 'text') {
                  const text = texts.find((item) => item.id === target.id);
                  if (text) startTextEdit(text);
                } else {
                  // Replace opens the sticker picker; the next pick swaps the sticker in place.
                  setReplaceStickerId(target.id);
                  openPanel('stickers');
                }
              }}
              style={styles.overlayMenuButton}>
              <Ionicons name={longPressOverlay.kind === 'text' ? 'pencil-outline' : 'swap-horizontal'} size={20} color="#111111" />
              <Text style={styles.overlayMenuEdit}>{longPressOverlay.kind === 'text' ? 'Edit' : 'Replace'}</Text>
            </Pressable>
            {longPressOverlay.kind === 'sticker' ? (
              <>
                <View style={styles.overlayMenuDivider} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Set sticker duration"
                  onPress={() => {
                    const target = longPressOverlay;
                    const sticker = stickers.find((item) => item.id === target.id);
                    setLongPressOverlay(null);
                    if (sticker) {
                      seekTimeline(sticker.start);
                      setStickerDurationId(sticker.id);
                    }
                  }}
                  style={styles.overlayMenuButton}>
                  <Ionicons name="time-outline" size={20} color="#111111" />
                  <Text style={styles.overlayMenuEdit}>Duration</Text>
                </Pressable>
              </>
            ) : null}
            <View style={styles.overlayMenuDivider} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete overlay"
              onPress={() => {
                const target = longPressOverlay;
                setLongPressOverlay(null);
                if (editingTextId === target.id) setEditingTextId(null);
                deleteOverlay(target.kind, target.id);
              }}
              style={styles.overlayMenuButton}>
              <Ionicons name="trash-outline" size={20} color="#FF2D55" />
              <Text style={styles.overlayMenuDelete}>Delete</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Drag-to-delete: the Post and Next buttons hide, and only the trash circle shows. */}
      {dragging ? (
        <View pointerEvents="none" style={[styles.trashZone, { height: TRASH_ZONE_HEIGHT }]}>
          <View style={[styles.trashCircle, trashHover && styles.trashCircleActive]}>
            <Ionicons name="trash-outline" size={22.4} color={trashHover ? '#FF2D55' : SOLID_WHITE} />
          </View>
        </View>
      ) : null}
    </View>
    </View>
  );
}

/** A glass bottom sheet that closes on a tap outside it or a swipe down. */
function SwipeSheet({
  styles,
  onClose,
  bottomInset,
  closeLabel,
  inline = false,
  variant = 'default',
  topInset = 0,
  allowCanvasSwipe = false,
  children,
}: {
  styles: EditorStyles;
  onClose: () => void;
  bottomInset: number;
  closeLabel: string;
  inline?: boolean;
  variant?: 'default' | 'templates';
  topInset?: number;
  allowCanvasSwipe?: boolean;
  children: ReactNode;
}) {
  const translateY = useRef(new Animated.Value(0)).current;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        // Capture vertical drags even when they start on a horizontal scroll row, so swipe down always closes.
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_event, gesture) => {
          if (gesture.dy > 0) translateY.setValue(gesture.dy);
        },
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dy > 70) {
            translateY.setValue(0);
            onClose();
          } else {
            Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [onClose, translateY]
  );
  const templateSheet = variant === 'templates';
  const templatePan = useMemo(() => Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-12, 12])
    .runOnJS(true)
    .onUpdate(({ translationY }) => translateY.setValue(Math.max(0, translationY)))
    .onFinalize(({ translationY }, success) => {
      if (success && translationY > 70) onClose();
      else Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
    }), [onClose, translateY]);
  const sheet = (
    <Animated.View collapsable={false} style={[templateSheet ? styles.templateSheet : styles.glassSheet, { transform: [{ translateY }] }]}
      {...(templateSheet ? {} : pan.panHandlers)}>
      {!templateSheet ? <GlassBackdrop inline={inline} /> : null}
      {children}
    </Animated.View>
  );
  const content = (
      <View pointerEvents={inline ? 'box-none' : 'auto'}
        style={[inline ? styles.inlineSheet : styles.sheetScrim, { paddingBottom: bottomInset, top: topInset }]}>
        {(!inline || templateSheet) && !allowCanvasSwipe ? <Pressable
          style={styles.sheetBackdrop}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
        /> : null}
        {templateSheet ? <GestureDetector gesture={templatePan} touchAction="pan-x">{sheet}</GestureDetector> : sheet}
      </View>
  );
  return inline ? content : (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      {content}
    </Modal>
  );
}

/** The clips on the timeline as blocks sized by their length, with the playhead over them. Tapping seeks. */
function TimelineStrip({
  clips,
  speed,
  total,
  playhead,
  onSeek,
}: {
  clips: EditorClip[];
  speed: number;
  total: number;
  playhead: number;
  onSeek?: (time: number) => void;
}) {
  const colors = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [width, setWidth] = useState(1);
  const position = total > 0 ? Math.min(100, Math.max(0, (playhead / total) * 100)) : 0;
  const content = (
    <>
      {clips.map((item, index) => {
        const share = total > 0 ? (clipOutputDuration(item, speed) / total) * 100 : 0;
        return (
          <View key={`${item.id}-${index}`} pointerEvents="none" style={[styles.sheetTimelineClip, { width: `${share}%` as never }]}>
            <Text style={styles.sheetTimelineLabel} numberOfLines={1}>
              {item.freezeFrameUri ? `Freeze ${index + 1}` : item.type === 'photo' ? `Photo ${index + 1}` : `Video ${index + 1}`}
            </Text>
          </View>
        );
      })}
      <View pointerEvents="none" style={[styles.sheetTimelinePlayhead, { left: `${position}%` as never }]} />
    </>
  );
  const handleLayout = (event: { nativeEvent: { layout: { width: number } } }) => {
    setWidth(Math.max(1, event.nativeEvent.layout.width));
  };
  if (!onSeek) {
    return (
      <View style={styles.sheetTimeline} onLayout={handleLayout}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="adjustable"
      accessibilityLabel="Timeline playhead"
      onLayout={handleLayout}
      onPress={(event) => onSeek(clampNumber((event.nativeEvent.locationX / width) * total, 0, total))}
      style={styles.sheetTimeline}>
      {content}
    </Pressable>
  );
}

function GridTool({
  styles,
  label,
  icon,
  glyph,
  onPress,
  disabled,
}: {
  styles: EditorStyles;
  label: string;
  icon?: IoniconName;
  glyph?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={[styles.gridItem, disabled && styles.toolDisabled]}>
      <View style={styles.gridIconWrap}>
        {glyph ? (
          <Text style={styles.gridGlyph}>{glyph}</Text>
        ) : icon ? (
          <Ionicons name={icon} size={27} color={SOLID_WHITE} />
        ) : null}
      </View>
      <Text style={styles.gridLabel}>{label}</Text>
    </Pressable>
  );
}

function ToolButton({
  label,
  onPress,
  disabled,
  selected,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
}) {
  const colors = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.tool, selected && styles.toolSelected, disabled && styles.toolDisabled]}>
      <Text style={[styles.toolLabel, selected && styles.toolLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

type EditorStyles = ReturnType<typeof makeStyles>;

function makeStyles(colors: ThemeColors, inset: { top: number; bottom: number } = { top: 0, bottom: 0 }) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    root: { flex: 1, backgroundColor: chrome.canvas },
    textEditingClear: { backgroundColor: 'transparent' },
    message: { color: colors.text, textAlign: 'center', marginTop: 120, fontSize: 16 },
    textButton: { alignSelf: 'center', marginTop: 16, minHeight: TOUCH, justifyContent: 'center' },
    textButtonLabel: { color: colors.accent, fontSize: 16, fontWeight: '600' },
    topBar: { backgroundColor: chrome.canvas, height: 56 + inset.top, paddingTop: inset.top, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    editorError: { color: '#FF8CA4', fontSize: 14, fontWeight: '700' },
    soundActive: { color: EDITOR_PINK },
    soundRemoveButton: { height: 24, width: 37, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: '#777777', alignItems: 'center', justifyContent: 'center' },
    whiteGroup: { backgroundColor: '#F6F6F6', borderRadius: 12 },
    templateSheet: { backgroundColor: chrome.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderColor: chrome.hairline,
      borderTopLeftRadius: 24, borderTopRightRadius: 24, flexShrink: 1, paddingTop: 7, paddingBottom: 13, gap: 4, overflow: 'hidden' },
    // Top music pill: dark rounded pill, note + white bold name + divider + X, all centred on one line.
    soundPillWrap: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', marginHorizontal: 10 },
    soundPill: { maxWidth: '100%', height: TOUCH, borderRadius: 24, backgroundColor: chrome.control, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
    soundPillMain: { flexDirection: 'row', alignItems: 'center', height: TOUCH, flexShrink: 1, minWidth: 0 },
    soundPillNote: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
    soundPillTitle: { color: chrome.text, fontFamily: fonts2026.sansSemiBold, fontSize: 15, fontWeight: '600', lineHeight: 20, paddingRight: 10, flexShrink: 1, minWidth: 0, includeFontPadding: false },
    soundPillDivider: { width: StyleSheet.hairlineWidth, height: 20, backgroundColor: 'rgba(255,255,255,0.28)', alignSelf: 'center' },
    soundPillRemove: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
    soundButton: { maxWidth: '70%', minHeight: 42, borderRadius: 24, backgroundColor: '#202020', flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
    soundMuteButton: { width: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
    soundNameButton: { paddingHorizontal: 12, minHeight: 42, flexShrink: 1, justifyContent: 'center' },
    soundLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },

    // Solid white drawing sheet with black readable labels; no transparent bar over the video.
    drawBar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 16 + inset.bottom, gap: 10, backgroundColor: SOLID_WHITE },
    drawBarFlow: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 16 + inset.bottom, gap: 10, backgroundColor: SOLID_WHITE },
    // Solid stage and framed video: the chosen size crops the video, never stretches it.
    magicPlay: { position: 'absolute', bottom: 8, left: 8, width: 44, height: 44, borderRadius: 22, backgroundColor: GLASS_CONTROL, alignItems: 'center', justifyContent: 'center' },
    webVideoFill: { width: '100%', height: '100%' },
    videoStage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000' },
    videoFrame: {
      overflow: 'hidden',
      backgroundColor: '#000000',
      ...(Platform.OS === 'web' ? ({ touchAction: 'none' } as unknown as { touchAction: string }) : {}),
    },
    // Solid bottom dock for active tools and status messages.
    photoStage: { flex: 1, alignItems: 'center', justifyContent: 'center', width: '100%', backgroundColor: SOLID_BLACK },
    mediaStatus: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', zIndex: 2, gap: 10 },
    mediaStatusText: { color: SOLID_WHITE, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 24 },
    photoPage: { alignItems: 'center', justifyContent: 'center' },
    carouselDots: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
    carouselDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.55)' },
    carouselDotActive: { backgroundColor: colors.accent },
    // Web: stop the browser's own pinch zoom so the two-finger gesture only resizes the photo.
    photoFrame: {
      overflow: 'hidden',
      backgroundColor: SOLID_BLACK,
      ...(Platform.OS === 'web' ? ({ touchAction: 'none' } as unknown as { touchAction: string }) : {}),
    },
    // The keyboard already covers the bottom safe area, so the lifted panel needs no extra inset.
    ratioRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    ratioChip: { minHeight: 36, minWidth: TOUCH, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
    ratioChipSelected: { backgroundColor: colors.accent },
    ratioChipLabel: { color: colors.text, fontSize: 13, fontWeight: '700' },
    ratioChipLabelSelected: { color: colors.onAccent },
    swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'center' },
    swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)' },
    swatchSelected: { borderWidth: 3, borderColor: chrome.accentCyan },
    stickerSheetPosition: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, elevation: 60 },
    tiktokFilterPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 8, backgroundColor: chrome.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden', zIndex: 50, elevation: 50 },
    tiktokFilterHeader: { height: 44, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 10 },
    tiktokFilterHeaderIcon: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
    tiktokFilterClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: chrome.panelRaised, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
    tiktokFilterTabScroll: { flex: 1, height: 44 },
    tiktokFilterRowScroll: { flexGrow: 0 },
    tiktokFilterDividerLine: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.14)' },
    filterRtl: { transform: [{ scaleX: -1 }] },
    tiktokFilterTabs: { direction: 'ltr', height: 44, alignItems: 'center', gap: 18, paddingHorizontal: 4 },
    filterTabAnchor: { position: 'absolute', left: 0, top: 0, width: 1, height: 1 },
    tiktokFilterTab: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
    tiktokFilterTabText: { color: 'rgba(255,255,255,0.55)', fontSize: 15, fontWeight: '500' },
    tiktokFilterTabTextActive: { color: '#FFFFFF', fontWeight: '600' },
    tiktokFilterUnderline: { position: 'absolute', left: 0, bottom: 5, height: 2, borderRadius: 1, backgroundColor: '#FFFFFF' },
    tiktokFilterRow: { direction: 'ltr', alignItems: 'flex-start', gap: 6, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 4 },
    tiktokFilterCell: { width: 62, alignItems: 'center', gap: 4 },
    tiktokFilterThumbWrap: { width: '100%', alignItems: 'center', justifyContent: 'center' },
    tiktokFilterSelectedGlyph: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    tiktokFilterName: { maxWidth: '100%', color: 'rgba(255,255,255,0.65)', fontSize: 11, textAlign: 'center' },
    tiktokFilterNameSelected: { color: '#FFFFFF', fontWeight: '600' },
    tiktokFilterSlider: { paddingHorizontal: 6, paddingTop: 4 },
    fisheyeThumb: { position: 'absolute', left: 0, top: 0, width: 64, height: 64 },
    filterThumb: { width: TOUCH * 1.5, height: TOUCH * 1.5, borderRadius: TOUCH * 0.75, overflow: 'hidden', backgroundColor: chrome.control, borderWidth: 3, borderColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    filterThumbSelected: { borderColor: '#428BFF', borderWidth: 4, transform: [{ scale: 1.06 }] },
    filterName: { ...GLASS_LABEL, ...GLASS_LABEL, fontSize: 13 },
    // Transparent layout wrapper only. Elevation stays on the bottom sheet so a
    // full-screen elevated view can never cover the picture or video surface.
    musicScrim: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 60 },
    musicSheet: { backgroundColor: chrome.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8, overflow: 'hidden' },
    volumeSheet: { backgroundColor: chrome.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: inset.bottom, overflow: 'hidden' },
    musicHandleArea: { height: 20, alignItems: 'center', justifyContent: 'center' },
    musicHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: chrome.panelHandle },
    musicHeaderRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 8 },
    musicTabsScroll: { flex: 1 },
    musicTabRow: { paddingHorizontal: 4, alignItems: 'center', gap: 20 },
    musicTab: { minHeight: TOUCH, paddingHorizontal: 2, justifyContent: 'center', alignItems: 'center' },
    musicTabLabel: { color: chrome.panelMuted, fontSize: 16, fontFamily: fonts2026.sansMedium, fontWeight: 'normal' },
    musicTabLabelActive: { color: chrome.text, fontFamily: fonts2026.sansSemiBold },
    musicTabUnderline: { position: 'absolute', bottom: 3, height: 2, width: '100%', borderRadius: 1, backgroundColor: chrome.text },
    musicSearchButton: { width: 44, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
    musicCloseButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: chrome.panelRaised, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
    musicSearchRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 16, paddingTop: 10 },
    musicSearchCancel: { minHeight: TOUCH, justifyContent: 'center', marginLeft: 12 },
    musicSearchBar: { backgroundColor: chrome.panelRaised, flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, paddingHorizontal: 12, minHeight: 44, borderRadius: 12 },
    musicSearchInput: { flex: 1, minHeight: 44, fontSize: 15, color: chrome.text, fontFamily: fonts2026.sansMedium, fontWeight: 'normal' },
    musicLoader: { marginTop: 24 },
    musicList: { flex: 1 },
    musicEmpty: { color: chrome.panelMuted, fontSize: 14, textAlign: 'center', padding: 24, fontFamily: fonts2026.sansMedium, fontWeight: 'normal' },
    musicRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6, minHeight: 64, borderBottomWidth: 0, backgroundColor: chrome.panel },
    musicRowChosen: { backgroundColor: chrome.panelRaised },
    musicArtworkButton: { width: 48, height: 48, borderRadius: 8, overflow: 'hidden' },
    musicArtwork: { width: 48, height: 48, borderRadius: 8, backgroundColor: chrome.panelRaised, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    musicArtworkFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.panelRaised },
    musicArtworkPlaying: { borderWidth: 2, borderColor: chrome.text },
    musicInfo: { flex: 1, minHeight: TOUCH, justifyContent: 'center', gap: 2 },
    musicTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    musicTitle: { color: chrome.text, flexShrink: 1, fontSize: 16, fontFamily: fonts2026.sansMedium, fontWeight: 'normal' },
    musicTitleActive: { color: chrome.text, fontFamily: fonts2026.sansSemiBold },
    musicMeta: { color: chrome.panelMuted, fontSize: 12, fontFamily: fonts2026.sansMedium, fontWeight: 'normal', fontVariant: ['tabular-nums'] },
    musicSaveButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
    musicFooter: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: chrome.hairline, backgroundColor: chrome.panel },
    musicFooterButton: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 4 },
    musicFooterLabel: { color: chrome.text, fontSize: 13, fontFamily: fonts2026.sansSemiBold, fontWeight: 'normal' },
    volumeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 16, height: 48 },
    volumeDone: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'flex-end', justifyContent: 'center' },
    volumeDoneLabel: { color: chrome.text, fontSize: 16, fontFamily: fonts2026.sansBold, fontWeight: 'normal' },
    volumePage: { paddingHorizontal: 16, paddingTop: 8, gap: 22 },
    volumeRow: { gap: 10 },
    fadeOptionsRow: { flexDirection: 'row', gap: 8 },
    fadeOption: { flex: 1, minHeight: TOUCH, borderRadius: radius.pill, borderWidth: 1, borderColor: chrome.hairline, backgroundColor: chrome.panelRaised, alignItems: 'center', justifyContent: 'center' },
    fadeOptionSelected: { backgroundColor: colors.danger, borderColor: colors.danger },
    fadeOptionLabel: { color: chrome.text, fontSize: 13, fontWeight: '700' },
    fadeOptionLabelSelected: { color: chrome.text },
    volumeLabelLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    volumeLabel: { color: chrome.text, fontSize: 16, fontFamily: fonts2026.sansSemiBold, fontWeight: 'normal' },
    trimTitle: { color: chrome.text, fontSize: 16, fontFamily: fonts2026.sansBold, fontWeight: '700' },
    trimHint: { color: chrome.panelMuted, fontSize: 13, fontFamily: fonts2026.sansMedium, textAlign: 'center' },
    trimProgressTrack: { height: 8, borderRadius: 4, backgroundColor: chrome.panelRaised, overflow: 'hidden', position: 'relative' },
    trimProgressWindow: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.danger, borderRadius: 4 },
    trimReadout: { color: chrome.text, fontSize: 13, fontFamily: fonts2026.sansSemiBold, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
    checkMark: { color: colors.text, fontSize: 16, fontFamily: fonts2026.sansBold, fontWeight: '700' },
    volumeZero: { color: chrome.panelMuted },
    soundList: { flexShrink: 1 },
    soundListContent: { gap: 8 },
    soundRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, borderRadius: radius.md },
    soundText: { flex: 1, gap: 2 },
    soundSelected: { gap: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    voiceCenter: { alignItems: 'center', gap: 12 },
    voiceTimer: { color: SOLID_WHITE, fontSize: 28, fontWeight: '700' },
    voiceProgressTrack: { width: '80%', height: 6, borderRadius: 3, backgroundColor: chrome.surfaceRaised, overflow: 'hidden' },
    voiceProgressFill: { height: '100%', backgroundColor: chrome.primary },
    recordButton: { width: TOUCH * 1.5, height: TOUCH * 1.5, borderRadius: TOUCH * 0.75, backgroundColor: chrome.primary, alignItems: 'center', justifyContent: 'center' },
    recordButtonActive: { borderWidth: 4, borderColor: SOLID_WHITE },
    recordLabel: { color: colors.text, fontSize: 24 },
    captionEditor: { gap: 12, paddingBottom: 24 },
    captionSheetHost: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 40 },
    // Dark timeline used inside the white tool sheets, so clips and the playhead stay readable.
    sheetTimeline: { height: 64, flexDirection: 'row', borderRadius: 10, overflow: 'hidden', backgroundColor: '#111111', borderWidth: 1, borderColor: '#333333' },
    sheetTimelineClip: { height: '100%', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6, borderRightWidth: 2, borderRightColor: '#111111', backgroundColor: '#333333' },
    sheetTimelineLabel: { color: SOLID_WHITE, fontSize: 11, fontWeight: '600' },
    sheetTimelinePlayhead: { position: 'absolute', top: 0, bottom: 0, width: 3, backgroundColor: SOLID_WHITE },
    keepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
    checkBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    checkBoxOn: { backgroundColor: chrome.primary, borderColor: chrome.primary },
    coverPreview: { alignSelf: 'center', borderRadius: radius.md, overflow: 'hidden' },
    coverEditor: { ...StyleSheet.absoluteFillObject, zIndex: 30, elevation: 30, backgroundColor: chrome.canvas },
    coverEditorHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 6, minHeight: 54 },
    coverHeaderButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    coverEditorTitle: { flex: 1, textAlign: 'center', color: SOLID_WHITE, fontSize: 17, fontWeight: '800' },
    coverEditorContent: { paddingHorizontal: 16 },
    coverStage: { alignItems: 'center', gap: 10, paddingTop: 6, paddingBottom: 14 },
    coverCropFrame: { borderRadius: 6, overflow: 'hidden', backgroundColor: chrome.input },
    coverCropTag: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 25, paddingHorizontal: 9, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.56)' },
    coverCropTagLabel: { color: SOLID_WHITE, fontSize: 10.5, fontWeight: '700' },
    coverCorner: { position: 'absolute', width: 26, height: 26, borderColor: SOLID_WHITE },
    coverCornerTL: { left: 0, top: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: 6 },
    coverCornerTR: { right: 0, top: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: 6 },
    coverCornerBL: { left: 0, bottom: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: 6 },
    coverCornerBR: { right: 0, bottom: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: 6 },
    coverCropTick: { position: 'absolute', left: '50%', marginLeft: -11, width: 22, height: 4, borderRadius: 2, backgroundColor: SOLID_WHITE },
    coverCropTickTop: { top: 0 },
    coverCropTickBottom: { bottom: 0 },
    coverCropTickV: { position: 'absolute', top: '50%', marginTop: -11, width: 4, height: 22, borderRadius: 2, backgroundColor: SOLID_WHITE },
    coverCropTickLeft: { left: 0 },
    coverCropTickRight: { right: 0 },
    coverEmptyPreview: { borderRadius: 6, backgroundColor: chrome.input, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
    coverEmptyText: { color: chrome.subtle, fontSize: 13, textAlign: 'center' },
    coverStageHint: { minHeight: 28, paddingHorizontal: 13, borderRadius: 14, backgroundColor: chrome.control, flexDirection: 'row', alignItems: 'center', gap: 6 },
    coverStageHintText: { color: chrome.muted, fontSize: 12 },
    coverSheet: { backgroundColor: chrome.dock, borderRadius: 24, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, gap: 12 },
    coverSheetHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: chrome.handle, alignSelf: 'center' },
    coverSheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
    coverSheetTitle: { color: SOLID_WHITE, fontSize: 16, fontWeight: '700' },
    coverSheetActions: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
    coverTextAction: { minHeight: 36, justifyContent: 'center' },
    coverTextActionLabel: { color: EDITOR_PINK, fontSize: 13, fontWeight: '700' },
    coverResetActionLabel: { color: chrome.subtle, fontSize: 13, fontWeight: '700' },
    coverThumbs: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 1 },
    coverThumb: { width: 72, height: 72, borderRadius: 9, overflow: 'hidden', backgroundColor: chrome.input, borderWidth: 2, borderColor: 'transparent' },
    coverThumbSelected: { borderColor: SOLID_WHITE },
    coverUploadThumb: { width: 72, height: 72, borderRadius: 9, borderWidth: 1, borderStyle: 'dashed', borderColor: chrome.subtle, backgroundColor: chrome.input, alignItems: 'center', justifyContent: 'center', gap: 4 },
    coverUploadLabel: { color: SOLID_WHITE, fontSize: 10, fontWeight: '700' },
    coverInputRow: { minHeight: 48, borderRadius: 12, backgroundColor: chrome.surfaceRaised, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
    coverInput: { flex: 1, color: SOLID_WHITE, fontSize: 15, paddingVertical: 0, minHeight: 46 },
    coverCount: { color: chrome.subtle, fontSize: 11, fontVariant: ['tabular-nums'] },
    coverSwatches: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 2 },
    coverSwatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: 'transparent' },
    coverSwatchLight: { borderColor: chrome.subtle },
    coverSwatchSelected: { borderColor: SOLID_WHITE, borderWidth: 3 },
    coverDock: { flexDirection: 'row', gap: 10, marginTop: 2 },
    coverDockButton: { flex: 1, minHeight: 50, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
    coverCancel: { backgroundColor: chrome.surfaceRaised },
    coverSave: { backgroundColor: EDITOR_PINK },
    coverDockDisabled: { opacity: 0.5 },
    coverDockLabel: { color: SOLID_WHITE, fontSize: 16, fontWeight: '800' },
    // Shared glass bottom sheets for More, Video Size and timeline tools.
    sheetScrim: { flex: 1, justifyContent: 'flex-end' },
    inlineSheet: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end' },
    sheetBackdrop: { flex: 1 },
    glassSheet: { maxHeight: '82%', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 16 + inset.bottom, gap: 12, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    sheetTitle: { ...GLASS_LABEL, fontSize: 18, },
    sheetHint: { ...GLASS_LABEL, fontSize: 12, lineHeight: 17 },
    sheetError: { color: '#FF6B81', fontSize: 13, fontWeight: '600' },
    sheetDone: { backgroundColor: chrome.surfaceRaised, minHeight: 40, paddingHorizontal: 16, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    sheetDoneLabel: { ...GLASS_LABEL, fontSize: 14, },
    sheetLabel: { ...GLASS_LABEL, fontSize: 13, },
    sheetOption: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: chrome.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
    sheetOptionSelected: { backgroundColor: chrome.primary },
    sheetOptionLabel: { color: SOLID_WHITE, fontSize: 13, fontWeight: '600' },
    sheetOptionLabelSelected: { color: SOLID_WHITE },
    sheetStrip: { gap: 8, alignItems: 'center', paddingVertical: 2 },
    sheetReadoutRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
    sheetReadout: { ...GLASS_LABEL, fontSize: 14, },
    sheetButtonRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    cropOptions: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 12, paddingBottom: 8, backgroundColor: 'transparent' },
    sizeRow: { flexDirection: 'row', gap: 6, justifyContent: 'space-between' },
    sizeOption: { flex: 1, minHeight: TOUCH, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', gap: 6 },
    sizeOptionSelected: { transform: [{ scale: 1.04 }] },
    sizeOutline: { borderWidth: 2, borderColor: SOLID_WHITE, borderRadius: 4, shadowColor: SOLID_BLACK, shadowOpacity: 0.8, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
    sizeOutlineSelected: { borderColor: colors.accent, borderWidth: 3 },
    sizeOptionLabel: { ...GLASS_LABEL, fontSize: 13 },
    sizeOptionLabelSelected: { textDecorationLine: 'underline' },
    trimTrackWrap: { paddingHorizontal: 18, paddingVertical: 4 },
    trimTrack: { height: 44, borderRadius: 10, backgroundColor: CHIP_GREY, justifyContent: 'center', position: 'relative' },
    trimRange: { position: 'absolute', top: 0, bottom: 0, borderRadius: 8, backgroundColor: SOLID_BLACK },
    trimHandle: { position: 'absolute', top: -4, width: 28, height: 52, marginLeft: -14, borderRadius: 10, borderWidth: 2, borderColor: SOLID_BLACK, backgroundColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    trimHandleGrip: { width: 4, height: 22, borderRadius: 2, backgroundColor: SOLID_BLACK },
    iconButton: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    iconLabel: { color: SOLID_BLACK, fontSize: 20 },
    duration: {
      color: SOLID_BLACK,
      fontSize: 14,
      fontWeight: '700',
      backgroundColor: SOLID_WHITE,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    postButton: { minHeight: TOUCH, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    postLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
    postBusy: { minHeight: TOUCH, minWidth: TOUCH, alignItems: 'center', justifyContent: 'center' },
    rightTools: { position: 'absolute', right: 12, width: TOUCH, alignItems: 'flex-end' },
    rightToolsScroll: { width: TOUCH, flexGrow: 0, flexShrink: 1 },
    videoRightTools: { width: TOUCH + 18 },
    photoRightTools: { width: 64, right: 6 },
    photoRightToolsScroll: { width: 64 },
    rightToolsContent: { gap: 6 },
    rightToolsContentCompact: { gap: 2 },
    railToggle: { width: TOUCH, height: 32, marginTop: 6, alignItems: 'center', justifyContent: 'center' },
    addYoursGlyph: { width: 24, height: 24, borderRadius: 5, borderWidth: 1.8, borderColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center', shadowColor: SOLID_BLACK, shadowOpacity: 0.55, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
    topBarSpacer: { width: 46, height: 46 },
    autoCutPill: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: GLASS_CONTROL, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
    autoCutPillActive: { backgroundColor: EDITOR_PINK, borderColor: EDITOR_PINK },
    autoCutPillLabel: { color: SOLID_WHITE, fontSize: 14, fontWeight: '700' },
    captionProgressPill: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 36, borderRadius: radius.pill, backgroundColor: GLASS_CONTROL, zIndex: 70, elevation: 70 },
    captionProgressText: { color: SOLID_WHITE, fontSize: 13, fontWeight: '600' },
    attachSheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: chrome.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 18, gap: 10, zIndex: 72, elevation: 72, overflow: 'hidden' },
    attachSheetBody: { flexGrow: 0, flexShrink: 1 },
    attachSheetBodyContent: { gap: 10, paddingBottom: 2 },
    attachTabs: { position: 'absolute', left: 0, right: 0, zIndex: 95, elevation: 95 },
    attachTabsContent: { flexGrow: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
    attachTab: { minHeight: 34, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
    attachTabActive: { backgroundColor: chrome.primary },
    attachTabLabel: { color: SOLID_WHITE, fontSize: 13, fontWeight: '600' },
    attachTabLabelActive: { color: SOLID_WHITE },
    attachTitle: { color: SOLID_WHITE, fontSize: 17, fontWeight: '700' },
    attachDone: { minWidth: TOUCH, minHeight: 40, alignItems: 'flex-end', justifyContent: 'center' },
    attachDoneLabel: { color: SOLID_WHITE, fontSize: 15, fontWeight: '700' },
    attachInput: { minHeight: 48, borderRadius: 12, backgroundColor: chrome.input, color: SOLID_WHITE, paddingHorizontal: 12, fontSize: 15 },
    attachRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: chrome.hairline },
    attachRowLabel: { color: SOLID_WHITE, fontSize: 15, fontWeight: '600' },
    attachRowSub: { color: chrome.subtle, fontSize: 12, marginTop: 2 },
    attachHint: { color: chrome.subtle, fontSize: 13, paddingVertical: 12 },
    waveformRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44, paddingHorizontal: 4 },
    waveformBar: { flex: 1, marginHorizontal: 0.5, borderRadius: 2, backgroundColor: colors.danger },
    duckingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: TOUCH, paddingHorizontal: 4 },
    hiddenChrome: { display: 'none' },
    // Solid black rail pills and white glyphs stay readable over any video.
    sliderRow: { gap: 6 },
    textScreen: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', backgroundColor: chrome.surface, paddingTop: inset.top + 8, paddingHorizontal: 16, paddingBottom: inset.bottom + 16, justifyContent: 'space-between' },
    textScreenTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    textDone: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: GLASS_CONTROL },
    textOptionScroll: { flexGrow: 0 },
    textEditorInput: { alignSelf: 'stretch', marginHorizontal: 10, fontSize: 28 },
    fontSelected: { borderWidth: 2, borderColor: '#FFFFFF' },
    colorDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' },
    glassColorDot: { borderColor: SOLID_WHITE },
    glassColorDotSelected: { borderColor: '#428BFF', borderWidth: 3, transform: [{ scale: 1.08 }] },
    colorDotSelected: { borderColor: colors.text },
    sectionLabel: { color: chrome.subtle, fontSize: 12, fontWeight: '600' },
    // TikTok-style tool pills: dark chips with white text; the selected pill turns pink.
    tool: { minWidth: TOUCH, minHeight: TOUCH, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: chrome.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
    toolDisabled: { opacity: 0.4 },
    toolSelected: { backgroundColor: chrome.primary },
    toolLabel: { color: SOLID_WHITE, fontSize: 14, fontWeight: '700' },
    toolLabelSelected: { color: SOLID_WHITE },
    // More sheet grid: opaque icons over glass.
    gridRow: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: 4 },
    gridItem: { width: '25%', alignItems: 'center', paddingVertical: 12 },
    gridIconWrap: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#263247', borderWidth: 2, borderColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    gridGlyph: { ...GLASS_LABEL, fontSize: 25, },
    gridLabel: { ...GLASS_LABEL, fontSize: 13, marginTop: 6, textAlign: 'center' },
    // Solid post panel, used on the post step only.
    strip: { gap: 8, alignItems: 'center' },
    filterPanel: { gap: 8 },
    trimRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    hint: { color: chrome.subtle, fontSize: 12 },
    textEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    textField: { flex: 1, color: SOLID_WHITE, minHeight: TOUCH, fontSize: 15, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: chrome.input },
    caption: { color: SOLID_WHITE, minHeight: 56, maxHeight: 120, fontSize: 15, padding: 12, borderRadius: radius.md, backgroundColor: chrome.input },
    audienceRow: { flexDirection: 'row', gap: 8 },
    glassChip: { backgroundColor: GLASS_CONTROL, borderWidth: 1, borderColor: SOLID_WHITE },
    glassChipSelected: { backgroundColor: '#1D5DBF', borderWidth: 2 },
    chip: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: chrome.surfaceRaised },
    chipSelected: { backgroundColor: chrome.primary },
    chipLabel: { color: '#E5E7EB', fontSize: 13, fontWeight: '600' },
    chipLabelSelected: { color: SOLID_WHITE },
    error: { color: '#FF6B81', fontSize: 13 },
    progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
    captureLayer: { position: 'absolute', left: 0, top: 0, width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT, backgroundColor: 'transparent' },
    photoCaptureLayer: { position: 'absolute', left: 0, top: 0 },
    overlayMenuBackdrop: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: inset.bottom + 150, zIndex: 80, elevation: 80 },
    overlayMenu: { minWidth: 190, borderRadius: 16, backgroundColor: '#FFFFFF', paddingVertical: 4, elevation: 16, shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
    overlayMenuButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 12, paddingHorizontal: 24 },
    overlayMenuEdit: { color: '#111111', fontSize: 17, fontWeight: '600' },
    overlayMenuDelete: { color: '#FF2D55', fontSize: 17, fontWeight: '800' },
    overlayMenuDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E5E5E5', marginHorizontal: 16 },
    trashZone: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: inset.bottom + 24, zIndex: 101, elevation: 101 },
    trashCircle: { width: 51.2, height: 51.2, borderRadius: 25.6, backgroundColor: '#3A3A3C', alignItems: 'center', justifyContent: 'center' },
    trashCircleActive: { backgroundColor: '#FFFFFF', transform: [{ scale: 1.18 }] },
    undoToastWrap: { position: 'absolute', left: 16, right: 16, bottom: inset.bottom + 132, alignItems: 'center', zIndex: 40, elevation: 40 },
    undoToast: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 16, paddingRight: 6, borderRadius: radius.pill, backgroundColor: colors.text, elevation: 12, shadowColor: '#000000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
    undoToastLabel: { color: colors.background, fontSize: 14, fontWeight: '600' },
    undoToastButton: { minHeight: 36, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
    undoToastAction: { color: colors.accent, fontSize: 14, fontWeight: '800' },
  });
}
