/**
 * Suggested / Discover People API mock.
 *
 * GET  /suggested?limit=20&page=1&reason=mutual&category=Travel
 * GET  /suggested/feed?limit=8
 * POST /suggested/:username/dismiss
 * POST /follow/:username                 (handled by store/followStore.ts)
 *
 * The functions below keep the same Promise shape as the Worker routes, so
 * replacing the bodies with `fetch(`${API_URL}/suggested`)` later does not
 * change the store or a card. They never fail the UI: a slow or missing route
 * leaves the optimistic local list in place.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SUGGESTED_SEEDS,
  type SuggestedCategory,
  type SuggestedReason,
  type SuggestedUser,
} from '@/data/mockSuggested';

const SEARCH_KEY = 'instaclone.suggested.searches.v1';
const SEARCH_LIMIT = 6;

function pause(ms = 220) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type SuggestedQuery = {
  limit?: number;
  page?: number;
  reason?: SuggestedReason;
  category?: SuggestedCategory;
  tab?: string;
};

/** GET /suggested */
export async function fetchSuggested(query: SuggestedQuery = {}): Promise<{
  users: SuggestedUser[];
  page: number;
  hasMore: boolean;
}> {
  await pause();
  const page = Math.max(query.page ?? 1, 1);
  const limit = Math.max(query.limit ?? 20, 1);
  let rows = [...SUGGESTED_SEEDS];
  if (query.reason) rows = rows.filter((user) => user.reason === query.reason);
  if (query.category) rows = rows.filter((user) => user.category === query.category);
  const start = (page - 1) * limit;
  const users = rows.slice(start, start + limit);
  return { users, page, hasMore: start + users.length < rows.length };
}

/** GET /suggested/feed */
export async function fetchFeedSuggested(limit = 8): Promise<SuggestedUser[]> {
  const { users } = await fetchSuggested({ limit, page: 1 });
  return users;
}

/** POST /suggested/:username/dismiss */
export async function dismissSuggestedRemote(username: string): Promise<void> {
  await pause(80);
  // Keep the username out of the UI if a logger is added later.
  void username;
}

/** POST /suggested/:username/undo-dismiss */
export async function undoDismissSuggestedRemote(username: string): Promise<void> {
  await pause(80);
  void username;
}

/* -------------------------------------------------------------------------- */
/* Recent searches, stored on the device                                      */
/* -------------------------------------------------------------------------- */

export async function loadSuggestedSearches(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(SEARCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, SEARCH_LIMIT)
      : [];
  } catch {
    return [];
  }
}

export async function saveSuggestedSearch(query: string): Promise<string[]> {
  const value = query.trim();
  if (!value) return loadSuggestedSearches();
  const current = await loadSuggestedSearches();
  const next = [value, ...current.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(
    0,
    SEARCH_LIMIT
  );
  AsyncStorage.setItem(SEARCH_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}

export async function clearSuggestedSearches(): Promise<void> {
  AsyncStorage.removeItem(SEARCH_KEY).catch(() => {});
}
