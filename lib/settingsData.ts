/**
 * Settings menu registry, supported languages, help topics and account settings.
 * Account devices and deleted items are loaded from authenticated server data.
 */
import { Ionicons } from '@expo/vector-icons';

export type SettingsIcon = keyof typeof Ionicons.glyphMap;

/** One tappable menu row. */
export type SettingsLink = {
  /** Stable id, used by search and tests. */
  key: string;
  title: string;
  subtitle?: string;
  icon: SettingsIcon;
  /** In-app route. `:username` is replaced with the signed-in handle. */
  path?: string;
  /** External page, opened with Linking.openURL. */
  url?: string;
  /** Extra words the search should match. */
  keywords?: string;
  /** A live value shown on the right of the row. */
  valueKey?: 'language' | 'theme' | 'private' | 'twoFactor' | 'blocked' | 'closeFriends' | 'activeAccounts';
  /** An action that runs without a route change. */
  action?: 'share-profile';
  destructive?: boolean;
};

export type SettingsGroup = {
  title: string;
  rows: SettingsLink[];
};

/**
 * The main Settings menu. Every path below is a real file route:
 * /settings/account, /settings/privacy, /settings/security, ... so every row
 * is also a deep link (esogram://settings/privacy).
 */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    title: 'Account',
    rows: [
      {
        key: 'edit-profile',
        title: 'Edit profile',
        subtitle: 'Name, username, bio, links and photo',
        icon: 'person-outline',
        path: '/profile/:username/edit',
        keywords: 'name username bio links photo',
      },
      {
        key: 'share-profile',
        title: 'Share profile',
        subtitle: 'Send your profile link to someone',
        icon: 'share-social-outline',
        action: 'share-profile',
        keywords: 'profile link share send',
      },
      {
        key: 'password',
        title: 'Password',
        subtitle: 'Change your password and log out other devices',
        icon: 'key-outline',
        path: '/settings/account/password',
        keywords: 'change password forgot reset current new',
      },
      {
        key: 'two-factor',
        title: 'Two-factor authentication',
        subtitle: 'Authenticator, SMS, WhatsApp and backup codes',
        icon: 'shield-checkmark-outline',
        path: '/settings/security/2fa',
        valueKey: 'twoFactor',
        keywords: '2fa authenticator sms whatsapp backup codes',
      },
      {
        key: 'login-activity',
        title: 'Login activity',
        subtitle: 'Where this account is signed in',
        icon: 'phone-portrait-outline',
        path: '/settings/security/login-activity',
        keywords: 'devices sessions where logged in',
      },
      {
        key: 'saved-login',
        title: 'Saved login and biometrics',
        subtitle: 'Face ID, fingerprint and saved login on this device',
        icon: 'save-outline',
        path: '/settings/security',
        keywords: 'password save device autofill biometric face id fingerprint',
      },
      {
        key: 'connected-accounts',
        title: 'Connected accounts',
        subtitle: 'Esogram, Facebook and Threads',
        icon: 'people-circle-outline',
        path: '/settings/account-center',
        keywords: 'accounts center facebook threads connect disconnect',
      },
      {
        key: 'ad-preferences',
        title: 'Ad preferences',
        subtitle: 'Why you see an ad and hidden topics',
        icon: 'options-outline',
        path: '/settings/account-center/ads',
        keywords: 'ads topics hide advertisers',
      },
      {
        key: 'connected-experiences',
        title: 'Connected experiences',
        subtitle: 'Share posts and stories across apps',
        icon: 'git-network-outline',
        path: '/settings/account-center/connected',
        keywords: 'facebook login sync profile across apps',
      },
    ],
  },
  {
    title: 'How you use Esogram',
    rows: [
      {
        key: 'saved',
        title: 'Saved',
        icon: 'bookmark-outline',
        path: '/profile/:username/saved',
        keywords: 'collections bookmarks',
      },
      {
        key: 'archive',
        title: 'Archive',
        icon: 'archive-outline',
        path: '/profile/:username/archive',
        keywords: 'hidden posts stories',
      },
      {
        key: 'your-posts',
        title: 'Your posts',
        subtitle: 'Manage and delete your posts',
        icon: 'images-outline',
        path: '/settings/account/posts',
        keywords: 'delete all pictures photos remove bulk',
      },
      {
        key: 'activity',
        title: 'Your activity',
        subtitle: 'Likes, comments, posts and recently deleted',
        icon: 'pulse-outline',
        path: '/settings/activity',
        keywords: 'likes comments history deleted',
      },
      {
        key: 'notifications',
        title: 'Notifications',
        icon: 'notifications-outline',
        path: '/settings/notifications',
        keywords: 'push likes comments follow email sound badge quiet',
      },
      {
        key: 'emails-from-esogram',
        title: 'Emails from Esogram',
        subtitle: 'Security alerts, product updates and tips',
        icon: 'mail-outline',
        path: '/settings/emails',
        keywords: 'email alerts security updates tips',
      },
      {
        key: 'time-spent',
        title: 'Time spent',
        subtitle: 'Daily average and a daily limit',
        icon: 'time-outline',
        path: '/settings/time-spent',
        keywords: 'screen time limit reminder usage',
      },
    ],
  },
  {
    title: 'Who can see your content',
    rows: [
      {
        key: 'privacy',
        title: 'Account privacy',
        icon: 'lock-closed-outline',
        path: '/settings/privacy',
        valueKey: 'private',
        keywords: 'private public followers requests',
      },
      {
        key: 'follow',
        title: 'Follow and followers',
        subtitle: 'Requests, suggestions and follower labels',
        icon: 'people-outline',
        path: '/settings/follow',
        keywords: 'followers following requests remove suggested follows you',
      },
      {
        key: 'suggested',
        title: 'Suggested content',
        subtitle: 'Manage interest topics, reset preferences and suggested accounts',
        icon: 'sparkles-outline',
        path: '/settings/suggested',
        keywords: 'suggested content discover people interest topics reset ranking preferences dismiss contacts location feed profile',
      },
      {
        key: 'interests',
        title: 'Interests',
        subtitle: 'Edit topics for Feed, Reels and Explore',
        icon: 'pricetags-outline',
        path: '/settings/interests',
        keywords: 'interests topics fashion dance comedy music travel sports edit onboarding reset suggested',
      },
      {
        key: 'close-friends',
        title: 'Close friends',
        subtitle: 'Share stories with a smaller list',
        icon: 'star-outline',
        path: '/settings/close-friends',
        valueKey: 'closeFriends',
        keywords: 'story list green',
      },
      {
        key: 'blocked',
        title: 'Blocked',
        icon: 'ban-outline',
        path: '/settings/blocked',
        valueKey: 'blocked',
        keywords: 'block unblock users',
      },
      {
        key: 'hide-story',
        title: 'Hide story from',
        icon: 'eye-off-outline',
        path: '/story/hide-from',
        keywords: 'story hidden people',
      },
      {
        key: 'restricted',
        title: 'Restricted accounts',
        subtitle: 'Limit unwanted interactions quietly',
        icon: 'alert-circle-outline',
        path: '/settings/restricted',
        keywords: 'restrict limited comments messages',
      },
      {
        key: 'muted',
        title: 'Muted accounts',
        icon: 'notifications-off-outline',
        path: '/settings/muted',
        keywords: 'mute posts stories',
      },
    ],
  },
  {
    title: 'How others interact with you',
    rows: [
      {
        key: 'messages',
        title: 'Messages',
        subtitle: 'Requests, receipts and activity status',
        icon: 'chatbubble-ellipses-outline',
        path: '/settings/messages',
        keywords: 'dm direct read receipts typing',
      },
      {
        key: 'comments',
        title: 'Comments',
        subtitle: 'Who can comment and filtered words',
        icon: 'chatbubble-outline',
        path: '/settings/comments',
        keywords: 'filter offensive keywords',
      },
      {
        key: 'tags',
        title: 'Tags and mentions',
        subtitle: 'Who can tag and mention you',
        icon: 'at-outline',
        path: '/settings/tags',
        keywords: 'mentions tagging approval',
      },
      {
        key: 'story-controls',
        title: 'Story controls',
        subtitle: 'Replies, sharing and remixes',
        icon: 'images-outline',
        path: '/settings/story-controls',
        keywords: 'story replies share remix',
      },
    ],
  },
  {
    title: 'Your app and media',
    rows: [
      {
        key: 'data-usage',
        title: 'Data usage',
        subtitle: 'Storage, cache and data saver',
        icon: 'cellular-outline',
        path: '/settings/data-usage',
        keywords: 'cache storage download data saver',
      },
      {
        key: 'language',
        title: 'Language',
        subtitle: 'Language of the app',
        icon: 'language-outline',
        path: '/settings/language',
        valueKey: 'language',
        keywords: 'english spanish french german',
      },
      {
        key: 'theme',
        title: 'Theme',
        subtitle: 'Light or dark',
        icon: 'moon-outline',
        path: '/settings/theme',
        valueKey: 'theme',
        keywords: 'dark mode appearance light',
      },
      {
        key: 'filters',
        title: 'Filters and effects',
        subtitle: 'Photo filters, presets and your own looks',
        icon: 'color-filter-outline',
        path: '/filters',
        keywords: 'filters photo filters presets effects looks',
      },
      {
        key: 'giphy',
        title: 'GIFs',
        subtitle: 'Trending, stickers and your GIPHY favorites',
        icon: 'images-outline',
        path: '/giphy',
        keywords: 'gif gifs giphy stickers favorites',
      },
      {
        key: 'data',
        title: 'Download your data',
        subtitle: 'Get a copy of your photos and activity',
        icon: 'cloud-download-outline',
        path: '/settings/data',
        keywords: 'export download archive',
      },
    ],
  },
  {
    title: 'For professionals',
    rows: [
      {
        key: 'verified',
        title: 'Esogram Verified',
        subtitle: 'Blue tick, account protection and support',
        icon: 'checkmark-circle-outline',
        path: '/settings/verified',
        keywords: 'verified blue tick badge esogram subscription paid',
      },
      {
        key: 'account-type',
        title: 'Account type',
        subtitle: 'Personal, creator or business',
        icon: 'briefcase-outline',
        path: '/settings/account-type',
        keywords: 'creator business professional switch',
      },
      {
        key: 'insights',
        title: 'Insights',
        subtitle: 'Reach, engagement and followers',
        icon: 'bar-chart-outline',
        path: '/settings/insights',
        keywords: 'analytics stats reach engagement',
      },
      {
        key: 'ad-center',
        title: 'Ad center',
        subtitle: 'Coins, rewarded ads, ad settings and earnings',
        icon: 'megaphone-outline',
        path: '/ads',
        keywords: 'ads ad center coins rewarded earnings ad settings',
      },
    ],
  },
  {
    title: 'More info and support',
    rows: [
      {
        key: 'help',
        title: 'Help',
        icon: 'help-circle-outline',
        path: '/settings/help',
        keywords: 'support report problem contact',
      },
      {
        key: 'safety',
        title: 'Sensitive content and messages',
        subtitle: 'Content limits and who can message you',
        icon: 'shield-outline',
        path: '/settings/safety',
        keywords: 'safety sensitive content who can message you',
      },
      {
        key: 'appeals',
        title: 'Appeals',
        subtitle: 'Ask to restore removed content',
        icon: 'mail-outline',
        path: '/settings/appeal',
        keywords: 'appeal removed content restore violation',
      },
      {
        key: 'privacy-center',
        title: 'Privacy Policy',
        subtitle: 'How Esogram handles your data',
        icon: 'shield-checkmark-outline',
        path: '/privacy-policy',
        keywords: 'policy data privacy center',
      },
      {
        key: 'account-status',
        title: 'Account status',
        subtitle: 'Your standing and guideline checks',
        icon: 'checkmark-circle-outline',
        path: '/settings/account-status',
        keywords: 'disabled community guidelines review',
      },
      {
        key: 'about',
        title: 'About',
        icon: 'information-circle-outline',
        path: '/settings/about',
        keywords: 'version update developer rate legal',
      },
    ],
  },
];

