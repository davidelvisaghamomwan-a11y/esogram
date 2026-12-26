export const VIDEO_ADJUSTMENT_KEYS = [
  'brightness', 'contrast', 'saturation', 'brilliance', 'sharpen', 'highlights',
  'shadows', 'temperature', 'tint', 'vignette', 'fade', 'grain', 'noiseReduction',
] as const;
export type AdjustmentKey = typeof VIDEO_ADJUSTMENT_KEYS[number];
export type VideoAdjustments = Record<AdjustmentKey, number>;

export const DEFAULT_VIDEO_ADJUSTMENTS: VideoAdjustments = {
  brightness: 0, contrast: 0, saturation: 0, brilliance: 0, sharpen: 0, highlights: 0,
  shadows: 0, temperature: 0, tint: 0, vignette: 0, fade: 0, grain: 0, noiseReduction: 0,
};

/** The camera Retouch toggle applies this soft glam glow preset to recorded video. */
export const GLAM_GLOW_ADJUSTMENTS: Partial<VideoAdjustments> = {
  brightness: 16, contrast: -7, saturation: 4, brilliance: 15, highlights: 5, shadows: 6, temperature: 2, tint: 3,
};

const clampAdjustment = (key: AdjustmentKey, input: unknown) => {
  const value = typeof input === 'number' && Number.isFinite(input) ? input : 0;
  const min = key === 'noiseReduction' ? 0 : -100;
  return Math.round(Math.max(min, Math.min(100, value)));
};

export function normalizeVideoAdjustments(value?: Partial<Record<AdjustmentKey, number>>): VideoAdjustments {
  const result = { ...DEFAULT_VIDEO_ADJUSTMENTS };
  for (const key of VIDEO_ADJUSTMENT_KEYS) result[key] = clampAdjustment(key, value?.[key]);
  return result;
}

export function hasVideoAdjustments(value?: Partial<Record<AdjustmentKey, number>>) {
  return VIDEO_ADJUSTMENT_KEYS.some((key) => (value?.[key] ?? 0) !== 0);
}

export function changedAdjustmentCount(value: VideoAdjustments) {
  return VIDEO_ADJUSTMENT_KEYS.filter((key) => value[key] !== 0).length;
}

/** Shared strength factors for the live preview and the export matrix. */
export function adjustmentFactors(value: VideoAdjustments) {
  const b = value.brightness / 100;
  const c = value.contrast / 100;
  const s = value.saturation / 100;
  const br = value.brilliance / 100;
  const h = value.highlights / 100;
  const sh = value.shadows / 100;
  const brightness = Math.max(0.1, Math.min(3, 1 + b * 0.5 + br * 0.25 + h * 0.2 + sh * 0.2));
  const contrast = Math.max(0.2, Math.min(3, 1 + c * 0.5 + h * 0.25 - sh * 0.2 + br * 0.18));
  const saturation = Math.max(0, Math.min(3, 1 + s + br * 0.25));
  return { brightness, contrast, saturation };
}

/**
 * Column-major RGBA transform for Media3. It combines brightness, contrast,
 * saturation, brilliance, highlights, shadows, temperature, tint and fade.
 */
export function videoAdjustmentMatrix(input?: Partial<Record<AdjustmentKey, number>>): number[] | undefined {
  const value = normalizeVideoAdjustments(input);
  const active = value.brightness || value.contrast || value.saturation || value.brilliance ||
    value.highlights || value.shadows || value.temperature || value.tint || value.fade;
  if (!active) return undefined;
  const { brightness, contrast, saturation } = adjustmentFactors(value);
  const weights = [0.2126, 0.7152, 0.0722];
  const warmth = value.temperature / 100;
  const tint = value.tint / 100;
  const fade = value.fade / 100;
  // Warm pushes red up and blue down; cool does the opposite.
  // Magenta tint pushes green down; green tint pushes green up.
  const gains = [
    Math.max(0.1, 1 + 0.25 * warmth + 0.12 * tint),
    Math.max(0.1, 1 + 0.05 * warmth - 0.18 * tint),
    Math.max(0.1, 1 - 0.25 * warmth + 0.12 * tint),
  ];
  const multiplier = brightness * contrast * Math.max(0.1, 1 - 0.5 * fade);
  const bias = (1 - contrast) / 2 + 0.22 * fade;
  return [
    ...weights.flatMap((weight, column) => [
      ...weights.map((_, row) => gains[row] * multiplier * ((row === column ? saturation : 0) + weight * (1 - saturation))),
      0,
    ]),
    bias, bias, bias, 1,
  ];
}

