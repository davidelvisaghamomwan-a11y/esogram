import type { AutoCutPlan } from '@/lib/media/autoCut';
import type { EditorClip, StickerOverlay, TextOverlay } from '@/src/types/create';
import type { CaptionItem, CaptionStyleSettings, MusicChoice } from './editorData';
import type { PostAudience } from '@/lib/api';

/** The media shown on the canvas. Times are milliseconds on the source file. */
export type EditorDraftMedia = {
  uri: string;
  kind: 'video' | 'image';
  width: number;
  height: number;
  durationMs: number;
  rotationDeg: 0 | 90 | 180 | 270;
  coverTimeMs: number;
};

/** The timeline: clips, the active clip, the multi-clip drawer and the AutoCut plan. */
export type EditorDraftTimeline = {
  segments: EditorClip[];
  activeSegmentId: string;
  isMultiClipDrawerOpen: boolean;
  autoCutPlan?: AutoCutPlan | null;
};

export type EditorDraftVoiceover = {
  id: string;
  uri: string;
  startMs: number;
  endMs: number;
  gain: number;
};

/** Sound selection, offsets, the three mix levels and ducking. */
export type EditorDraftAudio = {
  trackId?: string;
  trackUri?: string;
  trackStartMs: number;
  addedVolume: number;
  originalVolume: number;
  voiceoverVolume: number;
  musicFadeInMs: number;
  musicFadeOutMs: number;
  duckingEnabled: boolean;
  voiceovers: EditorDraftVoiceover[];
};

export type EditorDraftCaptionStatus = 'idle' | 'generating' | 'ready' | 'error';

export type EditorDraftCaptions = {
  status: EditorDraftCaptionStatus;
  cues: CaptionItem[];
  language?: string;
  style?: CaptionStyleSettings;
};

export type EditorDraftOverlays = {
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  mentions: StickerOverlay[];
  polls: StickerOverlay[];
  links: StickerOverlay[];
};

export type EditorDraftEffects = {
  filterId: string;
  motionEffectId: string;
  motionEffectStrength?: number;
};

export type EditorDraftPrivacy = {
  audience: PostAudience;
  allowComments: boolean;
  allowRemix: boolean;
  allowDuet: boolean;
  saveToDevice: boolean;
};

/** One in-memory draft that every editor tool reads and writes. */
export type EditorDraft = {
  media: EditorDraftMedia;
  timeline: EditorDraftTimeline;
  audio: EditorDraftAudio;
  captions: EditorDraftCaptions;
  overlays: EditorDraftOverlays;
  effects: EditorDraftEffects;
  privacy: EditorDraftPrivacy;
};

export type BuildEditorDraftInput = {
  clip: EditorClip;
  clips: EditorClip[];
  currentClip: number;
  autoCutPlan?: AutoCutPlan | null;
  isMultiClipDrawerOpen: boolean;
  rotationDeg: 0 | 90 | 180 | 270;
  coverTimeMs: number;
  music: MusicChoice | null;
  trackUri?: string;
  addedVolume: number;
  originalVolume: number;
  voiceoverVolume: number;
  musicFadeInMs: number;
  musicFadeOutMs: number;
  duckingEnabled: boolean;
  voiceovers: EditorDraftVoiceover[];
  captionStatus: EditorDraftCaptionStatus;
  captions: CaptionItem[];
  captionLanguage?: string;
  captionStyle?: CaptionStyleSettings;
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  filterId: string;
  motionEffectId: string;
  motionEffectStrength?: number;
  audience: PostAudience;
  allowComments: boolean;
  allowRemix: boolean;
  allowDuet: boolean;
  saveToDevice: boolean;
};

