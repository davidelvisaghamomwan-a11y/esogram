import { filterLook } from '@/src/data/editorPresets';
import type { FilterName } from '@/src/types/create';
import { lookFilterStyle } from '@/src/utils/filters';
import { photoRetouchLook, type PhotoRetouch } from './photoRetouch';
import { adjustmentFactors, normalizeVideoAdjustments, videoDetailAdjustments, type VideoAdjustments } from './videoAdjustments';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * The photo look shared by previews and saved images. It combines the filter,
 * Retouch and manual Adjust sliders into one brightness/contrast/saturation filter.
 */
export function photoAdjustmentStyle(
  name: FilterName,
  intensity: number,
  retouch?: Partial<PhotoRetouch>,
  adjustments?: Partial<VideoAdjustments>,
) {
  const base = filterLook(name, intensity);
  const retouchLook = photoRetouchLook(retouch);
  const value = normalizeVideoAdjustments(adjustments);
  const factors = adjustmentFactors(value);
  const detail = videoDetailAdjustments(value);
  const fade = value.fade / 100;
  return lookFilterStyle({
    brightness: clamp(base.brightness * retouchLook.brightness * factors.brightness * (1 + fade * 0.12), 0.2, 2.2),
    contrast: clamp(base.contrast * retouchLook.contrast * factors.contrast * (1 + detail.sharpen * 0.18) * (1 - fade * 0.25), 0.2, 2.2),
    saturation: clamp(base.saturation * retouchLook.saturation * factors.saturation * (1 - fade * 0.15), 0, 2.2),
    warmth: base.warmth,
    fade: base.fade,
  });
}

/** Tint, temperature and fade layers drawn over the photo below text and stickers. */
export function photoAdjustmentOverlays(adjustments?: Partial<VideoAdjustments>): { color: string; opacity: number }[] {
  const value = normalizeVideoAdjustments(adjustments);
  const layers: { color: string; opacity: number }[] = [];
  const temperature = value.temperature / 100;
  if (Math.abs(temperature) > 0.01) {
    layers.push({ color: temperature > 0 ? '#FF9A4D' : '#4D9AFF', opacity: Math.min(0.35, Math.abs(temperature) * 0.3) });
  }
  const tint = value.tint / 100;
  if (Math.abs(tint) > 0.01) {
    layers.push({ color: tint > 0 ? '#FF4DA6' : '#4DFF88', opacity: Math.min(0.3, Math.abs(tint) * 0.2) });
  }
  if (value.fade > 0) {
    layers.push({ color: '#FFFFFF', opacity: Math.min(0.5, (value.fade / 100) * 0.35) });
  }
  return layers;
}

/** Vignette and grain strengths for the photo preview and saved image. */
export function photoAdjustmentDetail(adjustments?: Partial<VideoAdjustments>) {
  return videoDetailAdjustments(normalizeVideoAdjustments(adjustments));
}
