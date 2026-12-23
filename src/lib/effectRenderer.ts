/**
 * Effect preview and export math shared by the camera overlay and future
 * Skia/GPU/image processors. Pure TypeScript, no native dependencies.
 */

export type EffectParams = {
  warmth: number;
  brightness: number;
  contrast: number;
  saturate: number;
  vignette: number;
  tintColor: string | null;
  tintOpacity: number;
};

export type PreviewFilterStyle = {
  tintColor: string | null;
  tintOpacity: number;
  vignetteOpacity: number;
  brightnessColor: string | null;
  brightnessOpacity: number;
};

export const DEFAULT_EFFECT_PARAMS: EffectParams = {
  warmth: 0,
  brightness: 0,
  contrast: 100,
  saturate: 100,
  vignette: 0,
  tintColor: null,
  tintOpacity: 0,
};

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function numberValue(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function validTint(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return HEX_COLOR.test(trimmed) ? trimmed : null;
}

/** Safely parse params_json into a clamped EffectParams object. */
export function parseEffectParams(paramsJson?: string | null): EffectParams {
  if (typeof paramsJson !== 'string' || !paramsJson.trim()) {
    return { ...DEFAULT_EFFECT_PARAMS };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(paramsJson);
  } catch {
    return { ...DEFAULT_EFFECT_PARAMS };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_EFFECT_PARAMS };
  }
  const data = raw as Record<string, unknown>;
  const tintColor = validTint(data.tintColor ?? data.tint_color ?? data.tint);
  return {
    warmth: clamp(numberValue(data.warmth, DEFAULT_EFFECT_PARAMS.warmth), -100, 100),
    brightness: clamp(numberValue(data.brightness, DEFAULT_EFFECT_PARAMS.brightness), -100, 100),
    contrast: clamp(numberValue(data.contrast, DEFAULT_EFFECT_PARAMS.contrast), 0, 200),
    saturate: clamp(numberValue(data.saturate ?? data.saturation, DEFAULT_EFFECT_PARAMS.saturate), 0, 200),
    vignette: clamp(numberValue(data.vignette, DEFAULT_EFFECT_PARAMS.vignette), 0, 100),
    tintColor,
    tintOpacity: clamp(numberValue(data.tintOpacity ?? data.tint_opacity, DEFAULT_EFFECT_PARAMS.tintOpacity), 0, 1),
  };
}

/** Scale an effect by a 0..1 intensity, keeping neutral values neutral. */
export function scaleEffectParams(params: EffectParams, intensity: number): EffectParams {
  const amount = clamp(Number.isFinite(intensity) ? intensity : 1, 0, 1);
  return {
    warmth: params.warmth * amount,
    brightness: params.brightness * amount,
    contrast: 100 + (params.contrast - 100) * amount,
    saturate: 100 + (params.saturate - 100) * amount,
    vignette: params.vignette * amount,
    tintColor: params.tintColor,
    tintOpacity: params.tintOpacity * amount,
  };
}

/** Lightweight overlay layer props for instant camera preview rendering. */
export function getPreviewFilterStyle(params: EffectParams): PreviewFilterStyle {
  const warmthTint = params.warmth > 0 ? '#FF9A4D' : params.warmth < 0 ? '#5B9DFF' : null;
  const warmthOpacity = Math.min(0.32, (Math.abs(params.warmth) / 100) * 0.28);
  const tintColor = params.tintColor ?? warmthTint;
  const tintOpacity = params.tintColor
    ? clamp(params.tintOpacity + warmthOpacity * 0.35, 0, 0.85)
    : clamp(warmthOpacity, 0, 0.85);
  return {
    tintColor,
    tintOpacity,
    vignetteOpacity: clamp((params.vignette / 100) * 0.55, 0, 0.65),
    brightnessColor: params.brightness > 0 ? '#FFFFFF' : params.brightness < 0 ? '#000000' : null,
    brightnessOpacity: clamp((Math.abs(params.brightness) / 100) * 0.28, 0, 0.35),
  };
}

type Rgb = [number, number, number];