/** The account block at the bottom of the main screen. */
export const ACCOUNT_LINKS: SettingsLink[] = [
  {
    key: 'switch-account',
    title: 'Switch account',
    subtitle: 'Change to another account on this device',
    icon: 'people-outline',
    path: '/settings/account/switch',
    valueKey: 'activeAccounts',
    keywords: 'multi account change profile',
  },
  {
    key: 'add-account',
    title: 'Add account',
    subtitle: 'Log in or create another account',
    icon: 'add-circle-outline',
    path: '/settings/account/add',
    keywords: 'switch account login signup',
  },
  {
    key: 'deactivate-account',
    title: 'Deactivate account',
    subtitle: 'Hide the profile until you log in again',
    icon: 'pause-circle-outline',
    path: '/settings/account/deactivate',
    keywords: 'hide temporarily deactivate',
  },
  {
    key: 'delete-account',
    title: 'Delete account',
    subtitle: 'Delete the account permanently',
    icon: 'trash-outline',
    path: '/settings/account/delete',
    destructive: true,
    keywords: 'deactivate delete permanently',
  },
  {
    key: 'logout',
    title: 'Log out',
    icon: 'log-out-outline',
    destructive: true,
    keywords: 'sign out',
  },
];

/** Replaces `:username` in a menu path. */
export function resolveSettingsPath(path: string, username: string): string {
  return path.replace(':username', encodeURIComponent(username));
}

