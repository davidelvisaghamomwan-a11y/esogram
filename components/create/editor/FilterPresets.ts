/**
 * Filter presets for the feed photo editor.
 *
 * Every preset stores a 4x5 RGBA ColorMatrix (20 numbers, row-major) for
 * Skia. The same matrix draws the big preview and the small thumbnails, so
 * they always match. Adjustments are built as another matrix and multiplied
 * on top of the filter matrix.
 */

export type FilterCategoryId =
  | 'Classic'
  | 'Creative'
  | 'Adjust'
  | 'Vintage'
  | 'Cinema'
  | 'Portrait'
  | 'Landscape'
  | 'Food'
  | 'Vibe'
  | 'B&W';

export type FilterPreset = {
  id: string;
  name: string;
  /** 4 x 5 RGBA matrix: 4 rows, each with R G B A offset. */
  matrix: number[];
  categories: FilterCategoryId[];
};

export const FILTER_CATEGORIES: FilterCategoryId[] = [
  'Classic',
  'Portrait',
  'Landscape',
  'Food',
  'Vibe',
  'B&W',
  'Creative',
  'Adjust',
  'Vintage',
  'Cinema',
];

export const IDENTITY_MATRIX: number[] = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

export const FILTER_PRESETS: FilterPreset[] = [
  {
    id: 'original',
    name: 'Normal',
    matrix: [...IDENTITY_MATRIX],
    categories: ['Classic', 'Adjust'],
  },
  {
    id: 'clarendon',
    name: 'Clarendon',
    matrix: [
      1.18, -0.07, -0.05, 0, -0.04,
      -0.03, 1.16, -0.05, 0, -0.04,
      -0.03, -0.07, 1.20, 0, -0.03,
      0, 0, 0, 1, 0,
    ],
    categories: ['Classic'],
  },
  {
    id: 'hudson',
    name: 'Hudson',
    matrix: [
      1.05, 0, 0, 0, -0.02,
      0, 1.08, 0.04, 0, 0,
      0, 0.04, 1.15, 0, 0.04,
      0, 0, 0, 1, 0,
    ],
    categories: ['Classic', 'Creative'],
  },
  {
    id: 'juno',
    name: 'Juno',
    matrix: [
      1.18, 0.06, 0, 0, -0.04,
      0.02, 1.10, 0, 0, -0.02,
      0, 0.03, 1.05, 0, -0.02,
      0, 0.02, 0, 1, 0,
    ],
    categories: ['Classic'],
  },
  {
    id: 'amaro',
    name: 'Amaro',
    matrix: [
      1.06, 0.02, 0, 0, 0.02,
      0, 1.02, 0, 0, 0.01,
      0.02, 0, 0.98, 0, 0.02,
      0, 0, 0, 1, 0,
    ],
    categories: ['Classic'],
  },
  {
    id: 'lark',
    name: 'Lark',
    matrix: [
      1.09, 0.03, 0, 0, 0.02,
      0.02, 1.07, 0, 0, 0.02,
      0, 0.02, 1.02, 0, 0.02,
      0, 0, 0, 1, 0,
    ],
    categories: ['Creative', 'Vintage'],
  },
  {
    id: 'gingham',
    name: 'Gingham',
    matrix: [
      1.02, 0, 0, 0, 0.03,
      0, 1.02, 0.04, 0, 0.04,
      0, 0.04, 1.06, 0, 0.06,
      0, 0, 0, 1, 0,
    ],
    categories: ['Creative'],
  },
  {
    id: 'valencia',
    name: 'Valencia',
    matrix: [
      1.12, 0.09, 0.02, 0, 0,
      0.03, 1.05, 0.02, 0, 0,
      0, 0.02, 0.97, 0, -0.02,
      0, 0, 0, 1, 0,
    ],
    categories: ['Cinema', 'Vintage'],
  },
  {
    id: 'golden',
    name: 'Golden',
    matrix: [
      1.12, 0.04, 0, 0, 0.02,
      0.02, 1.06, 0, 0, 0.01,
      0, 0, 0.90, 0, -0.02,
      0, 0, 0, 1, 0,
    ],
    categories: ['Portrait', 'Vibe'],
  },
  {
    id: 'soft-skin',
    name: 'Soft',
    matrix: [
      1.06, 0.02, 0.01, 0, 0.03,
      0.01, 1.04, 0.01, 0, 0.02,
      0, 0.01, 1.02, 0, 0.02,
      0, 0, 0, 1, 0,
    ],
    categories: ['Portrait'],
  },
  {
    id: 'crisp-air',
    name: 'Crisp',
    matrix: [
      1.04, 0, 0, 0, -0.01,
      0, 1.08, 0.02, 0, 0,
      0, 0.02, 1.14, 0, 0.02,
      0, 0, 0, 1, 0,
    ],
    categories: ['Landscape'],
  },
  {
    id: 'vivid-feast',
    name: 'Vivid',
    matrix: [
      1.20, -0.05, -0.02, 0, 0.02,
      -0.02, 1.14, -0.04, 0, 0.01,
      -0.03, -0.05, 1.04, 0, -0.01,
      0, 0, 0, 1, 0,
    ],
    categories: ['Food', 'Vibe'],
  },
  {
    id: 'moody-night',
    name: 'Moody',
    matrix: [
      0.92, 0, 0.02, 0, -0.04,
      0, 0.95, 0.04, 0, -0.03,
      0.02, 0.04, 1.10, 0, 0,
      0, 0, 0, 1, 0,
    ],
    categories: ['Vibe', 'Cinema'],
  },
  {
    id: 'classic-bw',
    name: 'Mono',
    matrix: [
      0.30, 0.59, 0.11, 0, 0,
      0.30, 0.59, 0.11, 0, 0,
      0.30, 0.59, 0.11, 0, 0,
      0, 0, 0, 1, 0,
    ],
    categories: ['B&W', 'Classic'],
  },
];