/** Tone grading used by an editor filter preview and the native export matrix. */
export type VideoFilterLook = { brightness: number; contrast: number; saturation: number; warmth?: number; fade?: number };

/** Convert the preview's rounded filter values to a column-major Media3 matrix. */
export function videoFilterMatrix(look?: VideoFilterLook): number[] | undefined {
  if (!look) return undefined;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const fields = [look.brightness, look.contrast, look.saturation, look.warmth ?? 0, look.fade ?? 0];
  if (!fields.every(Number.isFinite)) {
    throw new Error('Invalid video filter.');
  }
  const brightness = round(look.brightness);
  const contrast = round(look.contrast);
  const saturation = round(look.saturation);
  const warmth = round(Math.max(-100, Math.min(100, look.warmth ?? 0)) / 100);
  const fade = round(Math.max(0, Math.min(100, look.fade ?? 0)) / 100);
  if (brightness === 1 && contrast === 1 && saturation === 1 && warmth === 0 && fade === 0) return undefined;
  const weights = [0.2126, 0.7152, 0.0722];
  const gains = [1 + 0.22 * warmth, 1 + 0.02 * warmth, 1 - 0.22 * warmth];
  const multiplier = brightness * contrast * (1 - 0.35 * fade);
  const bias = (1 - contrast) / 2 + 0.14 * fade;
  return [
    ...weights.flatMap((weight, column) => [
      ...weights.map((_, row) => gains[row] * multiplier * ((row === column ? saturation : 0) + weight * (1 - saturation))),
      0,
    ]),
    bias, bias, bias, 1,
  ];
}

/** Apply the filter first, then the existing per-clip adjustments. */
export function combineVideoColorMatrices(filter?: number[], adjustments?: number[]): number[] | undefined {
  if (!filter) return adjustments;
  if (!adjustments) return filter;
  return Array.from({ length: 16 }, (_, index) => {
    const row = index % 4;
    const column = Math.floor(index / 4);
    return Array.from({ length: 4 }, (_, k) => adjustments[k * 4 + row] * filter[column * 4 + k])
      .reduce((sum, value) => sum + value, 0);
  });
}

/** Extra shader controls: signed sharpness, vignette and added grain. */
export function videoDetailAdjustments(input?: Partial<Record<AdjustmentKey, number>>) {
  const value = normalizeVideoAdjustments(input);
  return {
    sharpen: Math.max(-0.5, Math.min(0.5, value.sharpen / 200)),
    vignette: Math.max(-0.7, Math.min(0.7, (value.vignette / 100) * 0.7)),
    grain: Math.max(0, Math.min(0.5, (value.grain / 100) * 0.28)),
  };
}

/** Normalized audio noise-reduction strength for the native exporter. */
export function videoNoiseReduction(input?: Partial<Record<AdjustmentKey, number>>) {
  const value = normalizeVideoAdjustments(input);
  return Math.max(0, Math.min(1, value.noiseReduction / 100));
}

