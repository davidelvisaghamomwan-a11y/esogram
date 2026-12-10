/**
 * Account data: demo accounts, menu registry, pickers and login hardware.
 *
 * Fixtures only, so they live in `lib/` next to `profileData.ts` and
 * `settingsData.ts`. No token is ever written here: tokens belong to the
 * keychain (`lib/accountTokens.ts`).
 *
 * One account can be switched without a logout (up to five). The menu below is
 * the Account Center list: Account, Security, Privacy, Notifications, Content
 * and Login. Every row is a route, so every row is also a deep link.
 */
import type { Ionicons } from '@expo/vector-icons';

export type SettingsIcon = keyof typeof Ionicons.glyphMap;

/* -------------------------------------------------------------------------- */
/* Accounts                                                                   */
/* -------------------------------------------------------------------------- */

/** Five is the Instagram limit for accounts logged in on one device. */
export const MAX_ACCOUNTS = 5;

export type AccountRecord = {
  /** Stable id; also the keychain key suffix. */
  id: string;
  username: string;
  name: string;
  avatar: string;
  email: string;
  phone: string;
  /** ISO date: 1994-05-12. */
  birthday: string;
  gender: string;
  pronouns: string;
  showPronouns: boolean;
  /** creator, business or personal. A creator shows a category label. */
  category: string;
  verifiedEmail: boolean;
  verifiedPhone: boolean;
  /** ISO time the account was added to this device. */
  addedAt: string;
};

export const SEED_ACCOUNTS: AccountRecord[] = [
  {
    id: 'alex_travels',
    username: 'alex_travels',
    name: 'Alex Rivera',
    avatar: 'https://picsum.photos/seed/alex-rivera/200/200',
    email: 'alex.rivera@example.com',
    phone: '+351 912 345 678',
    birthday: '1994-05-12',
    gender: 'Prefer not to say',
    pronouns: 'he/him',
    showPronouns: true,
    category: 'creator',
    verifiedEmail: true,
    verifiedPhone: false,
    addedAt: '2024-02-11T09:00:00.000Z',
  },
  {
    id: 'lina_bakes',
    username: 'lina_bakes',
    name: 'Lina Costa',
    avatar: 'https://picsum.photos/seed/lina-bakes/200/200',
    email: 'lina@example.com',
    phone: '+351 933 221 110',
    birthday: '1997-09-03',
    gender: 'Female',
    pronouns: 'she/her',
    showPronouns: true,
    category: 'business',
    verifiedEmail: true,
    verifiedPhone: true,
    addedAt: '2024-06-19T18:30:00.000Z',
  },
  {
    id: 'maya.films',
    username: 'maya.films',
    name: 'Maya Okafor',
    avatar: 'https://picsum.photos/seed/maya-films/200/200',
    email: 'maya@example.com',
    phone: '+44 7700 900123',
    birthday: '1991-01-27',
    gender: 'Non-binary',
    pronouns: 'they/them',
    showPronouns: true,
    category: 'creator',
    verifiedEmail: true,
    verifiedPhone: false,
    addedAt: '2025-01-08T11:15:00.000Z',
  },
];

/* -------------------------------------------------------------------------- */
/* Account Center menu                                                        */
/* -------------------------------------------------------------------------- */

export type AccountRow = {
  key: string;
  title: string;
  subtitle?: string;
  icon: SettingsIcon;
  path: string;
  keywords?: string;
  /** Reads a live value from the stores: Language: English. */
  valueKey?:
    | 'language'
    | 'theme'
    | 'private'
    | 'twoFactor'
    | 'blocked'
    | 'closeFriends'
    | 'accountType'
    | 'activeAccounts';
  destructive?: boolean;
};

export type AccountGroup = {
  title: string;
  rows: AccountRow[];
};

