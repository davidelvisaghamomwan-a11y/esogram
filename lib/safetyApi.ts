/**
 * Safety API calls.
 *
 * Safety preferences are stored on the account through the generic settings
 * route (PATCH /api/settings/:key), so the same choice follows the user on
 * every device. Reports and block calls use their own Worker routes.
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

const API_REPORT_REASON: Record<ReportReasonId, string> = {
  spam: 'spam',
  nudity: 'nudity',
  violence: 'violence',
  harassment: 'harassment',
  hate: 'hate',
  false_info: 'false_info',
  intellectual_property: 'intellectual_property',
  other: 'other',
};

/** POST /api/reports — one report for a post, comment, account, reel, story or tag. */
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
  const details = [
    input.subReason,
    input.details.trim(),
    input.hasScreenshot ? 'Screenshot attached.' : '',
  ].filter(Boolean).join('\n');
  return send('/api/reports', {
    method: 'POST',
    body: JSON.stringify({
      content_type: input.type,
      content_id: input.targetId,
      reason: API_REPORT_REASON[input.reason] || 'other',
      ...(details ? { details } : {}),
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

/** POST /api/settings/report — the Report a Problem form. */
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
      include_logs: input.includeLogs,
    }),
  });
}

/** PATCH /api/settings/:key — one safety preference, saved in D1. */
export function saveSafetySetting(
  key: 'sensitiveContent' | 'messagesFrom' | 'tagsFrom' | 'mentionsFrom' | 'hideOffensiveComments' | 'hiddenWords',
  value: SensitiveLevel | SafetyAudience | boolean | string[]
): Promise<RemoteResult> {
  return send(`/api/settings/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: JSON.stringify({ value }),
  });
}
