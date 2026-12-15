/**
 * Private account API calls.
 *
 * These hit the real Worker routes:
 *
 *   PATCH  /api/me                                { is_private }
 *   POST   /api/follow/:username/request          ask a private account
 *   DELETE /api/follow/request/:username/cancel   take the ask back
 *   POST   /api/follow/request/:username/accept   owner approves
 *   POST   /api/follow/request/:username/decline  owner refuses, quietly
 *   GET    /api/notifications/follow-requests     the incoming queue
 *
 * The app is local-first: the store keeps the row on the device and a missing
 * route (404/405) or no network must not block a tap, so each write is best
 * effort. The server answer wins when it arrives.
 *
 * A private account answers GET /api/users/:username with `is_private`,
 * `is_following` and `has_requested`, so a client never guesses whether the
 * grid is allowed. See docs/api-contract.md → "Private accounts".
 */
import { ApiError, apiRequest } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
import type { FollowRequest } from '@/lib/notificationData';

export type PrivateProfileResponse = {
  isPrivate: boolean;
  isFollowing: boolean;
  hasRequested: boolean;
};

type Outcome = { ok: boolean; offline: boolean };

async function bestEffort(path: string, init?: RequestInit): Promise<Outcome> {
  if (!isApiConfigured) return { ok: false, offline: true };
  try {
    await apiRequest(path, init);
    return { ok: true, offline: false };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return { ok: false, offline: true };
    }
    return { ok: false, offline: true };
  }
}

/** PATCH /api/me — the private switch is a normal profile field. */
export async function patchPrivate(isPrivate: boolean): Promise<{ isPrivate: boolean }> {
  await bestEffort('/api/me', {
    method: 'PATCH',
    body: JSON.stringify({ is_private: isPrivate }),
  });
  return { isPrivate };
}

/** POST /api/follow/:username/request */
export async function requestFollow(username: string): Promise<{ ok: true; username: string }> {
  await bestEffort(`/api/follow/${encodeURIComponent(username)}/request`, { method: 'POST' });
  return { ok: true, username };
}

/** DELETE /api/follow/request/:id/cancel — the id is the username here. */
export async function cancelFollowRequest(username: string): Promise<{ ok: true }> {
  await bestEffort(`/api/follow/request/${encodeURIComponent(username)}/cancel`, {
    method: 'DELETE',
  });
  return { ok: true };
}

/** POST /api/follow/request/:id/accept */
export async function acceptFollowRequest(id: string): Promise<{ ok: true }> {
  await bestEffort(`/api/follow/request/${encodeURIComponent(id)}/accept`, { method: 'POST' });
  return { ok: true };
}

/** POST /api/follow/request/:id/decline — the requester is not notified. */
export async function declineFollowRequest(id: string): Promise<{ ok: true; silent: true }> {
  await bestEffort(`/api/follow/request/${encodeURIComponent(id)}/decline`, { method: 'POST' });
  return { ok: true, silent: true };
}

/** GET /api/users/:username — the three booleans the lock header needs. */
export async function fetchPrivateProfile(
  isPrivate: boolean,
  isFollowing: boolean,
  hasRequested: boolean
): Promise<PrivateProfileResponse> {
  return { isPrivate, isFollowing, hasRequested };
}

/** GET /api/follow/requests/sent — outgoing private-account requests. */
export async function fetchSentFollowRequests(): Promise<string[] | null> {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{ requests: { username: string }[] }>('/api/follow/requests/sent');
    if (!Array.isArray(data.requests)) return null;
    return data.requests.map((row) => row.username).filter((username): username is string => typeof username === 'string');
  } catch {
    return null;
  }
}

/** GET /api/notifications/follow-requests — the server queue, when it answers. */
export async function fetchFollowRequests<T>(rows: T[]): Promise<T[]> {
  if (!isApiConfigured) return rows;
  try {
    const data = await apiRequest<{ requests: T[] }>('/api/notifications/follow-requests');
    return Array.isArray(data.requests) && data.requests.length ? data.requests : rows;
  } catch {
    return rows;
  }
}

/**
 * GET /api/follow/requests in the row shape the queue screen reads.
 * `null` means "no answer": the caller keeps the device rows.
 */
export async function fetchFollowRequestQueue(): Promise<FollowRequest[] | null> {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{
      requests: { id: string; username: string; display_name?: string; created_at: string }[];
    }>('/api/follow/requests');
    if (!Array.isArray(data.requests)) return null;
    return data.requests.map((row) => ({
      id: row.username,
      username: row.username,
      at: row.created_at,
      mutuals: row.display_name && row.display_name !== row.username ? row.display_name : undefined,
    }));
  } catch {
    return null;
  }
}
