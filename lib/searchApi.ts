/**
 * Search API calls.
 *
 * Endpoints from the brief:
 *   GET    /search?q=alex&type=all        full answer for one query
 *   GET    /search?q=alex&type=accounts   one group only
 *   GET    /search/recent                 the saved rows on the server
 *   POST   /search/recent                 save one row
 *   DELETE /search/recent/:id             remove one row
 *   GET    /search/trending               the empty field
 *   GET    /search/suggestions            the half-typed word
 *
 * The Worker has no search route yet, so every call tolerates a 404/405 and
 * returns null. The screens then answer from the device with
 * `lib/searchData.ts` and `store/searchStore.ts`. When the routes land, the
 * shapes below are what they should return.
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { RecentSearch, SearchResults } from '@/lib/searchData';

/** The five groups the Worker may answer with. `all` asks for everything. */
export type SearchRequestType = 'all' | 'accounts' | 'tags' | 'places' | 'audio';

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

/**
 * GET /search?q=:a&type=:type — one typed answer.
 *
 * Returns null until the Worker route exists, so the caller keeps its local
 * answer. The shape is `SearchResults`.
 */
export async function searchRequest(input: {
  q: string;
  type: SearchRequestType;
}): Promise<SearchResults | null> {
  const data = await getJson<Partial<SearchResults>>(
    `/search?q=${encodeURIComponent(input.q)}&type=${input.type}`
  );
  if (!data) return null;
  return {
    people: Array.isArray(data.people) ? data.people : [],
    tags: Array.isArray(data.tags) ? data.tags : [],
    places: Array.isArray(data.places) ? data.places : [],
    audio: Array.isArray(data.audio) ? data.audio : [],
    reels: Array.isArray(data.reels) ? data.reels : [],
  };
}

/** GET /search/trending: tags, people and sounds for the empty state. */
export function fetchSearchTrending(): Promise<Record<string, unknown> | null> {
  return getJson<Record<string, unknown>>('/search/trending');
}

/** GET /search/suggestions: the short list under a half-typed word. */
export function fetchSearchSuggestions(): Promise<Record<string, unknown> | null> {
  return getJson<Record<string, unknown>>('/search/suggestions');
}

/** GET /search/recent: the rows saved for this account. */
export async function fetchRecentSearches(): Promise<RecentSearch[] | null> {
  const data = await getJson<{ recent?: RecentSearch[] }>('/search/recent');
  return Array.isArray(data?.recent) ? data.recent : null;
}

/** POST /search/recent — one body, the store keeps the device copy. */
export async function postRecentSearch(row: Omit<RecentSearch, 'at'>): Promise<boolean> {
  try {
    await apiRequest('/search/recent', { method: 'POST', body: JSON.stringify(row) });
    return true;
  } catch {
    // The local row already stands.
    return false;
  }
}

/** DELETE /search/recent/:id — one row, or all of them with `all`. */
export async function deleteRecentSearch(id: string): Promise<boolean> {
  try {
    await apiRequest(`/search/recent/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

/** DELETE /search/recent — the Clear all button. */
export async function clearRecentSearches(): Promise<boolean> {
  try {
    await apiRequest('/search/recent', { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}
