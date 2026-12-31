/**
 * Filter client: types, the parameter maths every preview uses, and the Worker
 * calls behind `/api/filters`.
 *
 * A filter is a small set of numbers, not a baked image. The editors draw the
 * media once and put these numbers on it, so intensity changes at once and the
 * same filter works for a story (9:16), a post (1:1 / 4:5) and a reel.
 */
import { Platform } from 'react-native';
import { apiRequest } from './api';
import { isApiConfigured } from './config';

export type FilterCategory =
  | 'CLASSIC'
  | 'CREATIVE'
  | 'ADJUSTMENT'
  | 'VINTAGE'
  | 'CINEMATIC'
  | 'BEAUTY'
  | 'BLACK_WHITE'
  | 'SPARK'
  | 'WIDE_COLOR'
  | 'CUSTOM'
  | 'Develop'
  | 'Mono'
  | 'Retro'
  | 'Glow'
  | 'Effects'
  | 'Cinema'
  | 'LUT'
  | 'Tune';

export type FilterParams = {
  /** 1 is unchanged; 1.1 is 10% brighter. */
  brightness: number;
  contrast: number;
  saturation: number;
  /** -1 cool, +1 warm. */
  warmth: number;
  /** 0 to 1, darkens the edges. */
  vignette: number;
  /** 0 to 1, adds film grain. */
  grain: number;
  /** 0 to 1, lifts the blacks for a faded look. */
  fade: number;
  /** 0 to 1. */
  sepia: number;
  /** 0 to 1. */
  grayscale: number;
  /** `#RRGGBB` colour drawn over the media. */
  tintColor: string;
  /** 0 to 1 opacity of `tintColor`. */
  tintIntensity: number;
  // Beauty retouching params (0 to 1)
  /** 0 to 1, skin smoothing intensity. */
  skinSmoothness: number;
  /** 0 to 1, skin whitening/brightening. */
  whitening: number;
  /** 0 to 1, subtle eye enlargement. */
  eyeEnlargement: number;
  /** 0 to 1, face slimming effect. */
  faceSlimming: number;
};

export type Filter = {
  id: string;
  name: string;
  category: FilterCategory;
  params: FilterParams;
  previewUrl: string | null;
  isCustom: boolean;
  creatorId: string | null;
  creatorUsername: string | null;
  usesCount: number;
  isFavorite: boolean;
  isRecent: boolean;
  isPublic: boolean;
  createdAt: string;
};

export type FilterMode = 'story' | 'post' | 'reel';

/** Default strength when none is supplied (90%). Can be overridden per-filter. */
export const DEFAULT_FILTER_STRENGTH = 0.9;
export const FILTER_STRENGTH = DEFAULT_FILTER_STRENGTH;

/** Load a saved intensity value; return default if none stored. */
export function normalizeFilterIntensity(_value?: number | null): number {
  return _value !== undefined && _value !== null ? Math.max(0, Math.min(1, Number(_value))) : DEFAULT_FILTER_STRENGTH;
}

