import type { FaceEffectId } from '@/lib/media/faceLandmarker';

export interface LiveFaceArOverlayProps {
  active: boolean;
  effect: FaceEffectId;
  strength?: number;
}

export function LiveFaceArOverlay(_props: LiveFaceArOverlayProps) {
  return null;
}
