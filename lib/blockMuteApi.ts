/**
 * Blocked + Muted API calls.
 *
 * GET    /blocked              the blocked list with reason and time
 * POST   /block/:username      block
 * DELETE /block/:username      unblock
 * GET    /muted                the muted list with every switch
 * POST   /mute/:username       mute
 * PATCH  /mute/:username       change one or more switches
 * DELETE /mute/:username       unmute every switch
 *
 * A 404/405 is offline mode: the Worker has no mute route yet, so the local
 * store stays the source of truth and the request is not retried.
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { MuteFlags, MutedUser } from '@/data/mockBlockedMuted';

export type RemoteResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; message: string };

async function send<T = undefined>(path: string, init?: RequestInit): Promise<RemoteResult<T>> {
  try {
    const data = await apiRequest<T>(path, init);
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        ok: false,
        offline: error.status === 404 || error.status === 405,
        message: error.message,
      };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

/** GET /muted */
export function fetchMuted(): Promise<RemoteResult<MutedUser[]>> {
  return send<MutedUser[]>('/api/muted');
}

/** POST /mute/:username */
export function postMute(username: string, flags: MuteFlags): Promise<RemoteResult> {
  return send(`/api/mute/${encodeURIComponent(username)}`, {
    method: 'POST',
    body: JSON.stringify(flags),
  });
}

/** PATCH /mute/:username */
export function patchMute(username: string, flags: Partial<MuteFlags>): Promise<RemoteResult> {
  return send(`/api/mute/${encodeURIComponent(username)}`, {
    method: 'PATCH',
    body: JSON.stringify(flags),
  });
}

/** DELETE /mute/:username */
export function deleteMute(username: string): Promise<RemoteResult> {
  return send(`/api/mute/${encodeURIComponent(username)}`, { method: 'DELETE' });
}