export const NEUTRAL_PARAMS: FilterParams = {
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
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

/** Every param stays in its safe range, whatever the server or a user sends. */
export function normalizeParams(input?: Partial<FilterParams> | null): FilterParams {
  return {
    brightness: clamp(Number(input?.brightness ?? 1), 0.4, 1.8),
    contrast: clamp(Number(input?.contrast ?? 1), 0.4, 1.8),
    saturation: clamp(Number(input?.saturation ?? 1), 0, 2),
    warmth: clamp(Number(input?.warmth ?? 0), -1, 1),
    vignette: clamp(Number(input?.vignette ?? 0), 0, 1),
    grain: clamp(Number(input?.grain ?? 0), 0, 1),
    fade: clamp(Number(input?.fade ?? 0), 0, 1),
    sepia: clamp(Number(input?.sepia ?? 0), 0, 1),
    grayscale: clamp(Number(input?.grayscale ?? 0), 0, 1),
    tintColor: /^#[0-9a-fA-F]{6}$/.test(String(input?.tintColor ?? '')) ? String(input?.tintColor) : '#FFFFFF',
    tintIntensity: clamp(Number(input?.tintIntensity ?? 0), 0, 0.6),
    skinSmoothness: clamp(Number(input?.skinSmoothness ?? 0), 0, 1),
    whitening: clamp(Number(input?.whitening ?? 0), 0, 1),
    eyeEnlargement: clamp(Number(input?.eyeEnlargement ?? 0), 0, 1),
    faceSlimming: clamp(Number(input?.faceSlimming ?? 0), 0, 1),
  };
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Apply a per-filter intensity k (0-1). Intensity of 1 means full strength. */
export function scaleParams(params: FilterParams, intensity?: number): FilterParams {
  const k = intensity ?? DEFAULT_FILTER_STRENGTH;
  return {
    brightness: 1 + (params.brightness - 1) * k,
    contrast: 1 + (params.contrast - 1) * k,
    saturation: 1 + (params.saturation - 1) * k,
    warmth: params.warmth * k,
    vignette: params.vignette * k,
    grain: params.grain * k,
    fade: params.fade * k,
    sepia: params.sepia * k,
    grayscale: params.grayscale * k,
    tintColor: params.tintColor,
    tintIntensity: params.tintIntensity * k,
    skinSmoothness: params.skinSmoothness * k,
    whitening: params.whitening * k,
    eyeEnlargement: params.eyeEnlargement * k,
    faceSlimming: params.faceSlimming * k,
  };
}

/** True when the filter changes the media at all. */
export function hasFilterEffect(params: FilterParams): boolean {
  return (
    Math.abs(params.brightness - 1) > 0.001 ||
    Math.abs(params.contrast - 1) > 0.001 ||
    Math.abs(params.saturation - 1) > 0.001 ||
    params.warmth !== 0 ||
    params.vignette > 0 ||
    params.grain > 0 ||
    params.fade > 0 ||
    params.sepia > 0 ||
    params.grayscale > 0 ||
    params.tintIntensity > 0
  );
}

/**
 * The `filter` style for the media.
 *
 * Web takes one CSS string; React Native 0.81 takes a list of filter objects.
 * Both use the same numbers, so the preview matches on every platform.
 */
export function filterStyle(params: FilterParams) {
  const brightness = round(params.brightness);
  const contrast = round(params.contrast);
  const saturate = round(params.saturation);
  const sepia = round(params.sepia);
  const grayscale = round(params.grayscale);
  if (Platform.OS === 'web') {
    return {
      filter: `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) sepia(${sepia}) grayscale(${grayscale})`,
    } as const;
  }
  return {
    filter: [
      { brightness },
      { contrast },
      { saturate },
      ...(sepia > 0 ? [{ sepia }] : []),
      ...(grayscale > 0 ? [{ grayscale }] : []),
    ],
  } as const;
}

/** The tint, warmth and fade layers drawn over the media. */
export function overlayLayers(params: FilterParams): { color: string; opacity: number }[] {
  const layers: { color: string; opacity: number }[] = [];
  if (params.tintIntensity > 0 && params.tintColor !== 'transparent') {
    layers.push({ color: params.tintColor, opacity: params.tintIntensity });
  }
  if (params.warmth !== 0) {
    layers.push({
      color: params.warmth > 0 ? '#FF9A4D' : '#4D9AFF',
      opacity: Math.abs(params.warmth) * 0.22,
    });
  }
  if (params.fade > 0) {
    layers.push({ color: '#FFFFFF', opacity: params.fade * 0.3 });
  }
  return layers;
}

/** Colour of the edge ring that stands in for a radial vignette. */
export function vignetteColor(params: FilterParams): string {
  return `rgba(0,0,0,${round(clamp(params.vignette, 0, 1) * 0.5)})`;
}

/* -------------------------------------------------------------------------- */
/* Worker API                                                                 */
/* -------------------------------------------------------------------------- */

type RawFilter = {
  id?: string;
  name?: string;
  category?: string;
  params?: Partial<FilterParams>;
  params_json?: string;
  preview_url?: string | null;
  is_custom?: number | boolean;
  creator_id?: string | null;
  creator_username?: string | null;
  uses_count?: number;
  is_favorite?: number | boolean;
  is_recent?: number | boolean;
  is_public?: number | boolean;
  created_at?: string;
};

const CATEGORIES: FilterCategory[] = [
  'CLASSIC',
  'CREATIVE',
  'ADJUSTMENT',
  'VINTAGE',
  'CINEMATIC',
  'BEAUTY',
  'BLACK_WHITE',
  'SPARK',
  'WIDE_COLOR',
  'CUSTOM',
];

function readParams(raw: RawFilter): Partial<FilterParams> {
  if (raw.params && typeof raw.params === 'object') return raw.params;
  if (typeof raw.params_json === 'string') {
    try {
      return JSON.parse(raw.params_json) as Partial<FilterParams>;
    } catch {
      return {};
    }
  }
  return {};
}

export function normalizeFilter(raw: RawFilter): Filter {
  const category = CATEGORIES.includes(String(raw.category) as FilterCategory)
    ? (String(raw.category) as FilterCategory)
    : 'CLASSIC';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Filter').slice(0, 40),
    category,
    params: normalizeParams(readParams(raw)),
    previewUrl: raw.preview_url ?? null,
    isCustom: Boolean(raw.is_custom),
    creatorId: raw.creator_id ?? null,
    creatorUsername: raw.creator_username ?? null,
    usesCount: Number(raw.uses_count ?? 0),
    isFavorite: Boolean(raw.is_favorite),
    isRecent: Boolean(raw.is_recent),
    isPublic: raw.is_public === undefined ? true : Boolean(raw.is_public),
    createdAt: String(raw.created_at ?? new Date().toISOString()),
  };
}

/** The row the Worker stores. */
export function toRow(filter: Filter) {
  return {
    id: filter.id,
    name: filter.name,
    category: filter.category,
    params: filter.params,
    previewUrl: filter.previewUrl,
    isCustom: filter.isCustom,
    isPublic: filter.isPublic,
  };
}

/** GET /api/filters?mode=story&category=&q= — the built-in and public filters. */
export async function fetchFilters(options: {
  mode?: FilterMode;
  category?: FilterCategory | 'ALL';
  q?: string;
} = {}): Promise<Filter[]> {
  if (!isApiConfigured) return [];
  const query = new URLSearchParams();
  if (options.mode) query.set('mode', options.mode);
  if (options.category && options.category !== 'ALL') query.set('category', options.category);
  if (options.q?.trim()) query.set('q', options.q.trim());
  const suffix = query.toString();
  const data = await apiRequest<{ filters?: RawFilter[] }>(`/api/filters${suffix ? `?${suffix}` : ''}`);
  return (data.filters ?? []).map(normalizeFilter);
}

/** GET /api/filters/:filterId — one filter for the detail screen or a deep link. */
export async function fetchFilter(filterId: string): Promise<Filter | null> {
  if (!isApiConfigured || !filterId.trim()) return null;
  try {
    const data = await apiRequest<{ filter?: RawFilter }>(`/api/filters/${encodeURIComponent(filterId)}`);
    return data.filter ? normalizeFilter(data.filter) : null;
  } catch {
    return null;
  }
}

/** POST /api/filters/custom — saves a creator's own filter. */
export async function createFilter(input: {
  name: string;
  category: FilterCategory;
  params: FilterParams;
  isPublic: boolean;
}): Promise<Filter | null> {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{ filter?: RawFilter }>('/api/filters/custom', {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        category: input.category,
        params: input.params,
        isPublic: input.isPublic,
      }),
    });
    return data.filter ? normalizeFilter(data.filter) : null;
  } catch {
    return null;
  }
}

