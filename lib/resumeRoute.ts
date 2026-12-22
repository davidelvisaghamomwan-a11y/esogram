/**
 * Small helpers for restoring a screen after Android kills the process.
 * A saved route is only a hint; auth and account guards always run first.
 */
export function isRestorablePath(path: unknown): path is string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.length > 500) return false;
  if (path === '/' || path.startsWith('//')) return false;
  if (/^(?:\/login|\/signup|\/createaccount|\/forgot-password|\/finish-signup|\/verify-email)(?:\/|\?|$)/.test(path)) return false;
  if (path.startsWith('/account/')) return false;
  if (/[?#].*(?:data:|base64,)/i.test(path)) return false;
  return true;
}

/** Keep route params tiny; the screen reloads its own media by URI/id. */
export function compactRoute(pathname: string, params?: Record<string, unknown>): string {
  if (!isRestorablePath(pathname)) return pathname;
  if (!params) return pathname.slice(0, 500);
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value == null) continue;
    const text = Array.isArray(value) ? value.join(',') : String(value);
    if (!text || text.length > 220) continue;
    if (/data:(?:image|video)\//i.test(text) || /base64,/i.test(text)) continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(text)}`);
  }
  const query = parts.join('&');
  return (query ? `${pathname}?${query}` : pathname).slice(0, 500);
}

export type ParsedRoute = { pathname: string; params: Record<string, string> };

let explicitNavigationAt = 0;

/** A link or notification tap wins over the last-screen restore hint. */
export function noteExplicitNavigation(): void {
  explicitNavigationAt = Date.now();
}

export function hasRecentExplicitNavigation(windowMs = 4000): boolean {
  return explicitNavigationAt > 0 && Date.now() - explicitNavigationAt < windowMs;
}

export function splitRoute(route: string): ParsedRoute {
  const [rawPath, rawQuery = ''] = route.split('?');
  const pathname = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const params: Record<string, string> = {};
  for (const pair of rawQuery.split('&')) {
    if (!pair) continue;
    const [key, value = ''] = pair.split('=');
    try {
      const name = decodeURIComponent(key);
      if (name) params[name] = decodeURIComponent(value);
    } catch {
      // Ignore a malformed parameter and keep the route safe.
    }
  }
  return { pathname, params };
}
