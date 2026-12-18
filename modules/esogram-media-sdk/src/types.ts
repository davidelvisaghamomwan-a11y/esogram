export type EsogramMediaKind = 'photo' | 'video';
export type EsogramMediaMode = 'post' | 'story' | 'reel';
export type MediaFilter = 'original' | 'vivid' | 'warm' | 'cool' | 'mono' | 'cinema';
export type MediaVideoSegment = { id: string; startMs: number; endMs: number; speed: number };
export type MediaClipTransition = { afterSegmentId: string; style: 'fade-black'; durationMs: number };
export type MediaMusicTrack = { id: string; title: string; artist: string; uri: string; durationMs: number };
export type MediaAudioTrack = { id: string; uri: string; startAtMs: number; sourceStartMs: number; sourceEndMs?: number; volume: number; loop: boolean };
export type MediaTool = 'filters' | 'adjust' | 'crop' | 'text' | 'stickers' | 'draw' | 'trim' | 'split' | 'speed' | 'music' | 'effects';
export type CropPreset = 'original' | 'square' | 'portrait' | 'story';
import type { PhotoLayer } from './layers';

export type MediaEditRecipe = {
  version: 1;
  kind: EsogramMediaKind;
  mode: EsogramMediaMode;
  filter: MediaFilter;
  filterIntensity: number;
  brightness: number;
  contrast: number;
  saturation: number;
  rotation: 0 | 90 | 180 | 270;
  cropPreset: CropPreset;
  trimStartMs: number;
  trimEndMs: number;
  speed: number;
  muted: boolean;
  musicStartMs: number;
  musicEndMs: number;
  musicVolume: number;
  musicTrack?: MediaMusicTrack | null;
  /** Additional independent music, voiceover or sound-effect tracks. */
  audioTracks?: MediaAudioTrack[];
  videoSegments?: MediaVideoSegment[];
  clipTransitions?: MediaClipTransition[];
  /** Editable overlays are stored in the draft recipe, not as transient UI state. */
  layers: PhotoLayer[];
};

export type EsogramMediaAsset = {
  uri: string;
  kind: EsogramMediaKind;
  width?: number;
  height?: number;
  durationMs?: number;
  mimeType?: string;
  fileName?: string;
};

export const createDefaultRecipe = (asset: EsogramMediaAsset, mode: EsogramMediaMode): MediaEditRecipe => ({
  version: 1, kind: asset.kind, mode, filter: 'original', filterIntensity: 100,
  brightness: 0, contrast: 0, saturation: 0, rotation: 0, cropPreset: 'original',
  trimStartMs: 0, trimEndMs: asset.kind === 'video' ? Math.max(0, asset.durationMs ?? 0) : 0,
  speed: 1, muted: false, musicStartMs: 0, musicEndMs: 0, musicVolume: 1, layers: [],
});