/** The six sections of the Account Center, in the order Instagram uses. */
export const ACCOUNT_CENTER_GROUPS: AccountGroup[] = [
  {
    title: 'Account',
    rows: [
      { key: 'edit-profile', title: 'Edit profile', icon: 'person-outline', path: '/profile/:username/edit', keywords: 'name username bio links photo' },
      { key: 'personal', title: 'Personal details', icon: 'card-outline', path: '/settings/account/personal-details', keywords: 'email phone birthday gender' },
      { key: 'password', title: 'Password', icon: 'key-outline', path: '/settings/account/password', keywords: 'change password forgot reset' },
      { key: 'account-status', title: 'Account status', icon: 'checkmark-circle-outline', path: '/settings/account-status', keywords: 'standing violations appeal restricted' },
      { key: 'language', title: 'Language', icon: 'language-outline', path: '/settings/language', valueKey: 'language', keywords: 'english spanish french' },
      { key: 'theme', title: 'Theme', icon: 'moon-outline', path: '/settings/theme', valueKey: 'theme', keywords: 'dark light system appearance' },
      { key: 'data-usage', title: 'Data usage', icon: 'cellular-outline', path: '/settings/data-usage', keywords: 'storage cache data saver' },
    ],
  },
  {
    title: 'Security',
    rows: [
      { key: 'two-factor', title: 'Two-factor authentication', icon: 'shield-checkmark-outline', path: '/settings/security/2fa', valueKey: 'twoFactor', keywords: '2fa authenticator sms whatsapp backup codes' },
      { key: 'login-activity', title: 'Login activity', icon: 'phone-portrait-outline', path: '/settings/security/login-activity', keywords: 'devices sessions where logged in' },
      { key: 'saved-login', title: 'Saved login info', icon: 'save-outline', path: '/settings/security', keywords: 'password save device autofill' },
    ],
  },
  {
    title: 'Privacy',
    rows: [
      { key: 'privacy', title: 'Account privacy', icon: 'lock-closed-outline', path: '/settings/privacy', valueKey: 'private', keywords: 'private public' },
      { key: 'blocked', title: 'Blocked', icon: 'ban-outline', path: '/settings/blocked', valueKey: 'blocked', keywords: 'unblock people' },
      { key: 'close-friends', title: 'Close friends', icon: 'star-outline', path: '/settings/close-friends', valueKey: 'closeFriends', keywords: 'story list green' },
      { key: 'hide-story', title: 'Hide story from', icon: 'eye-off-outline', path: '/settings/hide-story', keywords: 'story hidden people' },
      { key: 'muted', title: 'Muted accounts', icon: 'notifications-off-outline', path: '/settings/muted', keywords: 'mute posts stories notes' },
      { key: 'restricted', title: 'Restricted accounts', icon: 'alert-circle-outline', path: '/settings/restricted', keywords: 'restrict comments messages' },
    ],
  },
  {
    title: 'Notifications',
    rows: [
      { key: 'notifications', title: 'Push notifications', icon: 'notifications-outline', path: '/settings/notifications', keywords: 'push likes comments follows' },
      { key: 'email-notifications', title: 'Email notifications', icon: 'mail-outline', path: '/settings/security', keywords: 'email alerts security' },
      { key: 'dm-notifications', title: 'DM notifications', icon: 'chatbubble-ellipses-outline', path: '/settings/messages', keywords: 'direct messages requests receipts' },
    ],
  },
  {
    title: 'Content',
    rows: [
      { key: 'saved', title: 'Saved', icon: 'bookmark-outline', path: '/profile/:username/saved', keywords: 'collections bookmarks' },
      { key: 'archive', title: 'Archive', icon: 'archive-outline', path: '/profile/:username/archive', keywords: 'hidden posts stories' },
      { key: 'posts', title: 'Your posts', icon: 'images-outline', path: '/settings/account/posts', keywords: 'delete all pictures photos remove bulk' },
      { key: 'activity', title: 'Your activity', icon: 'pulse-outline', path: '/settings/activity', keywords: 'likes comments history' },
      { key: 'recently-deleted', title: 'Recently deleted', icon: 'trash-bin-outline', path: '/settings/activity', keywords: 'deleted posts restore 30 days' },
      { key: 'download', title: 'Download your data', icon: 'cloud-download-outline', path: '/settings/data/download', keywords: 'export archive copy' },
    ],
  },
  {
    title: 'Login',
    rows: [
      { key: 'add-account', title: 'Add account', icon: 'add-circle-outline', path: '/settings/account/add', keywords: 'new account login signup' },
      { key: 'switch-account', title: 'Switch account', icon: 'people-outline', path: '/settings/account/switch', valueKey: 'activeAccounts', keywords: 'accounts list change' },
      { key: 'logout', title: 'Log out', icon: 'log-out-outline', path: '#logout', destructive: true, keywords: 'sign out' },
      { key: 'delete-account', title: 'Delete account', icon: 'trash-outline', path: '/settings/account/delete', destructive: true, keywords: 'deactivate delete permanently' },
    ],
  },
];

