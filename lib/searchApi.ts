/**
 * Search API calls.
 *
 * Endpoints from the brief:
 *   GET /search?q=
 *   GET /search/trending
 *   GET /search/suggestions
 *
 * The Worker has no search route yet, so every call tolerates a 404/405 and
 * returns null. The screens then use `lib/mockSearch.ts`, which searches the
 * accounts, posts and reels already on the device. When the route lands, the
 * shapes below are what it should return.
 */
import { ApiError, apiRequest } from '@/lib/api';

async function getJson<T>(path: string): Promise<T | null> {
  try {
    return await apiRequest<T>(path);
  } catch (error) {
    // 404/405 means "not built yet"; any other error is not shown to the user.
    if (error instanceof ApiError) return null;
    return null;
  }
}

/** GET /search?q=: the full answer for one query. */
export function fetchSearch(query: string): Promise<Record<string, unknown> | null> {
  return getJson<Record<string, unknown>>(`/search?q=${encodeURIComponent(query)}`);
}

/** GET /search/trending: tags, people and sounds for the empty state. */
export function fetchSearchTrending(): Promise<Record<string, unknown> | null> {
  return getJson<Record<string, unknown>>('/search/trending');
}

/** GET /search/suggestions: the short list under a half-typed word. */
export function fetchSearchSuggestions(): Promise<Record<string, unknown> | null> {
  return getJson<Record<string, unknown>>('/search/suggestions');
}