function hexToRgb(hex: string | null): Rgb | null {
  if (!hex) return null;
  const value = hex.replace('#', '');
  if (value.length === 3 || value.length === 4) {
    return [
      parseInt(`${value[0]}${value[0]}`, 16),
      parseInt(`${value[1]}${value[1]}`, 16),
      parseInt(`${value[2]}${value[2]}`, 16),
    ];
  }
  if (value.length === 6 || value.length === 8) {
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16),
    ];
  }
  return null;
}

/** Standard 4x5 RGBA color matrix (20 numbers, row-major). */
function identityMatrix(): number[] {
  return [
    1, 0, 0, 0, 0,
    0, 1, 0, 0, 0,
    0, 0, 1, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

/** Apply b first, then a. Both are 4x5 color matrices. */
function multiplyMatrices(a: number[], b: number[]): number[] {
  const out = new Array<number>(20).fill(0);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      let value = col === 4 ? a[row * 5 + 4] : 0;
      for (let k = 0; k < 4; k += 1) {
        value += a[row * 5 + k] * b[k * 5 + col];
      }
      out[row * 5 + col] = value;
    }
  }
  return out;
}

function saturationMatrix(saturate: number): number[] {
  const lr = 0.213;
  const lg = 0.715;
  const lb = 0.072;
  const inverse = 1 - saturate;
  const sr = inverse * lr;
  const sg = inverse * lg;
  const sb = inverse * lb;
  return [
    sr + saturate, sg, sb, 0, 0,
    sr, sg + saturate, sb, 0, 0,
    sr, sg, sb + saturate, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

function contrastMatrix(contrast: number): number[] {
  const offset = 128 * (1 - contrast);
  return [
    contrast, 0, 0, 0, offset,
    0, contrast, 0, 0, offset,
    0, 0, contrast, 0, offset,
    0, 0, 0, 1, 0,
  ];
}

function warmthMatrix(warmth: number): number[] {
  const w = clamp(warmth, -100, 100) / 100;
  return [
    1 + 0.25 * w, 0, 0, 0, 0,
    0, 1 + 0.05 * w, 0, 0, 0,
    0, 0, 1 - 0.25 * w, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

function brightnessMatrix(brightness: number): number[] {
  const offset = (clamp(brightness, -100, 100) / 100) * 255;
  return [
    1, 0, 0, 0, offset,
    0, 1, 0, 0, offset,
    0, 0, 1, 0, offset,
    0, 0, 0, 1, 0,
  ];
}

function tintMatrix(rgb: Rgb, opacity: number): number[] {
  const alpha = clamp(opacity, 0, 1);
  const keep = 1 - alpha;
  return [
    keep, 0, 0, 0, alpha * rgb[0],
    0, keep, 0, 0, alpha * rgb[1],
    0, 0, keep, 0, alpha * rgb[2],
    0, 0, 0, 1, 0,
  ];
}

/**
 * Build a 4x5 color matrix from the same params used by the camera preview.
 * Default params return the identity matrix.
 */
export function buildColorMatrix(params: EffectParams): number[] {
  const saturate = clamp(params.saturate, 0, 200) / 100;
  const contrast = clamp(params.contrast, 0, 200) / 100;
  let matrix = saturationMatrix(saturate);
  matrix = multiplyMatrices(contrastMatrix(contrast), matrix);
  matrix = multiplyMatrices(warmthMatrix(params.warmth), matrix);
  matrix = multiplyMatrices(brightnessMatrix(params.brightness), matrix);
  const tint = hexToRgb(params.tintColor);
  if (tint && params.tintOpacity > 0) {
    matrix = multiplyMatrices(tintMatrix(tint, params.tintOpacity), matrix);
  }
  return matrix.map((value) => {
    if (!Number.isFinite(value)) return 0;
    const rounded = Math.round(value * 1_000_000) / 1_000_000;
    return Object.is(rounded, -0) ? 0 : rounded;
  });
}

// Keep the identity helper referenced for tests that compare defaults directly.
export const IDENTITY_COLOR_MATRIX = identityMatrix();
