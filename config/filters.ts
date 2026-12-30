/**
 * Filter design tokens and the built-in filter presets.
 *
 * Colours and sizes follow the brief: the tray is 88 high with 56×56 circles
 * and 11 px bold names, the selected circle has a 2 px border and a check, the
 * slider is 32 high and sits above the tray, and the preview is the full media.
 * Story surfaces are black, post surfaces are white.
 */
import { Asset } from 'expo-asset';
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
  { id: 'CREATIVE', label: 'Creative' },
  { id: 'ADJUSTMENT', label: 'Adjust' },
  { id: 'VINTAGE', label: 'Vintage' },
  { id: 'CINEMATIC', label: 'Cinema' },
  { id: 'BEAUTY', label: 'Beauty' },
  { id: 'BLACK_WHITE', label: 'Black & White' },
  { id: 'SPARK', label: 'Spark LUT' },
  { id: 'WIDE_COLOR', label: 'Wide color' },
  { id: 'CUSTOM', label: 'Custom' },
];

/** The one local sample photo every filter thumbnail and fallback preview uses. */
const FILTER_SAMPLE_ASSET = Asset.fromModule(require('@/assets/images/filter-sample.jpg'));
export const FILTER_SAMPLE_MEDIA = FILTER_SAMPLE_ASSET.localUri ?? FILTER_SAMPLE_ASSET.uri;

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
  skinSmoothness: 0,
  whitening: 0,
  eyeEnlargement: 0,
  faceSlimming: 0,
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
 * The named sets from the brief that the first tray did not carry yet:
 * Classic extras, Creative, Adjustment and Cinema. Each one is still a small
 * set of numbers, so a preview costs nothing extra.
 */
