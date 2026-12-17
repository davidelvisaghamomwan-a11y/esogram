/**
 * Shared draft for the new Reel flow (ReelUpload, ReelAudio, ReelEffects,
 * ReelTimer, ReelSpeed, ReelEditor, ReelText, ReelStickers, ReelShare).
 *
 * One in-memory reel object travels through every Reel page:
 * reel = {
 *   video, duration,
 *   trim: { start, end },
 *   clips: [{ id, start, end }],
 *   texts: [{ id, text, color, size, x, y, style, font }],
 *   stickers: [{ id, emoji, x, y, size }],
 *   audio: { id, title, artist, url, duration } | null,
 *   effect: { id, name } | null,
 *   timer: { countdown, clipLength } | null,
 *   speed: 0.3 | 0.5 | 1 | 2 | 3,
 * }
 */
import type { ReelEffect } from '@/lib/reelEffects';
import type { ReelTextFont } from '@/lib/reelTextStyles';
import type { ReelStickerItem, ReelStickerType, ReelStickerData } from '@/lib/reelStickers';

export type { ReelEffect, ReelTextFont, ReelStickerItem, ReelStickerType, ReelStickerData };

export type ReelAudioTrack = {
  id: string;
  title: string;
  artist: string;
  url: string;
  duration?: number;
};

export type ReelTimerConfig = {
  countdown: 3 | 10;
  clipLength: 15 | 30 | 60 | 90;
};

export type ReelSpeed = 0.3 | 0.5 | 1 | 2 | 3;

export const REEL_SPEEDS: ReelSpeed[] = [0.3, 0.5, 1, 2, 3];

export function formatReelSpeed(speed: number): string {
  return `${speed}x`;
}

export type ReelScheduledAt = { date: string; time: string; status: 'scheduled' };

export type ReelAdvanced = {
  hideLikesThisPost: boolean;
  commentsOff: boolean;
  hideLikesAll: boolean;
  showAILabel: boolean;
  allowDownloads: boolean;
  scheduleEnabled: boolean;
  scheduledAt: ReelScheduledAt | null;
};

export const DEFAULT_REEL_ADVANCED: ReelAdvanced = {
  hideLikesThisPost: false,
  commentsOff: false,
  hideLikesAll: false,
  showAILabel: true,
  allowDownloads: true,
  scheduleEnabled: false,
  scheduledAt: null,
};

export type ReelMix = { originalVolume: number; musicVolume: number };

/** Original video audio starts low (20%), music starts high (90%). */
export const DEFAULT_REEL_MIX: ReelMix = { originalVolume: 20, musicVolume: 90 };

export type ReelTrim = { start: number; end: number };
export type ReelClip = { id: string; start: number; end: number };

export type ReelTextItem = {
  id: string;
  text: string;
  color: string;
  size: number;
  x: number;
  y: number;
  rotation: number;
  start: number;
  end: number;
  font: ReelTextFont;
  style?: 'plain' | 'box' | 'glow' | 'shadow';
};

export type ReelDraftState = {
  video: string | null;
  duration: number;
  trim: ReelTrim;
  clips: ReelClip[];
  texts: ReelTextItem[];
  stickers: ReelStickerItem[];
  audio: ReelAudioTrack | null;
  effect: ReelEffect | null;
  timer: ReelTimerConfig | null;
  speed: ReelSpeed;
  /** Cover chosen on the Add Cover page (video frame or gallery photo). */
  cover: string | null;
  /** Reel Advanced Settings (same as Post + allow downloads + schedule). */
  advanced: ReelAdvanced;
  /** Audio Mix: original video volume and music volume, 0-100. */
  mix: ReelMix;
};

let state: ReelDraftState = {
  video: null,
  duration: 15,
  trim: { start: 0, end: 0 },
  clips: [],
  texts: [],
  stickers: [],
  audio: null,
  effect: null,
  timer: null,
  speed: 1,
  cover: null,
  advanced: { ...DEFAULT_REEL_ADVANCED },
  mix: { ...DEFAULT_REEL_MIX },
};

export function peekReelDraft(): ReelDraftState {
  return state;
}

export function updateReelDraft(patch: Partial<ReelDraftState>): void {
  state = { ...state, ...patch };
}

export function setReelAudio(audio: ReelAudioTrack | null): void {
  state = { ...state, audio };
}

export function setReelEffect(effect: ReelEffect | null): void {
  state = { ...state, effect };
}

export function setReelTimer(timer: ReelTimerConfig | null): void {
  state = { ...state, timer };
}

export function setReelSpeed(speed: ReelSpeed): void {
  state = { ...state, speed };
}

export function setReelMix(mix: Partial<ReelMix>): void {
  state = { ...state, mix: { ...state.mix, ...mix } };
}

/** Discard editor edits (trim, clips, texts, stickers) but keep audio/effect/speed. */
export function resetReelEdits(duration?: number): void {
  const dur = Math.max(1, duration ?? state.duration ?? 15);
  state = {
    ...state,
    trim: { start: 0, end: dur },
    clips: [{ id: 'clip-1', start: 0, end: dur }],
    texts: [],
    stickers: [],
  };
}

export function clearReelDraft(): void {
  state = {
    video: null,
    duration: 15,
    trim: { start: 0, end: 0 },
    clips: [],
    texts: [],
    stickers: [],
    audio: null,
    effect: null,
    timer: null,
    speed: 1,
    cover: null,
    advanced: { ...DEFAULT_REEL_ADVANCED },
    mix: { ...DEFAULT_REEL_MIX },
  };
}