/** Flattens the menu for the search screen. */
export function allSettingsLinks(): SettingsLink[] {
  return [...SETTINGS_GROUPS.flatMap((group) => group.rows), ...ACCOUNT_LINKS].filter(
    (row) => row.key !== 'logout' && Boolean(row.path || row.url)
  );
}

/* -------------------------------------------------------------------------- */
/* Language                                                                   */
/* -------------------------------------------------------------------------- */

export type SettingsLanguage = {
  /** ISO code used by expo-localization. */
  code: string;
  /** Shown in the list. */
  label: string;
  /** English name, for screen readers and the search. */
  english: string;
  /** Static or cached on-demand UI translation is supported for this language. */
  translated: boolean;
};

/**
 * 20 supported languages. English, Spanish, French and German use bundled
 * strings; the other languages use the authenticated Worker translation cache.
 */
export const SETTINGS_LANGUAGES: SettingsLanguage[] = [
  { code: 'en', label: 'English (US)', english: 'English', translated: true },
  { code: 'es', label: 'Español (España)', english: 'Spanish', translated: true },
  { code: 'fr', label: 'Français (France)', english: 'French', translated: true },
  { code: 'de', label: 'Deutsch', english: 'German', translated: true },
  { code: 'pt', label: 'Português (Brasil)', english: 'Portuguese', translated: true },
  { code: 'it', label: 'Italiano', english: 'Italian', translated: true },
  { code: 'nl', label: 'Nederlands', english: 'Dutch', translated: true },
  { code: 'tr', label: 'Türkçe', english: 'Turkish', translated: true },
  { code: 'pl', label: 'Polski', english: 'Polish', translated: true },
  { code: 'sv', label: 'Svenska', english: 'Swedish', translated: true },
  { code: 'no', label: 'Norsk', english: 'Norwegian', translated: true },
  { code: 'da', label: 'Dansk', english: 'Danish', translated: true },
  { code: 'fi', label: 'Suomi', english: 'Finnish', translated: true },
  { code: 'ru', label: 'Русский', english: 'Russian', translated: true },
  { code: 'uk', label: 'Українська', english: 'Ukrainian', translated: true },
  { code: 'ar', label: 'العربية', english: 'Arabic', translated: true },
  { code: 'hi', label: 'हिन्दी', english: 'Hindi', translated: true },
  { code: 'ja', label: '日本語', english: 'Japanese', translated: true },
  { code: 'ko', label: '한국어', english: 'Korean', translated: true },
  { code: 'zh', label: '中文 (简体)', english: 'Chinese', translated: true },
];

