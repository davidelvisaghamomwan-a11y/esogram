/**
 * Settings API calls.
 *
 * The Worker has no settings routes yet, so every call tolerates a 404/405 and
 * reports `offline`. The device state still changes: the store is the source
 * of truth until the routes land. Endpoints are listed in
 * docs/api-contract.md → "Settings".
 */
import { ApiError, apiRequest } from '@/lib/api';

export type RemoteResult =
  | { ok: true }
  | { ok: false; offline: boolean; message: string };

async function send(path: string, init?: RequestInit): Promise<RemoteResult> {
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

/** GET /api/settings — every key the device may not have yet. */
export async function loadRemoteSettings(): Promise<Record<string, unknown> | null> {
  try {
    const data = await apiRequest<Record<string, unknown>>('/api/settings');
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/** PATCH /api/settings/:key — one toggle, one list, one choice. */
export function saveSetting(key: string, value: unknown): Promise<RemoteResult> {
  return send(`/api/settings/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: JSON.stringify({ value }),
  });
}

/** PATCH /api/settings/account — name, email, phone or birthday. */
export function saveAccountField(field: string, value: string): Promise<RemoteResult> {
  return send('/api/settings/account', {
    method: 'PATCH',
    body: JSON.stringify({ field, value }),
  });
}

/** POST /api/settings/password */
export function changePassword(current: string, next: string): Promise<RemoteResult> {
  return send('/api/settings/password', {
    method: 'POST',
    body: JSON.stringify({ current_password: current, new_password: next }),
  });
}

/** POST /api/settings/two-factor */
export function saveTwoFactor(method: string, code: string): Promise<RemoteResult> {
  return send('/api/settings/two-factor', {
    method: 'POST',
    body: JSON.stringify({ method, code }),
  });
}

/** DELETE /api/settings/sessions/:id */
export function logOutDevice(id: string): Promise<RemoteResult> {
  return send(`/api/settings/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** DELETE /api/settings/sessions — every device except this one. */
export function logOutOtherDevices(): Promise<RemoteResult> {
  return send('/api/settings/sessions', { method: 'DELETE' });
}

/** POST /api/settings/report */
export function submitProblemReport(
  message: string,
  topic: string,
  hasScreenshot: boolean
): Promise<RemoteResult> {
  return send('/api/settings/report', {
    method: 'POST',
    body: JSON.stringify({ topic, message, has_screenshot: hasScreenshot }),
  });
}

/** POST /api/settings/data-download */
export function requestDataDownload(): Promise<RemoteResult> {
  return send('/api/settings/data-download', { method: 'POST' });
}

/** PATCH /api/settings/account-type */
export function saveAccountType(type: string): Promise<RemoteResult> {
  return send('/api/settings/account-type', {
    method: 'PATCH',
    body: JSON.stringify({ type }),
  });
}

/** PATCH /api/settings/emails */
export function saveEmailPreferences(emails: Record<string, boolean>): Promise<RemoteResult> {
  return send('/api/settings/emails', {
    method: 'PATCH',
    body: JSON.stringify({ emails }),
  });
}

/** DELETE /api/users/me — permanent. */
export function deleteAccount(password: string, reason: string): Promise<RemoteResult> {
  return send('/api/users/me', {
    method: 'DELETE',
    body: JSON.stringify({ password, reason }),
  });
}

/** POST /api/users/me/deactivate — the row is kept, the account is hidden. */
export function deactivateAccount(password: string, reason: string): Promise<RemoteResult> {
  return send('/api/users/me/deactivate', {
    method: 'POST',
    body: JSON.stringify({ password, reason }),
  });
}
