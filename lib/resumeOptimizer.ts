/**
 * Timing rules for returning from the background.
 *
 * The first frame after resume must not wait for network work, token refresh,
 * push registration or background media sync. Those jobs wait until the UI is
 * visible and are skipped when the app has already refreshed recently.
 */
export const RESUME_DEFER_MS = 900;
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
