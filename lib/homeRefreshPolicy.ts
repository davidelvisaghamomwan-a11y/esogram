/**
 * Home refresh rule when the app comes back from the background.
 *
 * - A cold start has no saved background time and always refreshes Home.
 * - 60 seconds or more in the background refreshes Home to the latest page.
 * - Less than 60 seconds keeps the loaded feed and the scroll position.
 */
export const HOME_BACKGROUND_REFRESH_MS = 60_000;

export function shouldRefreshHomeAfterBackground(
  backgroundedAt: number | null | undefined,
  now = Date.now()
): boolean {
  if (typeof backgroundedAt !== 'number' || !Number.isFinite(backgroundedAt)) return false;
  const elapsed = now - backgroundedAt;
  return Number.isFinite(elapsed) && elapsed >= HOME_BACKGROUND_REFRESH_MS;
}
