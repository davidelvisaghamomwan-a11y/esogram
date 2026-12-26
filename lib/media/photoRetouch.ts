import { filterLook } from '@/src/data/editorPresets';
import type { FilterName } from '@/src/types/create';
import { lookFilterStyle, type LookParams } from '@/src/utils/filters';

/** Photo-only retouch amounts. Every value is 0..100 and 0 leaves the photo unchanged. */
export type PhotoRetouch = {
  smooth: number;
  brighten: number;
  rosy: number;
};

export const DEFAULT_PHOTO_RETOUCH: PhotoRetouch = { smooth: 0, brighten: 0, rosy: 0 };
/** The camera Retouch toggle applies this soft glam glow to the shot. */
export const GLAM_GLOW_RETOUCH: PhotoRetouch = { smooth: 55, brighten: 65, rosy: 40 };

const clampRetouch = (value: unknown) => {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.round(Math.max(0, Math.min(100, number)));
};

export function normalizePhotoRetouch(value?: Partial<Record<keyof PhotoRetouch, number>>): PhotoRetouch {
  return {
    smooth: clampRetouch(value?.smooth),
    brighten: clampRetouch(value?.brighten),
    rosy: clampRetouch(value?.rosy),
  };
}

export function hasPhotoRetouch(value?: Partial<Record<keyof PhotoRetouch, number>>): boolean {
  return normalizePhotoRetouch(value).smooth > 0 ||
    normalizePhotoRetouch(value).brighten > 0 ||
    normalizePhotoRetouch(value).rosy > 0;
}

/** The tone look shared by the photo preview and the captured post/story image. */
export function photoRetouchLook(value?: Partial<PhotoRetouch>): LookParams {
  const retouch = normalizePhotoRetouch(value);
  const smooth = retouch.smooth / 100;
  const brighten = retouch.brighten / 100;
  const rosy = retouch.rosy / 100;
  return {
    brightness: Math.min(2.2, 1 + brighten * 0.28 + smooth * 0.06),
    contrast: Math.max(0.2, 1 - smooth * 0.12),
    saturation: Math.max(0, Math.min(2.2, 1 - smooth * 0.06 + rosy * 0.12)),
    warmth: rosy * 18 - smooth * 2,
    fade: 0,
  };
}

export function photoRetouchStyle(value?: Partial<PhotoRetouch>) {
  return lookFilterStyle(photoRetouchLook(value));
}

/** One filter style that keeps both the chosen filter and the retouch changes. */
export function photoLookStyle(name: FilterName, intensity: number, value?: Partial<PhotoRetouch>) {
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

/** Soft veil and rosy tint layers drawn over the photo, below text and stickers. */
export function photoRetouchOverlays(value?: Partial<PhotoRetouch>): { color: string; opacity: number }[] {
  const retouch = normalizePhotoRetouch(value);
  const layers: { color: string; opacity: number }[] = [];
  if (retouch.smooth > 0) layers.push({ color: '#FFF8F4', opacity: (retouch.smooth / 100) * 0.12 });
  if (retouch.rosy > 0) layers.push({ color: '#FF8FA3', opacity: (retouch.rosy / 100) * 0.16 });
  return layers;
}
