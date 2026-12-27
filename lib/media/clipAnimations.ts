import type { ClipAnimation } from '@/src/types/create';

export type ClipAnimationFrame = { scale: number; x: number; y: number };
export const CLIP_ANIMATION_IDS: readonly ClipAnimation[] = ['None', 'Zoom in', 'Zoom out', 'Pulse', 'Bounce', 'Shake'];
export const CLIP_ANIMATIONS: { id: ClipAnimation; label: string }[] = [
  { id: 'None', label: 'None' },
  { id: 'Zoom in', label: 'Zoom in' },
  { id: 'Zoom out', label: 'Zoom out' },
  { id: 'Pulse', label: 'Pulse' },
  { id: 'Bounce', label: 'Bounce' },
  { id: 'Shake', label: 'Shake' },
];
export const DEFAULT_CLIP_ANIMATION: ClipAnimation = 'None';
const IDENTITY: ClipAnimationFrame = { scale: 1, x: 0, y: 0 };

export function isClipAnimation(value: unknown): value is ClipAnimation {
  return typeof value === 'string' && (CLIP_ANIMATION_IDS as readonly string[]).includes(value);
}

export function normalizeClipAnimation(value: unknown): ClipAnimation {
  return isClipAnimation(value) ? value : DEFAULT_CLIP_ANIMATION;
}

function easeInOut(value: number): number {
  return value * value * (3 - 2 * value);
}

/** Scale and offset for a clip segment at a 0..1 progress point. */
export function clipAnimationFrame(animation: ClipAnimation | undefined, progress: number): ClipAnimationFrame {
  if (!animation || animation === 'None') return IDENTITY;
  const t = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  switch (animation) {
    case 'Zoom in':
      return { scale: 1 + 0.12 * easeInOut(t), x: 0, y: 0 };
    case 'Zoom out':
      return { scale: 1.12 - 0.12 * easeInOut(t), x: 0, y: 0 };
    case 'Pulse':
      return { scale: 1 + 0.06 * (0.5 - 0.5 * Math.cos(t * Math.PI * 4)), x: 0, y: 0 };
    case 'Bounce': {
      const decay = (1 - t) * (1 - t);
      return { scale: 1 + 0.12 * decay * Math.abs(Math.cos(t * Math.PI * 3)), x: 0, y: 0 };
    }
    case 'Shake': {
      const decay = 1 - t;
      return {
        scale: 1.08,
        x: 0.018 * decay * Math.sin(t * Math.PI * 12),
        y: 0.012 * decay * Math.cos(t * Math.PI * 10),
      };
    }
    default:
      return IDENTITY;
  }
}
