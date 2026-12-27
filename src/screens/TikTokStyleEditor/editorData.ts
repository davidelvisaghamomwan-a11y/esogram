import type { ClipAnimation } from '@/src/types/create';

/**
 * The editor settings a post was made with, saved on the post as `editor_data`.
 * Only what the editor actually has is written: filter, strength, text and
 * sticker overlays with their timing, drawings, and playback speed. Cover
 * settings are not part of it yet.
 */

/** One finger stroke. Points are 0 to 1 of the frame's width and height. */
export type DrawStroke = {
  color: string;
  /** Brush diameter in px at a 360 px wide frame. */
  size: number;
  points: [number, number][];
};

/** The added sound: which track, where its clip starts, its length and the track's length. */
export type MusicChoice = {
  id: string;
  title: string;
  artist: string;
  startTime: number;
  /** Selected music clip length in seconds. */
  duration?: number;
  trackDuration?: number;
  /** Explicit selected source range, in seconds. */
  trimStart?: number;
  trimDuration?: number;
  /** Start at zero and repeat the selected song until the media ends. */
  loopToFit?: boolean;
  /** Direct stream URL for original audio attached from an audio page. */
  previewUrl?: string;
  /** True when the sound is a creator's original audio, not a catalogue song. */
  isOriginal?: boolean;
};

export type CaptionWordTiming = { text: string; start: number; end: number };
export type CaptionFont = 'Classic' | 'Bold' | 'Rounded' | 'Serif' | 'Mono';

/** One shared style for every caption line. */
export type CaptionStyleSettings = {
  font: CaptionFont;
  color: string;
  /** A CSS colour, or 'transparent' for no background. */
  background: string;
  size: 'S' | 'M' | 'L';
  /** Colour the spoken word, karaoke style, only while it is spoken. */
  highlight: boolean;
  highlightColor: string;
  position: 'top' | 'middle' | 'bottom';
};

export const DEFAULT_CAPTION_STYLE: CaptionStyleSettings = {
  font: 'Bold',
  color: '#FFFFFF',
  background: 'transparent',
  size: 'M',
  highlight: false,
  highlightColor: '#25F4EE',
  position: 'bottom',
};

/** A timed caption line. Times are on the timeline, in seconds. */
export type CaptionItem = {
  id: string;
  text: string;
  start: number;
  end: number;
  color: string;
  /** A CSS colour, or 'transparent' for no background. */
  background: string;
  size: 'S' | 'M' | 'L';
  position: 'top' | 'middle' | 'bottom';
  font?: CaptionFont;
  highlight?: boolean;
  highlightColor?: string;
  /** Word timings inside the line, on the timeline. Optional for older drafts. */
  words?: CaptionWordTiming[];
  /** Centre of the caption on the frame, 0 to 1. Missing means the style position. */
  x?: number;
  y?: number;
  /** Size multiplier from pinch. Missing means 1. */
  scale?: number;
};

export type EditorDataSource = {
  music: MusicChoice | null;
  /** 0 to 1: the added sound's level in the mix. */
  musicVolume: number;
  /** Added music fade in and fade out, in seconds. */
  musicFadeIn?: number;
  musicFadeOut?: number;
  /** True when the Sound button is off: the added sound is silent and the slider level is kept. */
  musicMuted?: boolean;
  /** 0 to 1: the video's own sound level in the mix. */
  videoVolume: number;
  /** The recorded voiceover: its level and length. The audio itself is mixed into the video. */
  voiceover: { volume: number; durationMs: number } | null;
  filter: string;
  filterIntensity: number;
  speed: number;
  texts: unknown[];
  stickers: unknown[];
  drawings: DrawStroke[];
  captions: CaptionItem[];
  captionLanguage?: string;
  captionStyle?: CaptionStyleSettings;
  /** The chosen effect, or null for none. */
  effect: { id: string; name: string } | null;
  /** The transition between clips: 'none', 'fade' or 'flash'. */
  transition: string;
  /** The video frame shape: 1:1, 3:4, 4:5 or 9:16. */
  videoSize?: string;
  /** Video zoom and position inside the frame, as shares of the frame size. */
  videoTransform?: { scale: number; x: number; y: number };
  /** The clips in order: what each one is and which part of its source is used, in seconds. */
  clips: { type: string; start: number; end: number; sourceDuration: number; animation?: ClipAnimation }[];
};

/** Four decimals are plenty for a 1080 px frame and keep the saved JSON small. */
function roundPoint([x, y]: [number, number]): [number, number] {
  return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
}

export function buildEditorData(state: EditorDataSource): Record<string, unknown> {
  return {
    version: 1,
    filter: { name: state.filter, intensity: state.filterIntensity },
    speed: state.speed,
    texts: state.texts,
    stickers: state.stickers,
    music: state.music,
    music_volume: state.musicVolume,
    music_fade_in: state.musicFadeIn ?? 0,
    music_fade_out: state.musicFadeOut ?? 0,
    music_muted: state.musicMuted === true,
    voiceover: state.voiceover ? { volume: state.voiceover.volume, duration_ms: state.voiceover.durationMs } : null,
    video_volume: state.videoVolume,
    captions: state.captions,
    caption_language: state.captionLanguage ?? 'auto',
    caption_style: state.captionStyle ?? DEFAULT_CAPTION_STYLE,
    effect: state.effect ? { id: state.effect.id, name: state.effect.name } : null,
    transition: state.transition,
    video_size: state.videoSize ?? '9:16',
    video_transform: state.videoTransform ?? { scale: 1, x: 0, y: 0 },
    clips: state.clips.map((clip) => ({
      type: clip.type,
      start: clip.start,
      end: clip.end,
      source_duration: clip.sourceDuration,
      ...(clip.animation && clip.animation !== 'None' ? { animation: clip.animation } : {}),
    })),
    drawings: state.drawings.map((stroke) => ({
      color: stroke.color,
      size: stroke.size,
      points: stroke.points.map(roundPoint),
    })),
  };
}
