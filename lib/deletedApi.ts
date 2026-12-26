/**
 * Account deleted / deactivated API.
 *
 * The five endpoints from the brief:
 *   POST /account/deactivate
 *   POST /account/delete
 *   POST /account/reactivate
 *   GET  /account/status
 *   POST /data/download
 *
 * Deactivation and deletion succeed only after the Worker confirms them.
 * Status, reactivation and download retain their existing offline behavior.
 */
import { ApiError, apiRequest } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
import {
  countdownParts,
  demoDeletedInfo,
  downloadExpiryFrom,
  type AccountGoneStatus,
  type DeletedInfo,
} from '@/data/mockDeleted';

export type DeletedApiOutcome<T> =
  | { ok: true; data: T; offline: boolean }
  | { ok: false; message: string; status?: number };

type AccountRow = Partial<DeletedInfo> & {
  status?: AccountGoneStatus | 'active';
  accountStatus?: AccountGoneStatus | 'active';
};

type StatusResponse = {
  status?: AccountGoneStatus | 'active';
  accountStatus?: AccountGoneStatus | 'active';
  info?: AccountRow | null;
  account?: AccountRow | null;
  username?: string;
};

type DownloadResponse = {
  email?: string;
  url?: string;
  downloadUrl?: string;
  expiresAt?: string;
  requestedAt?: string;
  ready?: boolean;
  message?: string;
};

function offline<T>(data: T): DeletedApiOutcome<T> {
  return { ok: true, data, offline: true };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not reach the server.';
}

/** The demo archive link. A live Worker replaces it with the real signed URL. */
export function localArchiveUrl(username: string): string {
  return `https://esogram.com/account/archive/${encodeURIComponent(username)}.zip`;
}

export function deletedInfoFromRow(
  row: AccountRow | null | undefined,
  fallback: DeletedInfo
): DeletedInfo | null {
  if (!row) return null;
  const status = row.status ?? row.accountStatus;
  if (!status || status === 'active') return null;
  return {
    ...fallback,
    ...row,
    id: row.id ?? fallback.id,
    username: row.username ?? fallback.username,
    name: row.name ?? fallback.name,
    email: row.email ?? fallback.email,
    avatar: row.avatar ?? fallback.avatar,
    status,
    reason: row.reason ?? fallback.reason,
    deactivatedAt: row.deactivatedAt ?? fallback.deactivatedAt,
    deletedAt: row.deletedAt ?? fallback.deletedAt,
    deleteAt: row.deleteAt ?? fallback.deleteAt,
    updatedAt: row.updatedAt ?? fallback.updatedAt,
    downloadRequestedAt: row.downloadRequestedAt ?? fallback.downloadRequestedAt,
    downloadExpiresAt: row.downloadExpiresAt ?? fallback.downloadExpiresAt,
    downloadEmail: row.downloadEmail ?? fallback.downloadEmail,
    downloadUrl: row.downloadUrl ?? fallback.downloadUrl,
  };
}

/** POST /account/deactivate */
export async function deactivateDeletedAccountRemote(input: {
  username: string;
  reason: string;
  otherReason?: string;
  email: string;
}): Promise<DeletedApiOutcome<{ info: DeletedInfo }>> {
  const local = demoDeletedInfo('deactivated', input.username);
  local.reason = input.reason;
  local.otherReason = input.otherReason;
  local.email = input.email;
  if (!isApiConfigured) return { ok: false, message: 'Connect to your account to deactivate it.' };
  try {
    const data = await apiRequest<StatusResponse>('/api/account/deactivate', {
      method: 'POST',
      body: JSON.stringify({
        username: input.username,
        reason: input.reason,
        otherReason: input.otherReason,
        email: input.email,
      }),
    });
    const row = data.info ?? data.account;
    const info = deletedInfoFromRow(row, local);
    if (!row?.username || row.username.toLowerCase() !== input.username.toLowerCase() || info?.status !== 'deactivated') {
      return { ok: false, message: 'Could not confirm account deactivation. Check your account status.' };
    }
    return { ok: true, data: { info }, offline: false };
  } catch (error) {
    return { ok: false, message: messageOf(error), ...(error instanceof ApiError ? { status: error.status } : {}) };
  }
}

