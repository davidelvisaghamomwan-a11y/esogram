/**
 * Safety API calls.
 *
 * The Worker has no safety routes yet, so every call tolerates a 404/405 and
 * reports `offline`. The store still changes on the device: it is the source of
 * truth until the routes land. Endpoints are listed in
 * docs/api-contract.md → "Safety".
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { ReportReasonId, ReportType, SafetyAudience, SensitiveLevel } from '@/lib/mockSafety';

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

/** POST /report — one report for a post, comment, account, reel or story. */
export function submitReport(input: {
  type: ReportType;
  targetId: string;
  reason: ReportReasonId;
  subReason: string;
  details: string;
  hasScreenshot: boolean;
  blocked: boolean;
  muted: boolean;
}): Promise<RemoteResult> {
  return send('/report', {
    method: 'POST',
    body: JSON.stringify({
      type: input.type,
      target_id: input.targetId,
      reason: input.reason,
      sub_reason: input.subReason,
      details: input.details,
      has_screenshot: input.hasScreenshot,
      blocked: input.blocked,
      muted: input.muted,
    }),
  });
}

/** POST /block/:id */
export function blockUser(username: string): Promise<RemoteResult> {
  return send(`/block/${encodeURIComponent(username)}`, { method: 'POST' });
}

/** DELETE /block/:id */
export function unblockUser(username: string): Promise<RemoteResult> {
  return send(`/block/${encodeURIComponent(username)}`, { method: 'DELETE' });
}

/** POST /settings/report — saved as an authenticated support ticket in D1. */
export function submitProblemReport(input: {
  type: string;
  description: string;
  hasScreenshot: boolean;
  includeLogs: boolean;
}): Promise<RemoteResult> {
  return send('/api/settings/report', {
    method: 'POST',
    body: JSON.stringify({
      topic: input.type,
      message: input.description,
      has_screenshot: input.hasScreenshot,
    }),
  });
}

/** Contact Us: the authenticated Worker stores the request in D1. */
export async function submitSupportMessage(input: {
  subject: string;
  message: string;
}): Promise<{ ok: true; id: string }> {
  return apiRequest<{ ok: true; id: string }>('/api/settings/report', {
    method: 'POST',
    body: JSON.stringify({
      topic: input.subject.trim(),
      message: input.message.trim(),
      has_screenshot: false,
    }),
  }, 20000, false, true);
}

/** PATCH /settings/safety — one Safety Center choice. */
export function saveSafetySetting(
  key: 'sensitiveContent' | 'messagesFrom' | 'tagsFrom' | 'mentionsFrom' | 'hideOffensiveComments' | 'hiddenWords',
  value: SensitiveLevel | SafetyAudience | boolean | string[]
): Promise<RemoteResult> {
  return send('/settings/safety', {
    method: 'PATCH',
    body: JSON.stringify({ key, value }),
  });
}