/** Native RN `filter` array for the live preview. */
export function videoAdjustmentFilterArray(input?: Partial<Record<AdjustmentKey, number>>) {
  const value = normalizeVideoAdjustments(input);
  const { brightness, contrast, saturation } = adjustmentFactors(value);
  const filters: Record<string, number | string>[] = [
    { brightness: Math.round(brightness * 100) / 100 },
    { contrast: Math.round(contrast * 100) / 100 },
    { saturate: Math.round(saturation * 100) / 100 },
  ];
  const temp = value.temperature / 100;
  const tint = value.tint / 100;
  if (temp > 0.01) filters.push({ sepia: Math.round(Math.min(1, temp * 0.35) * 100) / 100 });
  if (temp < -0.01) filters.push({ hueRotate: `${Math.round(temp * 16 * 100) / 100}deg` });
  if (tint > 0.01) filters.push({ hueRotate: `${Math.round(tint * 14 * 100) / 100}deg` });
  if (tint < -0.01) filters.push({ hueRotate: `${Math.round(tint * 18 * 100) / 100}deg` });
  return filters;
}

/** CSS filter string for the web preview and preset thumbnails. */
export function videoAdjustmentFilterString(input?: Partial<Record<AdjustmentKey, number>>) {
  const value = normalizeVideoAdjustments(input);
  const { brightness, contrast, saturation } = adjustmentFactors(value);
  const parts = [
    `brightness(${Math.round(brightness * 100) / 100})`,
    `contrast(${Math.round(contrast * 100) / 100})`,
    `saturate(${Math.round(saturation * 100) / 100})`,
  ];
  const temp = value.temperature / 100;
  const tint = value.tint / 100;
  if (temp > 0.01) parts.push(`sepia(${Math.round(Math.min(1, temp * 0.35) * 100) / 100})`);
  const hue = temp < -0.01 ? temp * 16 : tint * (tint > 0 ? 14 : 18);
  if (Math.abs(hue) > 0.01) parts.push(`hue-rotate(${Math.round(hue * 100) / 100}deg)`);
  return parts.join(' ');
}

export type AdjustmentPreset = {
  id: string;
  name: string;
  values: Partial<VideoAdjustments>;
};

/** Tap a preset to apply its whole adjustment package to the selected clip. */
export const VIDEO_ADJUSTMENT_PRESETS: AdjustmentPreset[] = [
  { id: 'original', name: 'Original', values: {} },
  { id: 'bright', name: 'Bright', values: { brightness: 18, contrast: 6, saturation: 4, brilliance: 10 } },
  { id: 'vivid', name: 'Vivid', values: { contrast: 14, saturation: 28, brilliance: 12, sharpen: 8 } },
  { id: 'warm', name: 'Warm', values: { temperature: 28, saturation: 8, brightness: 4 } },
  { id: 'cool', name: 'Cool', values: { temperature: -26, contrast: 6, saturation: 4 } },
  { id: 'soft', name: 'Soft', values: { contrast: -10, brightness: 4, shadows: 12, fade: 18 } },
  { id: 'film', name: 'Film', values: { contrast: 8, saturation: -8, temperature: 6, fade: 22, grain: 14 } },
  { id: 'moody', name: 'Moody', values: { brightness: -8, contrast: 18, saturation: -12, shadows: -10, vignette: 26 } },
  { id: 'bw', name: 'B&W', values: { saturation: -100, contrast: 14, brilliance: 6 } },
  { id: 'punch', name: 'Punch', values: { contrast: 20, saturation: 20, brilliance: 14, sharpen: 12, vignette: 14 } },
];

export function presetAdjustments(values: Partial<VideoAdjustments>): VideoAdjustments {
  return normalizeVideoAdjustments(values);
}

/** Real enhancement package used by the Video quality Enhance switch. */
export const ENHANCE_PRESET: Partial<VideoAdjustments> = {
  brightness: 8, contrast: 12, saturation: 10, brilliance: 12, sharpen: 6,
};

export function withPresetValue(value: VideoAdjustments, key: AdjustmentKey, next: number): VideoAdjustments {
  return normalizeVideoAdjustments({ ...value, [key]: next });
}
