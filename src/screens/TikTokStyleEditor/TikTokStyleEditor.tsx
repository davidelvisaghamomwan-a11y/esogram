/**
 * TikTok-style media editor. Opened from the Create flow for videos, one photo,
 * or several photos (a carousel). Keeps its timeline in useEditorStore.
 *
 * Edit step: a top bar (close, Add sound), a vertical tool rail on the right
 * (Text, Sticker, Filter, Speed, Split, Delete), a bottom panel (text and sticker
 * editing, the filter and sticker pickers, the clip strip, trim), a bottom bar
 * (Save, Next) and a trash zone at the bottom centre while an overlay is being
 * dragged. Post step (Next): caption, audience and Post to feed. Story mode
 * shows Your Story and Close Friends instead of feed posting.
 *
 * Videos post through publishVideoReel; a timeline with edits is rendered first.
 * Photos and carousels post through publishSinglePhotoPost: each slide is drawn
 * with its filter, text and stickers and captured as one image.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio, ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { captureRef } from 'react-native-view-shot';
import * as ImagePicker from 'expo-image-picker';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { publishSinglePhotoPost } from '@/lib/media/publishPost';
import { buildEditorData, type CaptionItem, type DrawStroke, type MusicChoice } from './editorData';
import { fetchGlobalTracks, formatTrackTime, MUSIC_UNAVAILABLE, type AudioTrack } from '@/lib/globalMusic';
import { getAudiusStreamUrl } from '@/lib/audius';
import { useMusicStore } from '@/store/musicStore';
import { publishVideoReel } from '@/lib/media/publishReel';
import { preparePostMedia } from '@/lib/media/postPhoto';
import { mixVideoAudio } from '@/lib/media/mixVideoAudio';
import { photoMusicMaxStart, photoMusicSelection, photoMusicStorySeconds, PHOTO_MUSIC_MAX_SECONDS } from '@/lib/media/photoMusic';
import { DEFAULT_QUALITY, optimizeMedia } from '@/lib/media';
import { uploadMedia, validateMedia } from '@/lib/uploads';
import { createStory } from '@/lib/storyApi';
import { makeTimelineExportPlan, renderEditorTimeline, type TimelineOverlay } from '@/lib/media/editorTimeline';
import type { PostAudience } from '@/lib/api';
import type { CreateAudience, CreateMedia, CreateSettings } from '@/store/createStore';
import {
  useEditorStore,
  MIN_CLIP_SECONDS,
  clipOutputDuration,
  photoSlideSpan,
  timelineDuration,
  timelineStartOf,
} from '@/src/store/editorStore';
import type { EditorClip, FilterName, MediaAsset, StickerOverlay, TextFont, TextOverlay } from '@/src/types/create';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { FILTER_PRESETS, FILTER_TABS, type FilterTab } from '@/src/data/editorPresets';
import EffectOverlay from '@/src/components/reel/EffectOverlay';
import { REEL_EFFECTS, findReelEffect } from '@/lib/reelEffects';
import { useTheme, type ThemeColors } from '@/lib/theme';
import { TOUCH_TARGET as TOUCH } from '@/lib/layout';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { DraggableOverlay, OverlayPlacement, StickerOverlayNode, TextOverlayNode, TRASH_ZONE_HEIGHT } from './overlays';

// Corner radii; sizes and colours come from lib/layout.ts and lib/theme.tsx.
const radius = { md: 16, pill: 999 } as const;

const AUDIENCES: { value: PostAudience; label: string }[] = [
  { value: 'EVERYONE', label: 'Everyone' },
  { value: 'FOLLOWERS_ONLY', label: 'Followers' },
  { value: 'CLOSE_FRIENDS', label: 'Close friends' },
];

// The photo post flow names its audiences differently from the reel API.
const PHOTO_AUDIENCE: Record<PostAudience, CreateAudience> = {
  EVERYONE: 'Everyone',
  FOLLOWERS_ONLY: 'Followers only',
  CLOSE_FRIENDS: 'Close friends',
};

const PHOTO_SETTINGS: CreateSettings = { hideLikes: false, disableComments: false, hideFromFeed: false, allowRemix: false };

const SPEEDS = [0.5, 1, 2];
const TRIM_STEP_SECONDS = 0.5;
const STICKER_EMOJI = ['😀', '🔥', '❤️', '⭐', '🎉', '✨', '💯', '🙌', '😂', '🌟'];
const TEXT_FONTS: TextFont[] = ['Classic', 'Modern', 'Bold', 'Typewriter'];
// Editor controls over media: solid white buttons, black ink, light grey chips.
const SOLID_WHITE = '#FFFFFF';
const SOLID_BLACK = '#000000';
const CHIP_GREY = '#EFEFEF';
const SHEET_MUTED = '#6B6B6B';
/** How long a photo with music becomes when it is downloaded as a video. */
const PHOTO_MUSIC_EXPORT_MS = 15000;

/** Photo post shapes: the whole photo by default, or square, portrait feed or tall story. */
type PhotoRatio = '1:1' | '4:5' | '9:16';
type PhotoSize = PhotoRatio | 'original';
const PHOTO_RATIOS: { id: PhotoRatio; value: number }[] = [
  { id: '1:1', value: 1 },
  { id: '4:5', value: 4 / 5 },
  { id: '9:16', value: 9 / 16 },
];
const PHOTO_SIZE_OPTIONS: { id: PhotoSize; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
];
/** Photo zoom and position inside its frame. x and y are shares of the frame size. */
type PhotoTransform = { scale: number; x: number; y: number };
const DEFAULT_PHOTO_TRANSFORM: PhotoTransform = { scale: 1, x: 0, y: 0 };

const TEXT_COLORS = ['#FFFFFF', '#000000', '#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#5AC8FA', '#007AFF', '#5856D6', '#FF2D55'];
/** A press at least this long is a hold: releasing it stops the recording. */
const VOICE_HOLD_MS = 350;
const CAPTION_BACKGROUNDS =['transparent', 'rgba(0,0,0,0.55)', 'rgba(255,255,255,0.85)', '#FF3B30', '#007AFF'];
const CAPTURE_WIDTH = 360;
const CAPTURE_HEIGHT = 640;
/** Photos are posted at this width; the height follows the screen's shape. */
const PHOTO_EXPORT_WIDTH = 1080;
/** A voiceover is at most a minute, and never longer than the video. */
const VOICE_MAX_SECONDS = 60;
type SoundTab = 'hot' | 'forYou' | 'favorites' | 'recent';
const SOUND_TABS: { id: SoundTab; label: string }[] = [
  { id: 'hot', label: 'Hot' },
  { id: 'forYou', label: 'For You' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'recent', label: 'Recent' },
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

/** Song title and artist line: both pulse red while the song plays and stay black when stopped. */
function TrackTexts({
  playing,
  color,
  title,
  meta,
  styles,
}: {
  playing: boolean;
  color: string;
  title: string;
  meta: string;
  styles: EditorStyles;
}) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!playing) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 550, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 550, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [playing, pulse]);
  const playingStyle = playing ? { color, opacity: pulse } : null;
  return (
    <>
      <View style={styles.musicTitleRow}>
        {playing ? <PlayingBars color={color} /> : null}
        <Animated.Text style={[styles.musicTitle, playingStyle]} numberOfLines={1}>
          {title}
        </Animated.Text>
      </View>
      <Animated.Text style={[styles.musicMeta, playingStyle]} numberOfLines={1}>
        {meta}
      </Animated.Text>
    </>
  );
}

export type TikTokStyleEditorProps = {
  assets: MediaAsset[];
  /** Speed chosen on the camera (0.5, 1 or 2). Used only when the timeline starts. */
  initialSpeed?: number;
  /** Story mode: shows Your Story and Close Friends instead of feed posting. */
  storyMode?: boolean;
  initialAudience?: PostAudience;
  onClose: () => void;
  onPosted: () => void;
};

type Progress = { value: number; label: string };
type Selection = { kind: 'text' | 'sticker'; id: string } | null;
type Panel = 'stickers' | 'filters' | 'effects' | null;

/** Playback speeds offered in the Time tab. The store keeps one speed for the whole timeline. */
const TIME_SPEEDS = [0.3, 0.5, 1, 2, 3];

/** Transitions that really change the preview and the export. Only None exists so far. */
const TRANSITIONS: { id: string; label: string }[] = [{ id: 'none', label: 'None' }];

/** The edit tabs under the timeline, in TikTok's order. Only Visual has tools so far. */
type EditTab = 'trim' | 'split' | 'trans' | 'time';
const EDIT_TABS: { id: EditTab; label: string }[] = [
  { id: 'trim', label: 'Trim' },
  { id: 'split', label: 'Split' },
  { id: 'trans', label: 'Trans' },
  { id: 'time', label: 'Time' },
];
type Layer = { color: string; opacity: number } | null;
/** The cover: a frame of the video, or a picture from the gallery. */
type CoverChoice = { kind: 'frame' | 'picture'; uri: string } | null;

/** The colour laid over a picture or video for the chosen filter, or null for Normal. */
function filterLayer(name: FilterName, intensity: number): Layer {
  const preset = FILTER_PRESETS.find((item) => item.name === name);
  if (!preset || preset.tint === 'transparent') return null;
  return { color: preset.tint, opacity: preset.opacity * (intensity / 100) };
}

/** #RRGGBB with an alpha, as an rgba() string that the capture keeps. */
function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Overlays that are on screen during a time range (a photo slide or the whole timeline). */
function overlaysIn<T extends { start: number; end: number }>(items: T[], span: { start: number; end: number }): T[] {
  return items.filter((item) => item.end > span.start && item.start < span.end);
}

/** A cover image with optional text in the middle. Used for the preview and for capture. */
function CoverArt({ uri, text, color, width, height }: { uri: string; text: string; color: string; width: number; height: number }) {
  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
      {text.trim() ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: width * 0.06 }]}>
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

/** Caption sizes are a share of the frame's width, so they scale with the preview and the export. */
function captionFontSize(size: CaptionItem['size'], width: number) {
  return width * (size === 'S' ? 0.04 : size === 'L' ? 0.075 : 0.055);
}

/** One caption, placed at its position. Not interactive. */
function CaptionNode({ caption, width }: { caption: CaptionItem; width: number }) {
  const justify = caption.position === 'top' ? 'flex-start' : caption.position === 'middle' ? 'center' : 'flex-end';
  return (
    <View
      pointerEvents="none"
      style={{
        ...StyleSheet.absoluteFillObject,
        justifyContent: justify,
        alignItems: 'center',
        paddingTop: caption.position === 'top' ? '12%' : 0,
        paddingBottom: caption.position === 'bottom' ? '12%' : 0,
        paddingHorizontal: width * 0.05,
      }}>
      <View style={{ backgroundColor: caption.background, borderRadius: width * 0.02, paddingHorizontal: width * 0.03, paddingVertical: width * 0.015 }}>
        <Text
          style={{
            color: caption.color,
            fontSize: captionFontSize(caption.size, width),
            fontWeight: '700',
            textAlign: 'center',
          }}>
          {caption.text}
        </Text>
      </View>
    </View>
  );
}

/** The captions drawn over a frame of the given width. */
function CaptionLayer({ captions, width }: { captions: CaptionItem[]; width: number }) {
  if (captions.length === 0) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {captions.map((caption) => (
        <CaptionNode key={caption.id} caption={caption} width={width} />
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
  texts,
  stickers,
  strokes,
  captions,
  effect,
  imageTransform = DEFAULT_PHOTO_TRANSFORM,
  width,
  height,
}: {
  uri: string;
  layer: Layer;
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  strokes: DrawStroke[];
  captions: CaptionItem[];
  effect?: { id: string; name: string } | null;
  imageTransform?: PhotoTransform;
  width: number;
  height: number;
}) {
  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      <Image
        source={{ uri }}
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { translateX: imageTransform.x * width },
              { translateY: imageTransform.y * height },
              { scale: imageTransform.scale },
            ],
          },
        ]}
        contentFit="cover"
      />
      {layer ? <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(layer.color, layer.opacity) }]} /> : null}
      <DrawingLayer strokes={strokes} width={width} height={height} />
      {effect ? <EffectOverlay effect={effect} rounded={0} /> : null}
      <CaptionLayer captions={captions} width={width} />
      {texts.map((item) => (
        <OverlayPlacement key={item.id} x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
          <TextOverlayNode item={item} />
        </OverlayPlacement>
      ))}
      {stickers.map((item) => (
        <OverlayPlacement key={item.id} x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
          <StickerOverlayNode item={item} />
        </OverlayPlacement>
      ))}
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

