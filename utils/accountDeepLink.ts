/**
 * Account Settings links.
 *
 * One table maps every screen name to its path, and the helpers build and parse
 * the three prefixes the app answers to:
 *
 *   instaclone://settings/account
 *   https://instaclone.app/settings/account
 *   esogram://settings/account
 *
 * `parseAccountLink` is the account-level twin of `utils/deepLink.ts`: it
 * returns the screen name, the in-app path and the params, so a cold start, a
 * warm link and an in-app tap all open the same file route.
 *
 * The table is the same list as the brief's `linking.config.screens`, written
 * as data because Expo Router already maps the file tree (`app/settings/...`).
 */
import { APP_SCHEME, INSTAGRAM_DOMAIN, generateProfileLink } from '@/utils/deepLink';

/** Screen name -> path. `:username` is filled from the active account. */
export const ACCOUNT_LINK_SCREENS = {
  'account-settings': 'settings/account',
  'account-settings/profile': 'settings/account/profile',
  'account-settings/edit-profile': 'profile/:username/edit',
  'account-settings/personal': 'settings/account/personal-details',
  'account-settings/password': 'settings/account/password',
  'account-settings/security': 'settings/security',
  'account-settings/2fa': 'settings/security/2fa',
  'account-settings/login-activity': 'settings/security/login-activity',
  'account-settings/privacy': 'settings/privacy',
  'account-settings/blocked': 'settings/blocked',
  'account-settings/close-friends': 'settings/close-friends',
  'account-settings/notifications': 'settings/notifications',
  'account-settings/language': 'settings/language',
  'account-settings/theme': 'settings/theme',
  'account-settings/data': 'settings/data/download',
  'account-settings/deactivate': 'settings/account/deactivate',
  'account-settings/delete': 'settings/account/delete',
  'account-settings/switch': 'settings/account/switch',
  'account-settings/add': 'settings/account/add',
} as const;

export type AccountScreenName = keyof typeof ACCOUNT_LINK_SCREENS;

/** Fills `:username` and returns `instaclone://settings/...`. */
export function buildAccountLink(name: AccountScreenName, username = ''): string {
  const path = ACCOUNT_LINK_SCREENS[name].replace(':username', encodeURIComponent(username));
  return `${APP_SCHEME}${path}`;
}

/** The https form, for a button that someone can paste elsewhere. */
export function buildAccountWebLink(name: AccountScreenName, username = ''): string {
  const path = ACCOUNT_LINK_SCREENS[name].replace(':username', encodeURIComponent(username));
  return `${INSTAGRAM_DOMAIN}/${path}`;
}

/** https://instaclone.app/profile/:username — the Share Profile link. */
export function shareProfileLink(username: string): string {
  return generateProfileLink(username);
}

/** instaclone://profile/:username/edit — the Edit Profile deep link. */
export function editProfileLink(username: string): string {
  return `${APP_SCHEME}profile/${encodeURIComponent(username)}/edit`;
}

const PREFIXES = [
  'instaclone://',
  'https://instaclone.app/',
  'https://instaclone.app',
  'https://www.instaclone.app/',
  'esogram://',
];

export type ParsedAccountLink = {
  /** The screen from the table, when the path matches one exactly. */
  screen: AccountScreenName | null;
  /** Path to give `router.push`. */
  path: string;
  params: Record<string, string>;
};

function split(raw: string): { path: string; params: Record<string, string> } {
  const clean = raw.split('#')[0];
  const [pathPart, query = ''] = clean.split('?');
  const params: Record<string, string> = {};
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const [key, value = ''] = pair.split('=');
    if (key) params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
  }
  return { path: pathPart.replace(/^\/+|\/+$/g, ''), params };
}

/**
 * Reads an account link. Returns null for a foreign URL, so the browser can
 * keep it instead of the app opening a blank page.
 *
 *   instaclone://settings/account/password
 *     -> { screen: 'account-settings/password', path: '/settings/account/password' }
 *   instaclone://profile/alex_travels/edit
 *     -> { screen: 'account-settings/edit-profile', path: '/profile/alex_travels/edit',
 *          params: { username: 'alex_travels' } }
 */
export function parseAccountLink(url: string | null | undefined): ParsedAccountLink | null {
  if (!url) return null;
  const prefix = PREFIXES.find((candidate) =>
    url.trim().toLowerCase().startsWith(candidate.toLowerCase())
  );
  if (!prefix) return null;

  const { path, params } = split(url.trim().slice(prefix.length));
  if (!path) return { screen: 'account-settings', path: '/settings/account', params };

  // Profile edit keeps the handle in the path, because the route has a slot.
  const editMatch = /^profile\/([^/]+)\/edit$/.exec(path);
  if (editMatch) {
    return {
      screen: 'account-settings/edit-profile',
      path: `/profile/${encodeURIComponent(editMatch[1])}/edit`,
      params: { ...params, username: editMatch[1] },
    };
  }

  const parts = path.split('/');
  if (parts[0] !== 'settings') {
    return null;
  }

  const screen = (Object.keys(ACCOUNT_LINK_SCREENS) as AccountScreenName[]).find(
    (name) => ACCOUNT_LINK_SCREENS[name] === path
  );
  return { screen: screen ?? null, path: `/${path}`, params };
}

/** Every deep link the brief lists, for a test or a docs page. */
export const REQUIRED_ACCOUNT_LINKS: { label: string; url: string }[] = [
  { label: 'Account Settings', url: `${APP_SCHEME}settings/account` },
  { label: 'Edit Profile', url: `${APP_SCHEME}profile/alex_travels/edit` },
  { label: 'Personal details', url: `${APP_SCHEME}settings/account/personal-details` },
  { label: 'Change password', url: `${APP_SCHEME}settings/account/password` },
  { label: 'Two-factor auth', url: `${APP_SCHEME}settings/security/2fa` },
  { label: 'Blocked users', url: `${APP_SCHEME}settings/blocked` },
  { label: 'Delete account', url: `${APP_SCHEME}settings/account/delete` },
  { label: 'Account Settings on the web', url: `${INSTAGRAM_DOMAIN}/settings/account` },
  { label: 'Deactivate account', url: `${APP_SCHEME}settings/account/deactivate` },
  { label: 'Switch account', url: `${APP_SCHEME}settings/account/switch` },
  { label: 'Add account', url: `${APP_SCHEME}settings/account/add` },
  { label: 'Data download', url: `${APP_SCHEME}settings/data/download` },
  { label: 'Login activity', url: `${APP_SCHEME}settings/security/login-activity` },
  { label: 'Share profile', url: `${INSTAGRAM_DOMAIN}/profile/alex_travels` },
];
