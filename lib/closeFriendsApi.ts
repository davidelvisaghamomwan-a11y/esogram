/**
 * Close Friends and Mutual API calls.
 *
 * Routes (see docs/api-contract.md):
 *   GET    /users/:username/mutual
 *   GET    /close-friends
 *   POST   /close-friends/:username
 *   DELETE /close-friends/:username
 *   GET    /users/:username/close-friends   owner only
 *
 * The device is local-first. A missing route must not block Add or Remove, so
 * every write is best effort and returns offline instead of throwing.
 */
import { ApiError, apiRequest, isApiConfigured } from '@/lib/api';
import { CLOSE_FRIEND_ENDPOINTS } from '@/data/mockCloseFriends';

function missingRoute(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 404 || error.status === 405 || error.status >= 500)
  );
}

async function bestEffort(path: string, init?: RequestInit) {
  if (!isApiConfigured) return { ok: false, offline: true };
  try {
    await apiRequest(path, init);
    return { ok: true, offline: false };
  } catch (error) {
    return { ok: false, offline: missingRoute(error) };
  }
}

/** GET /close-friends — the signed-in account's own list. */
export async function fetchCloseFriendsRemote(): Promise<string[] | null> {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{ users?: { username?: string }[] }>(
      CLOSE_FRIEND_ENDPOINTS.list
    );
    return (data.users ?? [])
      .map((row) => row.username)
      .filter((username): username is string => Boolean(username));
  } catch {
    return null;
  }
}

/** POST /close-friends/:username */
export function addCloseFriendRemote(username: string) {
  return bestEffort(CLOSE_FRIEND_ENDPOINTS.add(username), { method: 'POST' });
}

/** DELETE /close-friends/:username */
export function removeCloseFriendRemote(username: string) {
  return bestEffort(CLOSE_FRIEND_ENDPOINTS.remove(username), { method: 'DELETE' });
}

/** GET /users/:username/mutual */
export function fetchMutualRemote(username: string) {
  return bestEffort(CLOSE_FRIEND_ENDPOINTS.mutual(username));
}
