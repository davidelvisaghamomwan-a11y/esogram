/**
 * Account disabled fixtures and shared types.
 *
 * Deep links:
 *   esogram://account/disabled
 *   esogram://account/disabled/appeal
 *   esogram://account/disabled/status
 *   esogram://account/disabled/learn
 *   https://esogram.app/account/disabled
 *
 * The dates below are relative to the moment the bundle loads. The demo copy
 * still reads "9 Dec 2026" and "16 Dec 2026" during the review window, while the
 * countdown always has time left. A real response from GET /account/status
 * replaces every value in the store.
 */

export type DisabledAccountType = 'temporary' | 'permanent' | 'suspended' | 'self';
export type AppealStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type DisabledDecision = 'pending' | 'approved' | 'rejected';

export type DisabledInfo = {
  id: string;
  username: string;
  fullName?: string;
  email?: string;
  type: DisabledAccountType;
  reason: string;
  disabledAt: string;
  /** Temporary and suspended accounts restore at this time. */
  restoreAt: string | null;
  /** Permanent accounts can appeal until this time. */
  appealDeadline: string | null;
  /** Self-disabled accounts lose their data at this time. */
  dataRemovalAt: string | null;
  appealStatus: AppealStatus;
  appealId?: string;
  appealSubmittedAt?: string;
  decisionAt?: string;
  decisionReason?: string;
  attemptCount: number;
};

export type AppealInput = {
  fullName: string;
  username: string;
  email: string;
  explanation: string;
  idFront: string;
  idBack: string;
  proof?: string;
  agreed: boolean;
};

export type AppealRecord = {
  id: string;
  status: DisabledDecision;
  submittedAt: string;
  decidedAt?: string;
  reason?: string;
  explanation: string;
  attempts: number;
  attachments: {
    idFront: boolean;
    idBack: boolean;
    proof: boolean;
  };
};

export const DISABLED_HELP_URL = 'https://esogram.com/account/disabled';
export const COMMUNITY_GUIDELINES_URL = 'https://esogram.com/help/guidelines';
export const DISABLED_DATA_HELP_URL = 'https://esogram.com/help/article/download-your-data';

export const DISABLED_TYPES: {
  type: DisabledAccountType;
  title: string;
  short: string;
}[] = [
  { type: 'temporary', title: 'Temporary restriction', short: 'Restores after 7 days' },
  { type: 'permanent', title: 'Permanent disable', short: 'Appeal within 30 days' },
  { type: 'suspended', title: 'Suspended', short: 'Restores after 24 hours' },
  { type: 'self', title: 'Deactivated by you', short: 'Data saved for 30 days' },
];

export const DISABLED_ARTICLES = [
  {
    id: 'guidelines',
    title: 'Community Guidelines',
    description: 'The rules every account agrees to follow.',
    url: COMMUNITY_GUIDELINES_URL,
    icon: 'guidelines',
  },
  {
    id: 'reasons',
    title: 'Why accounts get disabled',
    description: 'Severe or repeated violations, spam and impersonation.',
    url: 'https://esogram.com/help/article/account-disabled',
    icon: 'reasons',
  },
  {
    id: 'avoid',
    title: 'How to avoid a disable',
    description: 'Report mistakes, keep one account and do not spam.',
    url: 'https://esogram.com/help/article/account-disabled',
    icon: 'avoid',
  },
  {
    id: 'data',
    title: 'What happens to your data',
    description: 'What we keep, what we remove and how to download it.',
    url: DISABLED_DATA_HELP_URL,
    icon: 'data',
  },
];

/** Stable demo clock: every call returns the same dates and countdown. */
const SEED_NOW = Date.now();
const DAY = 86_400_000;

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

const DEMO_REASONS: Record<DisabledAccountType, string> = {
  temporary: 'Hate Speech',
  permanent: 'Repeated violations of Community Guidelines',
  suspended: 'Spam and inauthentic behavior',
  self: 'Deactivated by the account owner',
};

/**
 * `temporary` is the default preview. `type=temporary|permanent|suspended|self`
 * on /account/disabled selects another state for a deep-link preview.
 */
