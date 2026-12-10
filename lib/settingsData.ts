/**
 * Settings data: the menu registry, the 20 languages, demo devices, help
 * topics and the seeds for recently deleted posts.
 *
 * This is mock/fixture data, so it lives in `lib/` next to `profileData.ts`.
 * The screens read the store, and the store is seeded from here.
 */
import { Ionicons } from '@expo/vector-icons';
import { DEMO_ARCHIVE_POSTS, DEMO_POSTS } from '@/lib/profileData';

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
  destructive?: boolean;
};

export type SettingsGroup = {
  title: string;
  rows: SettingsLink[];
};

/**
 * The main Settings menu. Every path below is a real file route:
 * /settings/account, /settings/privacy, /settings/security, ... so every row
 * is also a deep link (instaclone://settings/privacy).
 */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    title: 'How you use Instagram',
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
        title: 'Suggested accounts',
        subtitle: 'Discover People, Feed, profile, contacts and location',
        icon: 'sparkles-outline',
        path: '/settings/suggested',
        keywords: 'suggested discover people suggestions dismiss contacts location feed profile',
      },
      {
        key: 'close-friends',
        title: 'Close friends',
        subtitle: 'Share stories with a smaller list',
        icon: 'star-outline',
        path: '/settings/close-friends',
        keywords: 'story list green',
      },
      {
        key: 'blocked',
        title: 'Blocked',
        icon: 'ban-outline',
        path: '/settings/blocked',
        keywords: 'block unblock users',
      },
      {
        key: 'hide-story',
        title: 'Hide story from',
        icon: 'eye-off-outline',
        path: '/settings/hide-story',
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
        keywords: 'english spanish french german',
      },
      {
        key: 'theme',
        title: 'Theme',
        subtitle: 'Light, dark or the phone setting',
        icon: 'moon-outline',
        path: '/settings/theme',
        keywords: 'dark mode appearance light system',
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
        title: 'Meta Verified',
        subtitle: 'Blue tick, account protection and support',
        icon: 'checkmark-circle-outline',
        path: '/settings/verified',
        keywords: 'verified blue tick badge meta subscription paid',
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
        title: 'Safety Center',
        subtitle: 'Blocked lists, hidden words and who can reach you',
        icon: 'shield-outline',
        path: '/settings/safety',
        keywords: 'safety blocked restricted muted hidden words sensitive content tags mentions messages',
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
        title: 'Privacy Center',
        icon: 'shield-checkmark-outline',
        url: 'https://instaclone.app/privacy',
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
    key: 'account',
    title: 'Account Center',
    subtitle: 'Password, personal details and connected accounts',
    icon: 'person-circle-outline',
    path: '/settings/account',
    keywords: 'email phone birthday password',
  },
  {
    key: 'switch-account',
    title: 'Switch account',
    subtitle: 'Change to another account on this device',
    icon: 'people-outline',
    path: '/settings/account/switch',
    keywords: 'multi account change profile',
  },
  {
    key: 'add-account',
    title: 'Add account',
    icon: 'add-circle-outline',
    path: '/settings/account/add',
    keywords: 'switch account login signup',
  },
  {
    key: 'logout',
    title: 'Log out',
    icon: 'log-out-outline',
    destructive: true,
    keywords: 'sign out',
  },
  {
    key: 'delete-account',
    title: 'Delete account',
    subtitle: 'Deactivate or delete permanently',
    icon: 'trash-outline',
    path: '/settings/account/delete',
    destructive: true,
    keywords: 'deactivate delete permanently',
  },
];

/** Replaces `:username` in a menu path. */
export function resolveSettingsPath(path: string, username: string): string {
  return path.replace(':username', encodeURIComponent(username));
}

