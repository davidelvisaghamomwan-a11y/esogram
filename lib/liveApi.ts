/**
 * Live API calls.
 *
 * The Worker has no live routes yet, so every call tolerates a 404/405 and
 * reports `offline`. The store stays the source of truth on the device, and the
 * screens keep working. Endpoints follow the brief:
 *
 *   POST   /live/start
 *   GET    /live/:id
 *   POST   /live/:id/comment
 *   POST   /live/:id/gift
 *   POST   /live/:id/end
 *   POST   /live/schedule
 */
import { ApiError, apiRequest } from '@/lib/api';

export type LiveResult =
  | { ok: true }
  | { ok: false; offline: boolean; message: string };

async function send(path: string, init?: RequestInit): Promise<LiveResult> {
  try {
    await apiRequest(path, init);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) {
      const offline = error.status === 404 || error.status === 405;
      return { ok: false, offline, message: error.message };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

/** POST /live/start — the stream key comes back from the server in production. */
export function startLiveRequest(payload: {
  title: string;
  topic: string | null;
  audience: string;
}): Promise<LiveResult> {
  return send('/live/start', { method: 'POST', body: JSON.stringify(payload) });
}

/** GET /live/:id — used on a cold start when the store has no session. */
export async function fetchLive(id: string): Promise<Record<string, unknown> | null> {
  try {
    const data = await apiRequest<Record<string, unknown>>(`/live/${encodeURIComponent(id)}`);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/** POST /live/:id/comment */
export function postLiveComment(id: string, text: string): Promise<LiveResult> {
  return send(`/live/${encodeURIComponent(id)}/comment`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

/** POST /live/:id/gift */
export function postLiveGift(id: string, giftId: string, price: number): Promise<LiveResult> {
  return send(`/live/${encodeURIComponent(id)}/gift`, {
    method: 'POST',
    body: JSON.stringify({ gift_id: giftId, price }),
  });
}

/** POST /live/:id/end */
export function endLiveRequest(id: string, summary: Record<string, unknown>): Promise<LiveResult> {
  return send(`/live/${encodeURIComponent(id)}/end`, {
    method: 'POST',
    body: JSON.stringify(summary),
  });
}

/** POST /live/schedule — the Worker notifies the followers. */
export function scheduleLiveRequest(payload: {
  title: string;
  topic: string | null;
  starts_at: string;
  audience: string;
}): Promise<LiveResult> {
  return send('/live/schedule', { method: 'POST', body: JSON.stringify(payload) });
}

/** DELETE /live/schedule/:id */
export function cancelScheduledRequest(id: string): Promise<LiveResult> {
  return send(`/live/schedule/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** DELETE /live/:id — removes the archive entry. */
export function deleteLiveRequest(id: string): Promise<LiveResult> {
  return send(`/live/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
