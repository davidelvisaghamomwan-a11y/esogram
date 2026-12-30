/**
 * Edits editor state (Zustand) for the November 2026 Create flow.
 *
 * The whole project lives here so the preview, the layered timeline and the
 * tool panels read the same numbers. Times are kept in two units:
 *   - source seconds: `clip.start` / `clip.end` inside the video file;
 *   - timeline (output) seconds: `playhead`, texts, stickers, captions, scaled
 *     by `speed`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { ensureLaunchCleanup } from '@/lib/launchCleanup';
import { resolvePlaybackSpeed } from '@/lib/media/playbackSpeed';
import { clipCurveClock } from '@/lib/media/clipCurveTiming';
import type { SpeedCurvePoint } from '@/lib/media/speedCurve';
import type { PersonTransform, VideoVoiceFilter } from '@esogram/audio-mixer';
import { getAudiusStreamUrl, getTrendingAudiusTracks } from '@/lib/audius';
import {
  CAPTION_TRANSLATIONS,
  CAPTION_TRANSCRIPT,
  RESTYLE_PRESETS,
  type RestylePresetDef,
} from '../data/editorPresets';
import type { AutoCutPlan } from '@/lib/media/autoCut';
import type {
  AudioTrack,
  CaptionStyle,
  CaptionWord,
  ClipAnimation,
  CreateType,
  EditorClip,
  EditorDraft,
  EditorResultData,
  EffectName,
  ExportFrameRate,
  ExportResolution,
  ExportSettings,
  FilterName,
  LogProfile,
  LutState,
  MediaAsset,
  OverlayAnimation,
  OverlayMedia,
  RestylePreset,
  StickerKind,
  StickerOverlay,
  TextOverlay,
} from '../types/create';
import { clamp } from '../utils/format';
import { mapTime, outputDurationFactor, type TimeEffectId } from '@/lib/effects/timeEffects';

/** A clip can never be trimmed shorter than this. */
export const MIN_CLIP_SECONDS = 0.5;
/** A split needs at least this much video on both sides of the playhead. */
export const SPLIT_MARGIN_SECONDS = 0.05;
/** A photo acts as a 3 second clip on the timeline. */
export const PHOTO_CLIP_SECONDS = 3;
/** First Draft needs at least this many clips. */
export const FIRST_DRAFT_MIN_CLIPS = 3;
/** Beat Sync cuts at 120 BPM. */
export const BEAT_BPM = 120;
/** Freeze frame hold limits in output seconds. */
export const MIN_FREEZE_SECONDS = 0.5;
export const MAX_FREEZE_SECONDS = 10;
export const DEFAULT_FREEZE_SECONDS = 3;

/** Every time effect id from lib/effects/timeEffects. */
const TIME_EFFECT_IDS = ['none', 'reverse', 'boomerang', 'freeze-start', 'freeze-end', 'slow-mo', 'fast-motion', 'speed-ramp-in', 'speed-ramp-out'] as const;

