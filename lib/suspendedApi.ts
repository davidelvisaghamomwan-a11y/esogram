/**
 * Account restriction API.
 *
 * Endpoints used by the screens:
 *   GET  /account/status
 *   GET  /account/restrictions
 *   POST /account/appeal
 *   POST /data/download
 *
 * The live Worker exposes GET /api/account/status and
 * POST /api/account/appeals. Those are tried first. The brief's mock paths and
 * the local fixtures keep every screen usable when the Worker routes are not
 * deployed yet.
 */
import { ApiError, apiRequest, isApiConfigured } from '@/lib/api';
import {
  demoRestrictedInfo,
  demoSuspendedInfo,
  type AppealInput,
  type AppealRecord,
  type RestrictedAction,
  type RestrictedInfo,
  type SuspendedInfo,
  type SuspendedStatus,
} from '@/data/mockSuspended';

export type ApiOutcome<T> =
  | { ok: true; data: T; offline: boolean }
  | { ok: false; message: string };

export type RemoteAccountState = {
  status: SuspendedStatus;
  suspended?: SuspendedInfo | null;
  restricted?: RestrictedInfo | null;
  appeal?: AppealRecord | null;
};

type RawStatus = {
  disabled?: boolean;
  status?: string;
  reason?: string;
  created_at?: string;
  expires_at?: string | null;
  restricted?: boolean;
  restrictions?: {
    reason?: string;
    reason_detail?: string;
    restricted_until?: string;
    blocked_actions?: RestrictedAction[];
  } | null;
  account?: Record<string, unknown>;
  info?: Record<string, unknown>;
  appeal?: {
    id?: string;
    status?: string;
    created_at?: string;
    reviewed_at?: string | null;
    review_note?: string | null;
  } | null;
};

function offline<T>(data: T): ApiOutcome<T> {
  return { ok: true, data, offline: true };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not reach the server.';
}

function isMissingRoute(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 404 || error.status === 405 || error.status >= 500)
  );
}

function asActions(value: unknown): RestrictedAction[] {
  const valid: RestrictedAction[] = ['post', 'comment', 'like', 'follow', 'dm', 'live'];
  if (!Array.isArray(value)) return ['post', 'comment', 'like', 'follow', 'live'];
  const actions = value.filter((item): item is RestrictedAction =>
    valid.includes(item as RestrictedAction)
  );
  return actions.length ? actions : ['post', 'comment', 'like', 'follow', 'live'];
}

function mapAppeal(raw: RawStatus['appeal']): AppealRecord | null {
  if (!raw?.id || !raw.status) return null;
  if (raw.status !== 'pending' && raw.status !== 'approved' && raw.status !== 'rejected') {
    return null;
  }
  return {
    id: raw.id,
    status: raw.status,
    submittedAt: raw.created_at ?? new Date().toISOString(),
    reviewedAt: raw.reviewed_at ?? undefined,
    reason: raw.review_note ?? undefined,
    attachments: { idFront: true, idBack: true, proof: false },
  };
}

/** Maps the Worker's enforcement row into the suspended-page model. */
export function remoteStateFromStatus(raw: RawStatus): RemoteAccountState {
  const appeal = mapAppeal(raw.appeal);
  const named = (raw.status ?? '').toLowerCase();
  const suspended =
    raw.disabled === true ||
    named === 'suspended' ||
    named === 'temporary' ||
    named === 'permanent' ||
    named === 'banned';
  const restricted = raw.restricted === true || named === 'restricted';

  if (!suspended) {
    if (restricted) {
      const demo = demoRestrictedInfo();
      return {
        status: 'restricted',
        restricted: {
          ...demo,
          reason: raw.restrictions?.reason ?? raw.reason ?? demo.reason,
          reasonDetail: raw.restrictions?.reason_detail ?? demo.reasonDetail,
          restrictedUntil: raw.restrictions?.restricted_until ?? raw.expires_at ?? demo.restrictedUntil,
          blockedActions: asActions(raw.restrictions?.blocked_actions),
        },
        appeal,
      };
    }
    return { status: 'active', appeal };
  }

  const type = raw.status === 'permanent' || named === 'banned' ? 'permanent' : 'temporary';
  const demo = demoSuspendedInfo(type);
  const account = raw.account ?? raw.info ?? {};
  const username = typeof account.username === 'string' ? account.username : demo.username;
  return {
    status: 'suspended',
    suspended: {
      ...demo,
      id: typeof account.id === 'string' ? account.id : raw.appeal?.id ?? demo.id,
      username,
      type,
      reason: raw.reason ?? demo.reason,
      reasonDetail: raw.reason ?? demo.reasonDetail,
      suspendedAt: raw.created_at ?? demo.suspendedAt,
      restoreAt: type === 'temporary' ? raw.expires_at ?? demo.restoreAt : null,
      violationsCount:
        typeof account.violations_count === 'number'
          ? account.violations_count
          : demo.violationsCount,
    },
    appeal,
  };
}