/* -------------------------------------------------------------------------- */
/* Security devices                                                           */
/* -------------------------------------------------------------------------- */

export type SettingsDevice = {
  id: string;
  name: string;
  meta: string;
  /** Browser and version, shown on the device detail. */
  client: string;
  location: string;
  ip: string;
  /** Human time, e.g. "Active now". */
  lastActive: string;
  current: boolean;
  platform: 'phone' | 'tablet' | 'laptop';
};

export const SEED_DEVICES: SettingsDevice[] = [];

export const MAX_LOGIN_ACTIVITY = 8;

/* -------------------------------------------------------------------------- */
/* Recently deleted                                                           */
/* -------------------------------------------------------------------------- */

export type DeletedPost = {
  id: string;
  image: string;
  caption: string;
  /** ISO time of the delete. The 30-day timer runs from here. */
  deletedAt: string;
};

/** 30 days, the window Instagram keeps a deleted post. */
export const DELETED_POST_DAYS = 30;

export const SEED_DELETED_POSTS: DeletedPost[] = [];

/** Days left before the post is gone for good. */
export function daysLeftToDelete(deletedAt: string): number {
  const passed = (Date.now() - new Date(deletedAt).getTime()) / (24 * 60 * 60 * 1000);
  return Math.max(0, Math.ceil(DELETED_POST_DAYS - passed));
}