export function demoDisabledInfo(
  type: DisabledAccountType = 'temporary',
  username = 'alex_travels'
): DisabledInfo {
  // A suspension starts now; the longer restrictions started yesterday.
  const disabledAt = type === 'suspended' ? SEED_NOW : SEED_NOW - DAY;
  const temporaryRestore = disabledAt + 7 * DAY;
  const isPermanent = type === 'permanent';
  const isSuspended = type === 'suspended';
  const isSelf = type === 'self';
  return {
    id: `disabled-${type}`,
    username,
    fullName: username === 'alex_travels' ? 'Alex Morgan' : username,
    type,
    reason: DEMO_REASONS[type],
    disabledAt: iso(disabledAt),
    restoreAt: isPermanent || isSelf
      ? null
      : isSuspended
        ? iso(SEED_NOW + 24 * 3_600_000)
        : iso(temporaryRestore),
    appealDeadline: isSelf ? null : iso(disabledAt + 30 * DAY),
    dataRemovalAt: isSelf ? iso(disabledAt + 30 * DAY) : null,
    appealStatus: 'none',
    attemptCount: 0,
  };
}

/** "9 Dec 2026". A date is never shown as an ISO string in the UI. */
export function formatDisabledDate(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDisabledDateTime(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${formatDisabledDate(value)} · ${time}`;
}

export function isPast(value: string | null | undefined): boolean {
  if (!value) return false;
  const time = new Date(value).getTime();
  return !Number.isNaN(time) && time <= Date.now();
}

export function countdownText(msLeft: number): string {
  const total = Math.max(0, Math.floor(msLeft / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  return `${days} day${days === 1 ? '' : 's'} ${String(hours).padStart(2, '0')}h ${String(
    minutes
  ).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

export function countdownTarget(info: DisabledInfo): string | null {
  if (info.type === 'temporary' || info.type === 'suspended') return info.restoreAt;
  if (info.type === 'self') return info.dataRemovalAt;
  return null;
}

export function countdownCaption(info: DisabledInfo): string {
  if (info.type === 'self') return 'Data removed in';
  return 'Restores in';
}

export function disabledTitle(info: DisabledInfo): string {
  if (info.type === 'self') return 'You deactivated your account';
  return 'Your account has been disabled';
}

/**
 * The sentence under the title. Dates are split out so the screen can draw
 * them bold, while this function keeps the copy in one testable place.
 */
export function disabledDescription(info: DisabledInfo): string {
  if (info.type === 'self') {
    return `Your profile, photos and messages stay safe for 30 days. Reactivate before ${formatDisabledDate(
      info.dataRemovalAt
    )} to keep them.`;
  }
  if (info.type === 'permanent') {
    return `Your account was permanently disabled for repeated violations. You can request a review within 30 days, until ${formatDisabledDate(
      info.appealDeadline
    )}.`;
  }
  if (info.type === 'suspended') {
    return `Your account is temporarily suspended for spam. You can log in again after 24 hours, on ${formatDisabledDate(
      info.restoreAt
    )}.`;
  }
  return `Your account was disabled for violating our Community Guidelines on ${formatDisabledDate(
    info.disabledAt
  )}. It will be restored on ${formatDisabledDate(info.restoreAt)}.`;
}

export function disabledInfoRows(info: DisabledInfo): { label: string; value: string }[] {
  if (info.type === 'self') {
    return [
      { label: 'Reason', value: info.reason },
      { label: 'Date deactivated', value: formatDisabledDate(info.disabledAt) },
      { label: 'Data deletion', value: formatDisabledDate(info.dataRemovalAt) },
    ];
  }
  const rows = [
    { label: 'Reason', value: info.reason },
    { label: 'Date disabled', value: formatDisabledDate(info.disabledAt) },
  ];
  if (info.restoreAt) rows.push({ label: 'Restore date', value: formatDisabledDate(info.restoreAt) });
  if (info.appealDeadline && info.type !== 'suspended') {
    rows.push({ label: 'Appeal deadline', value: formatDisabledDate(info.appealDeadline) });
  }
  return rows;
}

export function appealStatusLabel(status: AppealStatus): string {
  if (status === 'pending') return 'Under review';
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  return 'Not started';
}

export function isAppealable(info: DisabledInfo): boolean {
  if (info.type === 'self' || info.type === 'suspended') return false;
  if (info.appealStatus === 'pending' || info.appealStatus === 'approved') return false;
  return !isPast(info.appealDeadline);
}

export function disabledTypeFromParam(value: string | undefined): DisabledAccountType {
  if (value === 'permanent' || value === 'suspended' || value === 'self') return value;
  return 'temporary';
}