const NAMED_FILTERS: Filter[] = [
  { ...NORMAL_FILTER, id: 'amaro', name: 'Amaro', params: P({ brightness: 1.1, contrast: 0.95, saturation: 1.1, warmth: 0.1, tintColor: '#E8C9A0', tintIntensity: 0.12 }) },
  { ...NORMAL_FILTER, id: 'inkwell', name: 'Inkwell', category: 'BLACK_WHITE', params: P({ contrast: 1.3, grayscale: 1, vignette: 0.25 }) },
  { ...NORMAL_FILTER, id: 'mayfair', name: 'Mayfair', params: P({ brightness: 1.08, contrast: 1.05, saturation: 1.05, tintColor: '#F3D6E4', tintIntensity: 0.14 }) },
  { ...NORMAL_FILTER, id: 'ludwig', name: 'Ludwig', params: P({ brightness: 1.06, contrast: 1.1, saturation: 1.05, warmth: 0.08 }) },
  { ...NORMAL_FILTER, id: 'crema', name: 'Crema', category: 'BEAUTY', params: P({ brightness: 1.09, contrast: 0.95, saturation: 0.95, warmth: 0.12, fade: 0.1 }) },
  { ...NORMAL_FILTER, id: 'slumber', name: 'Slumber', category: 'VINTAGE', params: P({ brightness: 0.97, contrast: 1.05, saturation: 0.9, sepia: 0.18, fade: 0.16 }) },

  { ...NORMAL_FILTER, id: 'boomerang', name: 'Boomerang', category: 'CREATIVE', params: P({ contrast: 1.12, saturation: 1.2, warmth: 0.06 }) },
  { ...NORMAL_FILTER, id: 'cinematic', name: 'Cinematic', category: 'CREATIVE', params: P({ contrast: 1.2, saturation: 0.95, vignette: 0.3, tintColor: '#1F6F8B', tintIntensity: 0.1 }) },
  { ...NORMAL_FILTER, id: 'grainy', name: 'Grainy', category: 'CREATIVE', params: P({ grain: 0.45, contrast: 1.05, fade: 0.08 }) },
  { ...NORMAL_FILTER, id: 'gritty', name: 'Gritty', category: 'CREATIVE', params: P({ contrast: 1.3, saturation: 0.85, grain: 0.3, vignette: 0.25 }) },
  { ...NORMAL_FILTER, id: 'halo', name: 'Halo', category: 'CREATIVE', params: P({ brightness: 1.16, contrast: 0.88, fade: 0.2, tintColor: '#FFF2CC', tintIntensity: 0.14 }) },
  { ...NORMAL_FILTER, id: 'handheld', name: 'Handheld', category: 'CREATIVE', params: P({ contrast: 1.08, warmth: 0.1, grain: 0.22, vignette: 0.22 }) },
  { ...NORMAL_FILTER, id: 'hyper', name: 'Hyper', category: 'CREATIVE', params: P({ contrast: 1.25, saturation: 1.5 }) },
  { ...NORMAL_FILTER, id: 'lo-res', name: 'Lo-Res', category: 'CREATIVE', params: P({ contrast: 1.1, saturation: 1.2, grain: 0.5 }) },
  { ...NORMAL_FILTER, id: 'moire', name: 'Moire', category: 'CREATIVE', params: P({ contrast: 1.15, grain: 0.35, tintColor: '#C7A0E8', tintIntensity: 0.16 }) },
  { ...NORMAL_FILTER, id: 'midnight', name: 'Midnight', category: 'CREATIVE', params: P({ brightness: 0.88, contrast: 1.25, saturation: 0.8, tintColor: '#1B2A6B', tintIntensity: 0.22 }) },
  { ...NORMAL_FILTER, id: 'emerald', name: 'Emerald', category: 'CREATIVE', params: P({ saturation: 1.1, tintColor: '#1F8A5B', tintIntensity: 0.2 }) },
  { ...NORMAL_FILTER, id: 'grayscale', name: 'Grayscale', category: 'CREATIVE', params: P({ grayscale: 1, contrast: 1.05 }) },

  { ...NORMAL_FILTER, id: 'fade', name: 'Fade', category: 'ADJUSTMENT', params: P({ fade: 0.3, contrast: 0.9 }) },
  { ...NORMAL_FILTER, id: 'fade-cool', name: 'Fade Cool', category: 'ADJUSTMENT', params: P({ fade: 0.3, warmth: -0.2, tintColor: '#7FA8D8', tintIntensity: 0.12 }) },
  { ...NORMAL_FILTER, id: 'fade-warm', name: 'Fade Warm', category: 'ADJUSTMENT', params: P({ fade: 0.3, warmth: 0.2, tintColor: '#FFC98A', tintIntensity: 0.12 }) },
  { ...NORMAL_FILTER, id: 'boost', name: 'Boost', category: 'ADJUSTMENT', params: P({ brightness: 1.08, contrast: 1.16, saturation: 1.1 }) },
  { ...NORMAL_FILTER, id: 'boost-cool', name: 'Boost Cool', category: 'ADJUSTMENT', params: P({ brightness: 1.06, contrast: 1.16, warmth: -0.2, tintColor: '#8EC7FF', tintIntensity: 0.1 }) },
  { ...NORMAL_FILTER, id: 'boost-warm', name: 'Boost Warm', category: 'ADJUSTMENT', params: P({ brightness: 1.06, contrast: 1.16, warmth: 0.2, tintColor: '#FFB37F', tintIntensity: 0.1 }) },
  { ...NORMAL_FILTER, id: 'color-grading', name: 'Color Grading', category: 'ADJUSTMENT', params: P({ contrast: 1.2, saturation: 0.95, tintColor: '#1F8A8A', tintIntensity: 0.14, vignette: 0.15 }) },
  { ...NORMAL_FILTER, id: 'color-leak', name: 'Color Leak', category: 'ADJUSTMENT', params: P({ brightness: 1.06, fade: 0.1, tintColor: '#FF6B4A', tintIntensity: 0.2 }) },

  { ...NORMAL_FILTER, id: 'cinema-blue', name: 'Cinema Blue', category: 'CINEMATIC', params: P({ contrast: 1.18, saturation: 0.9, tintColor: '#1B4F9B', tintIntensity: 0.18 }) },
  { ...NORMAL_FILTER, id: 'cinema-red', name: 'Cinema Red', category: 'CINEMATIC', params: P({ contrast: 1.18, saturation: 0.95, tintColor: '#9B1B2E', tintIntensity: 0.16 }) },
  { ...NORMAL_FILTER, id: 'crystal-clear', name: 'Crystal Clear', category: 'CINEMATIC', params: P({ brightness: 1.05, contrast: 1.12, saturation: 1.1 }) },
  { ...NORMAL_FILTER, id: 'pastel-pink', name: 'Pastel Pink', category: 'CINEMATIC', params: P({ brightness: 1.08, contrast: 0.92, tintColor: '#F3B7C8', tintIntensity: 0.2 }) },
  { ...NORMAL_FILTER, id: 'pastel-sky', name: 'Pastel Sky', category: 'CINEMATIC', params: P({ brightness: 1.08, contrast: 0.92, tintColor: '#B7D8F3', tintIntensity: 0.2 }) },
];

