/**
 * Timing rules for returning from the background.
 *
 * The first frame after resume must not wait for network work, token refresh,
 * push registration or background media sync. Those jobs wait until the UI is
 * visible and are skipped when the app has already refreshed recently.
 */
export const RESUME_DEFER_MS = 900;
/** Wait for the first painted frame before native video players start again. */
export const RESUME_MEDIA_DELAY_MS = 300;
/** After resume, load neighbouring reels only once the reel on screen is back. */
export const REEL_NEIGHBOUR_DELAY_MS = 800;
export const RESUME_MIN_REFRESH_GAP_MS = 15_000;
export const RESUME_PUSH_REREGISTER_MS = 5 * 60_000;

export function shouldRunResumeWork(
  lastRunAt: number | null | undefined,
  now = Date.now(),
  minGapMs = RESUME_MIN_REFRESH_GAP_MS
): boolean {
  if (typeof lastRunAt !== 'number' || !Number.isFinite(lastRunAt) || lastRunAt <= 0) return true;
  return now - lastRunAt >= minGapMs;
}
