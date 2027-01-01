/**
 * Settings API calls.
 *
 * Account settings are persisted by the Cloudflare Worker in D1. Firebase
 * Authentication supplies the identity; the Worker derives the user id from
 * the verified token and never trusts a client-supplied user id.
 */
import { ApiError, apiRequest } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import type { SettingsDevice } from '@/lib/settingsData';

export type RemoteResult =
  | { ok: true }
  | { ok: false; offline: boolean; message: string };

async function send(path: string, init?: RequestInit, timeoutMs?: number): Promise<RemoteResult> {
  try {
    await apiRequest(path, init, timeoutMs);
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

/** POST /api/verify/phone/send — the Worker sends the SMS; a code alone verifies nothing. */
export async function sendPhoneCode(phone: string): Promise<RemoteResult & { phone?: string }> {
  try {
    const data = await apiRequest<{ phone: string }>('/api/verify/phone/send', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
    return { ok: true, phone: data.phone ?? phone };
  } catch (error) {
    return {
      ok: false,
      offline: false,
      message: error instanceof ApiError ? error.message : 'No connection. Try again.',
    };
  }
}

/** POST /api/verify/phone/check — only the right code returns ok. */
export async function checkPhoneCode(phone: string, code: string): Promise<RemoteResult> {
  try {
    await apiRequest('/api/verify/phone/check', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      offline: false,
      message: error instanceof ApiError ? error.message : 'No connection. Try again.',
    };
  }
}

/** Firebase owns passwords; never send them to the Worker or store them locally. */
export async function changePassword(current: string, next: string): Promise<RemoteResult> {
  if (!auth) return { ok: false, offline: false, message: 'Sign-in is not configured.' };
  try {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user?.email || !user.providerData.some((provider) => provider.providerId === 'password')) {
      return { ok: false, offline: false, message: 'Sign in with an email and password to change your password.' };
    }
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
    await updatePassword(user, next);
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const message = code === 'auth/invalid-credential' || code === 'auth/wrong-password'
      ? 'The current password is incorrect.'
      : code === 'auth/weak-password'
        ? 'The new password does not meet the password requirements.'
        : 'Could not change your password. Check your connection and try again.';
    return { ok: false, offline: code === 'auth/network-request-failed', message };
  }
}

/** POST /api/settings/two-factor */
export function saveTwoFactor(method: string, code: string): Promise<RemoteResult> {
  return send('/api/settings/two-factor', {
    method: 'POST',
    body: JSON.stringify({ method, code }),
  });
}

export type TwoFactorState = {
  enabled: boolean;
  method: 'authenticator' | null;
};

export type TwoFactorSetupResult =
  | { ok: true; secret: string; otpauth: string }
  | { ok: false; message: string };

export type TwoFactorEnableResult =
  | { ok: true; backupCodes: string[]; deviceToken: string | null }
  | { ok: false; message: string };

/** GET /api/settings/two-factor — server truth for the authenticator method. */
export async function fetchTwoFactorState(): Promise<TwoFactorState | null> {
  try {
    const data = await apiRequest<Partial<TwoFactorState>>('/api/settings/two-factor');
    return {
      enabled: Boolean(data.enabled),
      method: data.enabled ? 'authenticator' : null,
    };
  } catch {
    return null;
  }
}

/** POST /api/settings/two-factor/setup — the server makes the authenticator secret. */
export async function startTwoFactorSetup(): Promise<TwoFactorSetupResult> {
  try {
    const data = await apiRequest<{ secret?: string; otpauth?: string }>(
      '/api/settings/two-factor/setup',
      { method: 'POST', body: JSON.stringify({ method: 'authenticator' }) }
    );
    if (data.secret && data.otpauth) return { ok: true, secret: data.secret, otpauth: data.otpauth };
    return { ok: false, message: 'Could not start setup. Check your connection and try again.' };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof ApiError ? error.message : 'No connection. Try again.',
    };
  }
}

/** POST /api/settings/two-factor — on only when the server accepts the code. */
export async function enableTwoFactorRemote(method: string, code: string): Promise<TwoFactorEnableResult> {
  try {
    const data = await apiRequest<{ backup_codes: string[]; device_token: string | null }>(
      '/api/settings/two-factor',
      { method: 'POST', body: JSON.stringify({ method, code, device_name: 'Esogram app' }) }
    );
    return { ok: true, backupCodes: data.backup_codes ?? [], deviceToken: data.device_token ?? null };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof ApiError ? error.message : 'No connection. Try again.',
    };
  }
}

