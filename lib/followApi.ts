/**
 * Follow API calls.
 *
 * Routes used by the screens:
 *   GET    /users/:username/followers?page=1
 *   GET    /users/:username/following?page=1
 *   POST   /follow/:username
 *   DELETE /follow/:username
 *   POST   /follow/request/:id/accept
 *   POST   /follow/request/:id/decline
 *   DELETE /followers/:username/remove
 *   GET    /users/:username/following/categories
 *
 * The app is local-first: the follow graph is already on the device, so a
 * missing route must not block a tap. Each call is best effort and the store
 * keeps the optimistic result.
 */
import { ApiError, apiRequest, isApiConfigured } from '@/lib/api';
import { FOLLOW_ENDPOINTS, type FollowMeta } from '@/data/mockFollowers';

/** One row of GET /users/:username/followers (or /following). */
export type RemoteFollowUser = {
  id: string;
  username: string;
  name: string;
  avatar_url: string | null;
  bio?: string | null;
  is_verified: number | boolean;
  is_private?: number | boolean;
  is_following: boolean;
  is_follower: boolean;
  followed_at: string;
};

export type FollowListPage = {
  users: RemoteFollowUser[];
  /** Every follower, not only this page. */
  total?: number;
  next_page?: number | null;
  /** Older spelling of next_page. */
  nextPage?: number | null;
};

function isOfflineFailure(error: unknown): boolean {
  return (
    (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) ||
    (typeof error === 'object' && error !== null && 'name' in error && (error as { name?: string }).name === 'TypeError')
  );
}

async function bestEffort(
  path: string,
  init?: RequestInit
): Promise<{ ok: boolean; offline: boolean }> {
  if (!isApiConfigured) return { ok: false, offline: true };
  try {
    await apiRequest(path, init);
    return { ok: true, offline: false };
  } catch (error) {
    return { ok: false, offline: isOfflineFailure(error) };
  }
}

/** GET /users/:username/followers?page=1 — returns null when offline. */
export async function fetchFollowersRemote(
  username: string,
  page = 1
): Promise<FollowListPage | null> {
  if (!isApiConfigured) return null;
  try {
    return await apiRequest<FollowListPage>(FOLLOW_ENDPOINTS.followers(username, page));
  } catch {
    return null;
  }
}

/** GET /users/:username/following?page=1 — returns null when offline. */
export async function fetchFollowingRemote(
  username: string,
  page = 1
): Promise<FollowListPage | null> {
  if (!isApiConfigured) return null;
  try {
    return await apiRequest<FollowListPage>(FOLLOW_ENDPOINTS.following(username, page));
  } catch {
    return null;
  }
}

/**
 * Every account the user follows, from all pages of the following list.
 * Returns null when offline or when the first page fails, so the caller keeps
 * the local cache instead of clearing it.
 */
export async function fetchAllFollowingRemote(username: string): Promise<string[] | null> {
  if (!isApiConfigured) return null;
  const names: string[] = [];
  let page = 1;
  for (let guard = 0; guard < 200; guard += 1) {
    let data: FollowListPage;
    try {
      data = await apiRequest<FollowListPage>(FOLLOW_ENDPOINTS.following(username, page));
    } catch {
      return guard === 0 ? null : names;
    }
    const users = Array.isArray(data.users) ? data.users : [];
    for (const user of users) {
      if (typeof user?.username === 'string' && user.username) names.push(user.username);
    }
    const next = Number(data.next_page ?? data.nextPage ?? 0);
    if (!Number.isFinite(next) || next <= page) break;
    page = next;
  }
  return names;
}

/** POST /follow/:username — the Worker decides whether this is a follow or request. */
export async function followRemote(
  username: string
): Promise<{ requested: boolean; following: boolean; ok: boolean; offline: boolean }> {
  if (!isApiConfigured) return { requested: false, following: false, ok: false, offline: true };
  try {
    const result = await apiRequest<{ requested: boolean; following: boolean }>(
      FOLLOW_ENDPOINTS.follow(username),
      { method: 'POST' }
    );
    return { ...result, ok: true, offline: false };
  } catch (error) {
    return { requested: false, following: false, ok: false, offline: isOfflineFailure(error) };
  }
}

/** DELETE /follow/:username */
export function unfollowRemote(username: string) {
  return bestEffort(FOLLOW_ENDPOINTS.follow(username), { method: 'DELETE' });
}

/** DELETE /followers/:username/remove */
export function removeFollowerRemote(username: string) {
  return bestEffort(FOLLOW_ENDPOINTS.removeFollower(username), { method: 'DELETE' });
}

/** POST /follow/request/:id/accept */
export function acceptFollowRequestRemote(id: string) {
  return bestEffort(FOLLOW_ENDPOINTS.acceptRequest(id), { method: 'POST' });
}

/** POST /follow/request/:id/decline */
export function declineFollowRequestRemote(id: string) {
  return bestEffort(FOLLOW_ENDPOINTS.declineRequest(id), { method: 'POST' });
}

/**
 * GET /users/:username/following/categories
 * The local seed already has the same fields, so a null answer is safe.
 */
export async function fetchFollowCategoriesRemote(
  username: string
): Promise<Record<string, Partial<FollowMeta>> | null> {
  if (!isApiConfigured) return null;
  try {
    return await apiRequest<Record<string, Partial<FollowMeta>>>(
      FOLLOW_ENDPOINTS.categories(username)
    );
  } catch {
    return null;
  }
}
