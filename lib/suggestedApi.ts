/**
 * Suggested / Discover People.
 *
 * GET  /api/suggested?limit=20&page=1&reason=mutual&category=Travel
 * GET  /api/suggested/feed?limit=8
 * POST /api/suggested/:username/dismiss
 * POST /api/suggested/:username/undo-dismiss
 * POST /api/follow/:username                 (handled by store/followStore.ts)
 *
 * The Worker picks people the viewer does not follow, is not blocked with and
 * has not hidden. When the route is missing or the network is down, the
 * bundled list keeps Discover usable.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
import {
  SUGGESTED_SEEDS,
  type SuggestedCategory,
  type SuggestedReason,
  type SuggestedUser,
} from '@/data/mockSuggested';

const SEARCH_KEY = 'instaclone.suggested.searches.v1';
const SEARCH_LIMIT = 6;

export type SuggestedQuery = {
  limit?: number;
  page?: number;
  reason?: SuggestedReason;
  category?: SuggestedCategory;
  tab?: string;
  requireSession?: boolean;
};

/** The bundled list, used when the Worker is not reachable. */
function localSuggested(query: SuggestedQuery): {
  users: SuggestedUser[];
  page: number;
  hasMore: boolean;
} {
  const page = Math.max(query.page ?? 1, 1);
  const limit = Math.max(query.limit ?? 20, 1);
  let rows = [...SUGGESTED_SEEDS];
  if (query.reason) rows = rows.filter((user) => user.reason === query.reason);
  if (query.category) rows = rows.filter((user) => user.category === query.category);
  const start = (page - 1) * limit;
  const users = rows.slice(start, start + limit);
  return { users, page, hasMore: start + users.length < rows.length };
}

/** GET /api/suggested */
export async function fetchSuggested(query: SuggestedQuery = {}): Promise<{
  users: SuggestedUser[];
  page: number;
  hasMore: boolean;
}> {
  const page = Math.max(query.page ?? 1, 1);
  const limit = Math.max(query.limit ?? 20, 1);
  const params = new URLSearchParams({ limit: String(limit), page: String(page) });
  if (query.reason) params.set('reason', query.reason);
  if (query.category) params.set('category', query.category);
  try {
    const data = await apiRequest<{
      users?: SuggestedUser[];
      page?: number;
      hasMore?: boolean;
    }>(`/api/suggested?${params.toString()}`, undefined, 20000, false, Boolean(query.requireSession && isApiConfigured));
    return { users: Array.isArray(data.users) ? data.users : [], page: data.page ?? page, hasMore: Boolean(data.hasMore) };
  } catch {
    return localSuggested(query);
  }
}

/** GET /api/suggested/feed */
export async function fetchFeedSuggested(limit = 8): Promise<SuggestedUser[]> {
  try {
    const data = await apiRequest<{ users?: SuggestedUser[] }>(
      `/api/suggested/feed?limit=${limit}`
    );
    if (Array.isArray(data.users)) return data.users.slice(0, limit);
  } catch {
    // Fall through to the bundled list.
  }
  return localSuggested({ limit, page: 1 }).users;
}

/** POST /api/suggested/:username/dismiss */
export async function dismissSuggestedRemote(username: string): Promise<void> {
  await apiRequest(`/api/suggested/${encodeURIComponent(username)}/dismiss`, {
    method: 'POST',
  }).catch(() => {});
}

/** POST /api/suggested/:username/undo-dismiss */
export async function undoDismissSuggestedRemote(username: string): Promise<void> {
  await apiRequest(`/api/suggested/${encodeURIComponent(username)}/undo-dismiss`, {
    method: 'POST',
  }).catch(() => {});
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
