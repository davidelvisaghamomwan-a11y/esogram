/**
 * TikTok-style media editor. Opened from the Create flow for videos, one photo,
 * or several photos (a carousel). Keeps its timeline in useEditorStore.
 *
 * Edit step: a top bar (close, Add sound), a vertical tool rail on the right
 * (Text, Sticker, Filter, Speed, Split, Delete), a bottom panel (text and sticker
 * editing, the filter and sticker pickers, the clip strip, trim), a bottom bar
 * (Your Story, Save, Next) and a trash zone at the bottom centre while an overlay
 * is being dragged. Post step (Next): caption, audience and Post.
 *
 * Videos post through publishVideoReel; a timeline with edits is rendered first.
 * Photos and carousels post through publishSinglePhotoPost: each slide is drawn
 * with its filter, text and stickers and captured as one image.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio, ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { captureRef } from 'react-native-view-shot';
import * as ImagePicker from 'expo-image-picker';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { publishSinglePhotoPost } from '@/lib/media/publishPost';
import { buildEditorData, type CaptionItem, type DrawStroke, type MusicChoice } from './editorData';
import { fetchGlobalTracks, MUSIC_UNAVAILABLE, type AudioTrack } from '@/lib/globalMusic';
import { getAudiusStreamUrl } from '@/lib/audius';
import { useMusicStore } from '@/store/musicStore';
import { publishVideoReel } from '@/lib/media/publishReel';
import { preparePostMedia } from '@/lib/media/postPhoto';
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
/** Where Save draft keeps the last draft on this device. */
const DRAFT_KEY = 'esogram.editor-draft';
/** A voiceover is at most a minute, and never longer than the video. */
const VOICE_MAX_SECONDS = 60;
const SOUND_TABS: { id: 'forYou' | 'favorites'; label: string }[] = [
  { id: 'forYou', label: 'For you' },
  { id: 'favorites', label: 'Favorites' },
];