/** DELETE /api/settings/two-factor — needs a current code. */
export function disableTwoFactorRemote(code: string): Promise<RemoteResult> {
  return send('/api/settings/two-factor', {
    method: 'DELETE',
    body: JSON.stringify({ code }),
  });
}

/** POST /api/settings/two-factor/backup-codes — replaces every old code. */
export async function regenerateBackupCodesRemote(code: string): Promise<string[] | null> {
  try {
    const data = await apiRequest<{ backup_codes: string[] }>('/api/settings/two-factor/backup-codes', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    return data.backup_codes ?? [];
  } catch {
    return null;
  }
}

export type TwoFactorDevice = { id: string; name: string; created_at: string };

/** GET /api/settings/two-factor/devices */
export async function listTwoFactorDevices(): Promise<TwoFactorDevice[]> {
  try {
    const data = await apiRequest<{ devices: TwoFactorDevice[] }>('/api/settings/two-factor/devices');
    return data.devices ?? [];
  } catch {
    return [];
  }
}

/** DELETE /api/settings/two-factor/devices/:id */
export function removeTwoFactorDeviceRemote(id: string): Promise<RemoteResult> {
  return send(`/api/settings/two-factor/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Load real active and revoked Firebase-authenticated device sessions from D1. */
export async function fetchLoginSessions(): Promise<SettingsDevice[]> {
  const data = await apiRequest<{ sessions: Array<{
    id: string; name: string; platform: string; client: string; meta: string;
    location: string; ip: string; last_active_at: string; current: boolean; revoked: boolean;
  }> }>('/api/settings/sessions');
  return (data.sessions ?? []).map((session) => ({
    id: session.id,
    name: session.name,
    platform: session.platform === 'laptop' ? 'laptop' : session.platform === 'tablet' ? 'tablet' : 'phone',
    client: session.client,
    meta: session.meta,
    location: session.location,
    ip: session.ip,
    lastActive: session.current ? 'Active now' : new Date(session.last_active_at).toLocaleString(),
    current: session.current,
  }));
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

export type DataDownloadResult =
  | {
      ok: true;
      ready: boolean;
      url: string | null;
      email: string | null;
      requestedAt: string;
      expiresAt: string | null;
      message: string;
    }
  | { ok: false; offline: boolean; message: string };

/** POST /api/settings/data-download — the Worker builds the archive and replies with its state. */
export async function requestDataDownload(): Promise<DataDownloadResult> {
  if (!isApiConfigured) {
    return { ok: false, offline: true, message: 'Connect to the server to request your data.' };
  }
  try {
    const data = await apiRequest<{
      email?: string;
      url?: string | null;
      ready?: boolean;
      requestedAt?: string;
      expiresAt?: string | null;
      message?: string;
    }>('/api/settings/data-download', { method: 'POST', body: JSON.stringify({}) }, 40000);
    return {
      ok: true,
      ready: data.ready === true,
      url: data.url ?? null,
      email: data.email ?? null,
      requestedAt: data.requestedAt ?? new Date().toISOString(),
      expiresAt: data.expiresAt ?? null,
      message:
        data.message ??
        (data.ready
          ? 'Your data archive is ready. We also sent the link to your email.'
          : 'Request received. We will email the link when the archive is ready.'),
    };
  } catch (error) {
    if (error instanceof ApiError) {
      const offline = error.status === 404 || error.status === 405;
      return {
        ok: false,
        offline,
        message: offline
          ? 'The data download service is not available right now.'
          : error.message || 'Could not send the request. Try again.',
      };
    }
    return { ok: false, offline: true, message: 'Could not reach the server. Check your connection and try again.' };
  }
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
