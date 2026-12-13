/**
 * Calls API. Each call is best effort: the device keeps the call state even
 * when the Worker routes are not live yet.
 *
 *   POST /calls/start
 *   POST /calls/:id/accept
 *   POST /calls/:id/decline
 *   POST /calls/:id/end
 *   POST /calls/:id/missed
 *   GET  /calls/history
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { Call } from '@/lib/mockCalls';

export type CallResult<T> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; message: string };

async function send<T>(path: string, init?: RequestInit): Promise<CallResult<T>> {
  try {
    return { ok: true, data: await apiRequest<T>(path, init) };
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

export function startCallRemote(call: Call) {
  return send<Call>('/api/calls/start', { method: 'POST', body: JSON.stringify(call) });
}

export function acceptCallRemote(id: string) {
  return send<Call>(`/api/calls/${encodeURIComponent(id)}/accept`, { method: 'POST' });
}

export function declineCallRemote(id: string) {
  return send<Call>(`/api/calls/${encodeURIComponent(id)}/decline`, { method: 'POST' });
}

export function endCallRemote(id: string, duration: number) {
  return send<Call>(`/api/calls/${encodeURIComponent(id)}/end`, {
    method: 'POST',
    body: JSON.stringify({ duration }),
  });
}

export function missedCallRemote(id: string) {
  return send<Call>(`/api/calls/${encodeURIComponent(id)}/missed`, { method: 'POST' });
}

export type CallSignalType = 'offer' | 'answer' | 'ice' | 'hangup';
export type CallSignal = { id: string; senderId: string; type: CallSignalType; payload: Record<string, unknown>; createdAt: string };

/** Incoming call invitations addressed to the signed-in user. */
export function fetchIncomingCalls() {
  return send<Call[]>('/api/calls/incoming');
}

/** Send one authenticated WebRTC offer, answer, ICE candidate or hang-up. */
export function postCallSignal(id: string, type: CallSignalType, payload: Record<string, unknown> = {}) {
  return send<{ id: string; accepted: boolean }>(`/api/calls/${encodeURIComponent(id)}/signals`, {
    method: 'POST',
    body: JSON.stringify({ type, payload }),
  });
}

/** Consume pending signaling messages addressed to this call participant. */
export function fetchCallSignals(id: string) {
  return send<CallSignal[]>(`/api/calls/${encodeURIComponent(id)}/signals`);
}

/** Acknowledge only after the receiver has successfully applied each signal. */
export function acknowledgeCallSignals(id: string, signalIds: string[]) {
  return send<{ acknowledged: number }>(`/api/calls/${encodeURIComponent(id)}/signals/ack`, {
    method: 'POST',
    body: JSON.stringify({ ids: signalIds }),
  });
}

/** History, newest first. `filter` is all, missed, audio or video. */
export function fetchCallHistory(filter: 'all' | 'missed' | 'audio' | 'video' = 'all') {
  return send<Call[]>(`/api/calls/history?filter=${filter}`);
}
