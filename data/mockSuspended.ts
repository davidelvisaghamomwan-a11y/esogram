/**
 * Account suspended / restricted fixtures and shared types.
 *
 * Deep links:
 *   instaclone://account/suspended
 *   instaclone://account/suspended/appeal
 *   instaclone://account/suspended/status
 *   instaclone://account/suspended/learn
 *   instaclone://account/restricted
 *   instaclone://account/restricted/learn
 *   instaclone://settings/account-status
 *   https://instaclone.app/account/suspended
 *
 * A suspension blocks the whole app. A restriction leaves browsing on, but
 * blocks the actions in `blockedActions`. The store replaces these fixtures
 * whenever GET /account/status answers.
 */

export type SuspendedStatus = 'active' | 'suspended' | 'restricted';
export type SuspensionType = 'temporary' | 'permanent';
export type SuspensionReason =
  | 'Spam'
  | 'Hate Speech'
  | 'Violence'
  | 'Fake Account'
  | 'Copyright'
  | 'Community Guidelines';
export type RestrictedAction = 'post' | 'comment' | 'like' | 'follow' | 'dm' | 'live';
export type AppealStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type ViolationAction = 'warning' | 'restricted' | 'suspended';

export type SuspendedInfo = {
  id: string;
  username: string;
  type: SuspensionType;
  reason: SuspensionReason | string;
  /** A short, specific line for the reason row: "Spam - automated behavior". */
  reasonDetail: string;
  suspendedAt: string;
  restoreAt: string | null;
  appealDeadline: string;
  violationsCount: number;
};

export type RestrictedInfo = {
  reason: string;
  reasonDetail: string;
  restrictedUntil: string;
  blockedActions: RestrictedAction[];
  canBrowse: true;
  canViewProfile: true;
};

