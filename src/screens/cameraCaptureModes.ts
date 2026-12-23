export type CameraMode = 'photo' | 'text' | 15 | 60 | 180;

export function cameraModes(maxSeconds: number): CameraMode[] {
  return [...(maxSeconds >= 180 ? [180 as const] : []), 60, 15, 'photo', 'text'];
}

export const cameraModeName = (mode: CameraMode): string =>
  mode === 'photo' ? 'Photo' : mode === 'text' ? 'Text' : mode === 180 ? '3m' : `${mode}s`;
