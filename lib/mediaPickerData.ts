/**
 * Media picker types, presets and helpers.
 *
 * One set of types is shared by the three pickers (Story, Reel, Post), the
 * camera, the album sheet, the preview screen and the store. A screen never
 * invents its own shape, so a photo picked in one flow works in the others.
 *
 * Nothing in this file is fake data: the demo library for the web build lives
 * in `lib/mockMedia.ts`.
 */

/** Which create flow the picker belongs to. */
export type PickerKind = 'story' | 'reel' | 'post';

export type PickerMediaType = 'image' | 'video';

/** Tabs a picker can show. `gallery` is always first. */
export type PickerTab = 'gallery' | 'camera' | 'video' | 'photo' | 'boomerang' | 'templates';

/** Crop presets. `original` keeps the file's own ratio. */
export type CropRatio = '9:16' | '4:5' | '1:1' | 'original';

/** A device asset, normalised from expo-media-library or the web demo set. */
export type PickerAsset = {
  fileName?: string;
  mimeType?: string;
  fileSize?: number | null;
  id: string;
  uri: string;
  type: PickerMediaType;
  width: number;
  height: number;
  /** Seconds. 0 for a photo. */
  duration: number;
  /** Still frame for a video tile (generated on native, given on web). */
  thumbnail?: string;
  albumId?: string;
  creationTime?: number;
  /** Camera effect and filter chosen before capture; the editor applies them. */
  initialFilter?: string;
  initialFilterIntensity?: number;
  initialOnlineFilter?: { id: string; name: string; lutText: string; licence: string; attribution: string };
  initialEffectId?: string;
  initialEffectStrength?: number;
};

/** One album row. `count` is the number of assets the device reports. */
export type PickerAlbum = {
  id: string;
  title: string;
  count: number;
  cover?: string;
};

/** Edits that belong to one picked asset. */
export type PickerEdit = {
  cropRatio: CropRatio;
  filter: string;
  muted: boolean;
  /** Trim window in seconds for a video. */
  trimStart: number;
  trimEnd: number;
  /** Reel playback speed. 1 is normal. */
  speed: number;
  /** How long a photo stays on screen in a reel, in seconds. */
  photoDuration: number;
};

/** A picked asset with its own edits. */
export type PickerSelection = PickerAsset & { edit: PickerEdit };

export const DEFAULT_EDIT: PickerEdit = {
  cropRatio: 'original',
  filter: 'Original',
  muted: false,
  trimStart: 0,
  trimEnd: 0,
  speed: 1,
  photoDuration: 5,
};

/** Filter presets. `tint` is drawn over the preview, like the create editor. */
export const PICKER_FILTERS: { name: string; tint: string; opacity: number }[] = [
  { name: 'Original', tint: 'transparent', opacity: 0 },
  { name: 'Clarendon', tint: '#B9D4FF', opacity: 0.18 },
  { name: 'Juno', tint: '#FFD9A0', opacity: 0.16 },
  { name: 'Lark', tint: '#CFF5D8', opacity: 0.14 },
  { name: 'Moon', tint: '#D8D8D8', opacity: 0.3 },
  { name: 'Gingham', tint: '#FFF2D6', opacity: 0.22 },
  { name: 'Valencia', tint: '#FFC9A3', opacity: 0.2 },
];

/** Reel speeds offered above the timeline. */
export const PICKER_SPEEDS = [0.3, 0.5, 1, 2] as const;

/** Reel length choices. The picker filters videos longer than the choice. */
export const REEL_LENGTHS = [15, 30, 60, 90] as const;

export const CROP_RATIOS: { id: CropRatio; label: string; ratio: number | null }[] = [
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: 'original', label: 'Original', ratio: null },
];

/** Templates shown in the Reel picker. Slots are filled one by one. */
export type PickerTemplate = {
  id: string;
  name: string;
  slots: number;
  seconds: number;
  cover: string;
};

export const PICKER_TEMPLATES: PickerTemplate[] = [
  { id: 'tpl-trending-1', name: 'Trending', slots: 3, seconds: 15, cover: 'https://picsum.photos/seed/eso-tpl-1/300/400' },
  { id: 'tpl-trending-2', name: 'Slow zoom', slots: 1, seconds: 30, cover: 'https://picsum.photos/seed/eso-tpl-2/300/400' },
  { id: 'tpl-trending-3', name: 'Beat cut', slots: 5, seconds: 60, cover: 'https://picsum.photos/seed/eso-tpl-3/300/400' },
];

/** Per-mode defaults the three route files share. */
export type PickerConfig = {
  title: string;
  /** Grid columns: 4 for Story/Reel (small thumbs), 3 for Post (bigger). */
  columns: number;
  tabs: PickerTab[];
  maxSelect: number;
  /** Hard length limit for a picked video, in seconds. */
  maxSeconds: number;
  /** Black for Story/Reel, white for Post. */
  dark: boolean;
  /** 9:16 for Story/Reel, 4:5 for Post. */
  previewRatio: number;
};

export const PICKER_CONFIG: Record<PickerKind, PickerConfig> = {
  story: {
    title: 'Add to Story',
    columns: 4,
    tabs: ['gallery', 'camera', 'boomerang'],
    maxSelect: 10,
    maxSeconds: 60,
    dark: true,
    previewRatio: 9 / 16,
  },
  reel: {
    title: 'New Reel',
    columns: 4,
    tabs: ['gallery', 'camera', 'templates'],
    maxSelect: 10,
    maxSeconds: 90,
    dark: true,
    previewRatio: 9 / 16,
  },
  post: {
    title: 'New Post',
    columns: 3,
    tabs: ['gallery', 'photo', 'video'],
    maxSelect: 10,
    maxSeconds: 60,
    dark: false,
    previewRatio: 4 / 5,
  },
};

export const TAB_LABELS: Record<PickerTab, string> = {
  gallery: 'Gallery',
  camera: 'Camera',
  video: 'Video',
  photo: 'Photo',
  boomerang: 'Boomerang',
  templates: 'Templates',
};

/** A fresh edit block for an asset (trim starts at 0 and ends at the clip end). */
export function editFor(asset: PickerAsset): PickerEdit {
  return { ...DEFAULT_EDIT, trimEnd: Math.max(1, Math.round(asset.duration)) };
}

/** Wraps an asset into a selection. */
export function toSelection(asset: PickerAsset): PickerSelection {
  return { ...asset, edit: editFor(asset) };
}

/** 0:15 / 1:03 — used on every video thumb and the preview. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/** Width / height the preview box should use for a selection. */
export function previewAspect(kind: PickerKind, edit?: PickerEdit): number {
  const crop = CROP_RATIOS.find((item) => item.id === edit?.cropRatio)?.ratio;
  if (crop) return crop;
  return kind === 'post' ? 4 / 5 : 9 / 16;
}

/** Reel length used on a selection after trimming. */
export function effectiveSeconds(selection: PickerSelection): number {
  if (selection.type === 'image') return selection.edit.photoDuration;
  const trimmed = selection.edit.trimEnd - selection.edit.trimStart;
  return trimmed > 0 ? trimmed : selection.duration;
}

/** True when the clip fits the picker's limit. */
export function withinLimit(asset: PickerAsset, maxSeconds: number): boolean {
  return asset.type === 'image' || asset.duration <= maxSeconds + 0.5;
}