export type TikTokStyleEditorProps = {
  assets: MediaAsset[];
  /** Speed chosen on the camera (0.5, 1 or 2). Used only when the timeline starts. */
  initialSpeed?: number;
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

export default function TikTokStyleEditor({ assets, initialSpeed = 1, onClose, onPosted }: TikTokStyleEditorProps) {
  const colors = useTheme();
  const { top: insetTop, bottom: insetBottom } = useSafeAreaInsets();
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
  const [playing, setPlaying] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<PostAudience>('EVERYONE');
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
  const [soundTab, setSoundTab] = useState<'forYou' | 'favorites'>('forYou');
  const [soundQuery, setSoundQuery] = useState('');
  const [soundRows, setSoundRows] = useState<AudioTrack[]>([]);
  const [soundLoading, setSoundLoading] = useState(false);
  const [soundError, setSoundError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [music, setMusic] = useState<MusicChoice | null>(null);
  const [musicVolume, setMusicVolume] = useState(1);
  const [videoVolume, setVideoVolume] = useState(1);
  const previewSound = useRef<Audio.Sound | null>(null);
  const savedIds = useMusicStore((state) => state.savedIds);
  const savedTracks = useMusicStore((state) => state.savedTracks);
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
  const totalSeconds = timelineDuration(clips, speed);
  const clipSeconds = clip ? clipOutputDuration(clip, speed) : 0;
  const busy = progress !== null;
  const selectedText = selection?.kind === 'text' ? texts.find((item) => item.id === selection.id) : undefined;
  const slide = clip?.type === 'photo' ? photoSlideSpan(clips, currentClip, speed) : null;
  const layer = filterLayer(filter, filterIntensity);
  // The chosen reel effect, or null for None. Drawn over the picture or video and baked into the export.
  const activeEffect = effectId === 'normal' ? null : findReelEffect(effectId);

  // Photo canvas: the whole photo by default, or the chosen shape (1:1, 4:5 or 9:16).
  const photoOriginalRatio = clip?.width && clip?.height ? clip.width / clip.height : 4 / 5;
  const photoRatioValue =
    photoRatio === 'original' ? photoOriginalRatio : PHOTO_RATIOS.find((item) => item.id === photoRatio)?.value ?? 4 / 5;
  const photoBottomAllowance = step === 'post' ? 230 : 150;
  const photoStageHeight = Math.max(160, screenHeight - (56 + insetTop) - (photoBottomAllowance + insetBottom));
  const photoFrameWidth = Math.min(screenWidth, photoStageHeight * photoRatioValue);
  const photoFrameHeight = photoFrameWidth / photoRatioValue;
  const activePhotoTransform = (clip && photoTransforms[clip.id]) || DEFAULT_PHOTO_TRANSFORM;
  const drawWidth = clip?.type === 'photo' ? photoFrameWidth : screenWidth;
  const drawHeight = clip?.type === 'photo' ? photoFrameHeight : screenHeight;

  // Two-finger pinch and move on a photo: resize and place the picture inside its frame.
  const photoPan = useRef({
    width: 0,
    height: 0,
    busy: false,
    clipId: '',
    transform: DEFAULT_PHOTO_TRANSFORM,
    scale: 1,
    x: 0,
    y: 0,
    dist: 0,
    mx: 0,
    my: 0,
  });
  photoPan.current.width = photoFrameWidth;
  photoPan.current.height = photoFrameHeight;
  photoPan.current.busy = busy;
  photoPan.current.clipId = clip?.id ?? '';
  photoPan.current.transform = activePhotoTransform;

  const photoPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2 && !photoPan.current.busy,
        onMoveShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2 && !photoPan.current.busy,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          photoPan.current.scale = photoPan.current.transform.scale;
          photoPan.current.x = photoPan.current.transform.x;
          photoPan.current.y = photoPan.current.transform.y;
          photoPan.current.dist = 0;
        },
        onPanResponderMove: (event) => {
          const state = photoPan.current;
          const touches = event.nativeEvent.touches;
          if (touches.length < 2) return;
          const a = touches[0];
          const b = touches[1];
          const dist = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
          const mx = (a.pageX + b.pageX) / 2;
          const my = (a.pageY + b.pageY) / 2;
          if (state.dist === 0) {
            // First move of the pinch: remember where the two fingers started.
            state.dist = dist || 1;
            state.mx = mx;
            state.my = my;
            return;
          }
          const scale = Math.min(6, Math.max(1, state.scale * (dist / state.dist)));
          // Keep the picture covering the whole frame: no empty background at the edges.
          const max = (scale - 1) / 2;
          const x = Math.min(max, Math.max(-max, state.x + (mx - state.mx) / Math.max(1, state.width)));
          const y = Math.min(max, Math.max(-max, state.y + (my - state.my) / Math.max(1, state.height)));
          const next = { scale, x, y };
          state.transform = next;
          state.scale = scale;
          state.x = x;
          state.y = y;
          state.dist = dist || 1;
          state.mx = mx;
          state.my = my;
          const id = state.clipId;
          if (id) setPhotoTransforms((previous) => ({ ...previous, [id]: next }));
        },
        onPanResponderRelease: () => {
          photoPan.current.dist = 0;
        },
        onPanResponderTerminate: () => {
          photoPan.current.dist = 0;
        },
      }),
    []
  );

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

  const post = useCallback(async () => {
    if (!picked.length || busy) return;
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
          const uri = await capturePhoto(
            <StaticFrame
              uri={slideClip.uri}
              layer={stateLayer}
              strokes={strokes}
              texts={overlaysIn(state.texts, span).filter((item) => item.text.trim())}
              stickers={overlaysIn(state.stickers, span)}
              captions={overlaysIn(captions, span).filter((item) => item.text.trim())}
              effect={activeEffect}
              imageTransform={photoTransforms[slideClip.id] ?? DEFAULT_PHOTO_TRANSFORM}
              width={slideFrameWidth}
              height={slideFrameHeight}
            />,
            slideFrameWidth,
            slideFrameHeight,
            exportWidth,
            exportHeight
          );
          frames.push({ uri, type: 'image', width: exportWidth, height: exportHeight });
        }
        if (controller.signal.aborted) return;
        await publishSinglePhotoPost({
          media: frames.length === 1 ? frames[0] : frames,
          caption,
          tags: [],
          location: null,
          music: music
            ? { id: music.id, title: music.title, artist: music.artist, startTime: music.startTime, trackDuration: music.trackDuration }
            : null,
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
  }, [audience, busy, cover, coverColor, coverText, capturePhoto, caption, captureCoverVideo, captureOverlay, music, musicVolume, onPosted, photoRatio, photoRatioValue, photoStageHeight, photoTransforms, picked, screenHeight, screenWidth, strokes, videoVolume, voiceover, captions, activeEffect, keepOriginalSound, transitionId]);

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
    const sound = previewSound.current;
    previewSound.current = null;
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
      try {
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: false });
        const { sound } = await Audio.Sound.createAsync({ uri: getAudiusStreamUrl(track.id) }, { shouldPlay: true });
        previewSound.current = sound;
        setPreviewId(track.id);
        sound.setOnPlaybackStatusUpdate((status) => {
          if (status.isLoaded && status.didJustFinish) void stopPreview();
        });
      } catch {
        setSoundError('Could not play this song. Try again.');
      }
    },
    [previewId, stopPreview]
  );

  const closeSounds = useCallback(() => {
    void stopPreview();
    setSoundOpen(false);
  }, [stopPreview]);

  const chooseSound = useCallback(
    (track: AudioTrack) => {
      void stopPreview();
      setMusic({ id: track.id, title: track.title, artist: track.artist, startTime: 0, trackDuration: track.durationSec });
      useMusicStore.getState().remember(track.id);
      setSoundOpen(false);
    },
    [stopPreview]
  );

  const removeSound = useCallback(() => {
    void stopPreview();
    setMusic(null);
  }, [stopPreview]);

  // Trending tracks, or search results, load while the sheet is open on For you.
  useEffect(() => {
    if (!soundOpen || soundTab !== 'forYou') return;
    let active = true;
    const query = soundQuery.trim();
    setSoundLoading(true);
    setSoundError(null);
    const timer = setTimeout(() => {
      fetchGlobalTracks(query)
        .then((rows) => {
          if (active) setSoundRows(rows);
        })
        .catch(() => {
          if (active) setSoundError(MUSIC_UNAVAILABLE);
        })
        .finally(() => {
          if (active) setSoundLoading(false);
        });
    }, query ? 350 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [soundOpen, soundTab, soundQuery]);

  const favoriteTracks = useMemo(
    () =>
      savedIds
        .map((id) => libraryTracks.find((track) => track.id === id) ?? savedTracks[id])
        .filter((track): track is AudioTrack => Boolean(track)),
    [libraryTracks, savedIds, savedTracks]
  );

  const visibleRows = useMemo(() => {
    if (soundTab === 'forYou') return soundRows;
    const query = soundQuery.trim().toLowerCase();
    return favoriteTracks.filter(
      (track) => !query || track.title.toLowerCase().includes(query) || track.artist.toLowerCase().includes(query)
    );
  }, [favoriteTracks, soundQuery, soundRows, soundTab]);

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

  const saveDraft = useCallback(async () => {
    setError(null);
    setNotice(null);
    try {
      const draft = {
        version: 1,
        savedAt: new Date().toISOString(),
        media: picked.map((asset) => ({ uri: asset.uri, type: asset.type, width: asset.width, height: asset.height, duration: asset.duration })),
        caption,
        audience,
        editorData: buildEditorData({ ...useEditorStore.getState(), drawings: strokes, music, musicVolume, videoVolume, voiceover, captions, effect: activeEffect, transition: transitionId }),
      };
      await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      setNotice('Draft saved on this device.');
    } catch {
      setError('Could not save the draft.');
    }
  }, [audience, caption, music, musicVolume, picked, strokes, videoVolume, voiceover, captions, activeEffect, transitionId]);

  // Your Story posts the first photo as it was picked: no text, stickers or filter yet.
  const postStory = useCallback(async () => {
    setError(null);
    setNotice(null);
    const first = picked[0];
    if (!first || first.type !== 'photo') {
      setError('Only a photo can go to your story for now.');
      return;
    }
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setProgress({ value: 10, label: 'Preparing photo' });
    try {
      const prepared = await preparePostMedia({ uri: first.uri, type: 'image', width: first.width, height: first.height, duration: 0 });
      const invalid = validateMedia(prepared);
      if (invalid) throw new Error('Choose a photo under 8 MB.');
      setProgress({ value: 40, label: 'Uploading photo' });
      const optimized = await optimizeMedia(prepared, DEFAULT_QUALITY, { signal: controller.signal });
      const uploaded = await uploadMedia(optimized.media, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setProgress({ value: 90, label: 'Publishing story' });
      const row = await createStory({
        media_type: 'IMAGE',
        media_key: uploaded.key,
        media_url: uploaded.url,
        audience: audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE',
      });
      if (!row) throw new Error('Could not post your story.');
      setProgress(null);
      onPosted();
    } catch (cause) {
      setProgress(null);
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Could not post your story.');
    } finally {
      abortRef.current = null;
    }
  }, [audience, onPosted, picked]);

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
  const coverPreviewWidth = Math.round(screenWidth * 0.5);
  // How far into the track the clip can start, so the clip still fits inside it.
  const maxSoundStart = music ? Math.max(0, (music.trackDuration ?? 0) - totalSeconds) : 0;
  const visibleStickers = stickers.filter(isVisible);
  const clipName = (type: string) => (type === 'photo' ? 'Photo' : 'Clip');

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
    <View style={styles.root}>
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={music ? `Change sound, ${music.title}` : 'Add sound'}
            onPress={() => setSoundOpen(true)}
            disabled={busy}
            style={styles.soundButton}>
            <Text style={styles.soundLabel} numberOfLines={1}>
              ♫ {music ? music.title : 'Add sound'}
            </Text>
          </Pressable>
        ) : music ? (
          <View style={styles.soundButton}>
            <Text style={styles.soundLabel} numberOfLines={1}>♫ {music.title}</Text>
          </View>
        ) : (
          <Text style={styles.duration}>{totalSeconds.toFixed(1)}s</Text>
        )}
        {step === 'edit' ? (
          <View style={styles.topActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Save draft" onPress={saveDraft} disabled={busy} style={styles.iconButton}>
              <Text style={styles.iconLabel}>⤓</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={goNext} disabled={busy} style={styles.publishButton}>
              <Text style={styles.topPrimaryLabel}>Next</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Publish" onPress={post} disabled={busy} style={styles.publishButton}>
            <Text style={styles.topPrimaryLabel}>Publish</Text>
          </Pressable>
        )}
      </View>
      ) : null}

      {/* Photo canvas: the chosen shape (1:1, 4:5, 9:16). Pinch with two fingers to resize and move the picture. */}
      {clip.type === 'photo' ? (
        <View style={styles.photoStage} pointerEvents="box-none">
          <View
            style={[styles.photoFrame, { width: photoFrameWidth, height: photoFrameHeight }]}
            {...photoPanResponder.panHandlers}>
            <Image
              source={{ uri: clip.uri }}
              style={[
                StyleSheet.absoluteFill,
                {
                  transform: [
                    { translateX: activePhotoTransform.x * photoFrameWidth },
                    { translateY: activePhotoTransform.y * photoFrameHeight },
                    { scale: activePhotoTransform.scale },
                  ],
                },
              ]}
              contentFit="cover"
            />
            {overlayLayers(photoFrameWidth, photoFrameHeight)}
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
      ) : step === 'edit' ? (
        clip.type === 'photo' ? (
        <View style={styles.photoBar}>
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
                  <Text style={[styles.chipLabel, index === currentClip && styles.chipLabelSelected]}>
                    {clipName(item.type)} {index + 1}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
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
        ) : (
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
        <View style={clip.type === 'photo' ? styles.postPanelFlow : styles.bottomPanel}>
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
            <Pressable accessibilityRole="button" accessibilityLabel="Your Story" onPress={postStory} disabled={busy} style={styles.storyButton}>
              <Text style={styles.storyLabel}>Your Story</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Post to feed" onPress={post} disabled={busy} style={[styles.postWide, styles.postHalf]}>
              <Text style={styles.postWideLabel}>Post to feed</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Edit tabs with the timeline above them: Visual, Sticker, Trans, Split, Time. */}
      {/* Bottom stack in normal flow: tab content (64 px), tabs (48 px), timeline (90 px), then safe-area padding. */}
      {step === 'edit' && !drawing && clips.length > 0 && clip.type === 'video' ? (
        <View style={styles.bottomStack}>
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
          {clips[0]?.type === 'video' ? (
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
        <View style={styles.filtersSheet}>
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
        <View style={styles.filtersSheet}>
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

      {/* Sounds sheet: the Audius catalogue (For you, search) and saved tracks (Favorites). */}
      <Modal visible={soundOpen} transparent animationType="slide" onRequestClose={closeSounds}>
        <View style={styles.sheetScrim}>
          <Pressable style={styles.sheetBackdrop} accessibilityRole="button" accessibilityLabel="Close sounds" onPress={closeSounds} />
          <View style={styles.soundSheet}>
            <View style={styles.filterHeader}>
              <Pressable accessibilityRole="button" accessibilityLabel="Close sounds" onPress={closeSounds} style={styles.iconButton}>
                <Text style={styles.iconLabel}>✕</Text>
              </Pressable>
              <Text style={styles.sheetTitle}>Sounds</Text>
              <View style={{ width: TOUCH }} />
            </View>
            <TextInput
              value={soundQuery}
              onChangeText={setSoundQuery}
              placeholder="Search sounds"
              placeholderTextColor={colors.textMuted}
              autoCorrect={false}
              style={styles.caption}
            />
            <View style={styles.audienceRow}>
              {SOUND_TABS.map((tab) => (
                <Pressable
                  key={tab.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: soundTab === tab.id }}
                  onPress={() => setSoundTab(tab.id)}
                  style={[styles.chip, soundTab === tab.id && styles.chipSelected]}>
                  <Text style={[styles.chipLabel, soundTab === tab.id && styles.chipLabelSelected]}>{tab.label}</Text>
                </Pressable>
              ))}
            </View>
            {soundError ? <Text style={styles.error}>{soundError}</Text> : null}
            <ScrollView style={styles.soundList} contentContainerStyle={styles.soundListContent}>
              {soundLoading ? <ActivityIndicator color={colors.text} /> : null}
              {!soundLoading && visibleRows.length === 0 ? (
                <Text style={styles.hint}>{soundTab === 'favorites' ? 'No favourites yet.' : 'No sounds found.'}</Text>
              ) : null}
              {visibleRows.map((track) => {
                const playing = previewId === track.id;
                const favourite = savedIds.includes(track.id);
                const chosen = music?.id === track.id;
                return (
                  <View key={`${soundTab}-${track.id}`} style={[styles.soundRow, chosen && styles.chipSelected]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${playing ? 'Pause' : 'Play'} ${track.title}`}
                      onPress={() => void togglePreview(track)}
                      style={styles.iconButton}>
                      <Text style={styles.iconLabel}>{playing ? '❚❚' : '▶'}</Text>
                    </Pressable>
                    <View style={styles.soundText}>
                      <Text style={styles.chipLabel} numberOfLines={1}>{track.title}</Text>
                      <Text style={styles.hint} numberOfLines={1}>{track.artist}</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={favourite ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
                      onPress={() => useMusicStore.getState().toggleSave(track.id, track)}
                      style={styles.iconButton}>
                      <Text style={styles.iconLabel}>{favourite ? '■' : '□'}</Text>
                    </Pressable>
                    <ToolButton label="Use" disabled={busy} onPress={() => chooseSound(track)} />
                  </View>
                );
              })}
            </ScrollView>
            {music ? (
              <View style={styles.soundSelected}>
                <View style={styles.filterHeader}>
                  <Text style={styles.sectionLabel} numberOfLines={1}>Selected: {music.title}</Text>
                  <ToolButton label="Remove" onPress={removeSound} />
                </View>
                {maxSoundStart > 0 ? (
                  <View style={styles.sliderRow}>
                    <Text style={styles.sectionLabel}>Start {music.startTime.toFixed(1)}s</Text>
                    <CustomSlider
                      value={music.startTime}
                      min={0}
                      max={maxSoundStart}
                      onChangeEnd={(value) => setMusic((current) => (current ? { ...current, startTime: Math.round(value * 10) / 10 } : current))}
                    />
                  </View>
                ) : null}
                <View style={styles.sliderRow}>
                  <Text style={styles.sectionLabel}>Music volume {Math.round(musicVolume * 100)}</Text>
                  <CustomSlider value={musicVolume * 100} min={0} max={100} onChangeEnd={(value) => setMusicVolume(Math.round(value) / 100)} />
                </View>
                <View style={styles.sliderRow}>
                  <Text style={styles.sectionLabel}>Original volume {Math.round(videoVolume * 100)}</Text>
                  <CustomSlider value={videoVolume * 100} min={0} max={100} onChangeEnd={(value) => setVideoVolume(Math.round(value) / 100)} />
                </View>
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

      {/* Trash zone, bottom centre, while an overlay is dragged. */}
      {dragging ? (
        <View pointerEvents="none" style={[styles.trashZone, { height: TRASH_ZONE_HEIGHT }]}>
          <View style={styles.trashTarget}>
            <Text style={styles.trashLabel}>🗑 Drop to delete</Text>
          </View>
        </View>
      ) : null}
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
    storyButton: { flex: 1, minHeight: TOUCH, borderRadius: radius.pill, backgroundColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    storyLabel: { color: SOLID_BLACK, fontSize: 15, fontWeight: '600' },
    soundButton: { maxWidth: '70%', minHeight: TOUCH, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: SOLID_WHITE, alignItems: 'center', justifyContent: 'center' },
    soundLabel: { color: SOLID_BLACK, fontSize: 15, fontWeight: '600' },

    bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 80, paddingHorizontal: 16, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: colors.scrim },
    postWide: { minHeight: TOUCH, borderRadius: radius.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    drawBar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 10, backgroundColor: colors.scrim },
    drawBarFlow: { padding: 16, paddingBottom: 16 + inset.bottom, gap: 10, backgroundColor: colors.scrim },
    photoStage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    // Web: stop the browser's own pinch zoom so the two-finger gesture only resizes the photo.
    photoFrame: {
      overflow: 'hidden',
      backgroundColor: colors.mediaBackground,
      ...(Platform.OS === 'web' ? ({ touchAction: 'none' } as unknown as { touchAction: string }) : {}),
    },
    postPanelFlow: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 + inset.bottom, gap: 10, backgroundColor: colors.scrim },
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
