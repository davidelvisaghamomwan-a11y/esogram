import { filterLook } from '@/src/data/editorPresets';
import type { FilterName } from '@/src/types/create';
import { lookFilterStyle, type LookParams } from '@/src/utils/filters';

/** Photo retouch controls shown in the editor sheet. Every value is 0..100 and 0 leaves the photo unchanged. */
export type PhotoRetouch = {
  smooth: number;
  clearance: number;
  contrast: number;
  tooth: number;
  foundation: number;
};

export const PHOTO_RETOUCH_KEYS: (keyof PhotoRetouch)[] = ['smooth', 'clearance', 'contrast', 'tooth', 'foundation'];

export const DEFAULT_PHOTO_RETOUCH: PhotoRetouch = {
  smooth: 0,
  clearance: 0,
  contrast: 0,
  tooth: 0,
  foundation: 0,
};

/** The camera Retouch toggle applies this soft glam glow to the shot. */
export const GLAM_GLOW_RETOUCH: PhotoRetouch = {
  smooth: 55,
  clearance: 25,
  contrast: 6,
  tooth: 8,
  foundation: 50,
};

/** `brighten` is the old saved Retouch field; keep reading it so older drafts still open. */
type PhotoRetouchInput = Partial<Record<keyof PhotoRetouch, number>> & { brighten?: number };

const clampRetouch = (value: unknown) => {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.round(Math.max(0, Math.min(100, number)));
};

export function normalizePhotoRetouch(value?: PhotoRetouchInput): PhotoRetouch {
  return {
    smooth: clampRetouch(value?.smooth),
    clearance: clampRetouch(value?.clearance),
    contrast: clampRetouch(value?.contrast),
    tooth: clampRetouch(value?.tooth),
    foundation: clampRetouch(value?.foundation ?? value?.brighten),
  };
}

export function hasPhotoRetouch(value?: PhotoRetouchInput): boolean {
  const retouch = normalizePhotoRetouch(value);
  return PHOTO_RETOUCH_KEYS.some((key) => retouch[key] > 0);
}

/** The tone look shared by the photo preview and the captured post/story image. */
export function photoRetouchLook(value?: PhotoRetouchInput): LookParams {
  const retouch = normalizePhotoRetouch(value);
  const smooth = retouch.smooth / 100;
  const clearance = retouch.clearance / 100;
  const contrast = retouch.contrast / 100;
  const tooth = retouch.tooth / 100;
  const foundation = retouch.foundation / 100;
  return {
    brightness: Math.min(2.2, Math.max(0.2, 1 + smooth * 0.05 + tooth * 0.10 + foundation * 0.16)),
    contrast: Math.min(2.2, Math.max(0.2, 1 - smooth * 0.12 + clearance * 0.20 + contrast * 0.25 - foundation * 0.04)),
    saturation: Math.max(0, Math.min(2.2, 1 - smooth * 0.06 - tooth * 0.12 - foundation * 0.02 + clearance * 0.10 + contrast * 0.04)),
    warmth: foundation * 10 - smooth * 2,
    fade: 0,
  };
}

export function photoRetouchStyle(value?: PhotoRetouchInput) {
  return lookFilterStyle(photoRetouchLook(value));
}

/** One filter style that keeps both the chosen filter and the retouch changes. */
export function photoLookStyle(name: FilterName, intensity: number, value?: PhotoRetouchInput) {
  const base = filterLook(name, intensity);
  const retouch = photoRetouchLook(value);
  return lookFilterStyle({
    brightness: Math.min(2.2, Math.max(0.2, base.brightness * retouch.brightness)),
    contrast: Math.min(2.2, Math.max(0.2, base.contrast * retouch.contrast)),
    saturation: Math.min(2.2, Math.max(0, base.saturation * retouch.saturation)),
    warmth: base.warmth + retouch.warmth,
    fade: base.fade,
  });
}

/** Soft veil and even-tone layers drawn over the photo, below text and stickers. */
export function photoRetouchOverlays(value?: PhotoRetouchInput): { color: string; opacity: number }[] {
  const retouch = normalizePhotoRetouch(value);
  const layers: { color: string; opacity: number }[] = [];
  if (retouch.smooth > 0) layers.push({ color: '#FFF8F4', opacity: (retouch.smooth / 100) * 0.12 });
  if (retouch.foundation > 0) layers.push({ color: '#F2D7C4', opacity: (retouch.foundation / 100) * 0.10 });
  return layers;
}
