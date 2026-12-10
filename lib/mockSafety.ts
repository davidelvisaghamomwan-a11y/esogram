/**
 * Safety data: report reasons, violations, appeals, help articles and the
 * options the Safety Center shows.
 *
 * This is fixture data, so it lives in `lib/` next to `mockSearch.ts` and
 * `mockVerified.ts`. Screens read the store; the store is seeded from here.
 */
import type { SettingsIcon } from '@/lib/settingsData';

/* -------------------------------------------------------------------------- */
/* Reports                                                                    */
/* -------------------------------------------------------------------------- */

export type ReportType = 'post' | 'comment' | 'user' | 'reel' | 'story' | 'hashtag';

export const REPORT_TYPES: ReportType[] = [
  'post',
  'user',
  'comment',
  'reel',
  'story',
  'hashtag',
];

export const REPORT_TYPE_LABEL: Record<ReportType, string> = {
  post: 'post',
  comment: 'comment',
  user: 'account',
  reel: 'reel',
  story: 'story',
  hashtag: 'hashtag',
};

export type ReportReasonId =
  | 'spam'
  | 'nudity'
  | 'violence'
  | 'harassment'
  | 'hate'
  | 'false_info'
  | 'intellectual_property'
  | 'other';

export type ReportReason = {
  id: ReportReasonId;
  label: string;
  icon: SettingsIcon;
  /** Step 2 choices. Kept short so the wizard stays one tap per step. */
  subs: string[];
  /** Accounts get their own wording for harassment. */
  userSubs?: string[];
  hint?: string;
};

export const REPORT_REASONS: ReportReason[] = [
  {
    id: 'spam',
    label: 'Spam',
    icon: 'mail-unread-outline',
    subs: ['Spam messages', 'Fake account', 'Misleading link'],
  },
  {
    id: 'nudity',
    label: 'Nudity',
    icon: 'eye-off-outline',
    subs: ['Nudity or sexual content', 'Sexual exploitation', 'Underage content'],
  },
  {
    id: 'violence',
    label: 'Violence',
    icon: 'warning-outline',
    subs: ['Violence or dangerous acts', 'Animal cruelty', 'Threats of violence'],
  },
  {
    id: 'harassment',
    label: 'Harassment',
    icon: 'person-remove-outline',
    subs: ['Me', 'Someone I know', 'A group of people'],
    userSubs: ['Me', 'Someone else', 'A group of people'],
  },
  {
    id: 'hate',
    label: 'Hate',
    icon: 'hand-left-outline',
    subs: ['Race or ethnicity', 'Religion', 'Gender or identity', 'Disability'],
  },
  {
    id: 'false_info',
    label: 'False info',
    icon: 'information-circle-outline',
    subs: ['Health', 'Politics', 'Something else'],
  },
  {
    id: 'intellectual_property',
    label: 'Intellectual Property',
    icon: 'copy-outline',
    subs: ['Copyright', 'Trademark', 'Counterfeit goods'],
  },
  {
    id: 'other',
    label: 'Other',
    icon: 'ellipsis-horizontal-circle-outline',
    subs: ['I just do not like it', 'Something else'],
  },
];

/** Step 2 choices for a reason and a target type. */
export function subReasonsFor(reason: ReportReason | undefined, type: ReportType): string[] {
  if (!reason) return [];
  if (type === 'user' && reason.userSubs) return reason.userSubs;
  return reason.subs;
}

export type SafetyReport = {
  id: string;
  type: ReportType;
  targetId: string;
  reason: ReportReasonId;
  reasonLabel: string;
  subReason: string;
  details: string;
  hasScreenshot: boolean;
  blocked: boolean;
  muted: boolean;
  createdAt: string;
  status: 'reviewing';
};

export const SEED_REPORTS: SafetyReport[] = [];

/* -------------------------------------------------------------------------- */
/* Violations and appeals                                                     */
/* -------------------------------------------------------------------------- */

export type Violation = {
  id: string;
  /** What was removed: a post, comment, reel or story. */
  kind: 'post' | 'comment' | 'reel' | 'story';
  /** Small preview text, so the list needs no fetch. */
  contentLabel: string;
  image?: string;
  reason: string;
  date: string;
  status: 'removed' | 'restored';
};

export const SEED_VIOLATIONS: Violation[] = [
  {
    id: 'vln-1',
    kind: 'post',
    contentLabel: 'Beach day',
    image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=400',
    reason: 'Nudity or sexual content',
    date: '2026-11-02',
    status: 'removed',
  },
  {
    id: 'vln-2',
    kind: 'comment',
    contentLabel: '"free followers at the link in my bio"',
    reason: 'Spam',
    date: '2026-10-18',
    status: 'removed',
  },
];

export type AppealStatus = 'pending' | 'approved' | 'rejected';

export type Appeal = {
  id: string;
  violationId: string;
  message: string;
  hasAttachment: boolean;
  status: AppealStatus;
  createdAt: string;
};

export const APPEAL_STATUS_LABEL: Record<AppealStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Not approved',
};

/* -------------------------------------------------------------------------- */
/* Safety settings                                                            */
/* -------------------------------------------------------------------------- */

export type SensitiveLevel = 'limit' | 'limit_more';

export const SENSITIVE_LEVELS: { value: SensitiveLevel; label: string; detail: string }[] = [
  {
    value: 'limit',
    label: 'Limit',
    detail: 'Hide some sensitive content in Explore and search.',
  },
  {
    value: 'limit_more',
    label: 'Limit More',
    detail: 'Hide more sensitive content. Some accounts may show less often.',
  },
];