export function buildEditorDraft(input: BuildEditorDraftInput): EditorDraft {
  const active = input.clip;
  const durationMs = active.type === 'video'
    ? Math.max(0, Math.round(active.sourceDuration * 1000))
    : 0;
  const stickers = input.stickers;
  return {
    media: {
      uri: active.uri,
      kind: active.type === 'video' ? 'video' : 'image',
      width: active.width ?? 0,
      height: active.height ?? 0,
      durationMs,
      rotationDeg: input.rotationDeg,
      coverTimeMs: input.coverTimeMs,
    },
    timeline: {
      segments: input.clips,
      activeSegmentId: active.id,
      isMultiClipDrawerOpen: input.isMultiClipDrawerOpen,
      autoCutPlan: input.autoCutPlan ?? null,
    },
    audio: {
      ...(input.music ? { trackId: input.music.id, trackUri: input.trackUri ?? input.music.previewUrl } : {}),
      trackStartMs: Math.max(0, Math.round((input.music?.startTime ?? 0) * 1000)),
      addedVolume: input.addedVolume,
      originalVolume: input.originalVolume,
      voiceoverVolume: input.voiceoverVolume,
      musicFadeInMs: Math.max(0, Math.round(input.musicFadeInMs)),
      musicFadeOutMs: Math.max(0, Math.round(input.musicFadeOutMs)),
      duckingEnabled: input.duckingEnabled,
      voiceovers: input.voiceovers,
    },
    captions: {
      status: input.captionStatus,
      cues: input.captions,
      language: input.captionLanguage,
      style: input.captionStyle,
    },
    overlays: {
      texts: input.texts,
      stickers,
      mentions: stickers.filter((item) => item.kind === 'Mention'),
      polls: stickers.filter((item) => item.kind === 'Poll'),
      links: stickers.filter((item) => item.kind === 'Link'),
    },
    effects: {
      filterId: input.filterId,
      motionEffectId: input.motionEffectId,
      motionEffectStrength: input.motionEffectStrength,
    },
    privacy: {
      audience: input.audience,
      allowComments: input.allowComments,
      allowRemix: input.allowRemix,
      allowDuet: input.allowDuet,
      saveToDevice: input.saveToDevice,
    },
  };
}

/** A compact JSON-safe snapshot for the editor_data column and share metadata. */
export function draftPublishMetadata(draft: EditorDraft): Record<string, unknown> {
  return {
    media_kind: draft.media.kind,
    rotation_deg: draft.media.rotationDeg,
    cover_time_ms: draft.media.coverTimeMs,
    timeline: {
      segments: draft.timeline.segments.map((segment) => ({
        id: segment.id,
        start_ms: Math.round(segment.start * 1000),
        end_ms: Math.round(segment.end * 1000),
        type: segment.type,
        ...(segment.effect !== undefined ? { effect: segment.effect ? {
          id: segment.effect.id, strength: segment.effect.strength,
          start_ms: Math.round(segment.effect.start * 1000), end_ms: Math.round(segment.effect.end * 1000),
        } : null } : {}),
        ...(segment.effects !== undefined ? { effects: segment.effects.map((effect) => ({
          id: effect.id, strength: effect.strength,
          start_ms: Math.round(effect.start * 1000), end_ms: Math.round(effect.end * 1000),
        })) } : {}),
        ...(segment.motionBlur !== undefined ? { motion_blur: segment.motionBlur } : {}),
        ...(segment.reverse ? { reverse: true } : {}),
        ...(segment.freezeFrameUri ? { freeze_frame_uri: segment.freezeFrameUri, freeze_duration: segment.freezeDuration ?? 3 } : {}),
        ...(segment.mirrorX ? { mirror_x: true } : {}),
        ...(segment.mirrorY ? { mirror_y: true } : {}),
        ...(segment.animation && segment.animation !== 'None' ? { clip_animation: segment.animation } : {}),
        ...(segment.backgroundImageUri ? { background_image_uri: segment.backgroundImageUri } : {}),
        ...(segment.backgroundVideoUri ? { background_video_uri: segment.backgroundVideoUri } : {}),
        ...(segment.backgroundTransform ? { background_transform: segment.backgroundTransform } : {}),
      })),
      active_segment_id: draft.timeline.activeSegmentId,
      auto_cut_plan: draft.timeline.autoCutPlan ?? null,
    },
    audio: {
      track_id: draft.audio.trackId ?? null,
      track_start_ms: draft.audio.trackStartMs,
      added_volume: draft.audio.addedVolume,
      original_volume: draft.audio.originalVolume,
      voiceover_volume: draft.audio.voiceoverVolume,
      music_fade_in_ms: draft.audio.musicFadeInMs,
      music_fade_out_ms: draft.audio.musicFadeOutMs,
      ducking_enabled: draft.audio.duckingEnabled,
      voiceovers: draft.audio.voiceovers,
    },
    captions: {
      status: draft.captions.status,
      language: draft.captions.language ?? 'auto',
      style: draft.captions.style ?? null,
      cues: draft.captions.cues.map((cue) => ({
        id: cue.id,
        text: cue.text,
        start_ms: Math.round(cue.start * 1000),
        end_ms: Math.round(cue.end * 1000),
        words: (cue.words ?? []).map((word) => ({
          text: word.text,
          start_ms: Math.round(word.start * 1000),
          end_ms: Math.round(word.end * 1000),
        })),
        x: cue.x ?? 0.5,
        y: cue.y ?? null,
        scale: cue.scale ?? 1,
      })),
    },
    overlays: {
      mentions: draft.overlays.mentions.map((item) => item.label),
      polls: draft.overlays.polls.map((item) => item.label),
      links: draft.overlays.links.map((item) => item.label),
    },
    effects: draft.effects,
    privacy: draft.privacy,
  };
}
