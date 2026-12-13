/**
 * Filter design tokens and the built-in filter presets.
 *
 * Colours and sizes follow the brief: the tray is 88 high with 56×56 circles
 * and 11 px bold names, the selected circle has a 2 px border and a check, the
 * slider is 32 high and sits above the tray, and the preview is the full media.
 * Story surfaces are black, post surfaces are white.
 */
import type { Filter, FilterCategory, FilterParams } from '@/lib/filters';

export const FILTER_UI = {
  trayHeight: 88,
  thumb: 56,
  gap: 12,
  padding: 12,
  sliderHeight: 32,
  postPreviewHeight: 360,
  nameSize: 11,
  intensityLabel: 12,
  categoryLabel: 12,
  customName: 14,
  selectedBorder: 2,
  radius: 999,
} as const;

export type FilterSurface = 'story' | 'post';

export const FILTER_SURFACE: Record<
  FilterSurface,
  {
    background: string;
    trayBg: string;
    name: string;
    nameSelected: string;
    selectedBorder: string;
    track: string;
    thumb: string;
    label: string;
    muted: string;
  }
> = {
  story: {
    background: '#000000',
    trayBg: 'rgba(0,0,0,0.80)',
    name: 'rgba(255,255,255,0.72)',
    nameSelected: '#FFFFFF',
    selectedBorder: '#FFFFFF',
    track: 'rgba(255,255,255,0.30)',
    thumb: '#FFFFFF',
    label: '#FFFFFF',
    muted: 'rgba(255,255,255,0.55)',
  },
  post: {
    background: '#FFFFFF',
    trayBg: 'rgba(255,255,255,0.96)',
    name: 'rgba(0,0,0,0.55)',
    nameSelected: '#000000',
    selectedBorder: '#000000',
    track: 'rgba(0,0,0,0.16)',
    thumb: '#FFFFFF',
    label: '#000000',
    muted: 'rgba(0,0,0,0.5)',
  },
};

export const FILTER_CATEGORIES: { id: FilterCategory | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'CLASSIC', label: 'Classic' },
  { id: 'VINTAGE', label: 'Vintage' },
  { id: 'CINEMATIC', label: 'Cinematic' },
  { id: 'BEAUTY', label: 'Beauty' },
  { id: 'BLACK_WHITE', label: 'Black & White' },
  { id: 'CUSTOM', label: 'Custom' },
];

/** The image a filter card shows before the user picks their own media. */
export const FILTER_SAMPLE_MEDIA = 'https://picsum.photos/id/1015/900/1200';

export const FILTER_TINT_SWATCHES = [
  { name: 'None', color: 'transparent' },
  { name: 'Sky', color: '#3B6EA5' },
  { name: 'Amber', color: '#FF9A4D' },
  { name: 'Sand', color: '#F4E7D3' },
  { name: 'Rose', color: '#E8B7B0' },
  { name: 'Mint', color: '#7FC7B0' },
  { name: 'Violet', color: '#B9A0E8' },
  { name: 'Lime', color: '#C7E88F' },
] as const;

const P = (params: Partial<FilterParams>): FilterParams => ({
  brightness: 1,
  contrast: 1,
  saturation: 1,
  warmth: 0,
  vignette: 0,
  grain: 0,
  fade: 0,
  sepia: 0,
  grayscale: 0,
  tintColor: '#FFFFFF',
  tintIntensity: 0,
  ...params,
});

