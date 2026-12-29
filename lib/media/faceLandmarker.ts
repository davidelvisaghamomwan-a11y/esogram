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

export const isFaceEffectsSupported = false;

export async function loadFaceLandmarker(): Promise<null> {
  return null;
}

export async function detectFaceLandmarksFromImage(
  _source: unknown,
): Promise<NormalizedFacePoint[][]> {
  return [];
}

export function drawFaceEffect(
  _ctx: unknown,
  _source: unknown,
  _faces: NormalizedFacePoint[][],
  _effect: FaceEffectId,
  _strength: number,
  _width: number,
  _height: number,
): void {
  // Native face tracking requires a native SDK build.
}