/**
 * The LUT sets. A LUT is a colour table; here each table is stored as the same
 * small set of numbers, so the phone draws it live and no file is shipped.
 * The ids match the brief: LUT_SPARK_1..15 and COLOR_WIDE_LUT_1..26.
 */
const SPARK_TINTS = [
  '#FF6B4A', '#FFB84A', '#F2E04A', '#9BE04A', '#4AE08C', '#4AD8E0', '#4A9BE0', '#6B4AE0',
  '#B84AE0', '#E04AA8', '#E04A6B', '#C96B4A', '#8A6B4A', '#5A7A9B', '#7A5A8A',
] as const;

const WIDE_TINTS = [
  '#E8C9A0', '#F3D6E4', '#D8E8F3', '#E8F3D8', '#F3E8D8', '#E0D8F3', '#F3D8E0', '#D8F3E8',
  '#C9D8E8', '#E8D8C9', '#D8C9E8', '#E8E0C9', '#C9E8E0', '#E8C9C9', '#C9C9E8', '#E0C9E8',
  '#C9E0E8', '#E8D8D8', '#D8E8C9', '#E8C9E0', '#C9E8D8', '#D8C9D8', '#E8E0E8', '#C9D8C9',
  '#D8D8E8', '#E8E8D8',
] as const;

const sparkFilters: Filter[] = SPARK_TINTS.map((tint, index) => ({
  ...NORMAL_FILTER,
  id: `LUT_SPARK_${index + 1}`,
  name: `Spark ${String(index + 1).padStart(2, '0')}`,
  category: 'SPARK',
  params: P({
    brightness: 1 + ((index % 3) - 1) * 0.03,
    contrast: 1.08 + (index % 4) * 0.03,
    saturation: 0.95 + (index % 5) * 0.05,
    warmth: ((index % 5) - 2) * 0.06,
    vignette: index % 6 === 0 ? 0.18 : 0,
    tintColor: tint,
    tintIntensity: 0.14,
  }),
}));

const wideColorFilters: Filter[] = WIDE_TINTS.map((tint, index) => ({
  ...NORMAL_FILTER,
  id: `COLOR_WIDE_LUT_${index + 1}`,
  name: `Wide ${String(index + 1).padStart(2, '0')}`,
  category: 'WIDE_COLOR',
  params: P({
    brightness: 1 + ((index % 4) - 1.5) * 0.02,
    contrast: 0.98 + (index % 3) * 0.04,
    saturation: 1 + ((index % 6) - 2.5) * 0.04,
    warmth: ((index % 7) - 3) * 0.04,
    fade: index % 5 === 0 ? 0.08 : 0,
    tintColor: tint,
    tintIntensity: 0.18,
  }),
}));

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
    id: 'lo-fi',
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
  ...NAMED_FILTERS,
  ...sparkFilters,
  ...wideColorFilters,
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