/** Every row, flat, for the settings search. */
export function allAccountRows(): AccountRow[] {
  return ACCOUNT_CENTER_GROUPS.flatMap((group) => group.rows);
}

/** Replaces `:username` with the signed-in handle. */
export function resolveAccountPath(path: string, username: string): string {
  return path.replace(':username', encodeURIComponent(username));
}

/* -------------------------------------------------------------------------- */
/* Pickers                                                                    */
/* -------------------------------------------------------------------------- */

export const NAME_LIMIT = 30;
export const BIO_LIMIT = 150;
export const MAX_PROFILE_LINKS = 5;
export const MIN_AGE = 13;

export const PRONOUN_OPTIONS = [
  'He/Him',
  'She/Her',
  'They/Them',
  'He/They',
  'She/They',
  'Prefer not to say',
] as const;

export const GENDER_OPTIONS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'] as const;

export const CATEGORY_OPTIONS = [
  { value: 'personal', label: 'Personal', body: 'A private account with no label.' },
  { value: 'creator', label: 'Creator', body: 'Shows a category label on your profile.' },
  { value: 'business', label: 'Business', body: 'Shows a business label and contact buttons.' },
] as const;

export const CATEGORY_LABELS = [
  'Digital creator',
  'Photographer',
  'Travel creator',
  'Food creator',
  'Film director',
  'Artist',
] as const;

/** Phone codes for the Personal details screen. */
export const COUNTRY_CODES = [
  { code: '+1', country: 'United States' },
  { code: '+44', country: 'United Kingdom' },
  { code: '+351', country: 'Portugal' },
  { code: '+34', country: 'Spain' },
  { code: '+33', country: 'France' },
  { code: '+49', country: 'Germany' },
  { code: '+39', country: 'Italy' },
  { code: '+55', country: 'Brazil' },
  { code: '+234', country: 'Nigeria' },
  { code: '+27', country: 'South Africa' },
  { code: '+91', country: 'India' },
  { code: '+81', country: 'Japan' },
] as const;

/* -------------------------------------------------------------------------- */
/* Login hardware                                                             */
/* -------------------------------------------------------------------------- */

/* The device list lives in `lib/settingsData.ts` (SEED_DEVICES), next to the
 * login activity screen that reads it. Only the 2FA trusted list is here. */

export type TrustedDevice = {
  id: string;
  name: string;
  addedAt: string;
};

export const SEED_TRUSTED_DEVICES: TrustedDevice[] = [
  { id: 'trusted-mac', name: 'MacBook Pro · Safari', addedAt: '2024-11-02T10:20:00.000Z' },
  { id: 'trusted-ipad', name: 'iPad Air · Instagram', addedAt: '2025-03-14T16:45:00.000Z' },
];

/* -------------------------------------------------------------------------- */
/* Download quality                                                           */
/* -------------------------------------------------------------------------- */

export type DownloadQuality = 'original' | 'high' | 'data-saver';

export const DOWNLOAD_QUALITIES: { value: DownloadQuality; label: string; body: string }[] = [
  { value: 'original', label: 'Original', body: 'Best quality. Uses the most data.' },
  { value: 'high', label: 'High', body: 'Good quality with smaller files.' },
  { value: 'data-saver', label: 'Data saver', body: 'Smallest files. Best on mobile data.' },
];

/* -------------------------------------------------------------------------- */
/* Danger zone                                                                */
/* -------------------------------------------------------------------------- */

export const DEACTIVATE_REASONS = [
  'I need a break',
  'I spend too much time here',
  'I have privacy concerns',
  'I have another account',
  'Something is not working',
  'Other',
];

/** Delete needs the word typed in capitals, as Instagram asks. */
export const DELETE_CONFIRM_WORD = 'DELETE';