export default function TikTokStyleEditor({ assets, initialSpeed = 1, storyMode = false, initialAudience = 'EVERYONE', onClose, onPosted }: TikTokStyleEditorProps) {
  const colors = useTheme();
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
  const clips = useEditorStore((state) => state.clips);
  const currentClip = useEditorStore((state) => state.currentClip);
  const trimStart = useEditorStore((state) => state.trimStart);
  const trimEnd = useEditorStore((state) => state.trimEnd);
  const speed = useEditorStore((state) => state.speed);
  const playhead = useEditorStore((state) => state.playhead);
  const texts = useEditorStore((state) => state.texts);
  const stickers = useEditorStore((state) => state.stickers);
  const filter = useEditorStore((state) => state.filter);
  const filterIntensity = useEditorStore((state) => state.filterIntensity);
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
  const duplicateClip = useEditorStore((state) => state.duplicateClip);
  const setStickerSpan = useEditorStore((state) => state.setStickerSpan);
  const removeSticker = useEditorStore((state) => state.removeSticker);
  const setOverlayTransform = useEditorStore((state) => state.setOverlayTransform);
  const setFilter = useEditorStore((state) => state.setFilter);
  const setFilterIntensity = useEditorStore((state) => state.setFilterIntensity);

  const videoRef = useRef<Video>(null);
  const captureView = useRef<View>(null);
  const photoCaptureView = useRef<View>(null);
  const [captureNode, setCaptureNode] = useState<ReactNode>(null);
  const [photoNode, setPhotoNode] = useState<{ node: ReactNode; width: number; height: number } | null>(null);
  const [photoRatio, setPhotoRatio] = useState<PhotoSize>('original');
  const [photoTransforms, setPhotoTransforms] = useState<Record<string, PhotoTransform>>({});
  const [photoPinching, setPhotoPinching] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<PostAudience>(initialAudience);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [step, setStep] = useState<'edit' | 'post'>('edit');
  const [soundOpen, setSoundOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [liveStroke, setLiveStroke] = useState<DrawStroke | null>(null);
  const [brushColor, setBrushColor] = useState(TEXT_COLORS[0]);
  const [brushSize, setBrushSize] = useState(8);
  const activeStroke = useRef<DrawStroke | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>('Portrait');
  const [effectId, setEffectId] = useState('normal');
  const [editTab, setEditTab] = useState<EditTab>('trim');
  const [moreOpen, setMoreOpen] = useState(false);
  const [transitionId, setTransitionId] = useState('none');
  const [coverOpen, setCoverOpen] = useState(false);
  const [cover, setCover] = useState<CoverChoice>(null);
  const [coverFrames, setCoverFrames] = useState<{ uri: string; time: number }[]>([]);
  const [coverText, setCoverText] = useState('');
  const [coverColor, setCoverColor] = useState(TEXT_COLORS[0]);
  const [soundTab, setSoundTab] = useState<SoundTab>('forYou');
  const [soundView, setSoundView] = useState<'list' | 'volume'>('list');
  const [searchOpen, setSearchOpen] = useState(false);
  const [soundQuery, setSoundQuery] = useState('');
  const [soundRows, setSoundRows] = useState<AudioTrack[]>([]);
  const [soundLoading, setSoundLoading] = useState(false);
  const [soundError, setSoundError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [music, setMusic] = useState<MusicChoice | null>(null);
  const [musicVolume, setMusicVolume] = useState(1);
  const [videoVolume, setVideoVolume] = useState(1);
  // The top-bar sound icon mutes the music preview; tapping the song name opens the sound list.
  const [musicMuted, setMusicMuted] = useState(false);
  // The Sound footer button plays or pauses the chosen library song in the canvas.
  const [sheetSoundOn, setSheetSoundOn] = useState(false);
  // Volume page drafts: the sliders edit these, and Done applies them.
  const [draftVideoVolume, setDraftVideoVolume] = useState(1);
  const [draftMusicVolume, setDraftMusicVolume] = useState(1);
  const previewSound = useRef<Audio.Sound | null>(null);
  /** The track that is previewing in the sound list, so closing the sheet can save it. */
  const previewTrackRef = useRef<AudioTrack | null>(null);
  const previewToken = useRef(0);
  /** The chosen song preview, in the editor and on the Volume page. */
  const musicSound = useRef<Audio.Sound | null>(null);
  const musicSoundToken = useRef(0);
  const musicVolumeRef = useRef(1);
  const resumeVideoAfterSheet = useRef(false);
  const savedIds = useMusicStore((state) => state.savedIds);
  const savedTracks = useMusicStore((state) => state.savedTracks);
  const recentIds = useMusicStore((state) => state.recentIds);
  const recentTracksMap = useMusicStore((state) => state.recentTracks);
  const libraryTracks = useMusicStore((state) => state.tracks);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [captions, setCaptions] = useState<CaptionItem[]>([]);
  const [editingCaption, setEditingCaption] = useState<string | null>(null);
  const [voiceUri, setVoiceUri] = useState<string | null>(null);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceDurationSec, setVoiceDurationSec] = useState(0);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceVolume, setVoiceVolume] = useState(1);
  const [keepOriginalSound, setKeepOriginalSound] = useState(true);
  const voicePress = useRef<{ startedAt: number; wasRecording: boolean; pending: Promise<void> }>({
    startedAt: 0,
    wasRecording: false,
    pending: Promise.resolve(),
  });
  // What the voiceover was when its screen opened, so Cancel can put it back.
  const voiceSnapshot = useRef<{ uri: string | null; seconds: number; volume: number }>({ uri: null, seconds: 0, volume: 1 });
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const voiceRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const voiceStartedAt = useRef(0);
  const voiceRecordingRef = useRef(false);
  const voicePlayer = useRef<Audio.Sound | null>(null);
  const [textEditing, setTextEditing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Start a fresh timeline from the picked media; the store is shared app-wide.
  useEffect(() => {
    if (picked.length) useEditorStore.getState().initEditor(picked, picked[0].type === 'photo' ? 'post' : 'reel', { speed: initialSpeed });
    setPhotoTransforms({});
    return () => abortRef.current?.abort();
    // initialSpeed is only the starting value; changing it later must not reset the timeline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const clip = clips[currentClip];
  const photoMode = clips.length > 0 && clips.every((item) => item.type === 'photo');
  const totalSeconds = timelineDuration(clips, speed);
  const clipSeconds = clip ? clipOutputDuration(clip, speed) : 0;
  const busy = progress !== null;
  // The Volume page edits drafts and Done applies them; the preview hears the mix.
  const volumePageOpen = soundOpen && soundView === 'volume';
  const previewVideoVolume = Math.max(0, Math.min(1, volumePageOpen ? draftVideoVolume : videoVolume));
  const previewMusicVolume = Math.max(0, Math.min(1, volumePageOpen ? draftMusicVolume : musicVolume));
  musicVolumeRef.current = previewMusicVolume;
  // The video's own sound is on while its preview plays (the Original footer button turns it on and off).
  const originalOn = clip?.type === 'video' && playing;
  // The chosen song plays during the edit preview, on the Volume page and from the Sound footer button.
  const musicLive =
    Boolean(music) &&
    (volumePageOpen ||
      sheetSoundOn ||
      (step === 'edit' &&
        !drawing &&
        !soundOpen &&
        !textEditing &&
        !captionsOpen &&
        !voiceOpen &&
        !coverOpen &&
        !busy &&
        !musicMuted &&
        (clip?.type === 'video' ? playing : true)));
  const selectedText = selection?.kind === 'text' ? texts.find((item) => item.id === selection.id) : undefined;
  const slide = clip?.type === 'photo' ? photoSlideSpan(clips, currentClip, speed) : null;
  const layer = filterLayer(filter, filterIntensity);
  // The chosen reel effect, or null for None. Drawn over the picture or video and baked into the export.
  const activeEffect = effectId === 'normal' ? null : findReelEffect(effectId);

  // Photo canvas: the whole photo by default, or the chosen shape (1:1, 4:5 or 9:16).
  const photoBottomAllowance = step === 'post' ? 230 : 150;
  const photoStageHeight = Math.max(160, screenHeight - keyboardLift - (56 + insetTop) - (photoBottomAllowance + insetBottom));
  const photoRatioForClip = useCallback(
    (item: EditorClip) => {
      if (photoRatio === 'original' && item.width && item.height) return item.width / item.height;
      return PHOTO_RATIOS.find((entry) => entry.id === photoRatio)?.value ?? 4 / 5;
    },
    [photoRatio]
  );
  const photoFrameForClip = useCallback(
    (item: EditorClip) => {
      const ratio = photoRatioForClip(item);
      const width = Math.min(screenWidth, photoStageHeight * ratio);
      return { width, height: width / ratio, ratio };
    },
    [photoRatioForClip, photoStageHeight, screenWidth]
  );
  const photoActiveRatio = clip ? photoRatioForClip(clip) : 4 / 5;
  const photoRatioValue = PHOTO_RATIOS.find((item) => item.id === photoRatio)?.value ?? photoActiveRatio;
  const photoFrameWidth = Math.min(screenWidth, photoStageHeight * photoActiveRatio);
  const photoFrameHeight = photoFrameWidth / photoActiveRatio;
  const activePhotoTransform = (clip && photoTransforms[clip.id]) || DEFAULT_PHOTO_TRANSFORM;
  const drawWidth = clip?.type === 'photo' ? photoFrameWidth : screenWidth;
  const drawHeight = clip?.type === 'photo' ? photoFrameHeight : screenHeight;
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
      .onBegin(() => {
        pinchStart.current = { ...photoGestureMeta.current.transform };
      })
      .onUpdate((event) => {
        const meta = photoGestureMeta.current;
        if (meta.busy || meta.drawing) return;
        const base = pinchStart.current;
        const scale = clamp(base.scale * event.scale, 1, 6);
        const max = (scale - 1) / 2;
        applyTransform({
          scale,
          x: clamp(base.x, -max, max),
          y: clamp(base.y, -max, max),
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
        if (meta.busy || meta.drawing) return;
        const base = panStart.current;
        const max = (meta.transform.scale - 1) / 2;
        applyTransform({
          scale: meta.transform.scale,
          x: clamp(base.x + event.translationX / Math.max(1, meta.width), -max, max),
          y: clamp(base.y + event.translationY / Math.max(1, meta.height), -max, max),
        });
      });
    return Gesture.Simultaneous(pinch, pan);
  }, []);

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
      setPlaying(status.isPlaying);
      const position = (status.positionMillis ?? 0) / 1000;
      if (status.isPlaying && position >= trimEnd - 0.05) {
        void videoRef.current?.setPositionAsync(trimStart * 1000);
        return;
      }
      const state = useEditorStore.getState();
      const base = timelineStartOf(state.clips, state.currentClip, state.speed);
      setPlayhead(base + Math.max(0, position - trimStart) / state.speed);
    },
    [setPlayhead, trimEnd, trimStart]
  );

  const togglePlay = useCallback(() => {
    const player = videoRef.current;
    if (!player) return;
    if (playing) void player.pauseAsync();
    else void player.playAsync();
  }, [playing]);

  const nudgeTrim = useCallback(
    (edge: 'start' | 'end', direction: 1 | -1) => {
      if (!clip) return;
      const delta = TRIM_STEP_SECONDS * direction;
      if (edge === 'start') trimActiveClip(clip.start + delta, trimEnd);
      else trimActiveClip(trimStart, clip.end + delta);
    },
    [clip, trimActiveClip, trimEnd, trimStart]
  );

  const cycleSpeed = useCallback(() => {
    const index = SPEEDS.indexOf(speed);
    setSpeed(SPEEDS[(index + 1) % SPEEDS.length]);
  }, [setSpeed, speed]);

  const split = useCallback(() => {
    setError(splitAtPlayhead() ? null : 'Move the playhead inside the clip to split it.');
  }, [splitAtPlayhead]);

  const remove = useCallback(() => {
    setError(discardClip(currentClip) ? null : 'A timeline needs at least one clip.');
  }, [currentClip, discardClip]);

  const onDuplicateClip = useCallback(() => {
    setError(duplicateClip(currentClip) ? null : 'Could not duplicate the clip.');
  }, [currentClip, duplicateClip]);

  const onAddText = useCallback(() => {
    setPanel(null);
    const id = addText({ text: '', font: 'Classic', color: '#FFFFFF', background: false });
    setSelection({ kind: 'text', id });
    setTextEditing(true);
  }, [addText]);

  const onAddSticker = useCallback(
    (emoji: string) => {
      const id = addSticker('Emoji', '', emoji);
      // A photo sticker already covers its slide; a video sticker covers the whole timeline.
      if (clip.type === 'video') setStickerSpan(id, 0, totalSeconds);
      setPanel(null);
      setSelection({ kind: 'sticker', id });
    },
    [addSticker, clip.type, setStickerSpan, totalSeconds]
  );

  const removeSelected = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'text') removeText(selection.id);
    else removeSticker(selection.id);
    setSelection(null);
  }, [removeSticker, removeText, selection]);

  // Draws one video overlay off-screen, captures it as a transparent PNG and returns it with its timing.
  const captureOverlay = useCallback(async (node: ReactNode, start: number, end: number): Promise<TimelineOverlay> => {
    setCaptureNode(node);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (!captureView.current) throw new Error('Could not draw the video layers. Try again.');
    const uri = await captureRef(captureView.current, { format: 'png', result: 'tmpfile', width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT });
    setCaptureNode(null);
    return { uri, start, end };
  }, []);

  // Draws one photo slide off-screen at the frame size and captures it as an image file.
  const capturePhoto = useCallback(
    async (node: ReactNode, renderWidth: number, renderHeight: number, outWidth: number, outHeight: number): Promise<string> => {
      setPhotoNode({ node, width: renderWidth, height: renderHeight });
      // Give the picture a moment to decode before the capture reads it.
      await delay(250);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (!photoCaptureView.current) throw new Error('Could not draw the photo. Try again.');
      const uri = await captureRef(photoCaptureView.current, {
        format: 'png',
        result: 'tmpfile',
        width: outWidth,
        height: outHeight,
      });
      setPhotoNode(null);
      return uri;
    },
    []
  );

  // Draws the cover (picture or frame, with its text) at 1080 x 1920 for a video.
  const captureCoverVideo = useCallback(async (art: ReactNode): Promise<string> => {
    setCaptureNode(art);
    await delay(250);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (!captureView.current) throw new Error('Could not draw the cover. Try again.');
    const uri = await captureRef(captureView.current, { format: 'jpg', quality: 0.9, result: 'tmpfile', width: 1080, height: 1920 });
    setCaptureNode(null);
    return uri;
  }, []);

  const voiceover = useMemo(
    () => (voiceUri ? { uri: voiceUri, volume: voiceVolume, durationMs: voiceDurationSec * 1000 } : null),
    [voiceDurationSec, voiceUri, voiceVolume]
  );

  // Draws one edited photo slide with its filter, texts, stickers, captions, effect and zoom.
  const captureEditedPhoto = useCallback(
    async (
      slideClip: EditorClip,
      span: { start: number; end: number },
      state: ReturnType<typeof useEditorStore.getState>,
      frameWidth: number,
      frameHeight: number,
      outWidth: number,
      outHeight: number
    ) => {
      const stateLayer = filterLayer(state.filter, state.filterIntensity);
      return capturePhoto(
        <StaticFrame
          uri={slideClip.uri}
          layer={stateLayer}
          strokes={strokes}
          texts={overlaysIn(state.texts, span).filter((item) => item.text.trim())}
          stickers={overlaysIn(state.stickers, span)}
          captions={overlaysIn(captions, span).filter((item) => item.text.trim())}
          effect={activeEffect}
          imageTransform={photoTransforms[slideClip.id] ?? DEFAULT_PHOTO_TRANSFORM}
          width={frameWidth}
          height={frameHeight}
        />,
        frameWidth,
        frameHeight,
        outWidth,
        outHeight
      );
    },
    [activeEffect, captions, capturePhoto, photoTransforms, strokes]
  );

  // Renders a video with its edits (filter, text, stickers, drawings, speed, trim) into one file.
  const exportEditedVideo = useCallback(
    async (
      state: ReturnType<typeof useEditorStore.getState>,
      controller: AbortController,
      report: (value: number, label: string) => void
    ): Promise<CreateMedia> => {
      const original = state.clips[0];
      const total = timelineDuration(state.clips, state.speed);
      const stateLayer = filterLayer(state.filter, state.filterIntensity);
      const textLayers = state.texts.filter((item) => item.text.trim() && item.end > item.start && item.start < total);
      const stickerLayers = state.stickers.filter((item) => item.end > item.start && item.start < total);
      const captionLayers = captions.filter((item) => item.text.trim() && item.end > item.start && item.start < total);
      const edited =
        textLayers.length > 0 ||
        stickerLayers.length > 0 ||
        captionLayers.length > 0 ||
        activeEffect !== null ||
        stateLayer !== null ||
        strokes.length > 0 ||
        state.clips.length > 1 ||
        state.speed !== 1 ||
        state.clips.some((item) => item.start > 0.01 || item.end < item.sourceDuration - 0.01);
      let media: CreateMedia = {
        uri: original.uri,
        type: 'video',
        width: picked[0]?.width ?? 0,
        height: picked[0]?.height ?? 0,
        duration: original.sourceDuration,
      };
      if (!edited) return media;
      makeTimelineExportPlan(state, []);
      const layers: { start: number; end: number; node: ReactNode }[] = [
        ...textLayers.map((item) => ({
          start: item.start,
          end: item.end,
          node: (
            <OverlayPlacement x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
              <TextOverlayNode item={item} />
            </OverlayPlacement>
          ),
        })),
        ...(activeEffect
          ? [
              {
                start: 0,
                end: total,
                node: (
                  <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT }}>
                    <EffectOverlay effect={activeEffect} rounded={0} />
                  </View>
                ),
              },
            ]
          : []),
        ...captionLayers.map((item) => ({
          start: item.start,
          end: item.end,
          node: (
            <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT }}>
              <CaptionLayer captions={[item]} width={CAPTURE_WIDTH} />
            </View>
          ),
        })),
        ...stickerLayers.map((item) => ({
          start: item.start,
          end: item.end,
          node: (
            <OverlayPlacement x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
              <StickerOverlayNode item={item} />
            </OverlayPlacement>
          ),
        })),
      ];
      if (stateLayer) {
        layers.push({
          start: 0,
          end: total,
          node: <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT, backgroundColor: withAlpha(stateLayer.color, stateLayer.opacity) }} />,
        });
      }
      if (strokes.length > 0) {
        layers.push({
          start: 0,
          end: total,
          node: (
            <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT }}>
              <DrawingLayer strokes={strokes} width={CAPTURE_WIDTH} height={CAPTURE_HEIGHT} />
            </View>
          ),
        });
      }
      const overlays: TimelineOverlay[] = [];
      for (let index = 0; index < layers.length; index += 1) {
        if (controller.signal.aborted) throw new Error('cancelled');
        report(Math.round((index / Math.max(1, layers.length)) * 10), 'Drawing overlays');
        overlays.push(await captureOverlay(layers[index].node, layers[index].start, layers[index].end));
      }
      report(12, 'Rendering timeline');
      const rendered = await renderEditorTimeline(state, overlays);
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
    [activeEffect, captions, captureOverlay, picked, strokes]
  );

  const post = useCallback(async () => {
    if (!picked.length || busy) return;
    lightHaptic();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setSelection(null);
    setPanel(null);
    setProgress({ value: 0, label: 'Preparing' });
    try {
      const state = useEditorStore.getState();
      const stateLayer = filterLayer(state.filter, state.filterIntensity);

      if (state.clips.some((item) => item.type === 'photo')) {
        if (!state.clips.every((item) => item.type === 'photo')) {
          throw new Error('Use only photos or only videos in one post.');
        }
        // One slide per photo. Each slide carries the overlays that are on it, so a
        // carousel keeps its text and stickers on the right photo.
        const frames: CreateMedia[] = [];
        if (cover) {
          setProgress({ value: 0, label: 'Drawing cover' });
          const coverHeight = Math.round((PHOTO_EXPORT_WIDTH * screenHeight) / screenWidth);
          const coverUri = await capturePhoto(
            <CoverArt uri={cover.uri} text={coverText} color={coverColor} width={screenWidth} height={screenHeight} />,
            screenWidth,
            screenHeight,
            PHOTO_EXPORT_WIDTH,
            coverHeight
          );
          frames.push({ uri: coverUri, type: 'image', width: PHOTO_EXPORT_WIDTH, height: coverHeight });
        }
        for (let index = 0; index < state.clips.length; index += 1) {
          if (controller.signal.aborted) return;
          setProgress({ value: Math.round((index / state.clips.length) * 10), label: 'Drawing photos' });
          const slideClip = state.clips[index];
          const span = photoSlideSpan(state.clips, index, state.speed);
          if (!span) throw new Error('A photo slide has no timing. Try again.');
          // Photo posts keep their shape: the whole photo by default, or 1:1, 4:5 or 9:16 at 1080 px wide.
          const slideRatio =
            photoRatio === 'original' && slideClip.width && slideClip.height
              ? slideClip.width / slideClip.height
              : photoRatioValue;
          const exportWidth = PHOTO_EXPORT_WIDTH;
          const exportHeight = Math.round(PHOTO_EXPORT_WIDTH / slideRatio);
          // Draw the slide at the same frame size the preview uses, so overlays, drawing and zoom match it.
          const slideFrameWidth = Math.min(screenWidth, photoStageHeight * slideRatio);
          const slideFrameHeight = slideFrameWidth / slideRatio;
          const uri = await captureEditedPhoto(slideClip, span, state, slideFrameWidth, slideFrameHeight, exportWidth, exportHeight);
          frames.push({ uri, type: 'image', width: exportWidth, height: exportHeight });
        }
        if (controller.signal.aborted) return;
        await publishSinglePhotoPost({
          media: frames.length === 1 ? frames[0] : frames,
          caption,
          tags: [],
          location: null,
          music: music
            ? {
                id: music.id,
                title: music.title,
                artist: music.artist,
                ...photoMusicSelection(music.trackDuration, music.startTime),
                trackDuration: music.trackDuration,
              }
            : null,
          videoVolume,
          musicVolume,
          audience: PHOTO_AUDIENCE[audience],
          settings: PHOTO_SETTINGS,
          editorData: buildEditorData({ ...state, drawings: strokes, music, musicVolume, videoVolume, voiceover, captions, effect: activeEffect, transition: transitionId }),
          signal: controller.signal,
          onProgress: (value, label) => setProgress({ value, label }),
        });
        setProgress(null);
        onPosted();
        return;
      }

      const original = state.clips[0];
      const total = timelineDuration(state.clips, state.speed);
      const textLayers = state.texts.filter((item) => item.text.trim() && item.end > item.start && item.start < total);
      const stickerLayers = state.stickers.filter((item) => item.end > item.start && item.start < total);
      const captionLayers = captions.filter((item) => item.text.trim() && item.end > item.start && item.start < total);
      const edited =
        textLayers.length > 0 ||
        stickerLayers.length > 0 ||
        captionLayers.length > 0 ||
        activeEffect !== null ||
        stateLayer !== null ||
        strokes.length > 0 ||
        state.clips.length > 1 ||
        state.speed !== 1 ||
        state.clips.some((item) => item.start > 0.01 || item.end < item.sourceDuration - 0.01);
      let media: CreateMedia = {
        uri: original.uri,
        type: 'video',
        width: picked[0].width,
        height: picked[0].height,
        duration: original.sourceDuration,
      };
      if (edited) {
        makeTimelineExportPlan(state, []); // throws early on a bad timeline
        const layers: { start: number; end: number; node: ReactNode }[] = [
          ...textLayers.map((item) => ({
            start: item.start,
            end: item.end,
            node: (
              <OverlayPlacement x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
                <TextOverlayNode item={item} />
              </OverlayPlacement>
            ),
          })),
          ...(activeEffect
            ? [
                {
                  start: 0,
                  end: total,
                  node: (
                    <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT }}>
                      <EffectOverlay effect={activeEffect} rounded={0} />
                    </View>
                  ),
                },
              ]
            : []),
          ...captionLayers.map((item) => ({
            start: item.start,
            end: item.end,
            node: (
              <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT }}>
                <CaptionLayer captions={[item]} width={CAPTURE_WIDTH} />
              </View>
            ),
          })),
          ...stickerLayers.map((item) => ({
            start: item.start,
            end: item.end,
            node: (
              <OverlayPlacement x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
                <StickerOverlayNode item={item} />
              </OverlayPlacement>
            ),
          })),
        ];
        // The filter is one colour layer over the whole timeline.
        if (stateLayer) {
          layers.push({
            start: 0,
            end: total,
            node: <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT, backgroundColor: withAlpha(stateLayer.color, stateLayer.opacity) }} />,
          });
        }
        if (strokes.length > 0) {
          layers.push({
            start: 0,
            end: total,
            node: (
              <View style={{ width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT }}>
                <DrawingLayer strokes={strokes} width={CAPTURE_WIDTH} height={CAPTURE_HEIGHT} />
              </View>
            ),
          });
        }
        const overlays: TimelineOverlay[] = [];
        for (let index = 0; index < layers.length; index += 1) {
          if (controller.signal.aborted) return;
          setProgress({ value: Math.round((index / Math.max(1, layers.length)) * 10), label: 'Drawing overlays' });
          const layerItem = layers[index];
          overlays.push(await captureOverlay(layerItem.node, layerItem.start, layerItem.end));
        }
        setProgress({ value: 12, label: 'Rendering timeline' });
        const rendered = await renderEditorTimeline(state, overlays);
        media = {
          uri: rendered.uri,
          type: 'video',
          width: rendered.width,
          height: rendered.height,
          duration: rendered.durationSec,
          editedExport: true,
        };
      }
      if (controller.signal.aborted) return;
      const coverUri = cover ? await captureCoverVideo(<CoverArt uri={cover.uri} text={coverText} color={coverColor} width={CAPTURE_WIDTH} height={CAPTURE_HEIGHT} />) : null;
      await publishVideoReel({
        media,
        cover: coverUri,
        caption,
        music,
        musicVolume,
        videoVolume: voiceover && !keepOriginalSound ? 0 : videoVolume,
        voiceover,
        audience,
        editorData: buildEditorData({ ...state, drawings: strokes, music, musicVolume, videoVolume, voiceover, captions, effect: activeEffect, transition: transitionId }),
        signal: controller.signal,
        onProgress: (value, label) => setProgress({ value, label }),
        onPublish: () => setProgress({ value: 95, label: 'Publishing' }),
      });
      setProgress(null);
      onPosted();
    } catch (cause) {
      setProgress(null);
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Could not post this post.');
    } finally {
      setCaptureNode(null);
      setPhotoNode(null);
      abortRef.current = null;
    }
  }, [audience, busy, cover, coverColor, coverText, captureEditedPhoto, capturePhoto, caption, captureCoverVideo, captureOverlay, music, musicVolume, onPosted, photoRatio, photoRatioValue, photoStageHeight, photoTransforms, picked, screenHeight, screenWidth, strokes, videoVolume, voiceover, captions, activeEffect, keepOriginalSound, transitionId]);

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
      setCover({ kind: 'picture', uri: result.assets[0].uri });
    } catch {
      setError('Could not open your pictures.');
    }
  }, []);

  // Plays one track at a time; a second tap on the same track stops it.
  const stopPreview = useCallback(async () => {
    previewToken.current += 1;
    const sound = previewSound.current;
    previewSound.current = null;
    previewTrackRef.current = null;
    setPreviewId(null);
    if (sound) {
      try {
        await sound.stopAsync();
        await sound.unloadAsync();
      } catch {
        // The sound was already released.
      }
    }
  }, []);

  useEffect(() => () => void stopPreview(), [stopPreview]);

  const togglePreview = useCallback(
    async (track: AudioTrack) => {
      if (previewId === track.id) {
        await stopPreview();
        return;
      }
      await stopPreview();
      // A row preview plays alone, so the chosen song stops while it plays.
      setSheetSoundOn(false);
      // A song that finishes loading after the sheet or editor closed must not start.
      const token = ++previewToken.current;
      try {
        const videoPlayer = videoRef.current;
        if (videoPlayer) void videoPlayer.pauseAsync().catch(() => {});
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: false });
        const { sound } = await Audio.Sound.createAsync({ uri: getAudiusStreamUrl(track.id) }, { shouldPlay: false, isLooping: true });
        if (previewToken.current !== token) {
          await sound.unloadAsync().catch(() => {});
          return;
        }
        previewSound.current = sound;
        previewTrackRef.current = track;
        setPreviewId(track.id);
        sound.setOnPlaybackStatusUpdate((status) => {
          if (status.isLoaded && status.didJustFinish) void stopPreview();
        });
        await sound.playAsync().catch(() => {});
        if (previewToken.current !== token) {
          if (previewSound.current === sound) previewSound.current = null;
          previewTrackRef.current = null;
          await sound.stopAsync().catch(() => {});
          await sound.unloadAsync().catch(() => {});
        }
      } catch {
        if (previewToken.current === token) setSoundError('Could not play this song. Try again.');
      }
    },
    [previewId, stopPreview]
  );

  // The chosen song preview: it plays at the music level, in the editor and on the Volume page.
  const stopMusicSound = useCallback(async () => {
    musicSoundToken.current += 1;
    const sound = musicSound.current;
    musicSound.current = null;
    if (sound) {
      try {
        await sound.stopAsync();
        await sound.unloadAsync();
      } catch {
        // The sound was already released.
      }
    }
  }, []);

  useEffect(() => {
    if (!music || !musicLive) return;
    // A load that ends after a close or a track change must not start an old song.
    const token = musicSoundToken.current + 1;
    musicSoundToken.current = token;
    const startMs = Math.round(Math.max(0, music.startTime) * 1000);
    void (async () => {
      const previous = musicSound.current;
      musicSound.current = null;
      if (previous) {
        try {
          await previous.stopAsync();
          await previous.unloadAsync();
        } catch {
          // The previous preview was already released.
        }
      }
      try {
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: false });
        const { sound } = await Audio.Sound.createAsync(
          { uri: getAudiusStreamUrl(music.id) },
          { shouldPlay: false, isLooping: true, volume: musicVolumeRef.current }
        );
        if (musicSoundToken.current !== token) {
          await sound.unloadAsync().catch(() => {});
          return;
        }
        musicSound.current = sound;
        if (startMs > 0) await sound.setPositionAsync(startMs).catch(() => {});
        if (musicSoundToken.current !== token) return;
        await sound.setVolumeAsync(musicVolumeRef.current).catch(() => {});
        await sound.playAsync().catch(() => {});
      } catch {
        // The preview song is optional; editing keeps working without it.
      }
    })();
    return () => {
      void stopMusicSound();
    };
  }, [music, musicLive, stopMusicSound]);

  // Moving a volume slider on the Volume page changes the preview level at once.
  useEffect(() => {
    const sound = musicSound.current;
    if (!sound) return;
    void sound.setVolumeAsync(previewMusicVolume).catch(() => {});
  }, [previewMusicVolume, musicLive, music]);

  // Leaving the editor (close, back, or post) stops every sound it started.
  useEffect(
    () => () => {
      void stopPreview();
      void stopMusicSound();
      const player = videoRef.current;
      if (player) void player.pauseAsync().catch(() => {});
    },
    [stopMusicSound, stopPreview]
  );

  const closeSoundSheet = useCallback(() => {
    // A library song that was playing from the Sound button keeps playing in the editor.
    const keepSound = sheetSoundOn;
    setSoundOpen(false);
    setSoundView('list');
    setSheetSoundOn(false);
    setSearchOpen(false);
    setSoundQuery('');
    if (resumeVideoAfterSheet.current || keepSound) {
      resumeVideoAfterSheet.current = false;
      void videoRef.current?.playAsync().catch(() => {});
    }
  }, [sheetSoundOn]);

  /** Make a track the chosen sound of the photo or video. */
  const applySound = useCallback((track: AudioTrack) => {
    const window = photoMusicSelection(track.durationSec, 0);
    setMusic({
      id: track.id,
      title: track.title,
      artist: track.artist,
      startTime: photoMode ? window.startTime : 0,
      duration: photoMode ? window.duration : undefined,
      trackDuration: track.durationSec,
    });
    setMusicMuted(false);
    const store = useMusicStore.getState();
    useMusicStore.setState({
      tracks: store.tracks.some((item) => item.id === track.id) ? store.tracks : [track, ...store.tracks],
    });
    store.remember(track.id, track);
  }, [photoMode]);

  /** Move the 15 s photo music clip to another part of the chosen song. */
  const updatePhotoMusicStart = useCallback((seconds: number) => {
    setMusic((current) => {
      if (!current) return current;
      const window = photoMusicSelection(current.trackDuration, seconds);
      return { ...current, startTime: window.startTime, duration: window.duration };
    });
  }, []);

  const closeSounds = useCallback(() => {
    // Tapping outside the sheet saves the song that is playing to the photo or video.
    const playing = previewTrackRef.current;
    if (playing) {
      void stopPreview();
      applySound(playing);
    } else {
      void stopPreview();
    }
    closeSoundSheet();
  }, [applySound, closeSoundSheet, stopPreview]);

  const chooseSound = useCallback(
    (track: AudioTrack) => {
      void stopPreview();
      applySound(track);
      closeSoundSheet();
    },
    [applySound, closeSoundSheet, stopPreview]
  );

  // Done on the Volume page: the draft levels become the editor and export levels.
  const applyVolumes = useCallback(() => {
    setVideoVolume(Math.max(0, Math.min(1, draftVideoVolume)));
    setMusicVolume(Math.max(0, Math.min(1, draftMusicVolume)));
    setMusicMuted(false);
    void stopPreview();
    closeSoundSheet();
  }, [closeSoundSheet, draftMusicVolume, draftVideoVolume, stopPreview]);

  const removeSound = useCallback(() => {
    void stopPreview();
    setMusic(null);
    setMusicMuted(false);
    setSheetSoundOn(false);
  }, [stopPreview]);

  // Footer Original: pause and play the video's own sound in the canvas (video and reel only).
  const toggleSheetOriginal = useCallback(() => {
    const player = videoRef.current;
    if (!player) return;
    if (playing) {
      resumeVideoAfterSheet.current = false;
      void player.pauseAsync().catch(() => {});
      return;
    }
    void stopPreview();
    resumeVideoAfterSheet.current = true;
    void player.playAsync().catch(() => {});
  }, [playing, stopPreview]);

  // Footer Sound: pause and play the song chosen from the music library in the canvas.
  const toggleSheetSound = useCallback(() => {
    if (sheetSoundOn) {
      setSheetSoundOn(false);
      void stopPreview();
      return;
    }
    const previewing = previewTrackRef.current;
    if (previewing) {
      // The song that is playing (or was last chosen) in the list is the selected sound.
      void stopPreview();
      applySound(previewing);
      setMusicMuted(false);
      setSheetSoundOn(true);
      return;
    }
    if (music) {
      setMusicMuted(false);
      setSheetSoundOn(true);
    }
  }, [applySound, music, sheetSoundOn, stopPreview]);

  // The sound list previews songs, so the video pauses there; the Volume page plays both.
  useEffect(() => {
    if (!soundOpen) return;
    const player = videoRef.current;
    if (!player) return;
    if (soundView === 'list') {
      void player.pauseAsync().catch(() => {});
    } else {
      resumeVideoAfterSheet.current = true;
      void player.playAsync().catch(() => {});
    }
  }, [soundOpen, soundView]);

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

  // Hot is worldwide trending. For You mixes picks related to recent and saved
  // artists with trending tracks. Search runs live for the typed words.
  useEffect(() => {
    if (!soundOpen || soundView !== 'list') return;
    if (soundTab === 'favorites' || soundTab === 'recent') {
      setSoundRows([]);
      setSoundLoading(false);
      setSoundError(null);
      return;
    }
    let active = true;
    const query = soundQuery.trim();
    if (searchOpen && !query) {
      setSoundRows([]);
      setSoundLoading(false);
      setSoundError(null);
      return;
    }
    setSoundLoading(true);
    setSoundError(null);
    const timer = setTimeout(() => {
      const load = async () => {
        if (searchOpen) return fetchGlobalTracks(query);
        const trending = await fetchGlobalTracks();
        if (soundTab === 'hot') return trending;
        const artists = Array.from(
          new Set([...recentTracks, ...favoriteTracks].map((track) => track.artist).filter(Boolean))
        ).slice(0, 2);
        if (!artists.length) return trending;
        const related = await Promise.all(
          artists.map((artist) => fetchGlobalTracks(artist).catch(() => [] as AudioTrack[]))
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
          if (active) setSoundRows(rows);
        })
        .catch(() => {
          if (active) setSoundError(MUSIC_UNAVAILABLE);
        })
        .finally(() => {
          if (active) setSoundLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [favoriteTracks, recentTracks, searchOpen, soundOpen, soundQuery, soundTab, soundView]);

  const visibleRows = useMemo(() => {
    if (searchOpen) return soundQuery.trim() ? soundRows : [];
    if (soundTab === 'favorites') return favoriteTracks;
    if (soundTab === 'recent') return recentTracks;
    return soundRows;
  }, [favoriteTracks, recentTracks, searchOpen, soundQuery, soundRows, soundTab]);

  const voiceCap = Math.max(1, Math.min(VOICE_MAX_SECONDS, totalSeconds));

  const stopVoicePlayback = useCallback(async () => {
    const sound = voicePlayer.current;
    voicePlayer.current = null;
    setVoicePlaying(false);
    if (sound) {
      try {
        await sound.stopAsync();
        await sound.unloadAsync();
      } catch {
        // The sound was already released.
      }
    }
  }, []);

  const stopVoice = useCallback(async () => {
    if (!voiceRecordingRef.current) return;
    voiceRecordingRef.current = false;
    const seconds = Math.min(VOICE_MAX_SECONDS, (Date.now() - voiceStartedAt.current) / 1000);
    setVoiceRecording(false);
    try {
      await voiceRecorder.stop();
      const uri = voiceRecorder.uri ?? null;
      if (uri) {
        setVoiceUri(uri);
        setVoiceDurationSec(seconds);
      } else {
        setVoiceError('Could not save the recording. Try again.');
      }
    } catch {
      setVoiceError('Could not save the recording. Try again.');
    }
  }, [voiceRecorder]);

  // Recording starts over any earlier voiceover, so re-recording replaces it.
  const startVoice = useCallback(async () => {
    setVoiceError(null);
    await stopVoicePlayback();
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setVoiceError('Allow microphone access to record a voiceover.');
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await voiceRecorder.prepareToRecordAsync();
      voiceRecorder.record();
      voiceStartedAt.current = Date.now();
      voiceRecordingRef.current = true;
      setVoiceUri(null);
      setVoiceSeconds(0);
      setVoiceRecording(true);
    } catch {
      setVoiceError('Could not start the microphone.');
    }
  }, [stopVoicePlayback, voiceRecorder]);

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

  const togglePlayVoice = useCallback(async () => {
    if (voicePlaying) {
      await stopVoicePlayback();
      return;
    }
    if (!voiceUri) return;
    setVoiceError(null);
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: false });
      const { sound } = await Audio.Sound.createAsync({ uri: voiceUri }, { shouldPlay: true, volume: voiceVolume });
      voicePlayer.current = sound;
      setVoicePlaying(true);
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) void stopVoicePlayback();
      });
    } catch {
      setVoiceError('Could not play the recording.');
    }
  }, [stopVoicePlayback, voicePlaying, voiceUri, voiceVolume]);

  const deleteVoice = useCallback(() => {
    void stopVoicePlayback();
    setVoiceUri(null);
    setVoiceDurationSec(0);
    setVoiceSeconds(0);
  }, [stopVoicePlayback]);

  const closeVoice = useCallback(async () => {
    await stopVoice();
    await stopVoicePlayback();
    setVoiceOpen(false);
  }, [stopVoice, stopVoicePlayback]);

  // Cancel drops anything recorded since the screen opened; Save keeps it.
  const cancelVoice = useCallback(async () => {
    await stopVoice();
    await stopVoicePlayback();
    const snapshot = voiceSnapshot.current;
    setVoiceUri(snapshot.uri);
    setVoiceDurationSec(snapshot.seconds);
    setVoiceVolume(snapshot.volume);
    setVoiceSeconds(0);
    setVoiceError(null);
    setVoiceOpen(false);
  }, [stopVoice, stopVoicePlayback]);

  // Hold to record and release to stop. A quick tap starts a recording and the next tap stops it.
  const onVoicePressIn = useCallback(() => {
    const wasRecording = voiceRecordingRef.current;
    const pending = wasRecording ? Promise.resolve() : startVoice();
    voicePress.current = { startedAt: Date.now(), wasRecording, pending };
  }, [startVoice]);

  const onVoicePressOut = useCallback(async () => {
    const { startedAt, wasRecording, pending } = voicePress.current;
    await pending;
    const held = Date.now() - startedAt >= VOICE_HOLD_MS;
    if (wasRecording || held) await stopVoice();
  }, [stopVoice]);

  // Captions: a new one starts at the playhead and lasts two seconds (or less, near the end).
  const visibleCaptions = captions.filter(isVisible);
  const editingItem = captions.find((item) => item.id === editingCaption);

  const tenth = (value: number) => Math.round(value * 10) / 10;

  const addCaption = useCallback(() => {
    const start = Math.min(Math.max(0, playhead), Math.max(0, totalSeconds - 0.5));
    const end = Math.min(totalSeconds, start + 2);
    const id = `caption-${Date.now()}`;
    setCaptions((previous) => [
      ...previous,
      {
        id,
        text: '',
        start: tenth(start),
        end: tenth(Math.max(end, start + 0.5)),
        color: '#FFFFFF',
        background: 'rgba(0,0,0,0.55)',
        size: 'M',
        position: 'bottom',
      },
    ]);
    setEditingCaption(id);
  }, [playhead, totalSeconds]);

  const updateCaption = useCallback((id: string, patch: Partial<CaptionItem>) => {
    setCaptions((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const deleteCaption = useCallback((id: string) => {
    setCaptions((previous) => previous.filter((item) => item.id !== id));
    setEditingCaption((current) => (current === id ? null : current));
  }, []);

  // A caption left with no text is dropped when its editor closes.
  const finishCaption = useCallback(() => {
    setCaptions((previous) => previous.filter((item) => item.id !== editingCaption || item.text.trim()));
    setEditingCaption(null);
  }, [editingCaption]);

  const closeCaptions = useCallback(() => {
    finishCaption();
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
    for (const file of files) await MediaLibrary.saveToLibraryAsync(file);
  }, []);

  // Download the edited photo(s) or video with all edits and the chosen music.
  const downloadEdited = useCallback(async () => {
    if (!picked.length || busy) return;
    setError(null);
    setNotice(null);
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setProgress({ value: 0, label: 'Exporting' });
    setPhotoNode(null);
    setCaptureNode(null);
    try {
      const state = useEditorStore.getState();
      const allPhotos = state.clips.every((item) => item.type === 'photo');
      const allVideos = state.clips.every((item) => item.type === 'video');
      if (!allPhotos && !allVideos) throw new Error('Use only photos or only videos in one post.');
      const files: string[] = [];
      if (allPhotos) {
        if (cover) {
          setProgress({ value: 0, label: 'Drawing cover' });
          const coverHeight = Math.round((PHOTO_EXPORT_WIDTH * screenHeight) / screenWidth);
          const coverUri = await capturePhoto(
            <CoverArt uri={cover.uri} text={coverText} color={coverColor} width={screenWidth} height={screenHeight} />,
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
            frame.width,
            frame.height,
            exportWidth,
            exportHeight
          );
          let output = uri;
          if (music && Platform.OS === 'android') {
            const window = photoMusicSelection(music.trackDuration, music.startTime);
            const startMs = Math.round(window.startTime * 1000);
            const musicDurationMs = Math.min(PHOTO_MUSIC_EXPORT_MS, Math.round(window.duration * 1000));
            if (musicDurationMs > 0) {
              setProgress({ value: 72, label: 'Adding music' });
              const mixed = await mixVideoAudio(uri, music.id, {
                sourceIsPhoto: true,
                videoDurationMs: musicDurationMs,
                musicStartMs: startMs,
                musicDurationMs,
                videoVolume: 0,
                musicVolume,
              });
              output = mixed.uri;
            }
          }
          files.push(output);
        }
        if (controller.signal.aborted) return;
        setProgress({ value: 88, label: 'Saving download' });
        await saveFilesToDevice(files);
        setProgress(null);
        const note = music && Platform.OS !== 'android' ? ' Music is attached to the post, not the photo file.' : '';
        setNotice(allPhotos ? `${files.length === 1 ? 'Photo' : `${files.length} photos`} saved to your gallery.${note}` : 'Edited video saved to your gallery.');
        return;
      }
      setProgress({ value: 0, label: 'Exporting video' });
      const exported = await exportEditedVideo(state, controller, (value, label) => setProgress({ value, label }));
      if (controller.signal.aborted) return;
      let output = exported.uri;
      if (music) {
        setProgress({ value: 75, label: 'Adding music' });
        const videoDurationMs = Math.max(1, Math.round((exported.duration ?? state.clips[0].sourceDuration) * 1000));
        const musicStartMs = Math.max(0, Math.round(music.startTime * 1000));
        const remainingMs = music.trackDuration == null ? videoDurationMs : Math.max(0, music.trackDuration * 1000 - musicStartMs);
        const musicDurationMs = Math.min(videoDurationMs, remainingMs);
        if (musicDurationMs <= 0) throw new Error('The selected music clip is outside the track duration. Choose the track again.');
        const mixed = await mixVideoAudio(output, music.id, {
          videoDurationMs,
          musicStartMs,
          musicDurationMs,
          videoVolume,
          musicVolume,
        });
        output = mixed.uri;
      }
      files.push(output);
      setProgress({ value: 88, label: 'Saving download' });
      await saveFilesToDevice(files);
      setProgress(null);
      setNotice('Edited video saved to your gallery.');
    } catch (cause) {
      setProgress(null);
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Could not download this edit. Try again.');
    } finally {
      setPhotoNode(null);
      setCaptureNode(null);
      abortRef.current = null;
    }
  }, [busy, captureEditedPhoto, capturePhoto, cover, coverColor, coverText, exportEditedVideo, music, musicVolume, photoFrameForClip, picked.length, saveFilesToDevice, screenHeight, screenWidth, videoVolume]);

  // Story posts the edited current photo, or the edited video, with its music and mix levels.
  const postStory = useCallback(async (targetAudience: PostAudience = audience) => {
    setError(null);
    setNotice(null);
    const first = picked[0];
    if (!first) {
      setError('Choose a photo or video first.');
      return;
    }
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setProgress({ value: 5, label: 'Preparing story' });
    try {
      const state = useEditorStore.getState();
      const allPhotos = state.clips.every((item) => item.type === 'photo');
      let mediaType: 'IMAGE' | 'VIDEO' = allPhotos ? 'IMAGE' : 'VIDEO';
      let preparedMedia: Awaited<ReturnType<typeof preparePostMedia>>;
      let storyDuration = 5;
      if (allPhotos) {
        const index = Math.max(0, Math.min(state.clips.length - 1, state.currentClip));
        const slideClip = state.clips[index];
        const span = photoSlideSpan(state.clips, index, state.speed);
        if (!slideClip || !span) throw new Error('Choose a photo to post to your story.');
        setProgress({ value: 10, label: 'Drawing photo' });
        const frame = photoFrameForClip(slideClip);
        const exportWidth = PHOTO_EXPORT_WIDTH;
        const exportHeight = Math.round(PHOTO_EXPORT_WIDTH / frame.ratio);
        const uri = await captureEditedPhoto(slideClip, span, state, frame.width, frame.height, exportWidth, exportHeight);
        preparedMedia = await preparePostMedia({ uri, type: 'image', width: exportWidth, height: exportHeight, duration: 0 });
        storyDuration = music ? photoMusicStorySeconds(music.trackDuration, music.startTime) : 5;
      } else {
        const exported = await exportEditedVideo(state, controller, (value, label) => setProgress({ value, label }));
        if (controller.signal.aborted) return;
        preparedMedia = await preparePostMedia(exported);
        mediaType = 'VIDEO';
        storyDuration = Math.max(1, Math.min(15, Math.round(exported.duration ?? 15)));
      }
      const invalid = validateMedia(preparedMedia);
      if (invalid) {
        throw new Error(
          invalid === 'tooLong' ? 'Videos must be 60 seconds or shorter.' : invalid === 'tooLarge' ? 'Choose a file under 8 MB / 60 MB.' : 'This file is not supported.'
        );
      }
      setProgress({ value: 40, label: 'Uploading story' });
      const optimized = await optimizeMedia(preparedMedia, DEFAULT_QUALITY, { signal: controller.signal });
      const uploaded = await uploadMedia(optimized.media, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setProgress({ value: 90, label: 'Publishing story' });
      const photoMusic = music && allPhotos ? photoMusicSelection(music.trackDuration, music.startTime) : null;
      const musicStart = music ? (photoMusic ? photoMusic.startTime : Math.max(0, music.startTime)) : 0;
      const row = await createStory({
        media_type: mediaType,
        media_key: uploaded.key,
        media_url: uploaded.url,
        duration: storyDuration,
        audience: targetAudience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE',
        video_volume: videoVolume,
        music_volume: musicVolume,
        music: music
          ? {
              trackId: music.id,
              title: music.title,
              artist: music.artist,
              startAt: musicStart,
              startTime: musicStart,
              duration: photoMusic
                ? photoMusic.duration
                : Math.max(1, Math.min(15, Math.max(1, (music.trackDuration ?? 15) - musicStart))),
            }
          : null,
      });
      if (!row) throw new Error('Could not post your story.');
      setProgress(null);
      onPosted();
    } catch (cause) {
      setProgress(null);
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Could not post your story.');
    } finally {
      setCaptureNode(null);
      setPhotoNode(null);
      abortRef.current = null;
    }
  }, [audience, captureEditedPhoto, exportEditedVideo, music, musicVolume, onPosted, photoFrameForClip, picked, videoVolume]);

  const goNext = useCallback(() => {
    setError(null);
    setNotice(null);
    setPanel(null);
    setSelection(null);
    setStep('post');
  }, []);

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

  const visibleTexts = texts.filter(isVisible);
  // While the cover text is typed, keep the cover small so the field stays above the keys.
  const typingCover = keyboardLift > 0 && coverOpen;
  const coverPreviewWidth = Math.round(screenWidth * (typingCover ? 0.26 : 0.5));
  const visibleStickers = stickers.filter(isVisible);
  const clipName = (type: string) => (type === 'photo' ? 'Photo' : 'Clip');
  const musicTrim = photoMode && music
    ? {
        ...photoMusicSelection(music.trackDuration, music.startTime),
        maxStart: photoMusicMaxStart(music.trackDuration),
        trackDuration: music.trackDuration ?? 0,
      }
    : null;
  const syncPhotoCarousel = (offsetX: number) => {
    const next = Math.round(offsetX / Math.max(1, screenWidth));
    const clamped = Math.max(0, Math.min(clips.length - 1, next));
    if (clamped !== currentClip) {
      lastCarouselIndex.current = clamped;
      setCurrentClip(clamped);
    }
  };

  // Filter, effect, drawings, captions, text and stickers for one frame size.
  const overlayLayers = (frameWidth: number, frameHeight: number) => (
    <>
      {layer ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(layer.color, layer.opacity) }]} />
      ) : null}
      {activeEffect ? <EffectOverlay effect={activeEffect} rounded={0} /> : null}
      <DrawingLayer strokes={liveStroke ? [...strokes, liveStroke] : strokes} width={frameWidth} height={frameHeight} />
      <CaptionLayer captions={visibleCaptions} width={frameWidth} />
      {visibleTexts.map((item) => (
        <DraggableOverlay
          key={item.id}
          x={item.x}
          y={item.y}
          scale={item.scale}
          rotation={item.rotation}
          selected={selection?.id === item.id}
          disabled={busy}
          unit={{ width: frameWidth, height: frameHeight }}
          onSelect={() => {
            setSelection({ kind: 'text', id: item.id });
            setTextEditing(true);
          }}
          onCommit={(next) => setOverlayTransform('text', item.id, next)}
          onDelete={() => {
            removeText(item.id);
            setSelection(null);
          }}
          onDragChange={setDragging}>
          <TextOverlayNode item={item} selected={selection?.id === item.id} />
        </DraggableOverlay>
      ))}
      {visibleStickers.map((item) => (
        <DraggableOverlay
          key={item.id}
          x={item.x}
          y={item.y}
          scale={item.scale}
          rotation={item.rotation}
          selected={selection?.id === item.id}
          disabled={busy}
          unit={{ width: frameWidth, height: frameHeight }}
          onSelect={() => setSelection({ kind: 'sticker', id: item.id })}
          onCommit={(next) => setOverlayTransform('sticker', item.id, next)}
          onDelete={() => {
            removeSticker(item.id);
            setSelection(null);
          }}
          onDragChange={setDragging}>
          <StickerOverlayNode item={item} selected={selection?.id === item.id} />
        </DraggableOverlay>
      ))}
    </>
  );

  return (
    <View style={styles.screen}>
    <View style={[styles.root, keyboardLift > 0 && { marginBottom: keyboardLift }]}>
      {/* The video preview: the video, the filter, then the overlays. */}
      {clip.type === 'video' ? (
        <View style={StyleSheet.absoluteFill}>
          <Pressable accessibilityRole="button" onPress={togglePlay} style={StyleSheet.absoluteFill}>
            <Video
              ref={videoRef}
              source={{ uri: clip.uri }}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.COVER}
              shouldPlay
              rate={speed}
              volume={previewVideoVolume}
              onPlaybackStatusUpdate={onPlaybackStatus}
            />
          </Pressable>
          {overlayLayers(screenWidth, screenHeight)}
        </View>
      ) : null}

      {/* Off-screen layers used only while overlays or photos are captured for posting. */}
      {captureNode ? (
        <View ref={captureView} collapsable={false} pointerEvents="none" style={styles.captureLayer}>
          {captureNode}
        </View>
      ) : null}
      {photoNode ? (
        <View pointerEvents="none" style={styles.photoCaptureLayer}>
          <View ref={photoCaptureView} collapsable={false} style={{ width: photoNode.width, height: photoNode.height }}>
            {photoNode.node}
          </View>
        </View>
      ) : null}

      {/* Top bar: close (back on the post step), Add sound, duration on the post step. */}
      {!drawing ? (
      <View style={styles.topBar} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={step === 'edit' ? 'Close editor' : 'Back to editing'}
          onPress={step === 'edit' ? onClose : () => setStep('edit')}
          style={styles.iconButton}
          disabled={busy}>
          <Text style={styles.iconLabel}>{step === 'edit' ? '✕' : '‹'}</Text>
        </Pressable>
        {step === 'edit' ? (
          music ? (
            <View style={[styles.soundButton, styles.soundPill]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={musicMuted ? 'Unmute music' : 'Mute music'}
                accessibilityState={{ selected: musicMuted }}
                onPress={() => setMusicMuted((value) => !value)}
                disabled={busy}
                style={styles.soundMuteButton}>
                <Ionicons name={musicMuted ? 'volume-mute' : 'musical-notes'} size={20} color={musicMuted ? colors.danger : SOLID_BLACK} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Change sound, ${music.title}`}
                onPress={() => {
                  resumeVideoAfterSheet.current = playing;
                  setSheetSoundOn(false);
                  setSoundView('list');
                  setSearchOpen(false);
                  setSoundQuery('');
                  setSoundOpen(true);
                }}
                disabled={busy}
                style={styles.soundNameButton}>
                <Text style={styles.soundLabel} numberOfLines={1}>{music.title}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add sound"
              onPress={() => {
                resumeVideoAfterSheet.current = playing;
                setSheetSoundOn(false);
                setSoundView('list');
                setSearchOpen(false);
                setSoundQuery('');
                setSoundOpen(true);
              }}
              disabled={busy}
              style={styles.soundButton}>
              <Text style={styles.soundLabel} numberOfLines={1}>♫ Add sound</Text>
            </Pressable>
          )
        ) : music ? (
          <View style={styles.soundButton}>
            <Text style={styles.soundLabel} numberOfLines={1}>♫ {music.title}</Text>
          </View>
        ) : (
          <Text style={styles.duration}>{totalSeconds.toFixed(1)}s</Text>
        )}
        {step === 'edit' ? (
          <View style={styles.topActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Download edited media" onPress={() => void downloadEdited()} disabled={busy} style={styles.iconButton}>
              <Text style={styles.iconLabel}>⤓</Text>
            </Pressable>
            {!storyMode ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={goNext} disabled={busy} style={styles.publishButton}>
                <Text style={styles.topPrimaryLabel}>Next</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Publish" onPress={post} disabled={busy} style={styles.publishButton}>
            <Text style={styles.topPrimaryLabel}>Publish</Text>
          </Pressable>
        )}
      </View>
      ) : null}

      {/* Photo carousel: swipe left and right between picked photos. Pinch with two fingers to resize the active photo. */}
      {clip.type === 'photo' ? (
        <View style={styles.photoStage} pointerEvents="box-none">
          <ScrollView
            ref={photoCarouselRef}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            directionalLockEnabled
            showsHorizontalScrollIndicator={false}
            scrollEnabled={!photoPinching && !drawing && !busy && clips.length > 1}
            scrollEventThrottle={16}
            onMomentumScrollEnd={(event) => syncPhotoCarousel(event.nativeEvent.contentOffset.x)}
            onScrollEndDrag={(event) => syncPhotoCarousel(event.nativeEvent.contentOffset.x)}
            style={{ width: screenWidth }}>
            {clips.map((item, index) => {
              if (item.type !== 'photo') return null;
              const frame = photoFrameForClip(item);
              const span = photoSlideSpan(clips, index, speed);
              const active = index === currentClip;
              const transform = photoTransforms[item.id] ?? DEFAULT_PHOTO_TRANSFORM;
              const pageFrame = active ? (
                <View
                  style={[styles.photoFrame, { width: frame.width, height: frame.height }]}
                  onTouchStart={(event) => {
                    if (event.nativeEvent.touches.length >= 2) setPhotoPinching(true);
                  }}
                  onTouchEnd={(event) => {
                    if (event.nativeEvent.touches.length < 2) setPhotoPinching(false);
                  }}
                  onTouchCancel={() => setPhotoPinching(false)}>
                  <Image
                    source={{ uri: item.uri }}
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        transform: [
                          { translateX: transform.x * frame.width },
                          { translateY: transform.y * frame.height },
                          { scale: transform.scale },
                        ],
                      },
                    ]}
                    contentFit="cover"
                  />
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
                <View style={[styles.photoFrame, { width: frame.width, height: frame.height }]}>
                  {span ? (
                    <StaticFrame
                      uri={item.uri}
                      layer={layer}
                      strokes={strokes}
                      texts={overlaysIn(texts, span).filter((entry) => entry.text.trim())}
                      stickers={overlaysIn(stickers, span)}
                      captions={overlaysIn(captions, span).filter((entry) => entry.text.trim())}
                      effect={activeEffect}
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
          {clips.length > 1 ? (
            <View pointerEvents="none" style={styles.carouselDots}>
              {clips.map((item, index) => (
                <View key={`dot-${item.id}-${index}`} style={[styles.carouselDot, index === currentClip && styles.carouselDotActive]} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Right tool rail (edit step only). */}
      {step === 'edit' && !drawing ? (
        <View style={[styles.rightTools, { top: 68 + insetTop }]}>
          <RailButton label="Text" icon="Aa" accessibilityLabel="Add text" disabled={busy} onPress={onAddText} />
          <RailButton label="Stickers" icon="☺" accessibilityLabel="Add sticker" selected={panel === 'stickers'} disabled={busy} onPress={() => setPanel(panel === 'stickers' ? null : 'stickers')} />
          <RailButton label="Filters" icon="◎" accessibilityLabel="Filters" selected={panel === 'filters'} disabled={busy} onPress={() => setPanel(panel === 'filters' ? null : 'filters')} />
          <RailButton label="Effects" icon="✦" accessibilityLabel="Effects" selected={panel === 'effects'} disabled={busy} onPress={() => setPanel(panel === 'effects' ? null : 'effects')} />
          <RailButton label="More" icon="⋯" accessibilityLabel="More tools" selected={moreOpen} disabled={busy} onPress={() => { setPanel(null); setSelection(null); setMoreOpen(true); }} />
        </View>
      ) : null}

      {/* More: Draw, Cover, Voiceover, Captions and Speed in a 4-column grid. Tap outside the sheet to close it. */}
      <Modal visible={moreOpen && step === 'edit' && !drawing} transparent animationType="slide" onRequestClose={() => setMoreOpen(false)}>
        <View style={styles.sheetScrim}>
          <Pressable style={styles.sheetBackdrop} accessibilityRole="button" accessibilityLabel="Close more tools" onPress={() => setMoreOpen(false)} />
          <View style={styles.soundSheet}>
            <View style={styles.gridRow}>
              <GridTool styles={styles} label="Draw" icon="✎" disabled={busy} onPress={() => { setMoreOpen(false); startDrawing(); }} />
              <GridTool styles={styles} label="Cover" icon="▣" disabled={busy} onPress={() => { setMoreOpen(false); setPanel(null); setSelection(null); setCoverOpen(true); }} />
              <GridTool styles={styles} label="Voiceover" icon="●" disabled={busy} onPress={() => { setMoreOpen(false); setPanel(null); setSelection(null); voiceSnapshot.current = { uri: voiceUri, seconds: voiceDurationSec, volume: voiceVolume }; setVoiceOpen(true); }} />
              <GridTool styles={styles} label="Captions" icon="CC" disabled={busy} onPress={() => { setMoreOpen(false); setPanel(null); setSelection(null); setCaptionsOpen(true); }} />
              {clip.type === 'video' ? <GridTool styles={styles} label={`Speed ${speed}x`} icon="⏱" disabled={busy} onPress={cycleSpeed} /> : null}
            </View>
          </View>
        </View>
      </Modal>

      {/* Bottom panel: editing tools on the edit step, caption and audience on the post step. */}
      {drawing && clip.type === 'video' ? (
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

      {/* Bottom panel: editing tools on the edit step, caption and audience on the post step. */}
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
              <Text style={styles.sectionLabel}>Brush {brushSize}</Text>
              <CustomSlider value={brushSize} min={MIN_BRUSH} max={MAX_BRUSH} onChangeEnd={(value) => setBrushSize(Math.round(value))} />
            </View>
            <View style={styles.trimRow}>
              <ToolButton label="Undo" disabled={strokes.length === 0} onPress={undoStroke} />
              <ToolButton label="Clear" disabled={strokes.length === 0} onPress={clearStrokes} />
              <ToolButton label="Done" onPress={() => setDrawing(false)} />
            </View>
          </View>
      ) : step === 'edit' || storyMode ? (
        clip.type === 'photo' ? (
        <View style={[styles.photoBar, storyMode && styles.photoBarStory]}>
          {selection ? (
            <View style={styles.trimRow}>
              <ToolButton label="Remove overlay" disabled={busy} onPress={removeSelected} />
              <ToolButton label="Done" disabled={busy} onPress={() => setSelection(null)} />
            </View>
          ) : null}
          {panel === 'stickers' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
              {STICKER_EMOJI.map((emoji) => (
                <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`Add sticker ${emoji}`} onPress={() => onAddSticker(emoji)} disabled={busy} style={styles.emojiButton}>
                  <Text style={styles.emojiLabel}>{emoji}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          {clips.length > 1 ? <Text style={styles.hint}>Swipe left or right to change photo</Text> : null}
          <View style={styles.ratioRow}>
            {PHOTO_SIZE_OPTIONS.map((item) => {
              const selected = photoRatio === item.id;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Photo size ${item.label}`}
                  accessibilityState={{ selected }}
                  onPress={() => setPhotoRatio(item.id)}
                  disabled={busy}
                  style={[styles.ratioChip, selected && styles.ratioChipSelected]}>
                  <Text style={[styles.ratioChipLabel, selected && styles.ratioChipLabelSelected]}>{item.label}</Text>
                </Pressable>
              );
            })}
            <Text style={styles.hint}>Pinch with two fingers to resize</Text>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {notice ? <Text style={styles.hint}>{notice}</Text> : null}
          {busy ? (
            <View style={styles.progressRow}>
              <ActivityIndicator color={colors.text} />
              <Text style={styles.progressLabel}>{progress?.label} {Math.round(progress?.value ?? 0)}%</Text>
            </View>
          ) : null}
        </View>
        ) : storyMode ? null : (
        <View style={styles.bottomPanel}>
        {selection ? (
          <View style={styles.trimRow}>
            <ToolButton label="Remove overlay" disabled={busy} onPress={removeSelected} />
            <ToolButton label="Done" disabled={busy} onPress={() => setSelection(null)} />
          </View>
        ) : null}

        {panel === 'stickers' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {STICKER_EMOJI.map((emoji) => (
              <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`Add sticker ${emoji}`} onPress={() => onAddSticker(emoji)} disabled={busy} style={styles.emojiButton}>
                <Text style={styles.emojiLabel}>{emoji}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {clips.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {clips.map((item, index) => (
              <Pressable
                key={`${item.uri}-${index}`}
                accessibilityRole="button"
                accessibilityState={{ selected: index === currentClip }}
                onPress={() => setCurrentClip(index)}
                disabled={busy}
                style={[styles.clipChip, index === currentClip && styles.chipSelected]}>
                <Text style={styles.chipLabel}>
                  {clipName(item.type)} {index + 1}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {clip.type === 'video' ? (
          <>
            <View style={styles.trimRow}>
              <Text style={styles.sectionLabel}>Trim</Text>
              <ToolButton label="−" disabled={busy || clip.start + MIN_CLIP_SECONDS >= clip.end} onPress={() => nudgeTrim('start', 1)} />
              <Text style={styles.trimLabel}>Start {trimStart.toFixed(1)}s</Text>
              <ToolButton label="+" disabled={busy || trimStart <= 0} onPress={() => nudgeTrim('start', -1)} />
              <ToolButton label="−" disabled={busy || trimEnd - MIN_CLIP_SECONDS <= trimStart} onPress={() => nudgeTrim('end', -1)} />
              <Text style={styles.trimLabel}>End {trimEnd.toFixed(1)}s</Text>
              <ToolButton label="+" disabled={busy || trimEnd >= clip.sourceDuration} onPress={() => nudgeTrim('end', 1)} />
            </View>
            <Text style={styles.hint}>Clip length {clipSeconds.toFixed(1)}s</Text>
          </>
        ) : (
          <Text style={styles.hint}>
            {slide ? `Photo ${currentClip + 1} of ${clips.length} · shown for ${slide.end - slide.start}s` : ''}
          </Text>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.hint}>{notice}</Text> : null}
        {busy ? (
          <View style={styles.progressRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.progressLabel}>
              {progress?.label} {Math.round(progress?.value ?? 0)}%
            </Text>
          </View>
        ) : null}
        </View>
        )
      ) : (
        <View style={[clip.type === 'photo' ? styles.postPanelFlow : styles.bottomPanel, keyboardLift > 0 && styles.panelLifted]}>
        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder="Write a caption…"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={2200}
          editable={!busy}
          style={styles.postCaption}
        />

        <View style={styles.audienceRow}>
          {AUDIENCES.map((option) => {
            const selected = option.value === audience;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setAudience(option.value)}
                disabled={busy}
                style={[styles.postChip, selected && styles.postChipSelected]}>
                <Text style={styles.postChipLabel}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {busy ? (
          <View style={styles.progressRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.progressLabel}>
              {progress?.label} {Math.round(progress?.value ?? 0)}%
            </Text>
          </View>
        ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {busy ? (
            <View style={styles.progressRow}>
              <ActivityIndicator color={colors.text} />
              <Text style={styles.progressLabel}>
                {progress?.label} {Math.round(progress?.value ?? 0)}%
              </Text>
            </View>
          ) : null}
          <View style={styles.postRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Post to feed" onPress={post} disabled={busy} style={[styles.postWide, styles.postHalf]}>
              <Text style={styles.postWideLabel}>Post to feed</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Edit tabs with the timeline above them: Visual, Sticker, Trans, Split, Time. */}
      {/* Bottom stack in normal flow: tab content (64 px), tabs (48 px), timeline (90 px), then safe-area padding. */}
      {step === 'edit' && !drawing && clips.length > 0 && clip.type === 'video' ? (
        <View style={[styles.bottomStack, storyMode && styles.bottomStackStory]}>
          {clip.type === 'video' ? (
          <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.contentPanel} contentContainerStyle={styles.contentRow}>
            {editTab === 'trim' ? (
              clip.type === 'video' ? (
                <>
                  <Text style={styles.trimReadout}>Start {trimStart.toFixed(1)}s</Text>
                  <Text style={styles.trimReadout}>End {trimEnd.toFixed(1)}s</Text>
                  <ToolButton label="Start −" disabled={busy || clip.start + MIN_CLIP_SECONDS >= clip.end} onPress={() => nudgeTrim('start', 1)} />
                  <ToolButton label="Start +" disabled={busy || trimStart <= 0} onPress={() => nudgeTrim('start', -1)} />
                  <ToolButton label="End −" disabled={busy || trimEnd - MIN_CLIP_SECONDS <= trimStart} onPress={() => nudgeTrim('end', -1)} />
                  <ToolButton label="End +" disabled={busy || trimEnd >= clip.sourceDuration} onPress={() => nudgeTrim('end', 1)} />
                </>
              ) : (
                <Text style={styles.hint}>Trim works on videos.</Text>
              )
            ) : editTab === 'split' ? (
              <>
                <ToolButton label="Split at playhead" disabled={busy || clip.type !== 'video'} onPress={split} />
                <ToolButton label="Duplicate" disabled={busy} onPress={onDuplicateClip} />
                <ToolButton label="Delete clip" disabled={busy || clips.length < 2} onPress={remove} />
              </>
            ) : editTab === 'trans' ? (
              clips.length < 2 ? (
                <Text style={styles.hint}>Add another clip for transitions.</Text>
              ) : (
                <>
                  {TRANSITIONS.map((item) => (
                    <ToolButton key={item.id} label={item.label} disabled={busy} selected={transitionId === item.id} onPress={() => setTransitionId(item.id)} />
                  ))}
                </>
              )
            ) : (
              <>
                <Text style={styles.trimReadout}>Duration {totalSeconds.toFixed(1)}s</Text>
                {TIME_SPEEDS.map((value) => (
                  <ToolButton key={value} label={`${value}x`} disabled={busy} selected={speed === value} onPress={() => setSpeed(value)} />
                ))}
              </>
            )}
          </ScrollView>
          <View style={styles.editTabRow}>
            {EDIT_TABS.map((tab) => {
              const selected = editTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={tab.label}
                  onPress={() => setEditTab(tab.id)}
                  disabled={busy}
                  style={[styles.editTab, selected && styles.editTabSelected]}>
                  <Text style={[styles.editTabLabel, selected && styles.editTabLabelSelected]}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>
          </>
          ) : null}
          <View style={styles.timelineWrap}>
            <TimelineStrip clips={clips} speed={speed} total={totalSeconds} playhead={playhead} />
          </View>
        </View>
      ) : null}

      {/* Captions screen: a list of timed captions to add, edit or delete, and the editor for one caption. */}
      {captionsOpen && step === 'edit' && !drawing ? (
        <View style={styles.textScreen}>
          <View style={styles.textScreenTop}>
            <Text style={styles.sectionLabel}>Captions</Text>
            <ToolButton label="Done" onPress={closeCaptions} />
          </View>
          {editingItem ? (
            <ScrollView contentContainerStyle={styles.captionEditor}>
              <TextInput
                value={editingItem.text}
                onChangeText={(text) => updateCaption(editingItem.id, { text })}
                placeholder="Caption text"
                placeholderTextColor={colors.textMuted}
                maxLength={80}
                multiline
                style={styles.caption}
              />
              <View style={styles.trimRow}>
                <Text style={styles.sectionLabel}>Start {editingItem.start.toFixed(1)}s</Text>
                <ToolButton label="−" disabled={editingItem.start <= 0} onPress={() => updateCaption(editingItem.id, { start: tenth(Math.max(0, editingItem.start - 0.5)) })} />
                <ToolButton label="+" disabled={editingItem.start + 0.5 > editingItem.end - 0.5} onPress={() => updateCaption(editingItem.id, { start: tenth(editingItem.start + 0.5) })} />
              </View>
              <View style={styles.trimRow}>
                <Text style={styles.sectionLabel}>End {editingItem.end.toFixed(1)}s</Text>
                <ToolButton label="−" disabled={editingItem.end - 0.5 < editingItem.start + 0.5} onPress={() => updateCaption(editingItem.id, { end: tenth(editingItem.end - 0.5) })} />
                <ToolButton label="+" disabled={editingItem.end >= totalSeconds} onPress={() => updateCaption(editingItem.id, { end: tenth(Math.min(totalSeconds, editingItem.end + 0.5)) })} />
              </View>
              <Text style={styles.sectionLabel}>Text colour</Text>
              <View style={styles.swatchRow}>
                {TEXT_COLORS.map((color) => (
                  <Pressable
                    key={color}
                    accessibilityRole="button"
                    accessibilityLabel={`Caption text colour ${color}`}
                    accessibilityState={{ selected: editingItem.color === color }}
                    onPress={() => updateCaption(editingItem.id, { color })}
                    style={[styles.swatch, { backgroundColor: color }, editingItem.color === color && styles.swatchSelected]}
                  />
                ))}
              </View>
              <Text style={styles.sectionLabel}>Background</Text>
              <View style={styles.swatchRow}>
                {CAPTION_BACKGROUNDS.map((background) => (
                  <Pressable
                    key={background}
                    accessibilityRole="button"
                    accessibilityLabel={background === 'transparent' ? 'No background' : `Caption background ${background}`}
                    accessibilityState={{ selected: editingItem.background === background }}
                    onPress={() => updateCaption(editingItem.id, { background })}
                    style={[styles.swatch, { backgroundColor: background === 'transparent' ? colors.overlayFill : background }, editingItem.background === background && styles.swatchSelected]}
                  />
                ))}
              </View>
              <View style={styles.audienceRow}>
                {(['S', 'M', 'L'] as const).map((size) => (
                  <Pressable key={size} accessibilityRole="button" accessibilityState={{ selected: editingItem.size === size }} onPress={() => updateCaption(editingItem.id, { size })} style={[styles.chip, editingItem.size === size && styles.chipSelected]}>
                    <Text style={[styles.chipLabel, editingItem.size === size && styles.chipLabelSelected]}>{size === 'S' ? 'Small' : size === 'M' ? 'Medium' : 'Large'}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.audienceRow}>
                {(['top', 'middle', 'bottom'] as const).map((position) => (
                  <Pressable key={position} accessibilityRole="button" accessibilityState={{ selected: editingItem.position === position }} onPress={() => updateCaption(editingItem.id, { position })} style={[styles.chip, editingItem.position === position && styles.chipSelected]}>
                    <Text style={[styles.chipLabel, editingItem.position === position && styles.chipLabelSelected]}>{position[0].toUpperCase() + position.slice(1)}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.trimRow}>
                <ToolButton label="Delete" onPress={() => deleteCaption(editingItem.id)} />
                <ToolButton label="Done" onPress={finishCaption} />
              </View>
            </ScrollView>
          ) : (
            <ScrollView contentContainerStyle={styles.captionEditor}>
              <ToolButton label="Add caption" disabled={busy} onPress={addCaption} />
              {captions.length === 0 ? <Text style={styles.hint}>No captions yet. A new caption starts at the playhead.</Text> : null}
              {captions.map((item) => (
                <View key={item.id} style={styles.soundRow}>
                  <View style={styles.soundText}>
                    <Text style={styles.chipLabel} numberOfLines={1}>{item.text.trim() || 'Empty caption'}</Text>
                    <Text style={styles.hint}>{item.start.toFixed(1)}s – {item.end.toFixed(1)}s</Text>
                  </View>
                  <ToolButton label="Edit" onPress={() => setEditingCaption(item.id)} />
                  <ToolButton label="Delete" onPress={() => deleteCaption(item.id)} />
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      ) : null}

      {/* Voiceover screen: record, play back, delete or re-record, and the voiceover volume. */}
      {voiceOpen && step === 'edit' && !drawing ? (
        <View style={styles.textScreen}>
          <View style={styles.textScreenTop}>
            <ToolButton label="Cancel" onPress={() => void cancelVoice()} />
            <ToolButton label="Save" onPress={() => void closeVoice()} />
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
              onPressIn={onVoicePressIn}
              onPressOut={() => void onVoicePressOut()}
              disabled={busy}
              style={[styles.recordButton, voiceRecording && styles.recordButtonActive]}>
              <Text style={styles.recordLabel}>{voiceRecording ? '■' : '●'}</Text>
            </Pressable>
            <Text style={styles.hint}>
              {voiceRecording ? 'Release or tap to stop' : voiceUri ? 'Tap or long press to record again' : 'Tap or long press to record'}
            </Text>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: keepOriginalSound }}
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
              <ToolButton label={voicePlaying ? 'Pause' : 'Play'} onPress={() => void togglePlayVoice()} />
              <ToolButton label="Delete" onPress={deleteVoice} />
            </View>
          ) : null}
          <View style={styles.sliderRow}>
            <Text style={styles.sectionLabel}>Voiceover volume {Math.round(voiceVolume * 100)}</Text>
            <CustomSlider value={voiceVolume * 100} min={0} max={100} onChangeEnd={(value) => setVoiceVolume(Math.round(value) / 100)} />
          </View>
          {voiceError ? <Text style={styles.error}>{voiceError}</Text> : null}
        </View>
      ) : null}

      {/* Cover screen: a frame of the video or an uploaded picture, with text on it. */}
      {coverOpen && step === 'edit' && !drawing ? (
        <View style={styles.textScreen}>
          <View style={styles.textScreenTop}>
            <Text style={styles.sectionLabel}>Cover</Text>
            <ToolButton label="Done" onPress={() => setCoverOpen(false)} />
          </View>
          <View style={styles.coverPreview}>
            {cover ? (
              <CoverArt uri={cover.uri} text={coverText} color={coverColor} width={coverPreviewWidth} height={Math.round((coverPreviewWidth * 16) / 9)} />
            ) : (
              <Text style={styles.hint}>Choose a frame or upload a picture</Text>
            )}
          </View>
          {clips[0]?.type === 'video' && !typingCover ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
              {coverFrames.map((frame) => (
                <Pressable
                  key={frame.time}
                  accessibilityRole="button"
                  accessibilityLabel="Use this frame as the cover"
                  accessibilityState={{ selected: cover?.uri === frame.uri }}
                  onPress={() => setCover({ kind: 'frame', uri: frame.uri })}
                  style={[styles.filterThumb, cover?.uri === frame.uri && styles.filterThumbSelected]}>
                  <Image source={{ uri: frame.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <ToolButton label="Upload picture" disabled={busy} onPress={uploadCoverPicture} />
          <TextInput
            value={coverText}
            onChangeText={setCoverText}
            placeholder="Add text on cover"
            placeholderTextColor={colors.textMuted}
            maxLength={60}
            style={styles.caption}
          />
          <View style={styles.swatchRow}>
            {TEXT_COLORS.map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={`Cover text colour ${color}`}
                accessibilityState={{ selected: coverColor === color }}
                onPress={() => setCoverColor(color)}
                style={[styles.swatch, { backgroundColor: color }, coverColor === color && styles.swatchSelected]}
              />
            ))}
          </View>
        </View>
      ) : null}

      {/* Tapping outside an open panel (stickers, filters or effects) closes it. */}
      {panel !== null && step === 'edit' && !drawing ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Close panel" style={StyleSheet.absoluteFill} onPress={() => setPanel(null)} />
      ) : null}

      {/* Effects sheet: the reel effects; each tile previews live and None removes the effect. */}
      {panel === 'effects' && step === 'edit' && !drawing ? (
        <View style={[styles.filtersSheet, storyMode && styles.filtersSheetStory]}>
          <View style={styles.filterHeader}>
            <Text style={styles.sectionLabel}>Effects</Text>
            <ToolButton label="Done" onPress={() => setPanel(null)} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {REEL_EFFECTS.map((item) => {
              const selected = effectId === item.id;
              const thumbUri = picked[0]?.type === 'photo' ? picked[0].uri : null;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Effect ${item.name}`}
                  accessibilityState={{ selected }}
                  onPress={() => setEffectId(item.id)}
                  disabled={busy}
                  style={styles.filterTile}>
                  <View style={[styles.filterThumb, selected && styles.filterThumbSelected]}>
                    {thumbUri ? <Image source={{ uri: thumbUri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    <EffectOverlay effect={item} rounded={0} />
                  </View>
                  <Text style={[styles.filterName, selected && styles.chipLabelSelected]}>{item.id === 'normal' ? '⊘' : item.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Filters sheet: tabs, filter tiles that preview live, strength and None. */}
      {panel === 'filters' && step === 'edit' && !drawing ? (
        <View style={[styles.filtersSheet, storyMode && styles.filtersSheetStory]}>
          <View style={styles.filterHeader}>
            <Text style={styles.sectionLabel}>Filters</Text>
            <ToolButton label="Done" onPress={() => setPanel(null)} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {FILTER_TABS.map((tab) => (
              <Pressable
                key={tab}
                accessibilityRole="button"
                accessibilityState={{ selected: filterTab === tab }}
                onPress={() => setFilterTab(tab)}
                disabled={busy}
                style={[styles.chip, filterTab === tab && styles.chipSelected]}>
                <Text style={[styles.chipLabel, filterTab === tab && styles.chipLabelSelected]}>{tab}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {FILTER_PRESETS.filter((preset) => preset.name === 'Normal' || preset.tab === filterTab).map((preset) => {
              const selected = filter === preset.name;
              const thumbUri = picked[0]?.type === 'photo' ? picked[0].uri : null;
              return (
                <Pressable
                  key={preset.name}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter ${preset.name === 'Normal' ? 'None' : preset.name}`}
                  accessibilityState={{ selected }}
                  onPress={() => setFilter(preset.name)}
                  disabled={busy}
                  style={styles.filterTile}>
                  <View style={[styles.filterThumb, selected && styles.filterThumbSelected]}>
                    {thumbUri ? <Image source={{ uri: thumbUri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    {preset.tint !== 'transparent' ? (
                      <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(preset.tint, preset.opacity) }]} />
                    ) : null}
                  </View>
                  <Text style={[styles.filterName, selected && styles.chipLabelSelected]}>{preset.name === 'Normal' ? '⊘' : preset.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {filter !== 'Normal' ? (
            <View style={styles.sliderRow}>
              <Text style={styles.sectionLabel}>Strength {filterIntensity}</Text>
              <CustomSlider value={filterIntensity} min={0} max={100} onChangeEnd={(value) => setFilterIntensity(Math.round(value))} />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Music sheet: white background, black writing, tabs and a volume page. */}
      <Modal visible={soundOpen} transparent animationType="slide" onRequestClose={closeSounds}>
        <View style={[styles.musicScrim, keyboardLift > 0 && { marginBottom: keyboardLift }]}>
          <Pressable style={styles.sheetBackdrop} accessibilityRole="button" accessibilityLabel="Close music" onPress={closeSounds} />
          <View style={soundView === 'volume' ? styles.volumeSheet : styles.musicSheet}>
            {soundView === 'list' ? <View style={styles.musicHandle} /> : null}
            {soundView === 'list' ? (
              <>
                <View style={styles.musicHeaderRow}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.musicTabsScroll} contentContainerStyle={styles.musicTabRow}>
                    {SOUND_TABS.map((tab) => {
                      const active = !searchOpen && soundTab === tab.id;
                      return (
                        <Pressable
                          key={tab.id}
                          accessibilityRole="tab"
                          accessibilityState={{ selected: active }}
                          onPress={() => {
                            setSearchOpen(false);
                            setSoundQuery('');
                            setSoundTab(tab.id);
                          }}
                          style={styles.musicTab}>
                          <Text style={[styles.musicTabLabel, active && styles.musicTabLabelActive]}>{tab.label}</Text>
                          {active ? <View style={styles.musicTabUnderline} /> : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={searchOpen ? 'Close search' : 'Search music'}
                    onPress={() => {
                      setSearchOpen((value) => !value);
                      setSoundQuery('');
                    }}
                    style={styles.musicSearchButton}>
                    <Ionicons name={searchOpen ? 'close' : 'search'} size={25} color={SOLID_BLACK} />
                  </Pressable>
                </View>
                {searchOpen ? (
                  <View style={styles.musicSearchBar}>
                    <Ionicons name="search" size={18} color={SHEET_MUTED} />
                    <TextInput
                      value={soundQuery}
                      onChangeText={setSoundQuery}
                      placeholder="Search music and artists"
                      placeholderTextColor={SHEET_MUTED}
                      autoFocus
                      autoCorrect={false}
                      returnKeyType="search"
                      style={styles.musicSearchInput}
                    />
                  </View>
                ) : null}
                {soundError ? <Text style={styles.musicError}>{soundError}</Text> : null}
                {musicTrim && music ? (
                  <View style={styles.musicTrim}>
                    <View style={styles.musicTrimRow}>
                      <Text style={styles.musicTrimTitle}>Photo music · {musicTrim.duration}s</Text>
                      <Text style={styles.musicTrimMeta}>
                        {formatTrackTime(musicTrim.startTime)}–{formatTrackTime(musicTrim.startTime + musicTrim.duration)}
                      </Text>
                    </View>
                    {musicTrim.maxStart > 0 ? (
                      <>
                        <Text style={styles.musicTrimHint}>Slide to pick any {PHOTO_MUSIC_MAX_SECONDS}s part of the song.</Text>
                        <CustomSlider
                          value={Math.min(musicTrim.maxStart, musicTrim.startTime)}
                          min={0}
                          max={musicTrim.maxStart}
                          fillColor={colors.danger}
                          onChangeEnd={updatePhotoMusicStart}
                        />
                      </>
                    ) : (
                      <Text style={styles.musicTrimHint}>
                        {musicTrim.trackDuration > 0 && musicTrim.trackDuration <= PHOTO_MUSIC_MAX_SECONDS
                          ? 'This song is shorter than 15s, so the full song plays.'
                          : 'This photo plays the first 15 seconds of the song.'}
                      </Text>
                    )}
                  </View>
                ) : null}
                <ScrollView
                  style={styles.musicList}
                  contentContainerStyle={styles.musicListContent}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator>
                  {soundLoading ? <ActivityIndicator color={SOLID_BLACK} style={styles.musicLoader} /> : null}
                  {!soundLoading && visibleRows.length === 0 ? (
                    <Text style={styles.musicEmpty}>
                      {searchOpen
                        ? soundQuery.trim()
                          ? 'No sounds found.'
                          : 'Type a song or artist to search.'
                        : soundTab === 'favorites'
                          ? 'No saved music yet.'
                          : soundTab === 'recent'
                            ? 'No recent music yet.'
                            : 'No music found.'}
                    </Text>
                  ) : null}
                  {visibleRows.map((track) => {
                    const playing = previewId === track.id;
                    const favourite = savedIds.includes(track.id);
                    const chosen = music?.id === track.id;
                    return (
                      <View key={`${searchOpen ? 'search' : soundTab}-${track.id}`} style={[styles.musicRow, chosen && styles.musicRowChosen]}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Use ${track.title}`}
                          onPress={() => chooseSound(track)}
                          style={styles.musicArtworkButton}>
                          {track.artworkUrl ? (
                            <Image source={{ uri: track.artworkUrl }} style={[styles.musicArtwork, playing && styles.musicArtworkPlaying]} contentFit="cover" />
                          ) : (
                            <View style={[styles.musicArtwork, styles.musicArtworkFallback, playing && styles.musicArtworkPlaying]}>
                              <Ionicons name="musical-note" size={22} color={SOLID_BLACK} />
                            </View>
                          )}
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${playing ? 'Stop' : 'Play'} ${track.title}`}
                          accessibilityState={{ selected: playing }}
                          onPress={() => void togglePreview(track)}
                          style={styles.musicInfo}>
                          <TrackTexts
                            playing={playing}
                            color={colors.danger}
                            title={track.title}
                            meta={`${track.artist} · ${formatTrackTime(track.durationSec)}`}
                            styles={styles}
                          />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={favourite ? `Remove ${track.title} from favorites` : `Save ${track.title} to favorites`}
                          onPress={() => useMusicStore.getState().toggleSave(track.id, track)}
                          style={styles.musicSaveButton}>
                          <Ionicons name={favourite ? 'bookmark' : 'bookmark-outline'} size={24} color={SOLID_BLACK} />
                        </Pressable>
                      </View>
                    );
                  })}
                </ScrollView>
              </>
            ) : (
              <View>
                <View style={styles.volumeHeader}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Done, apply volume"
                    onPress={applyVolumes}
                    style={styles.volumeDone}>
                    <Text style={styles.volumeDoneLabel}>Done</Text>
                  </Pressable>
                </View>
                <View style={styles.volumePage}>
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelRow}>
                      <Ionicons name="mic-outline" size={22} color={SOLID_BLACK} />
                      <Text style={styles.volumeLabel}>Original</Text>
                    </View>
                    <CustomSlider
                      pill
                      value={draftVideoVolume * 100}
                      min={0}
                      max={100}
                      fillColor={colors.danger}
                      onChangeEnd={(value) => setDraftVideoVolume(Math.round(value) / 100)}
                    />
                  </View>
                  <View style={styles.volumeRow}>
                    <View style={styles.volumeLabelRow}>
                      <Ionicons name="musical-note" size={22} color={SOLID_BLACK} />
                      <Text style={styles.volumeLabel}>Sound</Text>
                    </View>
                    <CustomSlider
                      pill
                      value={draftMusicVolume * 100}
                      min={0}
                      max={100}
                      fillColor={colors.danger}
                      onChangeEnd={(value) => setDraftMusicVolume(Math.round(value) / 100)}
                    />
                  </View>
                  {music ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Remove music" onPress={removeSound} style={styles.musicRemove}>
                      <Text style={styles.musicRemoveText}>Remove music</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            )}
            {soundView === 'list' ? (
            <View style={styles.musicFooter}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={originalOn ? 'Pause original sound' : 'Play original sound'}
                accessibilityState={{ selected: originalOn, disabled: clip.type !== 'video' }}
                onPress={toggleSheetOriginal}
                disabled={clip.type !== 'video'}
                style={[styles.musicFooterButton, clip.type !== 'video' && styles.musicFooterButtonDisabled]}>
                <Ionicons name={originalOn ? 'mic' : 'mic-outline'} size={25} color={SOLID_BLACK} />
                <Text style={[styles.musicFooterLabel, originalOn && styles.musicFooterLabelActive]}>Original</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={sheetSoundOn ? 'Pause selected sound' : 'Play selected sound'}
                accessibilityState={{ selected: sheetSoundOn }}
                onPress={toggleSheetSound}
                style={styles.musicFooterButton}>
                <Ionicons name={sheetSoundOn ? 'musical-notes' : 'musical-notes-outline'} size={25} color={SOLID_BLACK} />
                <Text style={[styles.musicFooterLabel, sheetSoundOn && styles.musicFooterLabelActive]}>Sound</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Volume"
                onPress={() => {
                  // A song that is playing when Volume opens becomes the chosen sound.
                  const playingTrack = previewTrackRef.current;
                  if (playingTrack) {
                    void stopPreview();
                    applySound(playingTrack);
                  } else {
                    void stopPreview();
                  }
                  setSheetSoundOn(false);
                  setDraftVideoVolume(videoVolume);
                  setDraftMusicVolume(musicVolume);
                  setSoundView('volume');
                }}
                style={styles.musicFooterButton}>
                <Ionicons name="volume-high" size={25} color={SOLID_BLACK} />
                <Text style={styles.musicFooterLabel}>Volume</Text>
              </Pressable>
            </View>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Full-screen text screen, opened by the Text button or by tapping a text. */}
      {textEditing && selectedText ? (
        <View style={styles.textScreen}>
          <View style={styles.textScreenTop}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setTextEditing(false)} style={styles.iconButton}>
              <Text style={styles.iconLabel}>‹</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={() => setTextEditing(false)} style={styles.textDone}>
              <Text style={styles.postLabel}>Done</Text>
            </Pressable>
          </View>
          <TextInput
            autoFocus
            value={selectedText.text}
            onChangeText={(value) => updateText(selectedText.id, { text: value })}
            placeholder="Type something…"
            placeholderTextColor={colors.textMuted}
            maxLength={120}
            style={[styles.textScreenInput, { color: selectedText.color }]}
          />
          <View style={styles.textScreenTools}>
            {TEXT_FONTS.map((font) => (
              <Pressable
                key={font}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedText.font === font }}
                onPress={() => updateText(selectedText.id, { font })}
                style={[styles.chip, selectedText.font === font && styles.chipSelected]}>
                <Text style={styles.chipLabel}>{font}</Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: selectedText.background }}
              onPress={() => updateText(selectedText.id, { background: !selectedText.background })}
              style={[styles.chip, selectedText.background && styles.chipSelected]}>
              <Text style={styles.chipLabel}>Background</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {TEXT_COLORS.map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={`Text colour ${color}`}
                accessibilityState={{ selected: selectedText.color === color }}
                onPress={() => updateText(selectedText.id, { color })}
                style={[styles.colorDot, { backgroundColor: color }, selectedText.color === color && styles.colorDotSelected]}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Story-only share buttons: Your Story and Close Friends. Never shown in the feed editor. */}
      {storyMode && step === 'edit' && !drawing && !textEditing && !captionsOpen && !voiceOpen && !coverOpen ? (
        <View style={styles.storyShareBar}>
          {clip.type === 'video' && error ? <Text style={styles.error}>{error}</Text> : null}
          {clip.type === 'video' && busy ? (
            <View style={styles.progressRow}>
              <ActivityIndicator color={colors.text} />
              <Text style={styles.progressLabel}>
                {progress?.label} {Math.round(progress?.value ?? 0)}%
              </Text>
            </View>
          ) : null}
          {clip.type === 'video' && notice ? <Text style={styles.storyShareNotice}>{notice}</Text> : null}
          <View style={styles.storyShareRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Your Story"
              onPress={() => void postStory('EVERYONE')}
              disabled={busy}
              style={styles.yourStoryButton}>
              <Ionicons name="person-add-outline" size={20} color={colors.onAccent} />
              <Text style={styles.yourStoryLabel}>Your Story</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Friends"
              onPress={() => void postStory('CLOSE_FRIENDS')}
              disabled={busy}
              style={styles.closeFriendsButton}>
              <View style={styles.starCircle}>
                <Ionicons name="star" size={15} color="#2ECC71" />
              </View>
              <Text style={styles.closeFriendsLabel}>Close Friends</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Trash zone, bottom centre, while an overlay is dragged. */}
      {dragging ? (
        <View pointerEvents="none" style={[styles.trashZone, { height: TRASH_ZONE_HEIGHT }]}>
          <View style={styles.trashTarget}>
            <Text style={styles.trashLabel}>🗑 Drop to delete</Text>
          </View>
        </View>
      ) : null}
    </View>
    </View>
  );
}

/** One tool on the right rail: the label sits to the left of a round icon, as in TikTok. */
/** The clips on the timeline as blocks sized by their length, with the playhead over them. */
function TimelineStrip({ clips, speed, total, playhead }: { clips: EditorClip[]; speed: number; total: number; playhead: number }) {
  const colors = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const position = total > 0 ? Math.min(100, (playhead / total) * 100) : 0;
  return (
    <View style={styles.timelineTrack}>
      {clips.map((item, index) => {
        const share = total > 0 ? (clipOutputDuration(item, speed) / total) * 100 : 0;
        return (
          <View key={`${item.uri}-${index}`} style={[styles.timelineClip, { width: `${share}%` as never }]}>
            <Text style={styles.timelineClipLabel} numberOfLines={1}>
              {item.type === 'photo' ? `Photo ${index + 1}` : `Video ${index + 1}`}
            </Text>
          </View>
        );
      })}
      <View pointerEvents="none" style={[styles.timelinePlayhead, { left: `${position}%` as never }]} />
    </View>
  );
}

function RailButton({
  label,
  icon,
  onPress,
  disabled,
  selected,
  accessibilityLabel,
}: {
  label: string;
  icon: string;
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
      style={[styles.railRow, disabled && styles.toolDisabled]}>
      <View style={[styles.railIcon, selected && styles.chipSelected]}>
        <Text style={styles.railGlyph}>{icon}</Text>
      </View>
      <Text style={styles.railLabel}>{label}</Text>
    </Pressable>
  );
}

function GridTool({
  styles,
  label,
  icon,
  onPress,
  disabled,
}: {
  styles: EditorStyles;
  label: string;
  icon: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={styles.gridItem}>
      <View style={styles.gridCircle}>
        <Text style={styles.gridIcon}>{icon}</Text>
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
      style={[styles.tool, selected && styles.chipSelected, disabled && styles.toolDisabled]}>
      <Text style={styles.toolLabel}>{label}</Text>
    </Pressable>
  );
}

type EditorStyles = ReturnType<typeof makeStyles>;

function makeStyles(colors: ThemeColors, inset: { top: number; bottom: number } = { top: 0, bottom: 0 }) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    root: { flex: 1, backgroundColor: colors.background, justifyContent: 'space-between' },
    message: { color: colors.text, textAlign: 'center', marginTop: 120, fontSize: 16 },
    textButton: { alignSelf: 'center', marginTop: 16, minHeight: TOUCH, justifyContent: 'center' },
    textButtonLabel: { color: colors.accent, fontSize: 16, fontWeight: '600' },
    topBar: { height: 56 + inset.top, paddingTop: inset.top, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    topSpacer: { width: TOUCH, height: TOUCH },
    topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    publishButton: { minHeight: TOUCH, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    postRow: { flexDirection: 'row', gap: 8 },
    postHalf: { flex: 1 },
    photoBarStory: { paddingBottom: 10 },
    // Story mode adds the share bar under the editor stack: keep the stack at the bottom, above it.
    bottomStackStory: { paddingBottom: 0, marginTop: 'auto' },
    storyShareBar: { gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: inset.bottom + 10, backgroundColor: colors.background },
    storyShareRow: { flexDirection: 'row', gap: 10 },
    storyShareNotice: { color: colors.textMuted, fontSize: 12 },
    filtersSheetStory: { bottom: 66 + inset.bottom },
    yourStoryButton: { flex: 1, minHeight: TOUCH, borderRadius: radius.pill, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    yourStoryLabel: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
    closeFriendsButton: { flex: 1, minHeight: TOUCH, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    closeFriendsLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
    starCircle: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    soundButton: { maxWidth: '70%', minHeight: TOUCH, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    soundPill: { flexDirection: 'row', paddingHorizontal: 0 },
    soundMuteButton: { width: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
    soundNameButton: { minHeight: TOUCH, justifyContent: 'center', paddingLeft: 2, paddingRight: 16, flexShrink: 1 },
    soundLabel: { color: SOLID_BLACK, fontSize: 15, fontWeight: '600' },

    bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 80, paddingHorizontal: 16, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: colors.scrim },
    postWide: { minHeight: TOUCH, borderRadius: radius.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    drawBar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 10, backgroundColor: colors.scrim },
    drawBarFlow: { padding: 16, paddingBottom: 16 + inset.bottom, gap: 10, backgroundColor: colors.scrim },
    photoStage: { flex: 1, alignItems: 'center', justifyContent: 'center', width: '100%' },
    photoPage: { alignItems: 'center', justifyContent: 'center' },
    carouselDots: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
    carouselDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.55)' },
    carouselDotActive: { backgroundColor: colors.accent },
    // Web: stop the browser's own pinch zoom so the two-finger gesture only resizes the photo.
    photoFrame: {
      overflow: 'hidden',
      backgroundColor: colors.mediaBackground,
      ...(Platform.OS === 'web' ? ({ touchAction: 'none' } as unknown as { touchAction: string }) : {}),
    },
    postPanelFlow: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 + inset.bottom, gap: 10, backgroundColor: colors.scrim },
    // The keyboard already covers the bottom safe area, so the lifted panel needs no extra inset.
    panelLifted: { paddingBottom: 16 },
    photoBar: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10 + inset.bottom, gap: 8, backgroundColor: colors.background },
    ratioRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    ratioChip: { minHeight: 36, minWidth: TOUCH, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
    ratioChipSelected: { backgroundColor: colors.accent },
    ratioChipLabel: { color: colors.text, fontSize: 13, fontWeight: '700' },
    ratioChipLabelSelected: { color: colors.onAccent },
    swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'center' },
    swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.overlaySurface },
    swatchSelected: { borderWidth: 3, borderColor: colors.accent },
    filtersSheet: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 12, backgroundColor: colors.surface },
    filterHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    filterTile: { width: TOUCH * 1.5, alignItems: 'center', gap: 6 },
    filterThumb: { width: TOUCH * 1.5, height: TOUCH * 1.5, borderRadius: TOUCH * 0.75, overflow: 'hidden', backgroundColor: colors.overlayFill, borderWidth: 3, borderColor: 'transparent' },
    filterThumbSelected: { borderColor: colors.accent },
    filterName: { color: colors.textMuted, fontSize: 12 },
    soundSheet: { maxHeight: '80%', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 + inset.bottom, gap: 12, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, backgroundColor: colors.surface },
    musicScrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
    musicSheet: { height: '64%', maxHeight: '72%', minHeight: 360, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: SOLID_WHITE, paddingTop: 8, overflow: 'hidden' },
    volumeSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: SOLID_WHITE, paddingTop: 8, paddingBottom: inset.bottom + 24, overflow: 'hidden' },
    musicHandle: { alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: '#D1D1D1', marginBottom: 4 },
    musicHeaderRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: CHIP_GREY },
    musicTabsScroll: { flex: 1 },
    musicTabRow: { paddingHorizontal: 16, alignItems: 'center', gap: 18 },
    musicTab: { minHeight: TOUCH, paddingHorizontal: 2, justifyContent: 'center', alignItems: 'center' },
    musicTabLabel: { color: SHEET_MUTED, fontSize: 17, fontWeight: '600' },
    musicTabLabelActive: { color: SOLID_BLACK, fontWeight: '800' },
    musicTabUnderline: { position: 'absolute', bottom: 4, height: 3, width: '100%', borderRadius: 2, backgroundColor: SOLID_BLACK },
    musicSearchButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
    musicSearchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 12, minHeight: 44, borderRadius: 12, backgroundColor: CHIP_GREY },
    musicSearchInput: { flex: 1, minHeight: 44, color: SOLID_BLACK, fontSize: 15 },
    musicError: { color: '#D92D20', fontSize: 13, paddingHorizontal: 16, paddingTop: 8 },
    musicTrim: { marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#F5F5F5', gap: 8 },
    musicTrimRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    musicTrimTitle: { color: SOLID_BLACK, fontSize: 14, fontWeight: '700' },
    musicTrimMeta: { color: SHEET_MUTED, fontSize: 13, fontWeight: '600' },
    musicTrimHint: { color: SHEET_MUTED, fontSize: 12 },
    musicLoader: { marginTop: 24 },
    musicList: { flex: 1 },
    musicListContent: { paddingBottom: 12 },
    musicEmpty: { color: SHEET_MUTED, fontSize: 14, textAlign: 'center', padding: 24 },
    musicRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 64 },
    musicRowChosen: { backgroundColor: '#F5F5F5' },
    musicArtworkButton: { width: 52, height: 52, borderRadius: 8, overflow: 'hidden' },
    musicArtwork: { width: 52, height: 52, borderRadius: 8, backgroundColor: CHIP_GREY },
    musicArtworkFallback: { alignItems: 'center', justifyContent: 'center' },
    musicArtworkPlaying: { borderWidth: 2, borderColor: colors.danger },
    musicInfo: { flex: 1, minHeight: TOUCH, justifyContent: 'center', gap: 3 },
    musicTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    musicTitle: { flexShrink: 1, color: SOLID_BLACK, fontSize: 16, fontWeight: '700' },
    musicMeta: { color: SOLID_BLACK, fontSize: 13 },
    musicSaveButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
    musicFooter: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: CHIP_GREY, backgroundColor: SOLID_WHITE, paddingBottom: inset.bottom + 4 },
    musicFooterButton: { flex: 1, minHeight: TOUCH + 8, alignItems: 'center', justifyContent: 'center', gap: 4 },
    musicFooterButtonDisabled: { opacity: 0.4 },
    musicFooterLabel: { color: SOLID_BLACK, fontSize: 14, fontWeight: '500' },
    musicFooterLabelActive: { fontWeight: '600' },
    volumeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
    volumeDone: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
    volumeDoneLabel: { color: SOLID_BLACK, fontSize: 18, fontWeight: '500' },
    volumePage: { paddingHorizontal: 16, paddingTop: 8, gap: 22 },
    volumeRow: { gap: 10 },
    volumeLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
    volumeLabel: { color: SOLID_BLACK, fontSize: 17, fontWeight: '500' },
    musicRemove: { alignSelf: 'flex-start', minHeight: TOUCH, justifyContent: 'center' },
    musicRemoveText: { color: SOLID_BLACK, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
    soundList: { flexShrink: 1 },
    soundListContent: { gap: 8 },
    soundRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, borderRadius: radius.md },
    soundText: { flex: 1, gap: 2 },
    soundSelected: { gap: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.overlayFill },
    voiceCenter: { alignItems: 'center', gap: 12 },
    voiceTimer: { color: colors.text, fontSize: 28, fontWeight: '700' },
    voiceProgressTrack: { width: '80%', height: 6, borderRadius: 3, backgroundColor: colors.overlayFill, overflow: 'hidden' },
    voiceProgressFill: { height: '100%', backgroundColor: colors.accent },
    recordButton: { width: TOUCH * 1.5, height: TOUCH * 1.5, borderRadius: TOUCH * 0.75, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
    recordButtonActive: { borderWidth: 4, borderColor: colors.text },
    recordLabel: { color: colors.text, fontSize: 24 },
    captionEditor: { gap: 12, paddingBottom: 24 },
    timelineTrack: { height: 90, flexDirection: 'row', borderRadius: 8, overflow: 'hidden', backgroundColor: colors.overlayFill },
    timelineClip: { height: '100%', justifyContent: 'center', paddingHorizontal: 6, borderRightWidth: 2, borderRightColor: colors.background, backgroundColor: colors.overlaySurface },
    timelineClipLabel: { color: colors.textMuted, fontSize: 11 },
    timelinePlayhead: { position: 'absolute', top: 0, bottom: 0, width: 3, backgroundColor: colors.accent },
    visualPanel: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    editTabRow: { height: 48, flexDirection: 'row' },
    editTab: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
    editTabSelected: { borderBottomWidth: 2, borderBottomColor: colors.accent },
    editTabLabel: { color: colors.overlayMuted, fontSize: 13, fontWeight: '600' },
    editTabLabelSelected: { color: colors.overlayText },
    keepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
    checkBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
    checkBoxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    checkMark: { color: colors.text, fontSize: 16, fontWeight: '700' },
    coverPreview: { alignSelf: 'center', borderRadius: radius.md, overflow: 'hidden' },
    sheetScrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
    sheetBackdrop: { flex: 1 },
    sheet: { padding: 20, gap: 12, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, backgroundColor: colors.overlaySurface },
    sheetTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
    sheetText: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
    iconButton: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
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
    topPrimaryLabel: { color: SOLID_BLACK, fontSize: 15, fontWeight: '700' },
    postWideLabel: { color: SOLID_BLACK, fontSize: 15, fontWeight: '700' },
    postCaption: { color: SOLID_BLACK, minHeight: 56, maxHeight: 120, fontSize: 15, padding: 12, borderRadius: radius.md, backgroundColor: SOLID_WHITE },
    postChip: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: CHIP_GREY },
    postChipSelected: { backgroundColor: colors.accent },
    postChipLabel: { color: SOLID_BLACK, fontSize: 13, fontWeight: '600' },
    postBusy: { minHeight: TOUCH, minWidth: TOUCH, alignItems: 'center', justifyContent: 'center' },
    rightTools: { position: 'absolute', right: 12, gap: 12, alignItems: 'flex-end' },
    railRow: { alignItems: 'center', gap: 2 },
    railLabel: { color: colors.overlayText, fontSize: 11, fontWeight: '600', backgroundColor: colors.overlaySurface, paddingHorizontal: 6, borderRadius: radius.pill, overflow: 'hidden', textShadowColor: colors.overlayScrim, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
    railIcon: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: colors.overlaySurface, alignItems: 'center', justifyContent: 'center' },
    railGlyph: { color: colors.overlayText, fontSize: 18, fontWeight: '700', textShadowColor: colors.overlayScrim, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
    sliderRow: { gap: 6 },
    textScreen: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.background, paddingTop: inset.top + 8, paddingHorizontal: 16, paddingBottom: inset.bottom + 16, justifyContent: 'space-between' },
    textScreenTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    textDone: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 12 },
    textScreenInput: { fontSize: 28, fontWeight: '700', textAlign: 'center', minHeight: 120 },
    textScreenTools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
    colorDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' },
    colorDotSelected: { borderColor: colors.text },
    sectionLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
    tool: { minWidth: TOUCH, minHeight: TOUCH, paddingHorizontal: 8, borderRadius: radius.pill, backgroundColor: colors.overlaySurface, alignItems: 'center', justifyContent: 'center' },
    toolDisabled: { opacity: 0.4 },
    toolLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
    bottomStack: { backgroundColor: colors.overlaySurface, paddingBottom: inset.bottom },
    contentPanel: { minHeight: 64, flexGrow: 0 },
    contentRow: { minHeight: 64, alignItems: 'center', gap: 8, paddingHorizontal: 12 },
    trimReadout: { color: colors.overlayText, fontSize: 13, fontWeight: '600' },
    timelineWrap: { height: 90 },
    gridRow: { flexDirection: 'row', flexWrap: 'wrap' },
    gridItem: { width: '25%', alignItems: 'center', paddingVertical: 8 },
    gridCircle: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.overlayFill, alignItems: 'center', justifyContent: 'center' },
    gridIcon: { color: colors.text, fontSize: 18, fontWeight: '700' },
    gridLabel: { color: colors.text, fontSize: 12, fontWeight: '600', marginTop: 6 },
    bottomPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 + inset.bottom, gap: 10, backgroundColor: colors.scrim },
    strip: { gap: 8, alignItems: 'center' },
    emojiButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.overlayFill },
    emojiLabel: { fontSize: 26 },
    filterPanel: { gap: 8 },
    clipChip: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.overlayFill },
    trimRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    trimLabel: { color: colors.text, fontSize: 13 },
    hint: { color: colors.textMuted, fontSize: 12 },
    textEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    textField: { flex: 1, color: colors.text, minHeight: TOUCH, fontSize: 15, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.overlayFill },
    caption: { color: colors.text, minHeight: 56, maxHeight: 120, fontSize: 15, padding: 12, borderRadius: radius.md, backgroundColor: colors.overlayFill },
    audienceRow: { flexDirection: 'row', gap: 8 },
    chip: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.overlayFill },
    chipSelected: { backgroundColor: colors.accent },
    chipLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
    chipLabelSelected: { color: colors.text },
    error: { color: colors.danger, fontSize: 13 },
    progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
    progressLabel: { color: colors.text, fontSize: 14 },
    captureLayer: { position: 'absolute', left: 0, top: 0, width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT, backgroundColor: 'transparent' },
    photoCaptureLayer: { position: 'absolute', left: 0, top: 0 },
    trashZone: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.scrim },
    trashTarget: { minHeight: TOUCH, paddingHorizontal: 20, borderRadius: radius.pill, backgroundColor: colors.danger, justifyContent: 'center' },
    trashLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
  });
}