export type SafetyAudience = 'everyone' | 'followers' | 'off';

export const SAFETY_AUDIENCES: { value: SafetyAudience; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers', label: 'Followers' },
  { value: 'off', label: 'Nobody' },
];

export function audienceLabel(value: SafetyAudience): string {
  return SAFETY_AUDIENCES.find((item) => item.value === value)?.label ?? 'Everyone';
}

export const HIDDEN_WORD_SEEDS = ['spam', 'giveaway', 'free followers'];

/* -------------------------------------------------------------------------- */
/* Help                                                                       */
/* -------------------------------------------------------------------------- */

export type HelpArticle = {
  id: string;
  title: string;
  body: string;
  keywords: string;
  topic: 'Account' | 'Safety' | 'Using Esogram';
};

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'reset-password',
    title: 'Reset your password',
    topic: 'Account',
    keywords: 'login forgot password email code',
    body: 'Open the login screen and tap Forgot password. We email a reset link to the address on the account. The link works once and expires after one hour.',
  },
  {
    id: 'change-username',
    title: 'Change your username',
    topic: 'Account',
    keywords: 'handle name rename profile',
    body: 'Go to Settings, Account, then Personal details. A username can use letters, numbers, dots and underscores. It must be unique.',
  },
  {
    id: 'blocked-someone',
    title: 'Block or unblock someone',
    topic: 'Safety',
    keywords: 'block unblock restrict harassment',
    body: 'Open the profile and tap the three dots, then Block. Blocking removes their follow and hides your posts from them. To unblock, open Settings, Blocked, and tap Unblock.',
  },
  {
    id: 'report-content',
    title: 'Report a post or account',
    topic: 'Safety',
    keywords: 'report abuse spam harassment flag',
    body: 'Tap the three dots on a post or profile, then Report. Choose the reason that fits best. Your report is anonymous. You can check the result in Account status.',
  },
  {
    id: 'hidden-words',
    title: 'Hide comments with certain words',
    topic: 'Safety',
    keywords: 'comments filter words offensive hide',
    body: 'Go to Settings, Safety Center, Hidden words. Turn on Hide offensive comments, or add your own words. Comments with these words are hidden until you approve them.',
  },
  {
    id: 'account-status',
    title: 'Check your account status',
    topic: 'Account',
    keywords: 'violation removed appeal restriction status',
    body: 'Open Settings, Account status. It lists removed content and lets you appeal a decision. An appeal is reviewed by the safety team.',
  },
  {
    id: 'who-can-message',
    title: 'Control who can message you',
    topic: 'Safety',
    keywords: 'messages dm requests privacy',
    body: 'Go to Settings, Safety Center, Who can message you. Choose Everyone, Followers or Nobody. Messages from people you do not follow move to Requests.',
  },
  {
    id: 'tag-settings',
    title: 'Control who can tag you',
    topic: 'Safety',
    keywords: 'tag mention photo of you',
    body: 'Go to Settings, Safety Center, Who can tag you. Choose Everyone, Followers or Nobody. Review tags manually to approve each tag before it shows.',
  },
];

/** The Help Center quick links, in the order the brief lists them. */
export type HelpLink = {
  key: string;
  title: string;
  subtitle?: string;
  icon: SettingsIcon;
  path?: string;
  url?: string;
  keywords: string;
};

export const HELP_LINKS: HelpLink[] = [
  {
    key: 'center',
    title: 'Help Center',
    subtitle: 'instaclone.app/help',
    icon: 'help-circle-outline',
    url: 'https://instaclone.app/help',
    keywords: 'help center articles support',
  },
  {
    key: 'problem',
    title: 'Report a Problem',
    subtitle: 'Tell us what went wrong',
    icon: 'bug-outline',
    path: '/help/report-problem',
    keywords: 'report problem broken bug suggestion attach screenshot logs',
  },
  {
    key: 'privacy',
    title: 'Privacy Policy',
    icon: 'document-text-outline',
    url: 'https://instaclone.app/privacy',
    keywords: 'privacy policy data',
  },
  {
    key: 'terms',
    title: 'Terms of Use',
    icon: 'document-outline',
    url: 'https://instaclone.app/terms',
    keywords: 'terms service rules',
  },
  {
    key: 'guidelines',
    title: 'Community Guidelines',
    icon: 'people-outline',
    url: 'https://instaclone.app/guidelines',
    keywords: 'guidelines community rules',
  },
  {
    key: 'safety',
    title: 'Safety Center',
    subtitle: 'Blocked, hidden words, who can reach you',
    icon: 'shield-checkmark-outline',
    path: '/settings/safety',
    keywords: 'safety center blocked restricted muted hidden words sensitive tags mentions messages',
  },
  {
    key: 'status',
    title: 'Account Status',
    subtitle: 'Violations and appeals',
    icon: 'alert-circle-outline',
    path: '/settings/account-status',
    keywords: 'account status violation removed appeal',
  },
];

/* -------------------------------------------------------------------------- */
/* Report a problem                                                           */
/* -------------------------------------------------------------------------- */

export type ProblemType = 'broken' | 'abuse' | 'suggestion';

export const PROBLEM_TYPES: { value: ProblemType; label: string }[] = [
  { value: 'broken', label: "Something isn't working" },
  { value: 'abuse', label: 'Abuse' },
  { value: 'suggestion', label: 'Suggestion' },
];

export const PROBLEM_TYPE_LABEL: Record<ProblemType, string> = {
  broken: "Something isn't working",
  abuse: 'Abuse',
  suggestion: 'Suggestion',
};