export type AppealRecord = {
  id: string;
  status: Exclude<AppealStatus, 'none'>;
  submittedAt: string;
  reviewedAt?: string;
  reason?: string;
  explanation?: string;
  attachments: {
    idFront: boolean;
    idBack: boolean;
    proof: boolean;
  };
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

export type Violation = {
  id: string;
  date: string;
  reason: string;
  actionTaken: ViolationAction;
  durationDays?: number;
  contentLabel: string;
  contentRoute?: string;
  appealDeadline: string;
  appealStatus: AppealStatus;
};

export type PublicAccountStanding = {
  status: 'suspended' | 'restricted';
  reason?: string;
  until?: string | null;
};

export const SUSPENDED_HELP_URL = 'https://instaclone.app/help/account-suspended';
export const RESTRICTED_HELP_URL = 'https://instaclone.app/help/account-restricted';
export const COMMUNITY_GUIDELINES_URL = 'https://instaclone.app/guidelines';
export const APPEAL_SECURE_KEY = 'instaclone.appeal.draft.v1';

export const REASON_DETAILS: Record<SuspensionReason, string> = {
  Spam: 'Automated behavior and repeated unwanted contact',
  'Hate Speech': 'Content that attacks a protected group',
  Violence: 'Content that threatens or shows serious harm',
  'Fake Account': 'Identity or account impersonation',
  Copyright: 'Repeated use of content owned by another person',
  'Community Guidelines': 'Repeated violations of the Community Guidelines',
};

export const ACTION_META: Record<
  RestrictedAction,
  { label: string; icon: string; detail: string }
> = {
  post: { label: 'Post', icon: 'images-outline', detail: 'New posts, reels and stories' },
  comment: { label: 'Comment', icon: 'chatbubble-outline', detail: 'Comments and replies' },
  like: { label: 'Like', icon: 'heart-outline', detail: 'Post and comment likes' },
  follow: { label: 'Follow', icon: 'person-add-outline', detail: 'New follows' },
  dm: { label: 'DM Send', icon: 'paper-plane-outline', detail: 'Sending direct messages' },
  live: { label: 'Live', icon: 'radio-outline', detail: 'Starting a live video' },
};

const DAY = 86_400_000;
const SEED_SUSPENDED_AT = '2026-12-09T09:30:00.000Z';
const SEED_RESTORE_AT = '2026-12-12T18:00:00.000Z';
const SEED_APPEAL_DEADLINE = '2027-01-08T23:59:59.000Z';

function safeFuture(value: string, days: number): string {
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time > Date.now()
    ? value
    : new Date(Date.now() + days * DAY).toISOString();
}

export function demoSuspendedInfo(
  type: SuspensionType = 'temporary',
  username = 'alex_travels'
): SuspendedInfo {
  const reason: SuspensionReason = type === 'permanent' ? 'Community Guidelines' : 'Spam';
  return {
    id: `suspended-${type}`,
    username,
    type,
    reason,
    reasonDetail:
      type === 'permanent'
        ? 'Repeated violations after earlier warnings'
        : REASON_DETAILS.Spam,
    suspendedAt: SEED_SUSPENDED_AT,
    restoreAt: type === 'temporary' ? safeFuture(SEED_RESTORE_AT, 2) : null,
    appealDeadline: safeFuture(SEED_APPEAL_DEADLINE, 30),
    violationsCount: type === 'permanent' ? 5 : 3,
  };
}

export function demoRestrictedInfo(): RestrictedInfo {
  return {
    reason: 'Community Guidelines',
    reasonDetail: 'Repeated comments that break our guidelines',
    restrictedUntil: safeFuture(SEED_RESTORE_AT, 2),
    blockedActions: ['post', 'comment', 'like', 'follow', 'live'],
    canBrowse: true,
    canViewProfile: true,
  };
}

export function demoViolations(): Violation[] {
  return [
    {
      id: 'violation-1',
      date: SEED_SUSPENDED_AT,
      reason: 'Spam - automated behavior',
      actionTaken: 'suspended',
      durationDays: 3,
      contentLabel: 'Comment on @maya.films’ reel',
      contentRoute: '/reel/reel-kyoto',
      appealDeadline: safeFuture(SEED_APPEAL_DEADLINE, 30),
      appealStatus: 'none',
    },
    {
      id: 'violation-2',
      date: '2026-11-20T14:10:00.000Z',
      reason: 'Hate Speech',
      actionTaken: 'restricted',
      durationDays: 3,
      contentLabel: 'Comment on @jordan_hikes’ post',
      contentRoute: '/post/123',
      appealDeadline: safeFuture('2026-12-20T14:10:00.000Z', 10),
      appealStatus: 'none',
    },
    {
      id: 'violation-3',
      date: '2026-10-02T08:40:00.000Z',
      reason: 'Spam',
      actionTaken: 'warning',
      contentLabel: 'Direct message to @sam_surfs',
      appealDeadline: safeFuture('2026-11-01T08:40:00.000Z', 0),
      appealStatus: 'none',
    },
  ];
}

/**
 * Public status used by other people's screens in the demo.
 * `theo_wanders` shows the visitor view without suspending the signed-in user.
 * The Worker can replace this map through GET /account/restrictions later.
 */
export const DEMO_PUBLIC_STATUSES: Record<string, PublicAccountStanding> = {
  theo_wanders: {
    status: 'suspended',
    reason: 'Spam - automated behavior',
    until: SEED_RESTORE_AT,
  },
};

export function formatStatusDate(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return 'the end date';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'the end date';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]}`;
}

export function formatStatusDateTime(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${formatStatusDate(value)} · ${time}`;
}

export function isPast(value: string | null | undefined): boolean {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time <= Date.now();
}

export function countdownClock(msLeft: number): string {
  const total = Math.max(0, Math.floor(msLeft / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  return `${days} day${days === 1 ? '' : 's'} ${String(hours).padStart(2, '0')}h ${String(
    minutes
  ).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

export function countdownShort(msLeft: number): string {
  const total = Math.max(0, Math.floor(msLeft / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  if (days > 0) return `${days} day${days === 1 ? '' : 's'} ${hours}h`;
  const minutes = Math.floor((total % 3_600) / 60);
  return `${hours}h ${minutes}m`;
}

export function suspendedDescription(info: SuspendedInfo): string {
  if (info.type === 'permanent') {
    return `Your account was permanently suspended for repeated violations. You can request a review until ${formatStatusDate(
      info.appealDeadline
    )}.`;
  }
  return `Your account was suspended for violating our Community Guidelines on ${formatStatusDate(
    info.suspendedAt
  )}. It will be restored on ${formatStatusDate(info.restoreAt)}.`;
}

export function restrictedDescription(info: RestrictedInfo): string {
  return `You can still browse, view profiles, and read DMs, but you can't post, comment, like, or follow until ${formatStatusDate(
    info.restrictedUntil
  )}.`;
}

export function appealDeadlineOpen(value: string | null | undefined): boolean {
  return Boolean(value && !isPast(value));
}

export function violationActionLabel(action: ViolationAction, days?: number): string {
  if (action === 'warning') return 'Warning';
  if (action === 'restricted') return `Restricted ${days ?? 3} days`;
  return `Suspended ${days ?? 7} days`;
}
