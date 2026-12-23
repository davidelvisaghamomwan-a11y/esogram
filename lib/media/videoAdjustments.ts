export const VIDEO_ADJUSTMENT_KEYS = ['brightness', 'contrast', 'saturation', 'temperature', 'fade', 'sharpen', 'vignette'] as const;
type AdjustmentKey = typeof VIDEO_ADJUSTMENT_KEYS[number];
export type VideoAdjustments = Record<AdjustmentKey, number>;

/** Sharpen, Vignette and Fade only go up from zero; the color controls are bipolar. */
const NON_NEGATIVE_KEYS: readonly AdjustmentKey[] = ['sharpen', 'vignette', 'fade'];

export const DEFAULT_VIDEO_ADJUSTMENTS: VideoAdjustments = {
  brightness: 0, contrast: 0, saturation: 0, temperature: 0, fade: 0, sharpen: 0, vignette: 0,
};

export function normalizeVideoAdjustments(value?: Partial<VideoAdjustments>): VideoAdjustments {
  const clamp = (key: AdjustmentKey) => {
    const input = value?.[key] ?? 0;
    const min = NON_NEGATIVE_KEYS.includes(key) ? 0 : -100;
    return Number.isFinite(input) ? Math.round(Math.max(min, Math.min(100, input))) : 0;
  };
  return {
    brightness: clamp('brightness'), contrast: clamp('contrast'), saturation: clamp('saturation'),
    temperature: clamp('temperature'), fade: clamp('fade'), sharpen: clamp('sharpen'), vignette: clamp('vignette'),
  };
}

export function hasVideoAdjustments(value?: Partial<VideoAdjustments>) {
  return VIDEO_ADJUSTMENT_KEYS.some((key) => (value?.[key] ?? 0) !== 0);
}

export function adjustmentFactors(value: VideoAdjustments) {
  return { brightness: 1 + value.brightness / 200, contrast: 1 + value.contrast / 200, saturation: 1 + value.saturation / 100 };
}

/**
 * Column-major RGBA transform for Media3. The operations are brightness,
 * contrast around middle gray, saturation, then temperature (warm/cool channel
 * gains) and fade (lifted blacks with lower contrast).
 */
export function videoAdjustmentMatrix(input?: Partial<VideoAdjustments>): number[] | undefined {
  const value = normalizeVideoAdjustments(input);
  if (!(value.brightness || value.contrast || value.saturation || value.temperature || value.fade)) return undefined;
  const { brightness, contrast, saturation } = adjustmentFactors(value);
  const weights = [0.2126, 0.7152, 0.0722];
  const warmth = value.temperature / 100;
  const fade = value.fade / 100;
  // Warm pushes red up and blue down; cool does the opposite.
  const gains = [1 + 0.25 * warmth, 1 + 0.05 * warmth, 1 - 0.25 * warmth];
  const multiplier = brightness * contrast * (1 - 0.5 * fade);
  const bias = (1 - contrast) / 2 + 0.22 * fade;
  return [
    ...weights.flatMap((weight, column) => [
      ...weights.map((_, row) => gains[row] * multiplier * ((row === column ? saturation : 0) + weight * (1 - saturation))),
      0,
    ]),
    bias, bias, bias, 1,
  ];
}

export function videoDetailAdjustments(input?: Partial<VideoAdjustments>) {
  const { sharpen, vignette } = normalizeVideoAdjustments(input);
  return { sharpen: sharpen / 200, vignette: (vignette / 100) * 0.7 };
}
