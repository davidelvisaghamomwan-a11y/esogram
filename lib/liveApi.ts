/**
 * Live API calls.
 *
 * These hit the real Worker routes:
 *
 *   POST /api/live                       create a session
 *   GET  /api/live/:id                   one session
 *   POST /api/live/:id/comments          a chat comment
 *   POST /api/live/:id/gifts             a gift
 *   POST /api/live/:id/end               end the session
 *
 * A 404/405 is "not supported by this Worker"; the store keeps the local copy.
 * Scheduling has no route yet, so those two calls report `offline` at once.
 */
import { ApiError, apiRequest } from '@/lib/api';

export type ApiLiveComment = {
  id: string;
  live_id: string;
  user_id: string;
  username: string;
  avatar_url: string | null;
  text: string;
  created_at: string;
};

export type LiveResult<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; offline: boolean; message: string };

async function send<T = unknown>(path: string, init?: RequestInit): Promise<LiveResult<T>> {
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

/** POST /api/live — the server answers with the session it opened. */
export function startLiveRequest(payload: {
  title: string;
  topic: string | null;
  audience: string;
}): Promise<LiveResult<Record<string, unknown>>> {
  return send('/api/live', { method: 'POST', body: JSON.stringify(payload) });
}

/** GET /api/live/:id — used on a cold start when the store has no session. */
export async function fetchLive(id: string): Promise<Record<string, unknown> | null> {
  try {
    const data = await apiRequest<Record<string, unknown>>(`/api/live/${encodeURIComponent(id)}`);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/** POST /api/live/:id/comments — answers `{ comment }` with the stored row. */
export function postLiveComment(
  id: string,
  text: string
): Promise<LiveResult<{ comment: ApiLiveComment }>> {
  return send(`/api/live/${encodeURIComponent(id)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

/** POST /api/live/:id/gifts */
export function postLiveGift(
  id: string,
  giftId: string,
  price: number
): Promise<LiveResult<Record<string, unknown>>> {
  return send(`/api/live/${encodeURIComponent(id)}/gifts`, {
    method: 'POST',
    body: JSON.stringify({ gift_id: giftId, price }),
  });
}

/** POST /api/live/:id/end */
export function endLiveRequest(
  id: string,
  summary: Record<string, unknown>
): Promise<LiveResult<Record<string, unknown>>> {
  return send(`/api/live/${encodeURIComponent(id)}/end`, {
    method: 'POST',
    body: JSON.stringify(summary),
  });
}

/** No schedule route yet: keep the schedule on the device and say so. */
export async function scheduleLiveRequest(
  payload: Record<string, unknown>
): Promise<LiveResult> {
  void payload;
  return { ok: false, offline: true, message: 'Scheduling is not on the server yet' };
}

/** No cancel route yet: same rule as scheduling. */
export async function cancelScheduledRequest(id: string): Promise<LiveResult> {
  void id;
  return { ok: false, offline: true, message: 'Scheduling is not on the server yet' };
}