async function fetchStatusRow(): Promise<RawStatus> {
  let last: unknown;
  for (const path of ['/api/account/status', '/account/status']) {
    try {
      return await apiRequest<RawStatus>(path);
    } catch (error) {
      last = error;
      if (!isMissingRoute(error)) throw error;
    }
  }
  throw last;
}

export async function fetchAccountStateRemote(): Promise<ApiOutcome<RemoteAccountState>> {
  if (!isApiConfigured) return offline({ status: 'active' });

  let raw: RawStatus;
  try {
    raw = await fetchStatusRow();
  } catch (error) {
    // A 403 is the signed-in user's restriction. The login screen reads it
    // directly; here it must not look like an active account.
    if (error instanceof ApiError && error.status === 403) {
      const suspended = suspendedInfoFromError(error);
      return {
        ok: true,
        data: { status: 'suspended', suspended },
        offline: false,
      };
    }
    if (isMissingRoute(error)) return offline({ status: 'active' });
    return { ok: false, message: messageOf(error) };
  }

  const state = remoteStateFromStatus(raw);

  // Some Worker versions expose details on a second route.
  if (state.status === 'restricted') {
    try {
      let extra: RawStatus['restrictions'] = null;
      for (const path of ['/api/account/restrictions', '/account/restrictions']) {
        try {
          extra = await apiRequest<RawStatus['restrictions']>(path);
          break;
        } catch (error) {
          if (!isMissingRoute(error)) throw error;
        }
      }
      if (extra) {
        state.restricted = {
          ...(state.restricted ?? demoRestrictedInfo()),
          reason: extra.reason ?? state.restricted?.reason ?? 'Community Guidelines',
          reasonDetail: extra.reason_detail ?? state.restricted?.reasonDetail ?? '',
          restrictedUntil:
            extra.restricted_until ?? state.restricted?.restrictedUntil ?? new Date().toISOString(),
          blockedActions: asActions(extra.blocked_actions),
        };
      }
    } catch {
      // The main status route already gave a usable restriction.
    }
  }

  return { ok: true, data: state, offline: false };
}

/** Builds the page state for a login 403 or a Firebase disabled identity. */
export function suspendedInfoFromError(error: unknown, handle = 'this account'): SuspendedInfo {
  const code = (error instanceof ApiError ? error.code ?? '' : '').toLowerCase();
  const text = error instanceof Error ? error.message.toLowerCase() : '';
  const permanent =
    code.includes('permanent') ||
    code.includes('banned') ||
    text.includes('permanent') ||
    text.includes('repeated');
  const type = permanent ? 'permanent' : 'temporary';
  const info = demoSuspendedInfo(type, handle.replace(/^@/, '').split('@')[0] || 'this account');
  return {
    ...info,
    id: `suspended-${Date.now()}`,
    reason: permanent ? 'Community Guidelines' : 'Spam',
    reasonDetail:
      error instanceof ApiError && error.message && !/forbidden|disabled|suspended/i.test(error.message)
        ? error.message
        : info.reasonDetail,
  };
}