/** GET /api/filters/my — the filters this account made. */
export async function fetchMyFilters(): Promise<Filter[]> {
  if (!isApiConfigured) return [];
  try {
    const data = await apiRequest<{ filters?: RawFilter[] }>('/api/filters/my');
    return (data.filters ?? []).map(normalizeFilter);
  } catch {
    return [];
  }
}

/** POST /api/filters/:filterId/favorite — keeps a filter in Favorites. */
export async function addFavorite(filterId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest(`/api/filters/${encodeURIComponent(filterId)}/favorite`, {
      method: 'POST',
      body: '{}',
    });
    return true;
  } catch {
    return false;
  }
}

/** DELETE /api/filters/:filterId/favorite */
export async function removeFavorite(filterId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest(`/api/filters/${encodeURIComponent(filterId)}/favorite`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

/** POST /api/filters/:filterId/use — one use, for the creator's count. */
export async function recordUse(filterId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest(`/api/filters/${encodeURIComponent(filterId)}/use`, {
      method: 'POST',
      body: '{}',
    });
    return true;
  } catch {
    return false;
  }
}

/** GET /api/filters/favorites — the account's saved filters. */
export async function fetchFavorites(): Promise<Filter[]> {
  if (!isApiConfigured) return [];
  try {
    const data = await apiRequest<{ filters?: RawFilter[] }>('/api/filters/favorites');
    return (data.filters ?? []).map(normalizeFilter);
  } catch {
    return [];
  }
}

/** DELETE /api/filters/:filterId — only the creator can remove a custom filter. */
export async function deleteFilter(filterId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest(`/api/filters/${encodeURIComponent(filterId)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}
