/**
 * Cover crop geometry for the 3:4 Edit cover frame.
 *
 * x and y are shares of the frame width and height, measured from the centre.
 * scale is the zoom on top of cover-fit. Every helper keeps the picture edge
 * outside the frame edge, so the cover never shows a gap.
 */
export type CoverCrop = { scale: number; x: number; y: number };

export const COVER_ASPECT = 3 / 4;
export const COVER_MIN_SCALE = 1;
export const COVER_MAX_SCALE = 3;
export const DEFAULT_COVER_CROP: CoverCrop = { scale: 1, x: 0, y: 0 };

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);
const positiveZero = (value: number) => (value === 0 ? 0 : value);

/** How far the zoomed cover can move inside the 3:4 frame. */
export function coverCropLimits(crop: CoverCrop, aspect = COVER_ASPECT) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : COVER_ASPECT;
  const scale = clamp(finite(crop.scale, COVER_MIN_SCALE), COVER_MIN_SCALE, COVER_MAX_SCALE);
  const widthFactor = scale * Math.max(1, safeAspect / COVER_ASPECT);
  const heightFactor = scale * Math.max(1, COVER_ASPECT / safeAspect);
  return {
    scale,
    maxX: Math.max(0, (widthFactor - 1) / 2),
    maxY: Math.max(0, (heightFactor - 1) / 2),
  };
}

/** Clamp zoom and position so the whole 3:4 frame stays covered. */
export function clampCoverCrop(crop: CoverCrop, aspect = COVER_ASPECT): CoverCrop {
  const { scale, maxX, maxY } = coverCropLimits(crop, aspect);
  return {
    scale,
    x: positiveZero(clamp(finite(crop.x, 0), -maxX, maxX)),
    y: positiveZero(clamp(finite(crop.y, 0), -maxY, maxY)),
  };
}

/** One-finger drag. dx and dy are pixel changes inside the preview frame. */
export function dragCoverCrop(
  start: CoverCrop,
  dx: number,
  dy: number,
  frameWidth: number,
  frameHeight: number,
  aspect = COVER_ASPECT
): CoverCrop {
  return clampCoverCrop({
    scale: start.scale,
    x: start.x + dx / Math.max(1, frameWidth),
    y: start.y + dy / Math.max(1, frameHeight),
  }, aspect);
}

/** Two-finger pinch. factor is the change in finger distance. */
export function pinchCoverCrop(start: CoverCrop, factor: number, aspect = COVER_ASPECT): CoverCrop {
  return clampCoverCrop({
    ...start,
    scale: start.scale * Math.max(0, finite(factor, 1)),
  }, aspect);
}

/** The same transform is used by the edit preview and the final cover capture. */
export function coverCropStyle(crop: CoverCrop | undefined, width: number, height: number) {
  // The frame already clamped the crop with its own picture aspect. Do not clamp
  // again here, because a wide picture can move at scale 1.
  const scale = clamp(finite(crop?.scale ?? 1, 1), COVER_MIN_SCALE, COVER_MAX_SCALE);
  const x = finite(crop?.x ?? 0, 0);
  const y = finite(crop?.y ?? 0, 0);
  return [
    { translateX: x * width },
    { translateY: y * height },
    { scale },
  ];
}
