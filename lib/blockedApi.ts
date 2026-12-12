/**
 * Blocked API calls.
 *
 * GET    /blocked              the list with reason and time
 * POST   /block/:username      block (also unfollow when asked)
 * DELETE /block/:username      unblock
 * GET    /users/:username      returns { isBlockedByMe, hasBlockedMe }
 *
 * A 404/405 means "offline mode": the Worker has no block route yet, so the
 * local store stays the source of truth and the request is not retried in a
 * loop. Endpoints are listed in docs/api-contract.md.
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { BlockedUser } from '@/lib/mockBlocked';

export type RemoteResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; message: string };

async function send<T = undefined>(path: string, init?: RequestInit): Promise<RemoteResult<T>> {
  try {
    const data = await apiRequest<T>(path, init);
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError) {
      const offline = error.status === 404 || error.status === 405;
      return { ok: false, offline, message: error.message };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

/** GET /blocked */
export function fetchBlocked(): Promise<RemoteResult<BlockedUser[]>> {
  return send<BlockedUser[]>('/api/blocked');
}

/** POST /block/:username */
export function postBlock(username: string, input: {
  reason: string;
  blockAndUnfollow: boolean;
}): Promise<RemoteResult> {
  return send(`/api/block/${encodeURIComponent(username)}`, {
    method: 'POST',
    body: JSON.stringify({ reason: input.reason, block_and_unfollow: input.blockAndUnfollow }),
  });
}

/** DELETE /block/:username */
export function deleteBlock(username: string): Promise<RemoteResult> {
  return send(`/api/block/${encodeURIComponent(username)}`, { method: 'DELETE' });
}

/** GET /users/:username/block-flags — the two flags that decide the profile view. */
export function fetchBlockFlags(
  username: string
): Promise<RemoteResult<{ isBlockedByMe: boolean; hasBlockedMe: boolean }>> {
  return send(`/api/users/${encodeURIComponent(username)}/block-flags`);
}