/* -------------------------------------------------------------------------- */
/* Delete account                                                             */
/* -------------------------------------------------------------------------- */

export const DELETE_ACCOUNT_REASONS = [
  'I spend too much time on Esogram',
  'I have another account',
  'I have privacy concerns',
  'I get too many ads',
  'Something is not working',
  'Other',
];

/* -------------------------------------------------------------------------- */
/* Help + about                                                               */
/* -------------------------------------------------------------------------- */

export const HELP_TOPICS = [
  { id: 'start', title: 'Getting started', body: 'Set up your profile, follow people and share your first post.' },
  { id: 'reels', title: 'Reels and video', body: 'Record, edit and share short videos with audio and effects.' },
  { id: 'security', title: 'Account security', body: 'Use a strong password, two-factor authentication and login alerts.' },
  { id: 'privacy', title: 'Privacy basics', body: 'Choose who can see your posts, stories and activity status.' },
  { id: 'report', title: 'Report something', body: 'Report a post, comment, account or message from its ... menu.' },
];

export const ABOUT_LINKS = [
  { key: 'privacy', title: 'Privacy Policy', path: '/privacy-policy' },
  { key: 'terms', title: 'Terms of Use', path: '/help/terms' },
  { key: 'guidelines', title: 'Community Guidelines', path: '/help/guidelines' },
  { key: 'licenses', title: 'Licenses', path: '/settings/licenses' },
];

export const ACCOUNT_STATUS_CHECKS = [
  {
    id: 'guidelines',
    title: 'Community guidelines',
    body: 'No recent violations. Your account can use every feature.',
  },
  {
    id: 'standing',
    title: 'Account standing',
    body: 'Your account is in good standing and not restricted.',
  },
  {
    id: 'monetization',
    title: 'Monetization eligibility',
    body: 'Creator tools are available for this account.',
  },
];

export const EMAIL_OPTIONS = [
  { key: 'security', title: 'Security alerts', body: 'New logins, password changes and unusual activity.' },
  { key: 'updates', title: 'Product updates', body: 'New features and changes to the app.' },
  { key: 'tips', title: 'Tips and inspiration', body: 'Occasional ideas from accounts you follow.' },
] as const;

/* -------------------------------------------------------------------------- */
/* Storage                                                                    */
/* -------------------------------------------------------------------------- */

export const STORAGE_CATEGORIES = [
  { key: 'photos', label: 'Photos and videos', bytes: 186_000_000 },
  { key: 'cache', label: 'Cache', bytes: 74_000_000 },
  { key: 'drafts', label: 'Drafts', bytes: 12_000_000 },
  { key: 'other', label: 'Other data', bytes: 6_000_000 },
];

export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}