function newAppealId(): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const random = Math.random().toString(36).toUpperCase().slice(2, 6);
  return `APL-${stamp}-${random}`;
}

function appealFromResponse(
  data: { id?: string; appealId?: string; status?: string; created_at?: string; submittedAt?: string },
  input: AppealInput,
  fallbackId: string
): AppealRecord {
  const status =
    data.status === 'approved' || data.status === 'rejected' || data.status === 'pending'
      ? data.status
      : 'pending';
  return {
    id: data.id ?? data.appealId ?? fallbackId,
    status,
    submittedAt: data.created_at ?? data.submittedAt ?? new Date().toISOString(),
    explanation: input.explanation.trim(),
    attachments: {
      idFront: Boolean(input.idFront),
      idBack: Boolean(input.idBack),
      proof: Boolean(input.proof),
    },
  };
}

export async function submitAppealRemote(
  input: AppealInput
): Promise<ApiOutcome<AppealRecord>> {
  const local = appealFromResponse({}, input, newAppealId());
  if (!isApiConfigured) return offline(local);

  // The live Worker uses multipart and private R2 attachments.
  try {
    const form = new FormData();
    form.append('reason', input.explanation.trim());
    if (input.idFront) {
      form.append('id_front', {
        uri: input.idFront,
        name: 'id-front.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);
    }
    if (input.idBack) {
      form.append('id_back', {
        uri: input.idBack,
        name: 'id-back.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);
    }
    if (input.proof) {
      form.append('evidence', {
        uri: input.proof,
        name: 'proof.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);
    }
    const data = await apiRequest<{ appeal?: { id?: string; status?: string; created_at?: string } }>(
      '/api/account/appeals',
      { method: 'POST', body: form }
    );
    return {
      ok: true,
      data: appealFromResponse(data.appeal ?? {}, input, local.id),
      offline: false,
    };
  } catch (error) {
    if (error instanceof ApiError && [400, 409, 422].includes(error.status)) {
      return { ok: false, message: error.message };
    }
    if (!isMissingRoute(error)) return offline(local);
  }

  // The brief's mock endpoint accepts JSON and reports attachment presence.
  try {
    const data = await apiRequest<{
      appealId?: string;
      id?: string;
      status?: string;
      submittedAt?: string;
    }>('/account/appeal', {
      method: 'POST',
      body: JSON.stringify({
        fullName: input.fullName,
        username: input.username,
        email: input.email,
        explanation: input.explanation,
        agreedToGuidelines: input.agreed,
        attachments: {
          idFront: Boolean(input.idFront),
          idBack: Boolean(input.idBack),
          proof: Boolean(input.proof),
        },
      }),
    });
    return { ok: true, data: appealFromResponse(data, input, local.id), offline: false };
  } catch (error) {
    if (error instanceof ApiError && [400, 409, 422].includes(error.status)) {
      return { ok: false, message: error.message };
    }
    return offline(local);
  }
}

export async function fetchAppealDecisionRemote(
  appealId: string
): Promise<ApiOutcome<AppealRecord | null>> {
  if (!isApiConfigured) return offline(null);
  try {
    const state = await fetchAccountStateRemote();
    if (!state.ok) return state;
    if (state.data.appeal?.id === appealId) {
      return { ok: true, data: state.data.appeal, offline: state.offline };
    }
    return offline(null);
  } catch {
    return offline(null);
  }
}

export async function requestDataDownloadRemote(
  email: string
): Promise<ApiOutcome<{ email: string }>> {
  if (!isApiConfigured) return offline({ email });
  for (const path of ['/api/data/download', '/data/download']) {
    try {
      const data = await apiRequest<{ email?: string }>(path, {
        method: 'POST',
        body: JSON.stringify({ email, source: 'suspended_page' }),
      });
      return { ok: true, data: { email: data.email ?? email }, offline: false };
    } catch (error) {
      if (!isMissingRoute(error)) return offline({ email });
    }
  }
  return offline({ email });
}
