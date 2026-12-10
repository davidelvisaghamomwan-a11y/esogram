/**
 * Account deleted / deactivated fixtures and shared types.
 *
 * Deep links that use this data:
 *   instaclone://account/deactivated
 *   instaclone://account/deleted
 *   instaclone://account/reactivate
 *   instaclone://settings/account/deactivate
 *   instaclone://settings/account/delete
 *   instaclone://settings/data/download
 *   https://instaclone.app/account/deactivated
 *
 * Every page reads one `DeletedInfo` row. `status` decides the copy, the
 * countdown target and the actions:
 *
 *   deactivated      temporary, data saved, log in to reactivate
 *   pending_deletion deletion requested, can still be cancelled for 30 days
 *   deleted          the 30 days are over, permanent, create a new account
 *
 * Dates are ISO strings. The UI never prints an ISO string: it uses
 * `formatDeletedDate` / `formatDeletedDateTime`.
 */

export type AccountStatus = 'active' | 'deactivated' | 'deleted' | 'pending_deletion';

/** The three blocking states; `active` has no page. */
export type AccountGoneStatus = Exclude<AccountStatus, 'active'>;

export type DeletedInfo = {
  id: string;
  username: string;
  name: string;
  email: string;
  avatar: string;
  status: AccountGoneStatus;
  /** Picker label, for example "I need a break". */
  reason: string;
  /** Free text when the picker is "Other". */
  otherReason?: string;
  /** When the account was hidden or the deletion was requested. */
  deactivatedAt: string;
  /** When DELETE was requested; null for a plain deactivation. */
  deletedAt: string | null;
  /** End of the 30-day window. On deactivation too, as the brief asks. */
  deleteAt: string;
  /** Last status refresh, useful for debugging the demo. */
  updatedAt: string;
  /**
   * True only when a direct deep link opened a demo state on an active device.
   * A preview shows the pages but does not block the rest of the app.
   */
  preview?: boolean;
  downloadRequestedAt: string | null;
  downloadExpiresAt: string | null;
  downloadEmail: string | null;
  downloadUrl: string | null;
};

export type DeletedReasonOption = {
  value: string;
  label: string;
  /** Short explanation under the label, only in the picker sheet. */
  hint?: string;
};

export const DEACTIVATE_REASONS: DeletedReasonOption[] = [
  {
    value: 'break',
    label: 'I need a break',
    hint: 'Step away without losing anything.',
  },
  {
    value: 'busy',
    label: 'Too busy',
    hint: 'I do not have time for the app right now.',
  },
  {
    value: 'privacy',
    label: 'Privacy concerns',
    hint: 'I want my profile and posts hidden.',
  },
  {
    value: 'ads',
    label: 'Too many ads',
    hint: 'The ads are getting in the way.',
  },
  {
    value: 'other',
    label: 'Other',
    hint: 'Tell us in your own words.',
  },
];

export const DELETE_REASONS: DeletedReasonOption[] = [
  {
    value: 'privacy',
    label: 'Privacy',
    hint: 'I do not want my data on Instagram.',
  },
  {
    value: 'time',
    label: 'Too much time',
    hint: 'I spend too long in the app.',
  },
  {
    value: 'second-account',
    label: 'Created second account',
    hint: 'I use another account now.',
  },
  {
    value: 'other',
    label: 'Other',
    hint: 'Tell us in your own words.',
  },
];

export const DELETED_HELP_URL = 'https://instaclone.app/help/account-deleted';
export const DELETED_DATA_HELP_URL = 'https://instaclone.app/help/download-your-data';
export const DELETED_LOGIN_URL = '/login';

/** The brief's two headline dates: 9 Dec 2026 -> 8 Jan 2027. */
const DAY_MS = 86_400_000;
const SEED_NOW = Date.now();
const STANDARD_DELETE_DAYS = 30;
const DOWNLOAD_LINK_DAYS = 4;

function iso(value: number): string {
  return new Date(value).toISOString();
}

export function demoDeletedInfo(
  status: AccountGoneStatus = 'deactivated',
  username = 'alex_travels',
  now = SEED_NOW
): DeletedInfo {
  const clean = username.replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '').toLowerCase() || 'alex_travels';
  const isDeleted = status === 'deleted';
  const deactivatedAt = isDeleted ? now - 31 * DAY_MS : now - DAY_MS;
  const deleteAt = isDeleted ? now - DAY_MS : now + 29 * DAY_MS;
  return {
    id: `deleted-${clean}`,
    username: clean,
    name: clean === 'alex_travels' ? 'Alex Rivera' : clean,
    email: `${clean}@example.com`,
    avatar: `https://picsum.photos/seed/${encodeURIComponent(clean)}/200/200`,
    status,
    reason: isDeleted || status === 'pending_deletion' ? 'Privacy' : 'I need a break',
    deactivatedAt: iso(deactivatedAt),
    deletedAt: isDeleted || status === 'pending_deletion' ? iso(now - DAY_MS) : null,
    deleteAt: iso(deleteAt),
    updatedAt: iso(now),
    downloadRequestedAt: null,
    downloadExpiresAt: null,
    downloadEmail: null,
    downloadUrl: null,
  };
}

