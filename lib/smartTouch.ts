/**
 * Smart Touch constants and helpers.
 *
 * One place for the press feedback numbers, so every button in the app reacts
 * the same way:
 *   - press-in: scale 0.96 + opacity 0.82 in 40 ms (well under 50 ms)
 *   - release: back to normal in 90 ms
 *   - touch target: at least 44 x 44 logical pixels (Apple and Material guide)
 *
 * No layout or colour changes: the scale and opacity are transforms only, and
 * hitSlop extends a small icon's touch area without moving anything on screen.
 */

/** Scale of a button while a finger is down. */
export const PRESS_SCALE = 0.96;

/** Opacity of a button while a finger is down. */
export const PRESS_OPACITY = 0.82;

/** Press-in animation time in ms. Must stay below 50 ms for an instant feel. */
export const PRESS_IN_MS = 40;

/** Release animation time in ms. */
export const PRESS_OUT_MS = 90;

/** Minimum touch target in logical pixels. */
export const MIN_TOUCH_SIZE = 44;

export type HitSlopNumber = number;
export type HitSlopInsets = {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
};
export type HitSlopInput = HitSlopNumber | HitSlopInsets | null | undefined;

/**
 * Extra hit area on each side of a control of `size` pixels, so the full touch
 * target is at least `min` pixels. Returns 0 when the control is big enough.
 */
export function hitSlopFor(size: number, min: number = MIN_TOUCH_SIZE): number {
  if (!Number.isFinite(size) || !Number.isFinite(min) || size >= min) return 0;
  return Math.ceil((min - size) / 2);
}

/**
 * Merge an existing hitSlop with the extra area needed for `touchSize`.
 * Always keeps the larger value on each side.
 */
export function resolveHitSlop(hitSlop: HitSlopInput, touchSize?: number): HitSlopInput {
  const extra = typeof touchSize === 'number' && touchSize > 0 ? hitSlopFor(touchSize) : 0;
  if (extra <= 0) return hitSlop ?? undefined;

  if (typeof hitSlop === 'number') return Math.max(hitSlop, extra);
  if (hitSlop && typeof hitSlop === 'object') {
    return {
      top: Math.max(hitSlop.top ?? 0, extra),
      bottom: Math.max(hitSlop.bottom ?? 0, extra),
      left: Math.max(hitSlop.left ?? 0, extra),
      right: Math.max(hitSlop.right ?? 0, extra),
    };
  }
  return extra;
}