let sequence = 0;
function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}`;
}

export function effectiveClipSpeed(clip: EditorClip, speed: number): number {
  return resolvePlaybackSpeed(speed, clip.type === 'video' ? clip.initialSpeed : undefined,
    clip.type === 'video' ? clip.editSpeed : undefined);
}

/** True when a clip holds one still frame instead of playing its source range. */
export function isFreezeFrameClip(clip: Pick<EditorClip, 'freezeFrameUri'>): boolean {
  return typeof clip.freezeFrameUri === 'string' && clip.freezeFrameUri.length > 0;
}

export function clipOutputDuration(clip: EditorClip, speed: number): number {
  if (isFreezeFrameClip(clip)) {
    return typeof clip.freezeDuration === 'number' && Number.isFinite(clip.freezeDuration)
      ? Math.max(0, clip.freezeDuration) : DEFAULT_FREEZE_SECONDS;
  }
  // Reverse playback uses a constant speed. A curve and reverse cannot be active together.
  const curve = clip.reverse ? null : clipCurveClock(clip, speed);
  if (curve) return curve.durationMs / 1000;
  let base = (clip.end - clip.start) / effectiveClipSpeed(clip, speed);
  if (clip.timeEffect === 'slow-mo') return base * outputDurationFactor(clip.timeEffect);
  if (clip.timeEffect === 'fast-motion') return base * outputDurationFactor(clip.timeEffect);
  return base;
}

export function sourceForClipTime(clip: EditorClip, localSeconds: number, speed: number): number {
  if (isFreezeFrameClip(clip)) return clip.start;
  if (clip.timeEffect && clip.timeEffect !== 'none') {
    const duration = clipOutputDuration(clip, speed);
    const t = Math.max(0, Math.min(1, localSeconds / duration));
    const frac = Math.max(0, Math.min(1, mapTime(clip.timeEffect, t, duration)));
    return clip.start + frac * (clip.end - clip.start);
  }
  if (clip.reverse) return clip.end - localSeconds * effectiveClipSpeed(clip, speed);
  const curve = clipCurveClock(clip, speed);
  return curve ? curve.sourceAtOutput(localSeconds * 1000) / 1000 : clip.start + localSeconds * effectiveClipSpeed(clip, speed);
}

function outputForClipSource(clip: EditorClip, sourceSeconds: number, speed: number): number {
  if (isFreezeFrameClip(clip)) return 0;
  if (clip.timeEffect && clip.timeEffect !== 'none') {
    const duration = clipOutputDuration(clip, speed);
    const span = clip.end - clip.start;
    let frac = span > 0 ? (sourceSeconds - clip.start) / span : 0;
    frac = Math.max(0, Math.min(1, frac));
    let t: number;
    if (clip.timeEffect === 'reverse') t = 1 - frac;
    else t = frac;
    return t * duration;
  }
  if (clip.reverse) return (clip.end - sourceSeconds) / effectiveClipSpeed(clip, speed);
  const curve = clipCurveClock(clip, speed);
  return curve ? curve.atSource(sourceSeconds * 1000).outputMs / 1000 : (sourceSeconds - clip.start) / effectiveClipSpeed(clip, speed);
}

/** Where a source frame falls on the finished timeline. */
export function timelineAtSource(clips: EditorClip[], index: number, sourceSeconds: number, speed: number): number {
  const clip = clips[index];
  if (!clip) return 0;
  return timelineStartOf(clips, index, speed) + outputForClipSource(clip, sourceSeconds, speed);
}

/**
 * The part of the timeline a photo slide covers, in seconds. Text and stickers
 * on a photo last for the whole slide. Returns null for a video clip or a bad index.
 */
export function photoSlideSpan(clips: EditorClip[], index: number, speed: number): { start: number; end: number } | null {
  const clip = clips[index];
  if (!clip || clip.type !== 'photo') return null;
  const start = timelineStartOf(clips, index, speed);
  return { start, end: start + clipOutputDuration(clip, speed) };
}

/** Where a clip starts on the output timeline, in seconds. */
export function timelineStartOf(clips: EditorClip[], index: number, speed: number): number {
  let total = 0;
  for (let i = 0; i < index && i < clips.length; i += 1) total += clipOutputDuration(clips[i], speed);
  return total;
}

/** Length of the whole edit on the timeline, in seconds. */
export function timelineDuration(clips: EditorClip[], speed: number): number {
  let total = 0;
  for (const clip of clips) total += clipOutputDuration(clip, speed);
  return total;
}

/** The clip that sits under a timeline time. */
export function clipIndexAtTime(clips: EditorClip[], time: number, speed: number): number {
  if (clips.length === 0) return 0;
  let start = 0;
  for (let i = 0; i < clips.length; i += 1) {
    const end = start + clipOutputDuration(clips[i], speed);
    if (time < end || i === clips.length - 1) return i;
    start = end;
  }
  return clips.length - 1;
}

/** Maps a timeline time to (clip index, source seconds in that clip). */
export function sourceAtTimeline(
  clips: EditorClip[],
  time: number,
  speed: number
): { index: number; source: number } {
  const index = clipIndexAtTime(clips, time, speed);
  const clip = clips[index];
  if (!clip) return { index: 0, source: 0 };
  const start = timelineStartOf(clips, index, speed);
  return { index, source: sourceForClipTime(clip, Math.max(0, time - start), speed) };
}

export type TextInput = Pick<TextOverlay, 'text' | 'font' | 'color' | 'background' | 'backgroundStyle' | 'align' | 'appearance'> & { animation?: OverlayAnimation } & Partial<Pick<TextOverlay, 'start' | 'end'>>;

export type OverlayTransformPatch = { x?: number; y?: number; scale?: number; rotation?: number };

export type ClipSpeedEditSnapshot = Pick<EditorClip, 'id' | 'uri' | 'sourceDuration' | 'editSpeed' | 'speedCurve'>;

export type EditorState = {
  projectName: string;
  selectedAssets: MediaAsset[];
  createType: CreateType;
  clips: EditorClip[];
  currentClip: number;
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  overlay: OverlayMedia | null;
  audio: AudioTrack | null;
  voiceoverUri: string | null;
  /** 0 to 100. */
  voiceoverVolume: number;
  soundEffect: string | null;
  beatSync: boolean;
  /** 0 to 100. */
  cameraVolume: number;
  /** 0 to 100. */
  musicVolume: number;
  filter: FilterName;
  filterIntensity: number;
  restylePreset: RestylePreset | null;
  effect: EffectName;
  lut: LutState | null;
  /** True when a camera clip was recorded with the LOG mode on. */
  logSource: boolean;
  /** Log conversion chosen for the footage (LUT panel). */
  logProfile: LogProfile | null;
  captions: CaptionWord[];
  captionsEnabled: boolean;
  captionsStyle: CaptionStyle;
  captionsLanguage: string;
  captionsSecondLanguage: string | null;
  captionsGenerating: boolean;
  captionsProgress: number;
  firstDraft: { status: 'idle' | 'working' | 'ready'; progress: number };
  exportSettings: ExportSettings;
  autoCutPlan: AutoCutPlan | null;
  drafts: EditorDraft[];
  /** Start of the active clip in source seconds. */
  trimStart: number;
  /** End of the active clip in source seconds. */
  trimEnd: number;
  speed: number;
  /** Output timeline position in seconds. */
  playhead: number;
  isPlaying: boolean;

  initEditor: (assets: MediaAsset[], type: CreateType, options?: { speed?: number }) => void;
  setProjectName: (name: string) => void;
  setSpeed: (speed: number) => void;
  setActiveClipSpeed: (clipId: string, speed: number) => boolean;
  setActiveClipCurve: (clipId: string, points: readonly SpeedCurvePoint[] | null) => boolean;
  /** Turn reverse playback on or off for the active video clip. */
  setActiveClipReverse: (clipId: string, reverse: boolean) => boolean;
  setActiveClipTimeEffect: (clipId: string, effect: TimeEffectId | null) => boolean;
  /** Set or clear the motion animation for the active video clip. */
  setActiveClipAnimation: (clipId: string, animation: ClipAnimation) => boolean;
  /** Mirror the active video clip on the horizontal or vertical axis. */
  setActiveClipMirror: (clipId: string, axis: 'x' | 'y', mirrored: boolean) => boolean;
  setActiveClipVoicePitch: (clipId: string, pitch: number | null) => boolean;
  setActiveClipVoiceFilter: (clipId: string, filter: VideoVoiceFilter | null) => boolean;
  setActiveClipMotionBlur: (clipId: string, strength: number | null) => boolean;
  /** Set or remove a video clip's green-screen photo background. */
  setClipBackgroundImage: (clipId: string, uri: string | null) => boolean;
  /** Set or remove a video clip's green-screen video background. */
  setClipBackgroundVideo: (clipId: string, uri: string | null) => boolean;
  /** Move or resize the person over a green-screen background. */
  setClipBackgroundTransform: (clipId: string, transform: PersonTransform | null) => boolean;
  restoreClipSpeedEdit: (snapshot: ClipSpeedEditSnapshot) => boolean;
  setPlayhead: (time: number) => void;
  setPlaying: (playing: boolean) => void;
  setCurrentClip: (index: number) => void;
  trimActiveClip: (start: number, end: number) => void;
  splitAtPlayhead: () => boolean;
  /** Insert a still frame at a source time and return the new clip index, or -1. */
  addFreezeFrame: (clipId: string, sourceSeconds: number, freezeFrameUri: string, duration: number) => number;
  duplicateClip: (index: number) => boolean;
  reorderClip: (from: number, to: number) => void;
  appendVideos: (assets: MediaAsset[]) => void;
  appendMedia: (assets: MediaAsset[], options?: { allowMixed?: boolean }) => void;
  discardClip: (index: number) => boolean;
  replaceClip: (index: number, uri: string, type: MediaAsset['type'], sourceDuration: number) => void;
  addText: (input: TextInput, span?: 'slide') => string;
  updateText: (id: string, patch: Partial<TextInput>) => void;
  moveText: (id: string, x: number, y: number) => void;
  setOverlayTransform: (kind: 'text' | 'sticker', id: string, patch: OverlayTransformPatch) => void;
  setTextAnimation: (id: string, animation: OverlayAnimation) => void;
  removeText: (id: string) => void;
  addSticker: (kind: StickerKind, label: string, emoji: string) => string;
  updateSticker: (id: string, patch: Partial<StickerOverlay>) => void;
  moveSticker: (id: string, x: number, y: number) => void;
  setStickerSpan: (id: string, start: number, end: number) => void;
  setStickerAnimation: (id: string, animation: OverlayAnimation) => void;
  removeSticker: (id: string) => void;
  /** Raises an overlay above every other text and sticker. */
  bringOverlayToFront: (kind: 'text' | 'sticker', id: string) => void;
  /** Puts a deleted overlay back in the list (undo); its saved z keeps its old draw order. */
  restoreOverlay: (kind: 'text' | 'sticker', item: TextOverlay | StickerOverlay, index?: number) => void;
  setOverlay: (overlay: OverlayMedia | null) => void;
  updateOverlay: (patch: Partial<OverlayMedia>) => void;
  removeOverlay: () => void;
  setAudio: (track: AudioTrack | null) => void;
  setCameraVolume: (value: number) => void;
  setMusicVolume: (value: number) => void;
  setVoiceoverUri: (uri: string | null) => void;
  setVoiceoverVolume: (value: number) => void;
  setSoundEffect: (name: string | null) => void;
  applyBeatSync: () => void;
  setFilter: (filter: FilterName) => void;
  setFilterIntensity: (value: number) => void;
  setEffect: (effect: EffectName) => void;
  applyRestyle: (preset: RestylePreset) => void;
  setLut: (lut: LutState) => void;
  setLutIntensity: (value: number) => void;
  setLutLogProfile: (profile: LogProfile | null) => void;
  setLogProfile: (profile: LogProfile | null) => void;
  removeLut: () => void;
  setCaptionsEnabled: (enabled: boolean) => void;
  setCaptionsStyle: (style: CaptionStyle) => void;
  setCaptionsLanguage: (language: string) => void;
  setCaptionsSecondLanguage: (language: string | null) => void;
  generateCaptions: () => void;
  clearCaptions: () => void;
  startFirstDraft: () => boolean;
  setAutoCutPlan: (plan: AutoCutPlan | null) => void;
  setExportResolution: (resolution: ExportResolution) => void;
  setExportFrameRate: (frameRate: ExportFrameRate) => void;
  saveDraft: () => string;
  loadDraft: (id: string) => boolean;
  deleteDraft: (id: string) => void;
  reset: () => void;
};

const INITIAL = {
  projectName: 'Untitled',
  selectedAssets: [] as MediaAsset[],
  createType: 'reel' as CreateType,
  clips: [] as EditorClip[],
  currentClip: 0,
  texts: [] as TextOverlay[],
  stickers: [] as StickerOverlay[],
  overlay: null as OverlayMedia | null,
  audio: null as AudioTrack | null,
  voiceoverUri: null as string | null,
  voiceoverVolume: 100,
  soundEffect: null as string | null,
  beatSync: false,
  cameraVolume: 100,
  musicVolume: 80,
  filter: 'Normal' as FilterName,
  filterIntensity: 90,
  restylePreset: null as RestylePreset | null,
  effect: 'Normal' as EffectName,
  lut: null as LutState | null,
  logSource: false,
  logProfile: null as LogProfile | null,
  captions: [] as CaptionWord[],
  captionsEnabled: false,
  captionsStyle: 'Classic' as CaptionStyle,
  captionsLanguage: 'English',
  captionsSecondLanguage: null as string | null,
  captionsGenerating: false,
  captionsProgress: 0,
  firstDraft: { status: 'idle' as const, progress: 0 },
  exportSettings: {
    resolution: '1080p',
    frameRate: 30,
    quality: 'High',
  } as ExportSettings,
  trimStart: 0,
  trimEnd: 0,
  speed: 1,
  playhead: 0,
  isPlaying: false,
  autoCutPlan: null as AutoCutPlan | null,
};

/** Highest draw-order value across texts and stickers, including older items without z. */
function topOverlayZ(texts: TextOverlay[], stickers: StickerOverlay[]): number {
  let max = -1;
  texts.forEach((item, index) => {
    max = Math.max(max, item.z ?? index);
  });
  stickers.forEach((item, index) => {
    max = Math.max(max, item.z ?? texts.length + index);
  });
  return max;
}

function makeClip(asset: MediaAsset): EditorClip {
  const length = asset.type === 'video' ? Math.max(asset.duration, MIN_CLIP_SECONDS) : PHOTO_CLIP_SECONDS;
  // "Trim on Import": only the picked range enters the timeline.
  const start = asset.trim ? clamp(asset.trim.start, 0, Math.max(0, length - MIN_CLIP_SECONDS)) : 0;
  const end = asset.trim ? clamp(asset.trim.end, start + MIN_CLIP_SECONDS, length) : length;
  return {
    id: nextId('clip'),
    uri: asset.uri,
    type: asset.type,
    width: asset.width,
    height: asset.height,
    sourceDuration: length,
    initialMuted: asset.initialMuted,
    initialSpeed: asset.initialSpeed,
    ...(asset.type === 'video' && asset.initialBackgroundImageUri && !asset.initialBackgroundVideoUri ? { backgroundImageUri: asset.initialBackgroundImageUri } : {}),
    ...(asset.type === 'video' && asset.initialBackgroundVideoUri ? { backgroundVideoUri: asset.initialBackgroundVideoUri } : {}),
    start,
    end,
  };
}

/** Builds timed words for the background caption job. */
function buildCaptionWords(total: number, language: string, second: string | null): CaptionWord[] {
  const lines = CAPTION_TRANSLATIONS[language] ?? CAPTION_TRANSCRIPT;
  const lines2 = second ? CAPTION_TRANSLATIONS[second] ?? [] : [];
  const safeTotal = Math.max(total, 1);
  const perLine = safeTotal / lines.length;
  const words: CaptionWord[] = [];
  lines.forEach((line, lineIndex) => {
    const parts = line.split(' ').filter(Boolean);
    const secondParts = (lines2[lineIndex] ?? '').split(' ').filter(Boolean);
    const lineStart = lineIndex * perLine;
    const perWord = perLine / Math.max(parts.length, 1);
    parts.forEach((part, partIndex) => {
      words.push({
        id: nextId('cap'),
        text: part,
        text2: secondParts.length > 0 ? secondParts.join(' ') : '',
        start: lineStart + partIndex * perWord,
        end: lineStart + (partIndex + 1) * perWord,
      });
    });
  });
  return words;
}

let captionTimer: ReturnType<typeof setInterval> | null = null;
let firstDraftTimer: ReturnType<typeof setInterval> | null = null;

function stopCaptionTimer(): void {
  if (captionTimer) clearInterval(captionTimer);
  captionTimer = null;
}

function stopFirstDraftTimer(): void {
  if (firstDraftTimer) clearInterval(firstDraftTimer);
  firstDraftTimer = null;
}

function draftFromState(state: EditorState): EditorDraft {
  return {
    id: nextId('draft'),
    name: state.projectName,
    savedAt: new Date().toISOString(),
    clips: state.clips,
    texts: state.texts,
    stickers: state.stickers,
    audio: state.audio,
    voiceoverUri: state.voiceoverUri,
    voiceoverVolume: state.voiceoverVolume,
    soundEffect: state.soundEffect,
    beatSync: state.beatSync,
    filter: state.filter,
    filterIntensity: state.filterIntensity,
    effect: state.effect,
    lut: state.lut,
    logSource: state.logSource,
    logProfile: state.logProfile,
    speed: state.speed,
    cameraVolume: state.cameraVolume,
    musicVolume: state.musicVolume,
    overlay: state.overlay,
    captions: state.captions,
    captionsEnabled: state.captionsEnabled,
    captionsStyle: state.captionsStyle,
    captionsLanguage: state.captionsLanguage,
    captionsSecondLanguage: state.captionsSecondLanguage,
    exportSettings: state.exportSettings,
    autoCutPlan: state.autoCutPlan,
  };
}

function findRestyle(id: RestylePreset): RestylePresetDef | undefined {
  return RESTYLE_PRESETS.find((preset) => preset.id === id);
}

export const useEditorStore = create<EditorState>()((set, get) => ({
  ...INITIAL,
  drafts: [],

  initEditor: (assets, type, options) => {
    stopCaptionTimer();
    stopFirstDraftTimer();
    const clips = assets.map(makeClip);
    const first = clips[0];
    const logSource = assets.some((asset) => asset.isLog);
    set({
      ...INITIAL,
      drafts: get().drafts,
      selectedAssets: assets,
      createType: type,
      clips,
      currentClip: 0,
      trimStart: first ? first.start : 0,
      trimEnd: first ? first.end : 0,
      // The camera can open the editor with a speed already chosen (0.5x, 1x, 2x).
      speed: clamp(options?.speed ?? 1, 0.25, 4),
      logSource,
      logProfile: logSource ? 'S-Log' : null,
    });
  },

  setProjectName: (name) => set({ projectName: name.trim() || 'Untitled' }),

  setSpeed: (speed) => {
    const safe = clamp(speed, 0.25, 4);
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip) {
      set({ speed: safe });
      return;
    }
    // Keep the same source frame under the playhead after the time scale changes.
    const oldStart = timelineStartOf(state.clips, state.currentClip, state.speed);
    const localOutput = clamp(state.playhead - oldStart, 0, clipOutputDuration(clip, state.speed));
    const source = sourceForClipTime(clip, localOutput, state.speed);
    try {
      const total = timelineDuration(state.clips, safe);
      set({ speed: safe, playhead: clamp(timelineAtSource(state.clips, state.currentClip, source, safe), 0, total) });
    } catch { /* A curve may not be playable at the requested combined speed. */ }
  },

  setActiveClipSpeed: (clipId, speed) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || isFreezeFrameClip(clip) || !Number.isFinite(speed) || speed < 0.25 || speed > 4) return false;
    if ((clip.editSpeed ?? 1) === speed) return true;
    const start = timelineStartOf(state.clips, state.currentClip, state.speed);
    const local = clamp(state.playhead - start, 0, clipOutputDuration(clip, state.speed));
    const source = sourceForClipTime(clip, local, state.speed);
    const nextClip = { ...clip, editSpeed: speed };
    const clips = state.clips.map((item, index) => index === state.currentClip ? nextClip : item);
    try {
      const playhead = clamp(timelineAtSource(clips, state.currentClip, source, state.speed), 0, timelineDuration(clips, state.speed));
      set({ clips, isPlaying: false, playhead });
      return true;
    } catch { return false; }
  },

  setActiveClipCurve: (clipId, points) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || isFreezeFrameClip(clip) || (points !== null && !Array.isArray(points))) return false;
    if (points !== null && clip.reverse) return false;
    const start = timelineStartOf(state.clips, state.currentClip, state.speed);
    const local = clamp(state.playhead - start, 0, clipOutputDuration(clip, state.speed));
    const source = sourceForClipTime(clip, local, state.speed);
    const nextClip: EditorClip = { ...clip };
    if (points === null) delete nextClip.speedCurve;
    else nextClip.speedCurve = points.map((point) => ({ ...point }));
    const clips = state.clips.map((item, index) => index === state.currentClip ? nextClip : item);
    try {
      const playhead = clamp(timelineAtSource(clips, state.currentClip, source, state.speed), 0, timelineDuration(clips, state.speed));
      set({ clips, playhead, isPlaying: false });
      return true;
    } catch { return false; }
  },

  setActiveClipReverse: (clipId, reverse) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || isFreezeFrameClip(clip) || typeof reverse !== 'boolean') return false;
    if (reverse && clip.speedCurve) return false;
    if (Boolean(clip.reverse) === reverse) return true;
    const nextClip: EditorClip = { ...clip };
    if (reverse) nextClip.reverse = true;
    else delete nextClip.reverse;
    const clips = state.clips.map((item, index) => index === state.currentClip ? nextClip : item);
    set({ clips, isPlaying: false, playhead: clamp(state.playhead, 0, timelineDuration(clips, state.speed)) });
    return true;
  },

  setActiveClipTimeEffect: (clipId, effect) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || isFreezeFrameClip(clip) || (effect !== null && !TIME_EFFECT_IDS.includes(effect))) return false;
    const nextClip: EditorClip = { ...clip };
    if (effect === null || effect === 'none') delete nextClip.timeEffect;
    else nextClip.timeEffect = effect;
    const clips = state.clips.map((item, index) => index === state.currentClip ? nextClip : item);
    set({ clips, isPlaying: false, playhead: clamp(state.playhead, 0, timelineDuration(clips, state.speed)) });
    return true;
  },

  setActiveClipAnimation: (clipId, animation) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    const valid = ['None', 'Zoom in', 'Zoom out', 'Pulse', 'Bounce', 'Shake'];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || !valid.includes(animation)) return false;
    if ((clip.animation ?? 'None') === animation) return true;
    const nextClip: EditorClip = { ...clip };
    if (animation === 'None') delete nextClip.animation;
    else nextClip.animation = animation;
    set({ clips: state.clips.map((item, index) => index === state.currentClip ? nextClip : item), isPlaying: false });
    return true;
  },

  setActiveClipMirror: (clipId, axis, mirrored) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || (axis !== 'x' && axis !== 'y') || typeof mirrored !== 'boolean') return false;
    const key = axis === 'x' ? 'mirrorX' : 'mirrorY';
    if (Boolean(clip[key]) === mirrored) return true;
    const nextClip: EditorClip = { ...clip };
    if (mirrored) nextClip[key] = true;
    else delete nextClip[key];
    set({ clips: state.clips.map((item, index) => index === state.currentClip ? nextClip : item), isPlaying: false });
    return true;
  },

  setActiveClipVoicePitch: (clipId, pitch) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || isFreezeFrameClip(clip) ||
      (pitch !== null && (typeof pitch !== 'number' || !Number.isFinite(pitch) || pitch < 0.5 || pitch > 2))) return false;
    const nextClip: EditorClip = { ...clip };
    if (pitch === null) delete nextClip.voicePitch;
    else { nextClip.voicePitch = pitch; delete nextClip.voiceFilter; }
    set({ clips: state.clips.map((item, index) => index === state.currentClip ? nextClip : item), isPlaying: false });
    return true;
  },

  setActiveClipVoiceFilter: (clipId, filter) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || isFreezeFrameClip(clip) ||
      (filter !== null && !['robot', 'megaphone', 'echo', 'vibrato'].includes(filter))) return false;
    const nextClip: EditorClip = { ...clip };
    if (filter === null) delete nextClip.voiceFilter;
    else { nextClip.voiceFilter = filter; delete nextClip.voicePitch; }
    set({ clips: state.clips.map((item, index) => index === state.currentClip ? nextClip : item), isPlaying: false });
    return true;
  },

  setActiveClipMotionBlur: (clipId, strength) => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || clip.id !== clipId || clip.type !== 'video' || isFreezeFrameClip(clip) ||
      (strength !== null && (typeof strength !== 'number' || !Number.isFinite(strength) || strength < 0 || strength > 1))) return false;
    const nextClip: EditorClip = { ...clip };
    if (strength === null || strength === 0) delete nextClip.motionBlur;
    else nextClip.motionBlur = strength;
    set({ clips: state.clips.map((item, index) => index === state.currentClip ? nextClip : item), isPlaying: false });
    return true;
  },

  setClipBackgroundImage: (clipId, uri) => {
    const clip = get().clips.find((item) => item.id === clipId);
    if (!clip || clip.type !== 'video' || isFreezeFrameClip(clip)) return false;
    if (uri !== null && !/^(file|content):\/\//.test(uri)) return false;
    set((state) => ({
      clips: state.clips.map((item) => {
        if (item.id !== clipId) return item;
        const next = { ...item };
        if (uri === null) {
          if (!next.backgroundVideoUri) delete next.backgroundTransform;
          delete next.backgroundImageUri;
        } else {
          if (next.backgroundVideoUri) delete next.backgroundTransform;
          delete next.backgroundVideoUri;
          next.backgroundImageUri = uri;
        }
        return next;
      }),
    }));
    return true;
  },

  setClipBackgroundVideo: (clipId, uri) => {
    const clip = get().clips.find((item) => item.id === clipId);
    if (!clip || clip.type !== 'video' || isFreezeFrameClip(clip)) return false;
    if (uri !== null && !/^(file|content):\/\//.test(uri)) return false;
    set((state) => ({
      clips: state.clips.map((item) => {
        if (item.id !== clipId) return item;
        const next = { ...item };
        if (uri === null) {
          if (!next.backgroundImageUri) delete next.backgroundTransform;
          delete next.backgroundVideoUri;
        } else {
          if (next.backgroundImageUri) delete next.backgroundTransform;
          delete next.backgroundImageUri;
          next.backgroundVideoUri = uri;
        }
        return next;
      }),
    }));
    return true;
  },

  setClipBackgroundTransform: (clipId, transform) => {
    const clip = get().clips.find((item) => item.id === clipId);
    if (!clip || clip.type !== 'video' || isFreezeFrameClip(clip) || (!clip.backgroundImageUri && !clip.backgroundVideoUri)) return false;
    if (transform !== null && (typeof transform.scale !== 'number' || !Number.isFinite(transform.scale) || transform.scale < 0.5 || transform.scale > 1.5 ||
      typeof transform.x !== 'number' || !Number.isFinite(transform.x) || Math.abs(transform.x) > 0.5 ||
      typeof transform.y !== 'number' || !Number.isFinite(transform.y) || Math.abs(transform.y) > 0.5)) return false;
    set((state) => ({
      clips: state.clips.map((item) => {
        if (item.id !== clipId) return item;
        const next = { ...item };
        if (transform === null || (transform.scale === 1 && transform.x === 0 && transform.y === 0)) delete next.backgroundTransform;
        else next.backgroundTransform = { scale: transform.scale, x: transform.x, y: transform.y };
        return next;
      }),
    }));
    return true;
  },

  restoreClipSpeedEdit: (snapshot) => {
    const state = get();
    const index = state.clips.findIndex((item) => item.id === snapshot.id);
    const target = state.clips[index];
    const active = state.clips[state.currentClip];
    if (!target || !active || target.type !== 'video' || target.uri !== snapshot.uri || target.sourceDuration !== snapshot.sourceDuration) return false;
    try {
      const start = timelineStartOf(state.clips, state.currentClip, state.speed);
      const local = clamp(state.playhead - start, 0, clipOutputDuration(active, state.speed));
      const source = sourceForClipTime(active, local, state.speed);
      const restored: EditorClip = { ...target };
      if (snapshot.editSpeed === undefined) delete restored.editSpeed; else restored.editSpeed = snapshot.editSpeed;
      if (snapshot.speedCurve === undefined) delete restored.speedCurve;
      else restored.speedCurve = snapshot.speedCurve.map((point) => ({ ...point }));
      const clips = state.clips.map((item, itemIndex) => itemIndex === index ? restored : item);
      const playhead = clamp(timelineAtSource(clips, state.currentClip, source, state.speed), 0, timelineDuration(clips, state.speed));
      set({ clips, playhead, isPlaying: false });
      return true;
    } catch { return false; }
  },

  setPlayhead: (time) => {
    const state = get();
    set({ playhead: clamp(time, 0, timelineDuration(state.clips, state.speed)) });
  },

  setPlaying: (isPlaying) => set({ isPlaying }),

  setCurrentClip: (index) => {
    const state = get();
    if (state.clips.length === 0) return;
    const next = clamp(index, 0, state.clips.length - 1);
    const clip = state.clips[next];
    set({
      currentClip: next,
      trimStart: clip.start,
      trimEnd: clip.end,
      isPlaying: false,
      playhead: timelineStartOf(state.clips, next, state.speed),
    });
  },

  trimActiveClip: (start, end) => {
    const state = get();
    const current = state.clips[state.currentClip];
    if (!current || isFreezeFrameClip(current)) return;
    const newStart = clamp(start, 0, Math.max(0, current.end - MIN_CLIP_SECONDS));
    const newEnd = clamp(end, newStart + MIN_CLIP_SECONDS, current.sourceDuration);
    const clips = state.clips.map((clip, index) =>
      index === state.currentClip ? { ...clip, start: newStart, end: newEnd } : clip
    );
    set({
      clips,
      trimStart: newStart,
      trimEnd: newEnd,
      playhead: clamp(state.playhead, 0, timelineDuration(clips, state.speed)),
    });
  },

  splitAtPlayhead: () => {
    const state = get();
    const clip = state.clips[state.currentClip];
    if (!clip || isFreezeFrameClip(clip)) return false;
    const startT = timelineStartOf(state.clips, state.currentClip, state.speed);
    const localOutput = state.playhead - startT;
    const clipOutput = clipOutputDuration(clip, state.speed);
    if (localOutput <= SPLIT_MARGIN_SECONDS || localOutput >= clipOutput - SPLIT_MARGIN_SECONDS) {
      return false;
    }
    const splitSource = sourceForClipTime(clip, localOutput, state.speed);
    if (
      splitSource - clip.start < SPLIT_MARGIN_SECONDS ||
      clip.end - splitSource < SPLIT_MARGIN_SECONDS
    ) {
      return false;
    }
    // A reversed clip plays from end to start, so its timeline left half owns the later source range.
    // Keep one clip id so an AutoCut plan still finds exactly one clip. Put the
    // id on the larger half, so a split near the start does not apply the plan to
    // a tiny clip.
    const leftDuration = clip.reverse ? clip.end - splitSource : splitSource - clip.start;
    const rightDuration = clip.reverse ? splitSource - clip.start : clip.end - splitSource;
    const keepIdOnLeft = state.autoCutPlan?.clipId !== clip.id || leftDuration >= rightDuration;
    const left: EditorClip = clip.reverse
      ? { ...clip, id: keepIdOnLeft ? clip.id : nextId('clip'), start: splitSource, end: clip.end }
      : { ...clip, id: keepIdOnLeft ? clip.id : nextId('clip'), end: splitSource };
    const right: EditorClip = clip.reverse
      ? { ...clip, id: keepIdOnLeft ? nextId('clip') : clip.id, start: clip.start, end: splitSource }
      : { ...clip, id: keepIdOnLeft ? nextId('clip') : clip.id, start: splitSource };
    const clips = [
      ...state.clips.slice(0, state.currentClip),
      left,
      right,
      ...state.clips.slice(state.currentClip + 1),
    ];
    // The right half starts exactly at the playhead, so the playhead stays put.
    set({
      clips,
      currentClip: state.currentClip + 1,
      trimStart: right.start,
      trimEnd: right.end,
      isPlaying: false,
    });
    return true;
  },

  addFreezeFrame: (clipId, sourceSeconds, freezeFrameUri, duration) => {
    const state = get();
    const index = state.clips.findIndex((item) => item.id === clipId);
    const clip = state.clips[index];
    if (!clip || clip.type !== 'video' || isFreezeFrameClip(clip)) return -1;
    if (typeof freezeFrameUri !== 'string' || !/^(file|content):\/\//.test(freezeFrameUri)) return -1;
    if (!Number.isFinite(duration) || duration < MIN_FREEZE_SECONDS || duration > MAX_FREEZE_SECONDS) return -1;
    if (!Number.isFinite(sourceSeconds)) return -1;
    const at = clamp(sourceSeconds, clip.start, clip.end);
    const margin = 0.05;
    const hasLeft = at - clip.start > margin;
    const hasRight = clip.end - at > margin;
    const keepIdOnRight = !hasLeft;
    const left: EditorClip | null = hasLeft
      ? (clip.reverse ? { ...clip, id: keepIdOnRight ? nextId('clip') : clip.id, start: at, end: clip.end } : { ...clip, id: keepIdOnRight ? nextId('clip') : clip.id, end: at })
      : null;
    const right: EditorClip | null = hasRight
      ? (clip.reverse ? { ...clip, id: keepIdOnRight ? clip.id : nextId('clip'), start: clip.start, end: at } : { ...clip, id: keepIdOnRight ? clip.id : nextId('clip'), start: at })
      : null;
    const freeze: EditorClip = {
      id: nextId('clip'), uri: clip.uri, type: 'video', sourceDuration: clip.sourceDuration,
      width: clip.width, height: clip.height, start: at, end: at,
      freezeFrameUri, freezeDuration: duration,
      ...(clip.adjustments ? { adjustments: { ...clip.adjustments } } : {}),
    };
    const replacement = [...(left ? [left] : []), freeze, ...(right ? [right] : [])];
    if (state.clips.length - 1 + replacement.length > 20) return -1;
    const clips = [...state.clips.slice(0, index), ...replacement, ...state.clips.slice(index + 1)];
    const freezeIndex = index + (left ? 1 : 0);
    set({
      clips,
      currentClip: freezeIndex,
      trimStart: at,
      trimEnd: at,
      playhead: timelineStartOf(clips, freezeIndex, state.speed),
      isPlaying: false,
    });
    return freezeIndex;
  },

  duplicateClip: (index) => {
    const state = get();
    const source = state.clips[index];
    if (!source) return false;
    const copy: EditorClip = { ...source, id: nextId('clip') };
    const clips = [...state.clips.slice(0, index + 1), copy, ...state.clips.slice(index + 1)];
    const active = index + 1;
    set({
      clips,
      currentClip: active,
      trimStart: copy.start,
      trimEnd: copy.end,
      playhead: timelineStartOf(clips, active, state.speed),
      isPlaying: false,
    });
    return true;
  },

  reorderClip: (from, to) => {
    const state = get();
    const source = state.clips[from];
    if (!source || !state.clips[to] || from === to) return;
    const clips = [...state.clips];
    clips.splice(from, 1);
    clips.splice(to, 0, source);
    set({
      clips,
      currentClip: to,
      trimStart: source.start,
      trimEnd: source.end,
      playhead: timelineStartOf(clips, to, state.speed),
      isPlaying: false,
    });
  },

  appendVideos: (assets) => get().appendMedia(assets.filter((asset) => asset.type === 'video')),

  appendMedia: (assets, options) => {
    const state = get();
    // Each supported export takes either a video timeline or a photo carousel.
    const type = state.clips[0]?.type ?? assets[0]?.type;
    const selected = assets.filter((asset) => (options?.allowMixed || asset.type === type) &&
      (asset.type === 'photo' || (Number.isFinite(asset.duration) && asset.duration > 0)));
    const added = selected.slice(0, Math.max(0, 20 - state.clips.length)).map(makeClip);
    if (!added.length) return;
    const index = state.clips.length;
    set({
      selectedAssets: [...state.selectedAssets, ...selected.slice(0, added.length)],
      createType: [...state.clips, ...added].some((item) => item.type === 'photo') ? 'post' : state.createType,
      clips: [...state.clips, ...added],
      currentClip: index,
      trimStart: added[0].start,
      trimEnd: added[0].end,
      playhead: timelineDuration(state.clips, state.speed),
      isPlaying: false,
    });
  },

  discardClip: (index) => {
    const state = get();
    if (state.clips.length <= 1 || !state.clips[index]) return false;
    const clips = state.clips.filter((_, itemIndex) => itemIndex !== index);
    const active = Math.min(index, clips.length - 1);
    const clip = clips[active];
    const deletedStart = timelineStartOf(state.clips, index, state.speed);
    const deletedDuration = clipOutputDuration(state.clips[index], state.speed);
    const remapTime = (time: number) => time - clamp(time - deletedStart, 0, deletedDuration);
    const remap = <T extends { start: number; end: number }>(items: T[]): T[] => items.map((item) => ({
      ...item,
      start: remapTime(item.start),
      end: remapTime(item.end),
    })).filter((item) => item.end - item.start > 0.001);
    const removedId = state.clips[index].id;
    set({
      clips,
      ...(state.autoCutPlan?.clipId === removedId ? { autoCutPlan: null } : {}),
      texts: remap(state.texts),
      stickers: remap(state.stickers),
      captions: remap(state.captions),
      currentClip: active,
      trimStart: clip.start,
      trimEnd: clip.end,
      playhead: timelineStartOf(clips, active, state.speed),
      isPlaying: false,
    });
    return true;
  },

  replaceClip: (index, uri, type, sourceDuration) => {
    const state = get();
    const current = state.clips[index];
    if (!current) return;
    const length = type === 'video' ? Math.max(sourceDuration, MIN_CLIP_SECONDS) : PHOTO_CLIP_SECONDS;
    const clips = state.clips.map((clip, itemIndex) =>
      itemIndex === index
        ? { ...clip, uri, type, sourceDuration: length, start: 0, end: length,
            effect: clip.uri === uri && clip.type === type ? clip.effect : clip.effect === undefined ? undefined : null,
            effects: clip.uri === uri && clip.type === type ? clip.effects : clip.effects === undefined ? undefined : [],
            speedCurve: clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.speedCurve : undefined,
            voicePitch: clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.voicePitch : undefined,
            voiceFilter: clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.voiceFilter : undefined,
            motionBlur: clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.motionBlur : undefined,
            reverse: type === 'video' && clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.reverse : undefined,
            freezeFrameUri: undefined,
            freezeDuration: undefined,
            mirrorX: type === 'video' && clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.mirrorX : undefined,
            mirrorY: type === 'video' && clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.mirrorY : undefined,
            animation: type === 'video' && clip.uri === uri && clip.type === type && clip.sourceDuration === length ? clip.animation : undefined,
            ...(type === 'video' && clip.backgroundImageUri ? { backgroundImageUri: clip.backgroundImageUri } : { backgroundImageUri: undefined }),
            ...(type === 'video' && clip.backgroundVideoUri ? { backgroundVideoUri: clip.backgroundVideoUri } : { backgroundVideoUri: undefined }),
            ...(type === 'video' && (clip.backgroundImageUri || clip.backgroundVideoUri) && clip.backgroundTransform ? { backgroundTransform: clip.backgroundTransform } : { backgroundTransform: undefined }) }
        : clip
    );
    const next: Partial<EditorState> = { clips, isPlaying: false };
    if (state.autoCutPlan?.clipId === current.id) next.autoCutPlan = null;
    if (index === state.currentClip) {
      next.trimStart = 0;
      next.trimEnd = length;
      next.playhead = timelineStartOf(clips, index, state.speed);
    } else {
      next.playhead = clamp(state.playhead, 0, timelineDuration(clips, state.speed));
    }
    set(next);
  },

  addText: (input, span) => {
    const state = get();
    const id = nextId('text');
    const total = timelineDuration(state.clips, state.speed);
    const active = state.clips[state.currentClip];
    const clipStart = timelineStartOf(state.clips, state.currentClip, state.speed);
    const slide = span === 'slide' && active
      ? { start: clipStart, end: clipStart + clipOutputDuration(active, state.speed) }
      : photoSlideSpan(state.clips, state.currentClip, state.speed);
    const start = slide ? slide.start : Math.min(state.playhead, Math.max(0, total - 0.5));
    const end = slide ? slide.end : clamp(start + 3, start + 0.5, Math.max(total, start + 0.5));
    set({
      texts: [
        ...state.texts,
        {
          id, ...input,
          backgroundStyle: input.backgroundStyle ?? (input.background ? 'translucent' : 'none'),
          x: 0.5, y: 0.5, z: topOverlayZ(state.texts, state.stickers) + 1, start, end, animation: 'None',
        },
      ],
    });
    return id;
  },

  updateText: (id, patch) =>
    set((state) => ({
      texts: state.texts.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),

  moveText: (id, x, y) =>
    set((state) => ({
      texts: state.texts.map((item) =>
        item.id === id ? { ...item, x: clamp(x, 0, 1), y: clamp(y, 0, 1) } : item
      ),
    })),

  setOverlayTransform: (kind, id, patch) => {
    const apply = <T extends { id: string; x: number; y: number; scale?: number; rotation?: number }>(items: T[]) =>
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              x: patch.x === undefined ? item.x : clamp(patch.x, 0, 1),
              y: patch.y === undefined ? item.y : clamp(patch.y, 0, 1),
              scale: patch.scale === undefined ? item.scale ?? 1 : clamp(patch.scale, 0.3, 4),
              rotation: patch.rotation === undefined ? item.rotation ?? 0 : patch.rotation,
            }
          : item
      );
    if (kind === 'text') set((state) => ({ texts: apply(state.texts) }));
    else set((state) => ({ stickers: apply(state.stickers) }));
  },

  setTextAnimation: (id, animation) =>
    set((state) => ({
      texts: state.texts.map((item) => (item.id === id ? { ...item, animation } : item)),
    })),

  removeText: (id) => set((state) => ({ texts: state.texts.filter((item) => item.id !== id) })),

  addSticker: (kind, label, emoji) => {
    const state = get();
    const id = nextId('sticker');
    const total = timelineDuration(state.clips, state.speed);
    const slide = photoSlideSpan(state.clips, state.currentClip, state.speed);
    const start = slide ? slide.start : Math.min(state.playhead, Math.max(0, total - 0.5));
    const end = slide ? slide.end : clamp(start + 3, start + 0.5, Math.max(total, start + 0.5));
    set({
      stickers: [
        ...state.stickers,
        { id, kind, label, emoji, x: 0.5, y: 0.5, z: topOverlayZ(state.texts, state.stickers) + 1, start, end, animation: 'None' },
      ],
    });
    return id;
  },

  updateSticker: (id, patch) =>
    set((state) => ({
      stickers: state.stickers.map((item) => (item.id === id ? { ...item, ...patch, id: item.id } : item)),
    })),

  moveSticker: (id, x, y) =>
    set((state) => ({
      stickers: state.stickers.map((item) =>
        item.id === id ? { ...item, x: clamp(x, 0, 1), y: clamp(y, 0, 1) } : item
      ),
    })),
  setStickerSpan: (id, start, end) =>
    set((state) => ({
      stickers: state.stickers.map((item) => (item.id === id ? { ...item, start, end } : item)),
    })),

  setStickerAnimation: (id, animation) =>
    set((state) => ({
      stickers: state.stickers.map((item) => (item.id === id ? { ...item, animation } : item)),
    })),

  removeSticker: (id) =>
    set((state) => ({ stickers: state.stickers.filter((item) => item.id !== id) })),

  bringOverlayToFront: (kind, id) => {
    const state = get();
    const maxZ = topOverlayZ(state.texts, state.stickers);
    if (kind === 'text') {
      const index = state.texts.findIndex((item) => item.id === id);
      if (index < 0) return;
      const currentZ = state.texts[index].z ?? index;
      if (currentZ >= maxZ) return;
      const z = maxZ + 1;
      set({ texts: state.texts.map((item) => (item.id === id ? { ...item, z } : item)) });
      return;
    }
    const index = state.stickers.findIndex((item) => item.id === id);
    if (index < 0) return;
    const currentZ = state.stickers[index].z ?? state.texts.length + index;
    if (currentZ >= maxZ) return;
    const z = maxZ + 1;
    set({ stickers: state.stickers.map((item) => (item.id === id ? { ...item, z } : item)) });
  },

  restoreOverlay: (kind, item, index) => {
    set((state) => {
      if (kind === 'text') {
        const texts = [...state.texts];
        const at = index === undefined ? texts.length : Math.min(texts.length, Math.max(0, index));
        texts.splice(at, 0, item as TextOverlay);
        return { texts };
      }
      const stickers = [...state.stickers];
      const at = index === undefined ? stickers.length : Math.min(stickers.length, Math.max(0, index));
      stickers.splice(at, 0, item as StickerOverlay);
      return { stickers };
    });
  },

  setOverlay: (overlay) => set({ overlay }),
  updateOverlay: (patch) =>
    set((state) => (state.overlay ? { overlay: { ...state.overlay, ...patch } } : {})),
  removeOverlay: () => set({ overlay: null }),

  setAudio: (track) => set({ audio: track }),

  setCameraVolume: (value) => set({ cameraVolume: clamp(value, 0, 100) }),
  setMusicVolume: (value) => set({ musicVolume: clamp(value, 0, 100) }),

  setVoiceoverUri: (voiceoverUri) => set({ voiceoverUri }),
  setVoiceoverVolume: (value) => set({ voiceoverVolume: clamp(value, 0, 100) }),
  setSoundEffect: (soundEffect) => set({ soundEffect }),

  /** Cuts every main clip into beat-length pieces (120 BPM, one cut every 2 beats). */
  applyBeatSync: () => {
    const state = get();
    if (state.clips.length === 0) return;
    const beatInterval = (60 / BEAT_BPM) * 2; // 1 second of output
    const nextClips: EditorClip[] = [];
    for (const clip of state.clips) {
      const span = clip.end - clip.start;
      // Long clips are divided into at most 60 cuts so the timeline stays usable.
      const step = Math.max(beatInterval * state.speed, span / 60);
      let cursor = clip.start;
      while (cursor < clip.end - 0.02) {
        const end = Math.min(clip.end, cursor + step);
        if (end - cursor >= MIN_CLIP_SECONDS || nextClips.length === 0) {
          nextClips.push({ ...clip, id: nextId('clip'), start: cursor, end });
        } else if (nextClips.length > 0) {
          // Fold a tiny tail into the previous piece.
          const last = nextClips[nextClips.length - 1];
          nextClips[nextClips.length - 1] = { ...last, end: last.end + (end - cursor) };
        }
        cursor = end;
      }
    }
    const active = Math.min(state.currentClip, nextClips.length - 1);
    const clip = nextClips[active];
    set({
      clips: nextClips,
      currentClip: active,
      trimStart: clip.start,
      trimEnd: clip.end,
      playhead: 0,
      beatSync: true,
      isPlaying: false,
    });
  },

  setFilter: (filter) => set({ filter }),
  setFilterIntensity: () => set({ filterIntensity: 90 }),
  setEffect: (effect) => set({ effect }),

  applyRestyle: (preset) => {
    const def = findRestyle(preset);
    if (!def) return;
    set((state) => ({
      filter: def.filter,
      filterIntensity: def.filterIntensity,
      effect: def.effect,
      restylePreset: def.id,
      texts: state.texts.map((item) => ({
        ...item,
        font: def.textFont,
        color: def.textColor,
        background: def.textBackground,
      })),
      stickers: state.stickers.map((item) => ({ ...item, animation: def.stickerAnimation })),
    }));
  },

  setLut: (lut) => set({ lut: { ...lut, intensity: clamp(lut.intensity, 0, 100) } }),
  setLutIntensity: (value) =>
    set((state) => (state.lut ? { lut: { ...state.lut, intensity: clamp(value, 0, 100) } } : {})),
  setLutLogProfile: (logProfile) =>
    set((state) => (state.lut ? { lut: { ...state.lut, logProfile } } : {})),
  setLogProfile: (logProfile) => set({ logProfile }),
  removeLut: () => set({ lut: null }),

  setCaptionsEnabled: (captionsEnabled) => set({ captionsEnabled }),
  setCaptionsStyle: (captionsStyle) => set({ captionsStyle }),
  setCaptionsLanguage: (captionsLanguage) => set({ captionsLanguage }),
  setCaptionsSecondLanguage: (captionsSecondLanguage) => set({ captionsSecondLanguage }),

  /**
   * Background caption job. It keeps running while the user edits, and the
   * progress pill reads `captionsProgress`.
   */
  generateCaptions: () => {
    const state = get();
    if (state.captionsGenerating || state.clips.length === 0) return;
    stopCaptionTimer();
    set({ captionsGenerating: true, captionsProgress: 0, captionsEnabled: true });
    let progress = 0;
    captionTimer = setInterval(() => {
      progress = Math.min(100, progress + 6 + Math.floor(Math.random() * 7));
      set({ captionsProgress: progress });
      if (progress >= 100) {
        stopCaptionTimer();
        const current = get();
        const total = timelineDuration(current.clips, current.speed);
        set({
          captions: buildCaptionWords(
            total,
            current.captionsLanguage,
            current.captionsSecondLanguage
          ),
          captionsGenerating: false,
          captionsProgress: 100,
        });
      }
    }, 300);
  },

  clearCaptions: () => {
    stopCaptionTimer();
    set({ captions: [], captionsEnabled: false, captionsGenerating: false, captionsProgress: 0 });
  },

  /**
   * First Draft: needs 3 or more clips. It trims every clip to a short cut,
   * adds music, applies the Cinematic look and starts captions.
   */
  startFirstDraft: () => {
    const state = get();
    if (state.firstDraft.status === 'working') return false;
    if (state.clips.length < FIRST_DRAFT_MIN_CLIPS) return false;
    stopFirstDraftTimer();
    set({ firstDraft: { status: 'working', progress: 0 }, isPlaying: false });
    let progress = 0;
    firstDraftTimer = setInterval(() => {
      progress = Math.min(100, progress + 12 + Math.floor(Math.random() * 9));
      set({ firstDraft: { status: 'working', progress } });
      if (progress >= 100) {
        stopFirstDraftTimer();
        const current = get();
        const def = RESTYLE_PRESETS[0];
        const clips = current.clips.map((clip) => {
          const length = Math.min(
            clip.sourceDuration,
            clip.type === 'video' ? 2.5 : PHOTO_CLIP_SECONDS
          );
          return { ...clip, start: 0, end: Math.max(length, MIN_CLIP_SECONDS) };
        });
        const active = Math.min(current.currentClip, clips.length - 1);
        set({
          clips,
          currentClip: active,
          trimStart: clips[active].start,
          trimEnd: clips[active].end,
          playhead: 0,
          filter: def.filter,
          filterIntensity: def.filterIntensity,
          effect: def.effect,
          restylePreset: def.id,
          texts: current.texts.map((item) => ({
            ...item,
            font: def.textFont,
            color: def.textColor,
            background: def.textBackground,
          })),
          firstDraft: { status: 'ready', progress: 100 },
        });
        // Add the first trending track from the global catalogue.
        void getTrendingAudiusTracks('')
          .then((tracks) => {
            const first = tracks[0];
            if (!first) return;
            if (get().audio) return;
            set({
              audio: {
                id: first.id,
                title: first.name,
                artist: first.artist,
                duration: Math.max(1, Math.round(first.duration || 0)),
                previewUrl: getAudiusStreamUrl(first.id),
                artworkUrl: first.artworkUrl ?? null,
              },
            });
          })
          .catch(() => undefined);
        get().generateCaptions();
      }
    }, 250);
    return true;
  },

  setAutoCutPlan: (autoCutPlan) => set({ autoCutPlan }),

  setExportResolution: (resolution) =>
    set((state) => ({ exportSettings: { ...state.exportSettings, resolution } })),
  setExportFrameRate: (frameRate) =>
    set((state) => ({ exportSettings: { ...state.exportSettings, frameRate } })),

  saveDraft: () => {
    const state = get();
    const draft = draftFromState(state);
    set((current) => ({ drafts: [draft, ...current.drafts] }));
    return draft.id;
  },

  loadDraft: (id) => {
    const draft = get().drafts.find((item) => item.id === id);
    if (!draft) return false;
    stopCaptionTimer();
    stopFirstDraftTimer();
    const first = draft.clips[0];
    set({
      projectName: draft.name,
      clips: draft.clips,
      currentClip: 0,
      trimStart: first ? first.start : 0,
      trimEnd: first ? first.end : 0,
      texts: draft.texts,
      stickers: draft.stickers,
      audio: draft.audio,
      voiceoverUri: draft.voiceoverUri,
      voiceoverVolume: draft.voiceoverVolume ?? 100,
      soundEffect: draft.soundEffect,
      beatSync: draft.beatSync,
      filter: draft.filter,
      filterIntensity: 90,
      effect: draft.effect,
      lut: draft.lut,
      logSource: draft.logSource ?? false,
      logProfile: draft.logProfile ?? null,
      speed: draft.speed,
      cameraVolume: draft.cameraVolume,
      musicVolume: draft.musicVolume,
      overlay: draft.overlay,
      captions: draft.captions,
      captionsEnabled: draft.captionsEnabled,
      captionsStyle: draft.captionsStyle,
      captionsLanguage: draft.captionsLanguage,
      captionsSecondLanguage: draft.captionsSecondLanguage,
      exportSettings: draft.exportSettings,
      autoCutPlan: draft.autoCutPlan ?? null,
      playhead: 0,
      isPlaying: false,
      captionsGenerating: false,
      captionsProgress: 0,
      firstDraft: { status: 'idle', progress: 0 },
      restylePreset: null,
    });
    return true;
  },

  deleteDraft: (id) =>
    set((state) => ({ drafts: state.drafts.filter((draft) => draft.id !== id) })),

  reset: () => {
    stopCaptionTimer();
    stopFirstDraftTimer();
    set({ ...INITIAL, drafts: get().drafts });
  },
}));

/** The export payload for the Share step. Returns null when there is no clip. */
export function buildEditorResult(state: EditorState): EditorResultData | null {
  const first = state.clips[0];
  const last = state.clips[state.clips.length - 1];
  if (!first || !last) return null;
  return {
    videoUri: first.uri,
    trimStart: first.start,
    trimEnd: last.end,
    speed: state.speed,
    filter: state.filter,
    filterIntensity: state.filterIntensity,
    effect: state.effect,
    lut: state.lut,
    logProfile: state.logProfile,
    texts: state.texts,
    stickers: state.stickers,
    audio: state.audio,
    voiceoverUri: state.voiceoverUri,
    voiceoverVolume: state.voiceoverVolume,
    soundEffect: state.soundEffect,
    cameraVolume: state.cameraVolume,
    musicVolume: state.musicVolume,
    overlay: state.overlay,
    captions: state.captions,
    captionsEnabled: state.captionsEnabled,
    captionsStyle: state.captionsStyle,
    clips: state.clips.map((clip) => ({ uri: clip.uri, start: clip.start, end: clip.end })),
    exportSettings: state.exportSettings,
    autoCutPlan: state.autoCutPlan,
    type: state.createType,
  };
}

/* -------------------------------------------------------------------------- */
/* Drafts persistence                                                         */
/* -------------------------------------------------------------------------- */

const DRAFTS_KEY = 'esogram.editor.drafts.v1';

async function loadEditorDrafts(): Promise<void> {
  try {
    // An app update clears transient drafts before any store reads them.
    await ensureLaunchCleanup();
    const raw = await AsyncStorage.getItem(DRAFTS_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      // A draft saved by an older build may miss the LOG fields.
      const drafts = (parsed as EditorDraft[]).map((draft) => ({
        ...draft,
        logSource: draft.logSource ?? false,
        logProfile: draft.logProfile ?? null,
      }));
      useEditorStore.setState({ drafts });
    }
  } catch {
    // A corrupt value starts with no drafts.
  }
}

if (typeof window !== 'undefined') {
  void loadEditorDrafts();
  useEditorStore.subscribe((state, previous) => {
    if (state.drafts === previous.drafts) return;
    AsyncStorage.setItem(DRAFTS_KEY, JSON.stringify(state.drafts)).catch(() => {});
  });
}