export type AdjustmentKey =
  | 'brightness'
  | 'contrast'
  | 'structure'
  | 'warmth'
  | 'saturation'
  | 'highlights'
  | 'shadows'
  | 'vignette';

export type EditorAdjustments = Record<AdjustmentKey, number>;

export const DEFAULT_EDITOR_ADJUSTMENTS: EditorAdjustments = {
  brightness: 0,
  contrast: 0,
  structure: 0,
  warmth: 0,
  saturation: 0,
  highlights: 0,
  shadows: 0,
  vignette: 0,
};

export const ADJUSTMENT_ITEMS: { key: AdjustmentKey; label: string; icon: string }[] = [
  { key: 'brightness', label: 'Brightness', icon: 'sunny-outline' },
  { key: 'contrast', label: 'Contrast', icon: 'contrast-outline' },
  { key: 'structure', label: 'Structure', icon: 'aperture-outline' },
  { key: 'warmth', label: 'Warmth', icon: 'thermometer-outline' },
  { key: 'saturation', label: 'Saturation', icon: 'water-outline' },
  { key: 'highlights', label: 'Highlights', icon: 'flash-outline' },
  { key: 'shadows', label: 'Shadows', icon: 'moon-outline' },
  { key: 'vignette', label: 'Vignette', icon: 'ellipse-outline' },
];

/** Mix the untouched image with a filter matrix. `t` runs from 0 to 1. */
export function interpolateMatrix(target: number[], t: number): number[] {
  'worklet';
  const k = Math.max(0, Math.min(1, t));
  const result: number[] = [];
  for (let i = 0; i < 20; i += 1) {
    result.push(IDENTITY_MATRIX[i] + (target[i] - IDENTITY_MATRIX[i]) * k);
  }
  return result;
}

/** Matrix product A * B for two 4x5 colour matrices. */
export function multiplyColorMatrices(a: number[], b: number[]): number[] {
  'worklet';
  const out: number[] = new Array(20).fill(0);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        sum += a[row * 5 + k] * b[k * 5 + col];
      }
      out[row * 5 + col] = sum;
    }
    let offset = a[row * 5 + 4];
    for (let k = 0; k < 4; k += 1) {
      offset += a[row * 5 + k] * b[k * 5 + 4];
    }
    out[row * 5 + 4] = offset;
  }
  return out;
}

/**
 * Build one colour matrix from the eight adjustment sliders.
 * Each value runs from -100 to +100, where 0 leaves the image unchanged.
 */
export function buildAdjustmentsMatrix(input: EditorAdjustments): number[] {
  'worklet';
  const brightness = 1 + Math.max(-100, Math.min(100, input.brightness)) / 200;
  const contrast = 1 + Math.max(-100, Math.min(100, input.contrast)) / 100;
  const structure = 1 + Math.max(-100, Math.min(100, input.structure)) / 250;
  const saturation = Math.max(
    0,
    1 +
      Math.max(-100, Math.min(100, input.saturation)) / 100 +
      Math.max(-100, Math.min(100, input.structure)) / 250
  );
  const warmth = Math.max(-100, Math.min(100, input.warmth)) / 100;
  const highlights = Math.max(-100, Math.min(100, input.highlights)) / 100;
  const shadows = Math.max(-100, Math.min(100, input.shadows)) / 100;

  const contrastScale = contrast * structure;
  const offset = 0.5 * (1 - contrastScale) + highlights * 0.12 + shadows * 0.16;
  const br = brightness * contrastScale;

  // Saturation around the standard luma weights.
  const lr = 0.2126;
  const lg = 0.7152;
  const lb = 0.0722;
  const inv = 1 - saturation;

  return [
    (inv * lr + saturation) * br, inv * lg, inv * lb, 0, offset + warmth * 0.08,
    inv * lr, (inv * lg + saturation) * br, inv * lb, 0, offset + highlights * 0.02,
    inv * lr, inv * lg, (inv * lb + saturation) * br, 0, offset - warmth * 0.08,
    0, 0, 0, 1, 0,
  ];
}