/** The preset a new edit starts on. Intensity 0 would equal this. */
export const NORMAL_FILTER: Filter = {
  id: 'original',
  name: 'Normal',
  category: 'CLASSIC',
  params: P({}),
  previewUrl: null,
  isCustom: false,
  creatorId: null,
  creatorUsername: null,
  usesCount: 0,
  isFavorite: false,
  isRecent: false,
  isPublic: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Every built-in filter, in the order the tray shows them. The Worker seeds
 * the same rows so a signed-in account gets the same list with use counts.
 */
export const FILTERS: Filter[] = [
  NORMAL_FILTER,
  {
    ...NORMAL_FILTER,
    id: 'clarendon',
    name: 'Clarendon',
    params: P({ brightness: 1.06, contrast: 1.2, saturation: 1.16, warmth: 0.04, tintColor: '#3B6EA5', tintIntensity: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'juno',
    name: 'Juno',
    params: P({ brightness: 1.04, contrast: 1.1, saturation: 1.3, warmth: 0.2, tintColor: '#FF7A00', tintIntensity: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'gingham',
    name: 'Gingham',
    category: 'VINTAGE',
    params: P({ brightness: 1.08, contrast: 0.95, saturation: 0.9, fade: 0.14, tintColor: '#F4E7D3', tintIntensity: 0.16 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'lark',
    name: 'Lark',
    category: 'BEAUTY',
    params: P({ brightness: 1.1, contrast: 1.05, saturation: 1.1, warmth: 0.05, tintColor: '#87CEEB', tintIntensity: 0.08 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'lofi',
    name: 'Lofi',
    category: 'VINTAGE',
    params: P({ brightness: 0.98, contrast: 1.14, saturation: 0.86, fade: 0.2, tintColor: '#6B4F8A', tintIntensity: 0.14 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'moon',
    name: 'Moon',
    category: 'BLACK_WHITE',
    params: P({ brightness: 1.02, contrast: 1.15, grayscale: 0.35, tintColor: '#8E8E8E', tintIntensity: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'reyes',
    name: 'Reyes',
    category: 'VINTAGE',
    params: P({ brightness: 1.05, contrast: 0.92, saturation: 0.85, warmth: 0.12, fade: 0.18, sepia: 0.2 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'valencia',
    name: 'Valencia',
    params: P({ brightness: 1.08, contrast: 1.05, saturation: 1.15, warmth: 0.18, fade: 0.08 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'xpro',
    name: 'X-Pro II',
    params: P({ contrast: 1.15, saturation: 1.2, warmth: 0.1, grain: 0.15 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'lofi',
    name: 'Lo-Fi',
    category: 'VINTAGE',
    params: P({ contrast: 1.25, saturation: 1.2, vignette: 0.35, grain: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'aden',
    name: 'Aden',
    category: 'BEAUTY',
    params: P({ brightness: 1.06, contrast: 0.95, saturation: 0.9, tintColor: '#E8B7B0', tintIntensity: 0.12 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'perpetua',
    name: 'Perpetua',
    params: P({ brightness: 1.05, contrast: 1.05, saturation: 0.95, tintColor: '#7FC7B0', tintIntensity: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'nashville',
    name: 'Nashville',
    category: 'VINTAGE',
    params: P({ brightness: 1.08, contrast: 1.05, warmth: 0.15, fade: 0.06, tintColor: '#E8B7B0', tintIntensity: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'sierra',
    name: 'Sierra',
    category: 'VINTAGE',
    params: P({ brightness: 1.05, contrast: 0.9, saturation: 0.85, warmth: 0.18, vignette: 0.25 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'hudson',
    name: 'Hudson',
    params: P({ brightness: 1.02, contrast: 1.15, saturation: 0.9, tintColor: '#A8C7E8', tintIntensity: 0.15 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'kelvin',
    name: 'Kelvin',
    category: 'BEAUTY',
    params: P({ brightness: 1.1, contrast: 1.05, saturation: 1.25, warmth: 0.25, vignette: 0.18 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'maven',
    name: 'Maven',
    category: 'VINTAGE',
    params: P({ brightness: 1.05, saturation: 0.9, sepia: 0.25, vignette: 0.25 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'stinson',
    name: 'Stinson',
    category: 'BEAUTY',
    params: P({ brightness: 1.12, contrast: 0.98, saturation: 0.85, fade: 0.1, tintColor: '#C9B7E8', tintIntensity: 0.08 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'vesper',
    name: 'Vesper',
    category: 'BEAUTY',
    params: P({ brightness: 1.1, contrast: 1.05, saturation: 1.1, warmth: 0.2 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'noir',
    name: 'Noir',
    category: 'BLACK_WHITE',
    params: P({ brightness: 0.98, contrast: 1.25, grayscale: 1, grain: 0.12, vignette: 0.2 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'silver',
    name: 'Silver',
    category: 'BLACK_WHITE',
    params: P({ brightness: 1.08, contrast: 0.95, grayscale: 1, fade: 0.12 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'film',
    name: 'Film',
    category: 'CINEMATIC',
    params: P({ contrast: 1.1, saturation: 0.9, grain: 0.25, vignette: 0.35, fade: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'teal-orange',
    name: 'Teal & Orange',
    category: 'CINEMATIC',
    params: P({ contrast: 1.15, saturation: 1.15, warmth: 0.12, tintColor: '#1F8A8A', tintIntensity: 0.12 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'golden-hour',
    name: 'Golden Hour',
    category: 'BEAUTY',
    params: P({ brightness: 1.08, saturation: 1.05, warmth: 0.22, tintColor: '#FFC98A', tintIntensity: 0.12 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'soft-glow',
    name: 'Soft Glow',
    category: 'BEAUTY',
    params: P({ brightness: 1.12, contrast: 0.9, saturation: 1.05, fade: 0.15 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'peach',
    name: 'Peach',
    category: 'BEAUTY',
    params: P({ warmth: 0.15, tintColor: '#FFB7A0', tintIntensity: 0.1 }),
  },
  {
    ...NORMAL_FILTER,
    id: 'night',
    name: 'Night',
    category: 'CINEMATIC',
    params: P({ brightness: 0.92, contrast: 1.2, saturation: 0.9, tintColor: '#2B3F8A', tintIntensity: 0.2 }),
  },
];

/** One-tap intensity presets under the slider. */
export const INTENSITY_PRESETS = [
  { label: 'Light', value: 0.35 },
  { label: 'Medium', value: 0.65 },
  { label: 'Strong', value: 1 },
] as const;

/** Find a built-in filter by id or by name (stories stored a name before ids). */
export function findBuiltIn(key: string | null | undefined): Filter | null {
  if (!key) return null;
  const value = key.trim().toLowerCase();
  return (
    FILTERS.find((item) => item.id.toLowerCase() === value) ??
    FILTERS.find((item) => item.name.toLowerCase() === value) ??
    null
  );
}

export function filterCategoryLabel(category: FilterCategory): string {
  return FILTER_CATEGORIES.find((item) => item.id === category)?.label ?? category;
}

export function scaledParams(params: FilterParams, intensity: number): FilterParams {
  const k = Math.max(0, Math.min(1, intensity));
  return {
    ...params,
    brightness: 1 + (params.brightness - 1) * k,
    contrast: 1 + (params.contrast - 1) * k,
    saturation: 1 + (params.saturation - 1) * k,
    warmth: params.warmth * k,
    vignette: params.vignette * k,
    grain: params.grain * k,
    fade: params.fade * k,
    sepia: params.sepia * k,
    grayscale: params.grayscale * k,
    tintIntensity: params.tintIntensity * k,
  };
}