/** The router target that belongs to a status. */
export function routeForAccountStatus(status: AccountStatus): string {
  if (status === 'deactivated') return '/account/deactivated';
  if (status === 'pending_deletion' || status === 'deleted') return '/account/deleted';
  return '/account/reactivate';
}

/** True when the root guard must keep the user inside the account pages. */
export function isBlockingAccountStatus(status: AccountStatus): boolean {
  return status === 'deactivated' || status === 'deleted' || status === 'pending_deletion';
}

/** A short status line used by profile, search and DM surfaces. */
export function goneAccountLabel(status: AccountGoneStatus): string {
  if (status === 'deactivated') return 'Account deactivated';
  if (status === 'pending_deletion') return 'Account deleted';
  return 'Account no longer exists';
}

/** "9 Dec 2026". Same format as the rest of the account pages. */
export function formatDeletedDate(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

/** "9 Dec 2026 · 14:05". */
export function formatDeletedDateTime(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${formatDeletedDate(value)} · ${time}`;
}

export function msLeftUntil(value: string | null | undefined, now = Date.now()): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return 0;
  return Math.max(0, time - now);
}

export type CountdownParts = {
  ms: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
};

export function countdownParts(target: string | null | undefined, now = Date.now()): CountdownParts {
  const ms = msLeftUntil(target, now);
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    ms,
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
    seconds: total % 60,
    expired: ms <= 0,
  };
}

/** "29 days 12h 04m 09s" — the live line under the headline countdown. */
export function countdownText(parts: CountdownParts): string {
  if (parts.expired) return '00 days 00h 00m 00s';
  return `${parts.days} day${parts.days === 1 ? '' : 's'} ${String(parts.hours).padStart(
    2,
    '0'
  )}h ${String(parts.minutes).padStart(2, '0')}m ${String(parts.seconds).padStart(2, '0')}s`;
}

/** "29 days 12h" — the short headline. */
export function countdownHeadline(parts: CountdownParts): string {
  if (parts.expired) return '0 days 0h';
  return `${parts.days} day${parts.days === 1 ? '' : 's'} ${parts.hours}h`;
}

export function downloadExpiryFrom(requestedAt: string): string {
  return iso(new Date(requestedAt).getTime() + DOWNLOAD_LINK_DAYS * DAY_MS);
}

export function downloadLinkDaysLeft(info: DeletedInfo): number {
  if (!info.downloadExpiresAt) return 0;
  return Math.ceil(msLeftUntil(info.downloadExpiresAt) / DAY_MS);
}

export function downloadIsExpired(info: DeletedInfo): boolean {
  return Boolean(info.downloadExpiresAt) && msLeftUntil(info.downloadExpiresAt) <= 0;
}

/** The labels in the info card under the countdown. */
export function deletionInfoRows(
  info: DeletedInfo
): { label: string; value: string; tone?: 'default' | 'red' }[] {
  if (info.status === 'deactivated') {
    return [
      { label: 'Deactivated on', value: formatDeletedDate(info.deactivatedAt) },
      { label: 'Reactivate by', value: formatDeletedDate(info.deleteAt) },
      { label: 'Data saved', value: 'Yes' },
    ];
  }
  if (info.status === 'pending_deletion') {
    return [
      { label: 'Deleted on', value: formatDeletedDate(info.deletedAt ?? info.deactivatedAt) },
      { label: 'Permanent deletion', value: formatDeletedDate(info.deleteAt), tone: 'red' },
      { label: 'Data', value: 'Will be deleted', tone: 'red' },
    ];
  }
  return [
    { label: 'Deleted on', value: formatDeletedDate(info.deletedAt ?? info.deactivatedAt) },
    { label: 'Permanent deletion', value: formatDeletedDate(info.deleteAt), tone: 'red' },
    { label: 'Data', value: 'Deleted' },
  ];
}

/** The sentence under the title. Dates stay inside the sentence for screen readers. */
export function deletionDescription(info: DeletedInfo): string {
  if (info.status === 'deactivated') {
    return `Hi @${info.username}, you deactivated your account on ${formatDeletedDate(
      info.deactivatedAt
    )}. Your profile and posts are hidden. Log in again to reactivate.`;
  }
  if (info.status === 'pending_deletion') {
    return `Your account is scheduled for permanent deletion on ${formatDeletedDate(
      info.deleteAt
    )}. You have 30 days to log in and cancel deletion.`;
  }
  return `@${info.username} has been permanently deleted. The username is available to other people after the 30-day window.`;
}

export function deletionTitle(info: DeletedInfo): string {
  if (info.status === 'deactivated') return 'Your account has been deactivated';
  if (info.status === 'pending_deletion') return 'Your account has been deleted';
  return 'This account has been permanently deleted';
}

/** "Data saved: Yes" — used by the deactivated page and the guard. */
export function deletionDataSaved(info: DeletedInfo): boolean {
  return info.status === 'deactivated' || info.status === 'pending_deletion';
}

export { STANDARD_DELETE_DAYS, DOWNLOAD_LINK_DAYS };