/** POST /account/delete */
export async function deleteDeletedAccountRemote(input: {
  username: string;
  reason: string;
  otherReason?: string;
  email: string;
  typedConfirmation: string;
}): Promise<DeletedApiOutcome<{ info: DeletedInfo }>> {
  const local = demoDeletedInfo('pending_deletion', input.username);
  local.reason = input.reason;
  local.otherReason = input.otherReason;
  local.email = input.email;
  if (!isApiConfigured) return { ok: false, message: 'Connect to your account to delete it.' };
  try {
    const data = await apiRequest<StatusResponse>('/api/account/delete', {
      method: 'POST',
      body: JSON.stringify({
        username: input.username,
        reason: input.reason,
        otherReason: input.otherReason,
        email: input.email,
        confirmation: input.typedConfirmation,
      }),
    });
    const row = data.info ?? data.account;
    const info = deletedInfoFromRow(row, local);
    if (!row?.username || row.username.toLowerCase() !== input.username.toLowerCase() || info?.status !== 'pending_deletion') {
      return { ok: false, message: 'Could not confirm account deletion. Check your account status.' };
    }
    return { ok: true, data: { info }, offline: false };
  } catch (error) {
    return { ok: false, message: messageOf(error), ...(error instanceof ApiError ? { status: error.status } : {}) };
  }
}

/**
 * POST /account/reactivate
 *
 * The same route cancels a pending deletion, which matches the brief's
 * "Cancel Deletion -> POST /account/reactivate -> Account restored".
 */
export async function reactivateDeletedAccountRemote(input: {
  username: string;
  password: string;
  mode: AccountGoneStatus;
}): Promise<DeletedApiOutcome<{ restored: true }>> {
  if (!input.password || input.password.length < 4) {
    return { ok: false, message: 'Enter your password to continue.' };
  }
  if (input.mode === 'deleted') {
    return {
      ok: false,
      message: 'This account was permanently deleted and cannot be reactivated.',
    };
  }
  if (!isApiConfigured) return offline({ restored: true });
  try {
    await apiRequest('/api/account/reactivate', {
      method: 'POST',
      body: JSON.stringify({
        username: input.username,
        password: input.password,
        mode: input.mode,
        cancelDeletion: input.mode === 'pending_deletion',
      }),
    });
    return { ok: true, data: { restored: true }, offline: false };
  } catch (error) {
    if (error instanceof ApiError && [400, 401, 403, 409, 410].includes(error.status)) {
      return { ok: false, message: error.message, status: error.status };
    }
    return offline({ restored: true });
  }
}

/** GET /account/status?username=... */
export async function fetchDeletedAccountStatusRemote(
  username: string
): Promise<DeletedApiOutcome<{ info: DeletedInfo | null; status: AccountGoneStatus | 'active' }>> {
  const local = demoDeletedInfo('deactivated', username);
  if (!isApiConfigured) return offline({ info: null, status: 'active' });
  try {
    const data = await apiRequest<StatusResponse>(
      `/api/account/status?username=${encodeURIComponent(username)}`
    );
    const row = data.info ?? data.account;
    const status = row?.status ?? row?.accountStatus ?? data.status ?? data.accountStatus;
    if (!status || status === 'active') return { ok: true, data: { info: null, status: 'active' }, offline: false };
    return {
      ok: true,
      data: { info: deletedInfoFromRow({ ...row, status }, local), status },
      offline: false,
    };
  } catch (error) {
    if (error instanceof ApiError && [404, 405].includes(error.status)) {
      return offline({ info: null, status: 'active' });
    }
    return { ok: false, message: messageOf(error) };
  }
}

/** POST /data/download */
export async function requestDeletedDataDownloadRemote(input: {
  username: string;
  email: string;
}): Promise<DeletedApiOutcome<{ email: string; url: string; expiresAt: string; requestedAt: string }>> {
  const requestedAt = new Date().toISOString();
  const local = {
    email: input.email,
    url: localArchiveUrl(input.username),
    expiresAt: downloadExpiryFrom(requestedAt),
    requestedAt,
  };
  if (!isApiConfigured) return offline(local);
  try {
    const data = await apiRequest<DownloadResponse>('/api/data/download', {
      method: 'POST',
      body: JSON.stringify({
        username: input.username,
        email: input.email,
        source: 'deleted_account_page',
      }),
    });
    return {
      ok: true,
      data: {
        email: data.email ?? local.email,
        url: data.url ?? data.downloadUrl ?? local.url,
        expiresAt: data.expiresAt ?? local.expiresAt,
        requestedAt: data.requestedAt ?? local.requestedAt,
      },
      offline: false,
    };
  } catch (error) {
    if (error instanceof ApiError && [400, 401, 422].includes(error.status)) {
      return { ok: false, message: error.message, status: error.status };
    }
    return offline(local);
  }
}

/** The page uses this to show a live "request expires" line. */
export function downloadExpiryText(info: DeletedInfo): string {
  if (!info.downloadExpiresAt) return 'No download requested.';
  const parts = countdownParts(info.downloadExpiresAt);
  if (parts.expired) return 'The download link has expired. Request a new one.';
  return `Download link expires in ${parts.days} day${parts.days === 1 ? '' : 's'} ${parts.hours}h.`;
}
