import type { FaceEffectId, NormalizedFacePoint } from './faceEffectOptions';

export { FACE_EFFECT_OPTIONS } from './faceEffectOptions';
export type { FaceEffectId, FaceEffectOption, NormalizedFacePoint } from './faceEffectOptions';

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