/** Flattens the menu for the search screen. */
export function allSettingsLinks(): SettingsLink[] {
  return [...SETTINGS_GROUPS.flatMap((group) => group.rows), ...ACCOUNT_LINKS].filter(
    (row) => row.key !== 'logout'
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
  /** Four languages have real strings in lib/i18n.tsx. */
  translated: boolean;
};

/**
 * 20 languages. English, Spanish, French and German have full strings; the
 * rest are listed so the choice exists, and fall back to English text until a
 * translation table lands. The screen says so in one line.
 */
export const SETTINGS_LANGUAGES: SettingsLanguage[] = [
  { code: 'en', label: 'English (US)', english: 'English', translated: true },
  { code: 'es', label: 'Español (España)', english: 'Spanish', translated: true },
  { code: 'fr', label: 'Français (France)', english: 'French', translated: true },
  { code: 'de', label: 'Deutsch', english: 'German', translated: true },
  { code: 'pt', label: 'Português (Brasil)', english: 'Portuguese', translated: false },
  { code: 'it', label: 'Italiano', english: 'Italian', translated: false },
  { code: 'nl', label: 'Nederlands', english: 'Dutch', translated: false },
  { code: 'tr', label: 'Türkçe', english: 'Turkish', translated: false },
  { code: 'pl', label: 'Polski', english: 'Polish', translated: false },
  { code: 'sv', label: 'Svenska', english: 'Swedish', translated: false },
  { code: 'no', label: 'Norsk', english: 'Norwegian', translated: false },
  { code: 'da', label: 'Dansk', english: 'Danish', translated: false },
  { code: 'fi', label: 'Suomi', english: 'Finnish', translated: false },
  { code: 'ru', label: 'Русский', english: 'Russian', translated: false },
  { code: 'uk', label: 'Українська', english: 'Ukrainian', translated: false },
  { code: 'ar', label: 'العربية', english: 'Arabic', translated: false },
  { code: 'hi', label: 'हिन्दी', english: 'Hindi', translated: false },
  { code: 'ja', label: '日本語', english: 'Japanese', translated: false },
  { code: 'ko', label: '한국어', english: 'Korean', translated: false },
  { code: 'zh', label: '中文 (简体)', english: 'Chinese', translated: false },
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

export const SEED_DEVICES: SettingsDevice[] = [
  {
    id: 'device-iphone',
    name: 'iPhone 15 Pro',
    meta: 'iOS 18 · Expo Go',
    client: 'Instagram for iOS 349.0',
    location: 'Lisbon, Portugal',
    ip: '188.250.14.32',
    lastActive: 'Active now',
    current: true,
    platform: 'phone',
  },
  {
    id: 'device-mac',
    name: 'MacBook Pro',
    meta: 'Safari · web',
    client: 'Safari 18.1 · web',
    location: 'Lisbon, Portugal',
    ip: '188.250.14.32',
    lastActive: '2 hours ago',
    current: false,
    platform: 'laptop',
  },
  {
    id: 'device-pixel',
    name: 'Pixel 8',
    meta: 'Android 15',
    client: 'Instagram for Android 350.0',
    location: 'Porto, Portugal',
    ip: '94.132.77.10',
    lastActive: '3 days ago',
    current: false,
    platform: 'phone',
  },
  {
    id: 'device-ipad',
    name: 'iPad Air',
    meta: 'iPadOS 18',
    client: 'Instagram for iPad 340.1',
    location: 'Madrid, Spain',
    ip: '88.17.203.44',
    lastActive: 'Last week',
    current: false,
    platform: 'tablet',
  },
];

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

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export const SEED_DELETED_POSTS: DeletedPost[] = [
  {
    id: 'deleted-1',
    image: DEMO_POSTS[2].image,
    caption: 'Blurry coast shot. Not the one.',
    deletedAt: daysAgo(2),
  },
  {
    id: 'deleted-2',
    image: DEMO_ARCHIVE_POSTS[0].image,
    caption: 'Wrong airport, right photo.',
    deletedAt: daysAgo(9),
  },
  {
    id: 'deleted-3',
    image: DEMO_ARCHIVE_POSTS[1].image,
    caption: 'Rainy day in Porto.',
    deletedAt: daysAgo(21),
  },
];

/** Days left before the post is gone for good. */
export function daysLeftToDelete(deletedAt: string): number {
  const passed = (Date.now() - new Date(deletedAt).getTime()) / (24 * 60 * 60 * 1000);
  return Math.max(0, Math.ceil(DELETED_POST_DAYS - passed));
}

/* -------------------------------------------------------------------------- */
/* Delete account                                                             */
/* -------------------------------------------------------------------------- */

export const DELETE_ACCOUNT_REASONS = [
  'I spend too much time on Instagram',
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
  { key: 'privacy', title: 'Privacy Policy', url: 'https://instaclone.app/privacy' },
  { key: 'terms', title: 'Terms of Use', url: 'https://instaclone.app/terms' },
  { key: 'cookies', title: 'Cookies Policy', url: 'https://instaclone.app/cookies' },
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
