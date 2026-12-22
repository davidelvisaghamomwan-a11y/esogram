/**
 * Resume timing buckets used by diagnostics only.
 *
 * Navigation, feed scroll, crop, picker, post draft and editor restoration are
 * intentionally disabled. Every launch starts at the default entry route.
 */
export const LEGACY_RESUME_STATE_KEY = 'esogram.resume.state.v1';

export function shouldUseLongResume(backgroundMs: number | null | undefined): boolean {
  return typeof backgroundMs === 'number' && Number.isFinite(backgroundMs) && backgroundMs >= 60_000;
}

export function resumeBackgroundBucket(backgroundMs: number | null | undefined): string {
  if (typeof backgroundMs !== 'number' || !Number.isFinite(backgroundMs) || backgroundMs < 0) return 'unknown';
  if (backgroundMs < 5_000) return '<5s';
  if (backgroundMs <= 30_000) return '5-30s';
  if (backgroundMs <= 60_000) return '30-60s';
  if (backgroundMs < 5 * 60_000) return '1-5min';
  if (backgroundMs < 15 * 60_000) return '5-15min';
  return '15min+';
}
