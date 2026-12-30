/** Shared Face AR options and types for native and web. */
export type FaceEffectId =
  | 'none'
  | 'lipTint'
  | 'blush'
  | 'sunglasses'
  | 'catEars'
  | 'bigEyes'
  | 'fisheyeFace';

export interface FaceEffectOption {
  id: FaceEffectId;
  label: string;
}

export const FACE_EFFECT_OPTIONS: FaceEffectOption[] = [
  { id: 'none', label: 'Original' },
  { id: 'lipTint', label: 'Lip Tint' },
  { id: 'blush', label: 'Blush' },
  { id: 'sunglasses', label: 'Shades' },
  { id: 'catEars', label: 'Cat Ears' },
  { id: 'bigEyes', label: 'Big Eyes' },
  { id: 'fisheyeFace', label: 'Fisheye' },
];

export interface NormalizedFacePoint {
  x: number;
  y: number;
  z: number;
}
