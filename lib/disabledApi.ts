/**
 * Disabled-account API.
 *
 * Endpoints from the brief:
 *   GET  /account/status
 *   POST /account/appeal
 *   POST /account/logout
 *   POST /data/download
 *   POST /account/delete      (rejected appeal screen)
 *
 * Every request is best effort. When the Worker has no route yet, the demo
 * keeps working with the local fixtures in `data/mockDisabled.ts`.
 */
import { ApiError, apiRequest } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
import {
  demoDisabledInfo,
  type AppealInput,
  type AppealStatus,
  type DisabledAccountType,
  type DisabledInfo,
} from '@/data/mockDisabled';

export type ApiOutcome<T> =
  | { ok: true; data: T; offline: boolean }
  | { ok: false; message: string };

type StatusResponse = {
  disabled: boolean;
  account?: Partial<DisabledInfo> & { type?: DisabledAccountType; reason?: string };
  info?: Partial<DisabledInfo>;
};

type AppealResponse = {
  appealId?: string;
  id?: string;
  status?: AppealStatus;
  submittedAt?: string;
};

type DecisionResponse = {
  status?: AppealStatus;
  reason?: string;
  decidedAt?: string;
};

function offline<T>(data: T): ApiOutcome<T> {
  return { ok: true, data, offline: true };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not reach the server.';
}

/** True for a 403 that names a disabled, suspended or banned account. */
export function isAccountDisabledError(error: unknown): error is ApiError {
  if (!(error instanceof ApiError)) return false;
  const code = (error.code ?? '').toLowerCase();
  const named =
    code.includes('disabled') ||
    code.includes('suspend') ||
    code.includes('banned') ||
    code.includes('account_blocked');
  const text = error.message.toLowerCase();
  const described =
    text.includes('disabled') || text.includes('suspended') || text.includes('banned');
  return error.status === 403 && (named || described);
}

/**
 * Builds the local page state from a 403. The Worker can return a code such as
 * `account_suspended`; when it returns only a message, the page still opens.
 */
export function disabledInfoFromError(error: unknown, handle = 'this account'): DisabledInfo {
  const code = (error instanceof ApiError ? error.code ?? '' : '').toLowerCase();
  const type: DisabledAccountType = code.includes('suspend')
    ? 'suspended'
    : code.includes('permanent') || code.includes('banned')
      ? 'permanent'
      : 'temporary';
  const info = demoDisabledInfo(type, handle.replace(/^@/, '').split('@')[0]);
  return {
    ...info,
    id: `disabled-${Date.now()}`,
    reason:
      error instanceof ApiError && error.message && !/forbidden|disabled/i.test(error.message)
        ? error.message
        : info.reason,
  };
}

export async function fetchAccountStatusRemote(): Promise<ApiOutcome<StatusResponse>> {
  if (!isApiConfigured) return offline({ disabled: false });
  try {
    return { ok: true, data: await apiRequest<StatusResponse>('/api/account/status'), offline: false };
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 405 || error.status >= 500)
    ) {
      return offline({ disabled: false });
    }
    return { ok: false, message: messageOf(error) };
  }
}

export async function submitAppealRemote(
  info: DisabledInfo,
  input: AppealInput,
  fallbackId: string
): Promise<ApiOutcome<AppealResponse>> {
  const local: AppealResponse = {
    appealId: fallbackId,
    status: 'pending',
    submittedAt: new Date().toISOString(),
  };
  if (!isApiConfigured) return offline(local);
  try {
    const data = await apiRequest<AppealResponse>('/account/appeal', {
      method: 'POST',
      body: JSON.stringify({
        accountId: info.id,
        username: input.username,
        fullName: input.fullName,
        email: input.email,
        explanation: input.explanation,
        agreedToGuidelines: input.agreed,
        // In production these are uploaded first; the demo sends only file names.
        attachments: {
          idFront: Boolean(input.idFront),
          idBack: Boolean(input.idBack),
          proof: Boolean(input.proof),
        },
      }),
    });
    return { ok: true, data: { ...local, ...data }, offline: false };
  } catch (error) {
    if (error instanceof ApiError && [400, 409, 422].includes(error.status)) {
      return { ok: false, message: error.message };
    }
    return offline(local);
  }
}

export async function fetchAppealStatusRemote(
  appealId: string
): Promise<ApiOutcome<DecisionResponse>> {
  if (!isApiConfigured) return offline({ status: 'pending' });
  try {
    const data = await apiRequest<DecisionResponse>(
      `/account/appeal/${encodeURIComponent(appealId)}`
    );
    return { ok: true, data, offline: false };
  } catch {
    return offline({ status: 'pending' });
  }
}

export async function logoutRemote(): Promise<void> {
  if (!isApiConfigured) return;
  await apiRequest('/account/logout', { method: 'POST' }).catch(() => {});
}

export async function requestDataDownloadRemote(
  email: string
): Promise<ApiOutcome<{ email: string }>> {
  if (!isApiConfigured) return offline({ email });
  try {
    const data = await apiRequest<{ email?: string }>('/api/data/download', {
      method: 'POST',
      body: JSON.stringify({ email, source: 'disabled_page' }),
    });
    return { ok: true, data: { email: data.email ?? email }, offline: false };
  } catch {
    return offline({ email });
  }
}

/** Self-disabled accounts come back without an appeal. */
export async function reactivateAccountRemote(): Promise<ApiOutcome<true>> {
  if (!isApiConfigured) return offline(true);
  try {
    await apiRequest('/api/account/reactivate', { method: 'POST' });
    return { ok: true, data: true, offline: false };
  } catch {
    return offline(true);
  }
}

export async function deleteDisabledAccountRemote(): Promise<ApiOutcome<true>> {
  if (!isApiConfigured) return offline(true);
  try {
    await apiRequest('/api/account/delete', {
      method: 'POST',
      body: JSON.stringify({ source: 'disabled_page' }),
    });
    return { ok: true, data: true, offline: false };
  } catch {
    return offline(true);
  }
}
