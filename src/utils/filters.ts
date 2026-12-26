/**
 * Post filters and edit tools — Esogram new Post flow.
 *
 * Six Instagram-like looks built from simple adjustments only, with the exact
 * numbers from the brief. No Instagram filter assets are used. Every preset is
 * a set of brightness, contrast, saturation, warmth and fade values on a
 * -100..+100 scale (0 = no change), so one selected photo gets six looks.
 *
 * `computeLook()` merges the preset (at the chosen strength 0-100) with the
 * manual EDIT values. `lookFilterStyle()` and `lookOverlays()` turn that into a
 * React Native `filter` style plus tint/fade overlay layers. The design
 * preview is a gray placeholder box, so the same numbers change its colour
 * live; a real photo can use the same helpers with no change.
 */
import { Platform, type ViewStyle } from 'react-native';

export type FilterPresetId = 'normal' | 'clarendon' | 'juno' | 'lark' | 'moon' | 'valencia';

export type FilterPreset = {
  id: FilterPresetId;
  name: string;
  /** -100..+100. 0 leaves the photo unchanged. */
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  fade: number;
};

/** The 6 presets with the exact numbers from the brief. */
export const FILTER_PRESETS: readonly FilterPreset[] = [
  { id: 'normal', name: 'Normal', brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0 },
  { id: 'clarendon', name: 'Clarendon', brightness: 10, contrast: 15, saturation: 20, warmth: 5, fade: 0 },
  { id: 'juno', name: 'Juno', brightness: 5, contrast: 5, saturation: 25, warmth: 15, fade: 0 },
  { id: 'lark', name: 'Lark', brightness: 15, contrast: -10, saturation: -10, warmth: 5, fade: 10 },
  { id: 'moon', name: 'Moon', brightness: 5, contrast: 10, saturation: -100, warmth: 0, fade: 0 },
  { id: 'valencia', name: 'Valencia', brightness: 10, contrast: 5, saturation: 10, warmth: 20, fade: 15 },
] as const;

export type EditToolId =
  | 'adjust'
  | 'brightness'
  | 'contrast'
  | 'structure'
  | 'warmth'
  | 'saturation'
  | 'color'
  | 'fade';

export type EditValues = Record<EditToolId, number>;

export const DEFAULT_EDITS: EditValues = {
  adjust: 0,
  brightness: 0,
  contrast: 0,
  structure: 0,
  warmth: 0,
  saturation: 0,
  color: 0,
  fade: 0,
};

/** EDIT tab tools, in the order from the brief. */
export const EDIT_TOOLS: { id: EditToolId; label: string }[] = [
  { id: 'adjust', label: 'Adjust' },
  { id: 'brightness', label: 'Brightness' },
  { id: 'contrast', label: 'Contrast' },
  { id: 'structure', label: 'Structure' },
  { id: 'warmth', label: 'Warmth' },
  { id: 'saturation', label: 'Saturation' },
  { id: 'color', label: 'Color' },
  { id: 'fade', label: 'Fade' },
];

/** A slider range for each tool. Adjust is an overall amount, not a sign. */
export const EDIT_RANGE: Record<EditToolId, { min: number; max: number }> = {
  adjust: { min: 0, max: 100 },
  brightness: { min: -100, max: 100 },
  contrast: { min: -100, max: 100 },
  structure: { min: -100, max: 100 },
  warmth: { min: -100, max: 100 },
  saturation: { min: -100, max: 100 },
  color: { min: -100, max: 100 },
  fade: { min: 0, max: 100 },
};

export function getFilterPreset(id: string | null | undefined): FilterPreset {
  return FILTER_PRESETS.find((preset) => preset.id === id) ?? FILTER_PRESETS[0];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

export type LookParams = {
  /** 1 = unchanged. */
  brightness: number;
  contrast: number;
  /** 0 = black and white, 1 = unchanged. */
  saturation: number;
  /** -100 cool .. +100 warm. */
  warmth: number;
  /** 0..100 lifted blacks. */
  fade: number;
};

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Merges one preset (at 0-100 strength) with the manual EDIT values into a
 * single look. All inputs stay on the -100..+100 scale the user sees.
 */
export function computeLook(
  filterId: FilterPresetId,
  strength: number,
  edits: Partial<EditValues> = {}
): LookParams {
  const preset = getFilterPreset(filterId);
  const k = clamp(strength, 0, 100) / 100;
  const merged: EditValues = { ...DEFAULT_EDITS, ...edits };
  // Adjust scales the manual edits between 0x (fully off) and 2x.
  const master = 1 + clamp(merged.adjust, 0, 100) / 100;

  const bright = preset.brightness * k + (merged.brightness + merged.structure * 0.05) * master;
  const contrast = preset.contrast * k + (merged.contrast + merged.structure) * master;
  const saturation = preset.saturation * k + (merged.saturation + merged.color) * master;
  const warmth = preset.warmth * k + merged.warmth * master;
  const fade = clamp(preset.fade * k + merged.fade * master, 0, 100);

  return {
    brightness: clamp(1 + bright / 100, 0.2, 2.2),
    contrast: clamp(1 + contrast / 100, 0.2, 2.2),
    saturation: clamp(1 + saturation / 100, 0, 2.2),
    warmth: clamp(warmth, -100, 100),
    fade,
  };
}

/** The React Native `filter` style for a look (web uses the CSS form). */
export function lookFilterStyle(look: LookParams) {
  const fade = clamp(look.fade, 0, 100) / 100;
  const brightness = round(look.brightness * (1 + fade * 0.08));
  const contrast = round(look.contrast * (1 - fade * 0.18));
  const saturate = round(look.saturation * (1 - fade * 0.06));
  const warmth = clamp(look.warmth, -100, 100) / 100;
  const sepia = round(Math.max(0, warmth) * 0.34);
  const hue = round(warmth >= 0 ? -warmth * 12 : -warmth * 14);
  if (Platform.OS === 'web') {
    const parts = [`brightness(${brightness})`, `contrast(${contrast})`, `saturate(${saturate})`];
    if (sepia > 0.005) parts.push(`sepia(${sepia})`);
    if (Math.abs(hue) > 0.05) parts.push(`hue-rotate(${hue}deg)`);
    return { filter: parts.join(' ') } as const;
  }
  const filters: Record<string, number | string>[] = [{ brightness }, { contrast }, { saturate }];
  if (sepia > 0.005) filters.push({ sepia });
  if (Math.abs(hue) > 0.05) filters.push({ hueRotate: `${hue}deg` });
  return { filter: filters as unknown as ViewStyle['filter'] } as const;
}

/** Tint layers for warmth and fade, drawn over the preview box. */
export function lookOverlays(look: LookParams): { color: string; opacity: number }[] {
  const layers: { color: string; opacity: number }[] = [];
  if (Math.abs(look.warmth) > 0.01) {
    layers.push({
      color: look.warmth > 0 ? '#FF9A4D' : '#4D9AFF',
      opacity: Math.min(0.55, (Math.abs(look.warmth) / 100) * 0.3),
    });
  }
  if (look.fade > 0.01) {
    layers.push({ color: '#FFFFFF', opacity: Math.min(0.6, (look.fade / 100) * 0.35) });
  }
  return layers;
}
