/** Shared small slider metrics: small visible circle, thin line, large touch area. */
export const SMALL_SLIDER_THUMB = 22;
export const SMALL_SLIDER_TRACK = 3;
export const SMALL_SLIDER_TOUCH = 48;
export const SMALL_SLIDER_EDGE_MARGIN = 6;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Top of the visible thumb inside a vertical touch area. */
export function verticalSliderThumbTop(trackHeight: number, value: number, min: number, max: number) {
  const travel = Math.max(0, trackHeight - SMALL_SLIDER_THUMB);
  const ratio = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;
  return travel * (1 - ratio);
}

/**
 * Next value for a vertical drag. It uses the finger movement since touch
 * down, so the circle follows the finger 1:1 and never jumps to the touch.
 */
export function verticalSliderDragValue(input: {
  startValue: number;
  startY: number;
  currentY: number;
  trackHeight: number;
  min: number;
  max: number;
  step?: number;
}) {
  const { startValue, startY, currentY, trackHeight, min, max } = input;
  const range = max - min;
  if (range <= 0 || trackHeight <= SMALL_SLIDER_THUMB) return startValue;
  const travel = trackHeight - SMALL_SLIDER_THUMB;
  const raw = startValue + ((startY - currentY) / travel) * range;
  const step = input.step && input.step > 0 ? input.step : 1;
  const snapped = Math.round(clamp(raw, min, max) / step) * step;
  return clamp(snapped, min, max);
}
