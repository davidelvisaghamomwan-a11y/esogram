/**
 * Deep link parsing and building.
 *
 * Supported prefixes (also declared in `app.json`):
 *   esogram://profile/alex_travels
 *   esogram://profile/alex_travels            (the existing app scheme)
 *   https://esogram.app/profile/alex_travels  (universal link)
 *
 * `parseDeepLink` turns any of those into one of the app routes below, so
 * `app/_layout.tsx` can navigate from `Linking.getInitialURL()` (cold start)
 * and from `Linking.addEventListener('url')` (warm start).
 */

export const APP_DOMAIN = 'https://esogram.com';
export const APP_SCHEME = 'esogram://';

/** Every prefix the app answers to, longest first so `esogram://` wins over `esogram:`. */
export const LINK_PREFIXES = [
  'esogram://',
  'com.esogram.app://',
  'com.googleusercontent.apps.70074875481-77l4594e8trrg0tom175rk6gu44bksde://',
  'fb1898082017853289://',
  'https://esogram.com/',
  'https://esogram.com',
  'https://www.esogram.com/',
  'https://www.esogram.com',
  'https://esogram.app/',
  'https://esogram.app',
  'https://www.esogram.app/',
  'https://www.esogram.app',
  'https://esogram-fa6c6.firebaseapp.com/',
  'https://esogram-fa6c6.firebaseapp.com',
] as const;

/** Every top-level route in the app tree, used for file-route passthrough. */
const KNOWN_ROUTE_ROOTS = new Set([
  'about', 'account', 'ads', 'ai', 'audio', 'auth', 'broadcast', 'browser',
  'character', 'comments', 'create', 'create-flow', 'createaccount',
  'creator-studio', 'delete-account', 'design', 'direct', 'edit-profile',
  'email-verified', 'explore', 'family', 'feed', 'filters', 'finish-signup',
  'follow', 'forgot-password', 'gift', 'gifts', 'giphy', 'help', 'home',
  'invite', 'live', 'login', 'moderation', 'moderator', 'monetization', 'music',
  'notifications', 'onboarding', 'pay', 'permissions', 'post', 'premium',
  'privacy-policy', 'profile', 'redirect', 'reel', 'reels', 'report',
  'reset-password', 'search', 'settings', 'sheet', 'signup', 'story', 'studio',
  'subscriptions', 'tag-approval', 'terms-of-service', 'upload', 'username',
  'verify-email', 'vr',
]);

export const EMAIL_VERIFIED_PATH = '/email-verified';

export type DeepLinkRoute =
  | 'profile'
  | 'profile/edit'
  | 'profile/followers'
  | 'profile/followers/search'
  | 'profile/following'
  | 'profile/following/search'
  | 'profile/following/categories'
  | 'profile/mutual'
  | 'profile/close-friends'
  | 'profile/highlight'
  | 'profile/saved'
  | 'profile/saved/collection'
  | 'profile/archive'
  | 'profile/links'
  | 'profile/blocked'
  | 'profile/block'
  | 'profile/mute'
  | 'post'
  | 'post/comments'
  | 'post/likes'
  | 'post/share'
  | 'post/report'
  | 'post/video'
  | 'post/tags'
  | 'feed'
  | 'home'
  | 'create'
  | 'feed/saved'
  | 'story'
  | 'story/close-friends'
  | 'reels'
  | 'reels/saved'
  | 'reels/effects'
  | 'reel'
  | 'reel/comments'
  | 'reel/likes'
  | 'reel/share'
  | 'reel/report'
  | 'audio'
  | 'search'
  | 'search/results'
  | 'search/users'
  | 'search/tags'
  | 'search/places'
  | 'search/audio'
  | 'search/settings'
  | 'help'
  | 'help/report-problem'
  | 'help/terms'
  | 'help/guidelines'
  | 'help/article'
  | 'report'
  | 'settings'
  | 'settings/help'
  | 'settings/safety'
  | 'settings/blocked'
  | 'settings/muted'
  | 'settings/muted/stories'
  | 'settings/muted/posts'
  | 'settings/muted/messages'
  | 'settings/privacy/blocked'
  | 'settings/appeal'
  | 'settings/verified'
  | 'settings/verified/request'
  | 'settings/verified/subscribe'
  | 'settings/verified/status'
  | 'profile/verified'
  | 'hashtag'
  | 'location'
  | 'explore'
  | 'explore/search'
  | 'explore/search/people'
  | 'explore/search/tags'
  | 'explore/search/places'
  | 'explore/search/audio'
  | 'explore/tag'
  | 'explore/place'
  | 'explore/search-results'
  | 'explore/category'
  | 'explore/trending'
  | 'explore/people'
  | 'suggested'
  | 'suggested/feed'
  | 'suggested/profile'
  | 'suggested/all'
  | 'notifications'
  | 'notifications/follow-requests'
  | 'notifications/detail'
  | 'live'
  | 'create'
  | 'login'
  | 'signup'
  | 'suspended'
  | 'suspended/appeal'
  | 'suspended/status'
  | 'suspended/learn'
  | 'restricted'
  | 'restricted/learn'
  | 'settings/account-status'
  | 'settings/follow'
  | 'settings/suggested'
  | 'settings/close-friends'
  | 'settings/close-friends/add'
  | 'disabled'
  | 'disabled/appeal'
  | 'disabled/status'
  | 'disabled/learn'
  | 'deactivated'
  | 'deleted'
  | 'reactivate'
  | 'dm/inbox'
  | 'dm/thread'
  | 'dm/thread/info'
  | 'dm/thread/media'
  | 'dm/thread/theme'
  | 'dm/thread/voice'
  | 'dm/thread/gift'
  | 'dm/thread/gift-send'
  | 'dm/gift-shop'
  | 'dm/gift-history'
  | 'live/gift'
  | 'post/gift'
  | 'settings/gift'
  | 'dm/thread/poll'
  | 'dm/thread/poll-create'
  | 'dm/thread/question'
  | 'dm/thread/question-create'
  | 'dm/thread/quiz'
  | 'dm/thread/quiz-create'
  | 'dm/thread/stickers'
  | 'dm/thread/gifs'
  | 'dm/thread/emojis'
  | 'dm/thread/avatars'
  | 'dm/sticker-pack'
  | 'dm/sticker-packs'
  | 'settings/stickers'
  | 'settings/avatar/create'
  | 'dm/thread/voice-record'
  | 'dm/voice/history'
  | 'settings/voice'
  | 'dm/thread/wallpaper'
  | 'dm/thread/emoji'
  | 'dm/theme'
  | 'dm/wallpaper'
  | 'dm/emoji'
  | 'dm/thread/call'
  | 'dm/thread/group-call'
  | 'dm/call/incoming'
  | 'dm/call/history'
  | 'dm/user'
  | 'dm/new'
  | 'dm/archived'
  | 'dm/archived/thread'
  | 'dm/muted'
  | 'dm/pinned'
  | 'dm/forward'
  | 'dm/search'
  | 'dm/requests'
  | 'dm/requests/spam'
  | 'dm/requests/hidden'
  | 'dm/requests/blocked'
  | 'dm/request'
  | 'settings/message-requests'
  | 'settings/chats'
  | 'dm/group/create'
  | 'dm/settings'
  | 'dm/blocked'
  | 'notes'
  | 'notes/create'
  | 'notes/view'
  | 'notes/music'
  | 'music'
  | 'music/search'
  | 'music/saved'
  | 'filters'
  | 'filters/saved'
  | 'filters/effects'
  | 'filters/create'
  | 'filters/my'
  | 'filters/filter'
  | 'premium'
  | 'subscriptions'
  | 'subscription/creator'
  | 'giphy'
  | 'giphy/search'
  | 'giphy/gif'
  | 'ads'
  | 'ads/reward'
  | 'ads/settings'
  | 'ads/earnings'
  | 'gifts'
  | 'app';

export type DeepLink = {
  /** The route group that matched. */
  route: DeepLinkRoute;
  /** Path to give to `router.push`, with the query string kept. */
  path: string;
  /** Decoded params from the path and the query string. */
  params: Record<string, string>;
};

/** Splits `profile/alex_travels?tab=posts#top` into path and query parts. */
function splitUrl(url: string): { path: string; query: string } {
  const withoutHash = url.split('#')[0];
  const [path, query = ''] = withoutHash.split('?');
  return { path: path.replace(/\/+$/, ''), query };
}

function parseQuery(query: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const [rawKey, rawValue = ''] = pair.split('=');
    const key = decodeURIComponent(rawKey);
    if (key) params[key] = decodeURIComponent(rawValue.replace(/\+/g, ' '));
  }
  return params;
}

/** Finds mode/oobCode even when Firebase wraps the action link in a redirect URL. */
function findActionParams(params: Record<string, string>): { mode: string; oobCode: string } {
  const queue: Record<string, string>[] = [params];
  const seen = new Set<string>();
  let mode = '';
  let oobCode = '';
  while (queue.length && seen.size < 8) {
    const current = queue.shift()!;
    const key = Object.entries(current).sort().map(([k, v]) => `${k}=${v}`).join('&');
    if (seen.has(key)) continue;
    seen.add(key);
    if (!mode && current.mode) mode = current.mode.trim();
    if (!oobCode) oobCode = String(current.oobCode ?? current.code ?? '').trim();
    if (mode && oobCode) break;
    for (const nestedKey of ['link', 'deep_link_id', 'continueUrl']) {
      const nested = current[nestedKey];
      if (!nested) continue;
      const nestedIndex = nested.indexOf('?');
      const nestedHashIndex = nested.indexOf('#');
      const start = nestedIndex >= 0 ? nestedIndex + 1 : nestedHashIndex >= 0 ? nestedHashIndex + 1 : -1;
      if (start >= 0) queue.push(parseQuery(nested.slice(start)));
    }
  }
  return { mode, oobCode };
}

/** Removes the scheme or the https host. Returns null for an unknown prefix. */
export function stripLinkPrefix(url: string): string | null {
  for (const prefix of LINK_PREFIXES) {
    const next = url[prefix.length];
    if (url.toLowerCase().startsWith(prefix.toLowerCase()) &&
        (prefix.endsWith('/') || next === undefined || next === '?' || next === '#')) {
      return url.slice(prefix.length).replace(/^\/+/, '');
    }
  }
  return null;
}

/**
 * Parses a deep link into a route the app can open.
 *
 * Returns null when the URL is not ours (for example an https link to another
 * site), so the caller can leave it to the browser.
 */
export function parseDeepLink(url: string | null | undefined): DeepLink | null {
  if (!url) return null;
  const clean = url.trim();
  // Let the root URL use the normal sign-in/session restoration flow.
  if (/^https:\/\/(?:www\.)?esogram\.com\/?(?:[?#].*)?$/i.test(clean)) return null;
  const rest = stripLinkPrefix(clean);
  if (rest === null) return null;

  const { path, query } = splitUrl(rest);
  const params = parseQuery(query);
  const parts = path.split('/').filter(Boolean).map((part) => decodeURIComponent(part));

  /** Keeps any `?tab=` value on the profile path. */
  const withQuery = (base: string) => (query ? `${base}?${query}` : base);

  // Bare roots (`esogram://`, `esogram:///`) use normal session restoration.
  if (parts.length === 0) {
    return null;
  }

  // Firebase action links and OAuth handler returns.
  if (parts[0] === '__' && parts[1] === 'auth' && parts[2] === 'action') {
    const action = findActionParams(params);
    if (action.mode === 'resetPassword' || (!action.mode && action.oobCode)) {
      return { route: 'app', path: withQuery('/reset-password'), params };
    }
    if (action.mode === 'verifyEmail') {
      return { route: 'app', path: withQuery(EMAIL_VERIFIED_PATH), params };
    }
    return null;
  }
  if (parts[0] === '__' && parts[1] === 'auth' && (parts[2] === 'handler' || parts[2] === 'callback')) {
    return { route: 'app', path: withQuery('/auth/callback'), params };
  }

  /* The Home tab. `esogram://home` lands on /home; /feed is the alias. */
  if (parts[0] === 'home' && !parts[1]) {
    return { route: 'home', path: '/home', params };
  }

  /*
   * Settings. Nested paths keep every segment, because Account Settings has
   * real sub-pages:
   *
   *   /settings                      app/settings/index.tsx
   *   /settings/account              app/settings/account.tsx
   *   /settings/account/password     app/settings/account/password.tsx
   *   /settings/security/2fa         app/settings/security/2fa.tsx
   *   /settings/security/login-activity
   *   /settings/account/switch, /add, /deactivate, /delete
   *   /settings/data/download        app/settings/data/download.tsx
   *
   * The whole tail is joined, so a new sub-page needs no parser change.
   */
  /*
   * Help and Report. Both are file routes, so the link and the in-app tap open
   * the same screen:
   *
   *   /help/report-problem     app/help/report-problem.tsx
   *   /help/report             same form (short link)
   *   /help/terms              app/help/terms.tsx
   *   /help/guidelines         app/help/guidelines.tsx
   *   /help/article/:id        app/help/article/[id].tsx
   *   /help                    app/help/index.tsx
   *   /report/:type/:id        app/report/[type]/[id].tsx
   *
   *   esogram://report/post/123
   *   esogram://report/user/maya.films
   *   https://esogram.app/help/report-problem
   *
   * Each public Help URL keeps its own screen. Do not send the legal pages
   * to the Help settings list.
   */
  if (parts[0] === 'help') {
    if (parts[1] === 'report-problem' || parts[1] === 'report') {
      return { route: 'help/report-problem', path: withQuery('/help/report-problem'), params };
    }
    if (parts[1] === 'delete-account' && !parts[2]) {
      return { route: 'help', path: withQuery('/help/delete-account'), params };
    }
    if (parts[1] === 'terms' && !parts[2]) {
      return { route: 'help/terms', path: withQuery('/help/terms'), params };
    }
    if (parts[1] === 'guidelines' && !parts[2]) {
      return { route: 'help/guidelines', path: withQuery('/help/guidelines'), params };
    }
    if (parts[1] === 'article' && parts[2] && !parts[3]) {
      return {
        route: 'help/article',
        path: withQuery(`/help/article/${encodeURIComponent(parts[2])}`),
        params: { ...params, id: parts[2] },
      };
    }
    if (!parts[1]) {
      return { route: 'help', path: withQuery('/help'), params };
    }
    return { route: 'help', path: withQuery('/settings/help'), params };
  }

  if (parts[0] === 'report' && parts[1] && parts[2]) {
    const type = parts[1];
    if (['post', 'user', 'comment', 'reel', 'story', 'hashtag'].includes(type)) {
      return {
        route: 'report',
        path: withQuery(`/report/${type}/${encodeURIComponent(parts[2])}`),
        params: { ...params, type, id: parts[2] },
      };
    }
  }

  /*
   * Notes:
   *   /direct/notes         app/direct/notes/index.tsx
   *   /direct/notes/create  app/direct/notes/create.tsx
   *   esogram://direct/notes
   */
  if (parts[0] === 'notes') {
    if (parts[1] === 'create') {
      return { route: 'notes/create', path: withQuery('/direct/notes/create'), params };
    }
    if (parts[1] === 'music') {
      return { route: 'notes/music', path: withQuery('/direct/notes/music'), params };
    }
    if (parts[1]) {
      return {
        route: 'notes/view',
        path: withQuery(`/direct/notes/${encodeURIComponent(parts[1])}`),
        params: { ...params, username: parts[1] },
      };
    }
    return { route: 'notes', path: withQuery('/direct/notes'), params };
  }

  /*
   * Music library:
   *   /music          app/music/index.tsx
   *   /music/search   app/music/search.tsx
   *   /music/saved    app/music/saved.tsx
   */
  if (parts[0] === 'music') {
    if (parts[1] === 'search') return { route: 'music/search', path: withQuery('/music/search'), params };
    if (parts[1] === 'saved') return { route: 'music/saved', path: withQuery('/music/saved'), params };
    if (parts[1] === 'spotify') return { route: 'app', path: withQuery('/music/spotify'), params };
    return { route: 'music', path: withQuery('/music'), params };
  }

  /*
   * Filters:
   *   /filters            app/filters/index.tsx
   *   /filters/create     app/filters/create.tsx
   *   /filters/my         app/filters/my.tsx
   *   /filters/effects    app/filters/effects.tsx   (AR effect shelf)
   *   /filters/saved      app/filters/saved.tsx     (saved effects)
   *   /filters/:filterId  app/filters/[filterId].tsx
   */
  if (parts[0] === 'filters') {
    if (parts[1] === 'create') return { route: 'filters/create', path: '/filters/create', params };
    if (parts[1] === 'my') return { route: 'filters/my', path: '/filters/my', params };
    if (parts[1] === 'effects') return { route: 'filters/effects', path: '/filters/effects', params };
    if (parts[1] === 'saved') return { route: 'filters/saved', path: '/filters/saved', params };
    if (parts[1]) {
      return {
        route: 'filters/filter',
        path: `/filters/${encodeURIComponent(parts[1])}`,
        params: { ...params, filterId: parts[1] },
      };
    }
    return { route: 'filters', path: '/filters', params };
  }

  /*
   * Esogram Premium:
   *   /premium  app/premium.tsx → /settings/subscription
   *   esogram://premium
   * Keep the public URL routed through the app's single billing screen.
   */
  if (parts[0] === 'premium' && !parts[1]) {
    return { route: 'premium', path: withQuery('/premium'), params };
  }

  /*
   * Subscriptions:
   *   /subscriptions              app/subscriptions/index.tsx
   *   /subscriptions/:username    app/subscriptions/[username].tsx
   */
  if (parts[0] === 'subscriptions') {
    if (parts[1]) {
      return {
        route: 'subscription/creator',
        path: `/subscriptions/${encodeURIComponent(parts[1])}`,
        params: { ...params, username: parts[1] },
      };
    }
    return { route: 'subscriptions', path: '/subscriptions', params };
  }

  /*
   * GIPHY:
   *   /giphy            app/giphy/index.tsx
   *   /giphy/search     app/giphy/search.tsx
   *   /giphy/:gifId     app/giphy/[gifId].tsx
   */
  if (parts[0] === 'giphy') {
    if (!parts[1]) return { route: 'giphy', path: '/giphy', params };
    if (parts[1] === 'search') return { route: 'giphy/search', path: '/giphy/search', params };
    return {
      route: 'giphy/gif',
      path: `/giphy/${encodeURIComponent(parts[1])}`,
      params: { ...params, gifId: parts[1] },
    };
  }

  /* Gifts: /gifts → app/gifts/index.tsx; /gift/* → app/gift/* */
  if (parts[0] === 'gifts') {
    return { route: 'gifts', path: '/gifts', params };
  }
  if (parts[0] === 'gift') {
    if (!parts[1]) return { route: 'gifts', path: '/gifts', params };
    if (parts[1] === 'shop') return { route: 'dm/gift-shop', path: withQuery('/gift/shop'), params };
    if (parts[1] === 'history') return { route: 'dm/gift-history', path: withQuery('/gift/history'), params };
    const tail = parts.slice(1).map(encodeURIComponent).join('/');
    return { route: 'app', path: withQuery(`/gift/${tail}`), params: { ...params, giftId: parts[1] } };
  }

  /*
   * Ad center and its three screens:
   *
   *   /ads          app/ads/index.tsx
   *   /ads/reward   app/ads/reward.tsx
   *   /ads/settings app/ads/settings.tsx
   *   /ads/earnings app/ads/earnings.tsx
   */
  if (parts[0] === 'ads') {
    if (parts[1] === 'reward') return { route: 'ads/reward', path: withQuery('/ads/reward'), params };
    if (parts[1] === 'settings') return { route: 'ads/settings', path: '/ads/settings', params };
    if (parts[1] === 'earnings') return { route: 'ads/earnings', path: '/ads/earnings', params };
    if (parts[1] === 'checkin') return { route: 'app', path: withQuery('/ads/checkin'), params };
    if (parts[1] === 'watch') return { route: 'app', path: withQuery('/ads/watch'), params };
    return { route: 'ads', path: '/ads', params };
  }

  if (parts[0] === 'settings') {
    if (parts.length === 1) return { route: 'settings', path: '/settings', params };
    if (parts[1] === 'account-status') {
      return {
        route: 'settings/account-status',
        path: withQuery('/settings/account-status'),
        params,
      };
    }
    /*
     * Close Friends settings:
     *   /settings/close-friends       app/settings/close-friends.tsx
     *   /settings/close-friends/add   app/settings/close-friends/add.tsx
     *   esogram://settings/close-friends
     *   https://esogram.app/settings/close-friends
     */
    if (parts[1] === 'close-friends') {
      if (parts[2] === 'add') {
        return {
          route: 'settings/close-friends/add',
          path: '/settings/close-friends/add',
          params,
        };
      }
      return { route: 'settings/close-friends', path: '/settings/close-friends', params };
    }
    if (parts[1] === 'follow') {
      return { route: 'settings/follow', path: '/settings/follow', params };
    }
    /*
     * Message request settings:
     *   /settings/message-requests   app/settings/message-requests.tsx
     *   esogram://settings/message-requests
     */
    if (parts[1] === 'message-requests') {
      return { route: 'settings/message-requests', path: '/settings/message-requests', params };
    }
    /*
     * Chat organisation:
     *   /settings/chats   app/settings/chats.tsx
     *   esogram://settings/chats
     */
    if (parts[1] === 'chats') {
      return { route: 'settings/chats', path: '/settings/chats', params };
    }
    /*
     * Voice settings:
     *   /settings/voice   app/settings/voice.tsx
     *   esogram://settings/voice
     */
    if (parts[1] === 'voice') {
      return { route: 'settings/voice', path: '/settings/voice', params };
    }
    /*
     * Stickers and the avatar creator:
     *   /settings/stickers       app/settings/stickers.tsx
     *   /settings/avatar/create  app/settings/avatar/create.tsx
     */
    /*
     * Gift settings:
     *   /settings/gift   app/settings/gift.tsx
     *   esogram://settings/gift
     */
    if (parts[1] === 'gift') {
      return { route: 'settings/gift', path: '/settings/gift', params };
    }
    if (parts[1] === 'stickers') {
      return { route: 'settings/stickers', path: '/settings/stickers', params };
    }
    if (parts[1] === 'avatar' && parts[2] === 'create') {
      return { route: 'settings/avatar/create', path: '/settings/avatar/create', params };
    }
    if (parts[1] === 'suggested') {
      return { route: 'settings/suggested', path: '/settings/suggested', params };
    }

    /*
     * Safety pages parse as their own routes so a link knows where it lands:
     *
     *   /settings/help            app/settings/help.tsx
     *   /settings/safety          app/settings/safety.tsx
     *   /settings/blocked         app/settings/blocked.tsx
     *   /settings/appeal          app/settings/appeal.tsx
     *   /settings/account-status  app/settings/account-status.tsx
     */
    /*
     * Blocking defaults:
     *   /settings/privacy/blocked  app/settings/privacy/blocked.tsx
     *   esogram://settings/privacy/blocked
     * Checked before the general /settings/* fallback, so it keeps its route.
     */
    if (parts[1] === 'privacy' && parts[2] === 'blocked') {
      return {
        route: 'settings/privacy/blocked',
        path: '/settings/privacy/blocked',
        params,
      };
    }
    if (parts[1] === 'help') return { route: 'settings/help', path: '/settings/help', params };
    if (parts[1] === 'safety') return { route: 'settings/safety', path: '/settings/safety', params };
    /*
     * Muted accounts and its three sub-lists:
     *   /settings/muted            app/settings/muted.tsx
     *   /settings/muted/stories    app/settings/muted/stories.tsx
     *   /settings/muted/posts      app/settings/muted/posts.tsx
     *   /settings/muted/messages   app/settings/muted/messages.tsx
     */
    if (parts[1] === 'muted') {
      if (parts[2] === 'stories') {
        return { route: 'settings/muted/stories', path: '/settings/muted/stories', params };
      }
      if (parts[2] === 'posts') {
        return { route: 'settings/muted/posts', path: '/settings/muted/posts', params };
      }
      if (parts[2] === 'messages') {
        return { route: 'settings/muted/messages', path: '/settings/muted/messages', params };
      }
      return { route: 'settings/muted', path: '/settings/muted', params };
    }
    if (parts[1] === 'blocked') return { route: 'settings/blocked', path: '/settings/blocked', params };
    if (parts[1] === 'appeal') return { route: 'settings/appeal', path: '/settings/appeal', params };
    /*
     * Display settings, three names on purpose:
     *   /settings/display  esogram://settings/display
     *   /feed              esogram://feed (opens the Home tab)
     *   /profile/:username shareable, locked for a non-follower
     */
    if (parts[1] === 'display') return { route: 'settings', path: '/settings/display', params };

    /*
     * Meta Verified, four paths:
     *
     *   /settings/verified             app/settings/verified.tsx
     *   /settings/verified/request     app/settings/verified/request.tsx
     *   /settings/verified/subscribe   app/settings/verified/subscribe.tsx
     *   /settings/verified/status      app/settings/verified/status.tsx
     *
     * esogram://settings/verified/subscribe and the https form both parse
     * here, so a cold start and a warm link arrive at the same screen.
     */
    if (parts[1] === 'verified') {
      const sub = parts[2];
      const path = sub
        ? `/settings/verified/${sub}`
        : '/settings/verified';
      const route: DeepLinkRoute =
        sub === 'request'
          ? 'settings/verified/request'
          : sub === 'subscribe'
            ? 'settings/verified/subscribe'
            : sub === 'status'
              ? 'settings/verified/status'
              : 'settings/verified';
      return { route, path: withQuery(path), params };
    }

    return { route: 'settings', path: withQuery(`/settings/${parts.slice(1).join('/')}`), params };
  }

  /*
   * Feed and post sub-screens. Each path is a file route, so a cold start and
   * a warm link open the same screen:
   *
   *   /feed                    app/feed.tsx
   *   /feed/saved              app/feed/saved.tsx
   *   /post/:postId            app/post/[postId].tsx
   *   /post/:postId/comments   app/post/[postId]/comments.tsx
   *   /post/:postId/likes      app/post/[postId]/likes.tsx
   *   /post/:postId/share      app/post/[postId]/share.tsx
   *   /post/:postId/report     app/post/[postId]/report.tsx
   */
  /*
   * The Home tab lives at /home. `esogram://feed` and `/feed` are the
   * Instagram-style aliases, so they point straight at the tab instead of a
   * redirect screen. `/feed/saved` stays its own stack screen.
   */
  if (parts[0] === 'feed') {
    if (parts[1] === 'saved') {
      return { route: 'feed/saved', path: '/feed/saved', params };
    }
    /*
     * Suggested in Feed:
     *   /feed/suggested    app/feed/suggested.tsx
     *   esogram://feed/suggested
     */
    if (parts[1] === 'suggested') {
      return { route: 'suggested/feed', path: '/feed/suggested', params };
    }
    return { route: 'feed', path: '/home', params };
  }

  if (parts[0] === 'post' && parts[1]) {
    const postId = parts[1];
    const sub = parts[2];
    /* Gifts under a post: esogram://post/123/gift -> app/post/[postId]/gift.tsx */
    if (sub === 'gift') {
      return {
        route: 'post/gift',
        path: withQuery(`/post/${encodeURIComponent(postId)}/gift`),
        params: { ...params, postId },
      };
    }
    /*
     * Comments under a post:
     *
     *   /post/:id/comments                  app/post/[postId]/comments.tsx
     *   /post/:id/comments/:cid/replies     app/post/[postId]/comments/[commentId]/replies.tsx
     *   /post/:id/comment-settings          app/post/[postId]/comment-settings.tsx
     *
     * The replies path is checked first, because it has four segments.
     */
    if (sub === 'comments' && parts[3] && parts[4] === 'replies') {
      return {
        route: 'post/comments',
        path: withQuery(`/post/${postId}/comments/${parts[3]}/replies`),
        params: { ...params, postId, commentId: parts[3] },
      };
    }
    if (sub === 'comment-settings') {
      return {
        route: 'post/comments',
        path: withQuery(`/post/${postId}/comment-settings`),
        params: { ...params, postId },
      };
    }
    /*
     * Tagged people:
     *   /post/:postId/tags   app/post/[postId]/tags.tsx
     *   esogram://post/123/tags
     */
    if (sub === 'tags') {
      return {
        route: 'post/tags',
        path: withQuery(`/post/${postId}/tags`),
        params: { ...params, postId },
      };
    }
    if (sub === 'comments' || sub === 'likes' || sub === 'share' || sub === 'report') {
      return {
        route: `post/${sub}` as DeepLinkRoute,
        path: withQuery(`/post/${postId}/${sub}`),
        params: { ...params, postId },
      };
    }
    /*
     * Video post:
     *   /post/:postId/video   app/post/[postId]/video.tsx
     *   esogram://post/123/video
     * The screen reads the card the feed cached, then auto-plays it.
     */
    if (sub === 'video') {
      return {
        route: 'post/video',
        path: withQuery(`/post/${postId}/video`),
        params: { ...params, postId },
      };
    }
    const tail = parts.slice(2).map(encodeURIComponent).join('/');
    return {
      route: 'post',
      path: withQuery(`/post/${encodeURIComponent(postId)}${tail ? `/${tail}` : ''}`),
      params: { ...params, postId },
    };
  }

  /*
   * Comment actions by id:
   *
   *   /comments/:commentId/likes    app/comments/[commentId]/likes.tsx
   *   /comments/:commentId/report   app/comments/[commentId]/report.tsx
   */
  if (parts[0] === 'comments' && parts[1] && (parts[2] === 'likes' || parts[2] === 'report')) {
    return {
      route: 'post/comments',
      path: withQuery(`/comments/${parts[1]}/${parts[2]}`),
      params: { ...params, commentId: parts[1] },
    };
  }

  /*
   * Reels. Every path below is a file route:
   *
   *   /reels                     app/reels/index.tsx
   *   /reels/saved               app/reels/saved.tsx
   *   /reels/audio/:audioId      app/reels/audio/[audioId].tsx
   *   /reels/effects/:effectId   app/reels/effects/[effectId].tsx
   *   /reel/:reelId              app/reel/[reelId].tsx
   *   /reel/:reelId/comments     app/reel/[reelId]/comments.tsx
   *   /reel/:reelId/likes        app/reel/[reelId]/likes.tsx
   *   /reel/:reelId/share        app/reel/[reelId]/share.tsx
   *   /reel/:reelId/report       app/reel/[reelId]/report.tsx
   */
  if (parts[0] === 'reels') {
    if (parts[1] === 'saved') {
      return { route: 'reels/saved', path: '/reels/saved', params };
    }
    // Must come before the `/reels` fallback below.
    if (parts[1] === 'audio' && parts[2]) {
      return {
        route: 'audio',
        path: withQuery(`/reels/audio/${parts[2]}`),
        params: { ...params, audioId: parts[2] },
      };
    }
    if (parts[1] === 'effects' && parts[2]) {
      return {
        route: 'reels/effects',
        path: withQuery(`/reels/effects/${parts[2]}`),
        params: { ...params, effectId: parts[2] },
      };
    }
    return { route: 'reels', path: '/reels', params };
  }

  if (parts[0] === 'reel' && parts[1]) {
    const reelId = parts[1];
    const sub = parts[2];
    if (sub === 'comments' || sub === 'likes' || sub === 'share' || sub === 'report') {
      return {
        route: `reel/${sub}` as DeepLinkRoute,
        path: withQuery(`/reel/${reelId}/${sub}`),
        params: { ...params, reelId },
      };
    }
    const tail = parts.slice(2).map(encodeURIComponent).join('/');
    return {
      route: 'reel',
      path: withQuery(`/reel/${encodeURIComponent(reelId)}${tail ? `/${tail}` : ''}`),
      params: { ...params, reelId },
    };
  }

  if (parts[0] === 'audio' && parts[1]) {
    return { route: 'audio', path: withQuery(`/audio/${parts[1]}`), params: { ...params, audioId: parts[1] } };
  }

  /*
   * Create flow. The media picker adds nested routes, so they are matched
   * before the flat step names:
   *
   *   /create/story/picker    app/create/story/picker.tsx
   *   /create/reel/picker     app/create/reel/picker.tsx
   *   /create/post/picker     app/create/post/picker.tsx
   *   /create/camera          app/create/camera.tsx
   *   /create/albums          app/create/albums.tsx
   *   /create/preview/:id     app/create/preview/[mediaId].tsx
   */
  /*
   * Create is an action, not a tab. The bare link opens the Create sheet over
   * Home; /create/post, /create/reel, /create/story and /live/go keep their own
   * screens.
   */
  if (parts[0] === 'create' && !parts[1]) {
    return { route: 'create', path: '/create', params };
  }

  if (parts[0] === 'create' && parts[1]) {
    if (parts[1] === 'preview' && parts[2]) {
      return {
        route: 'create',
        path: withQuery(`/create/preview/${parts[2]}`),
        params: { ...params, mediaId: parts[2] },
      };
    }
    if ((parts[1] === 'story' || parts[1] === 'reel' || parts[1] === 'post') && parts[2] === 'picker') {
      return {
        route: 'create',
        path: withQuery(`/create/${parts[1]}/picker`),
        params: { ...params, kind: parts[1] },
      };
    }
    const tail = parts.slice(1).map(encodeURIComponent).join('/');
    return {
      route: 'create',
      path: withQuery(`/create/${tail}`),
      params: { ...params, kind: parts[1] },
    };
  }

  /*
   * Explore. Every path is a file route, so the deep link and the in-app tap
   * open the same screen:
   *
   *   /explore                     app/explore.tsx
   *   /explore/search              app/explore/search.tsx
   *   /explore/search/:query       app/explore/search/[query].tsx
   *   /explore/tags/:tag           app/explore/tags/[tag].tsx
   *   /explore/hashtag/:tag        app/explore/hashtag/[tag].tsx
   *   /explore/location/:id        app/explore/location/[locationId].tsx
   *   /explore/category/:id        app/explore/category/[categoryId].tsx
   *   /explore/trending            app/explore/trending.tsx
   *   /explore/people              app/explore/people.tsx
   */
  /*
   * Standalone Search. Every path is a file route under `app/search/`:
   *
   *   /search                 app/search.tsx
   *   /search/:query          app/search/[query].tsx
   *   /search/users/:query    app/search/users/[query].tsx
   *   /search/tags/:query     app/search/tags/[query].tsx
   *   /search/places/:query   app/search/places/[query].tsx
   *   /search/audio/:query    app/search/audio/[query].tsx
   *   /search/settings        app/search/settings.tsx
   *
   * The fixed groups are checked before the generic query, so "tags" is never
   * mistaken for a search for the word "tags".
   */
  if (parts[0] === 'search') {
    const segment = parts[1];
    if (!segment) {
      // `esogram://search?q=travel` opens the results, not an empty field.
      if (params.q) {
        return {
          route: 'search/results',
          path: withQuery(`/search/${params.q}`),
          params: { ...params, query: params.q },
        };
      }
      return { route: 'search', path: withQuery('/search'), params };
    }
    if (segment === 'settings') {
      return { route: 'search/settings', path: withQuery('/search/settings'), params };
    }
    if (segment === 'users' && parts[2]) {
      return {
        route: 'search/users',
        path: withQuery(`/search/users/${parts[2]}`),
        params: { ...params, query: parts[2] },
      };
    }
    if (segment === 'tags' && parts[2]) {
      return {
        route: 'search/tags',
        path: withQuery(`/search/tags/${parts[2]}`),
        params: { ...params, query: parts[2] },
      };
    }
    if (segment === 'places' && parts[2]) {
      return {
        route: 'search/places',
        path: withQuery(`/search/places/${parts[2]}`),
        params: { ...params, query: parts[2] },
      };
    }
    if (segment === 'audio' && parts[2]) {
      return {
        route: 'search/audio',
        path: withQuery(`/search/audio/${parts[2]}`),
        params: { ...params, query: parts[2] },
      };
    }
    return {
      route: 'search/results',
      path: withQuery(`/search/${segment}`),
      params: { ...params, query: segment },
    };
  }

  if (parts[0] === 'explore') {
    if (!parts[1]) {
      return { route: 'explore', path: withQuery('/explore'), params };
    }
    if (parts[1] === 'search') {
      /*
       * The four tab pages are real routes, so they are checked before the
       * generic query path. A search for the word "places" now opens the
       * Places tab instead of a result page with that word.
       *
       *   /explore/search/people   app/explore/search/people.tsx
       *   /explore/search/tags     app/explore/search/tags.tsx
       *   /explore/search/places   app/explore/search/places.tsx
       *   /explore/search/audio    app/explore/search/audio.tsx
       */
      const group = parts[2];
      const groupRoute: DeepLinkRoute | null =
        group === 'people'
          ? 'explore/search/people'
          : group === 'tags'
            ? 'explore/search/tags'
            : group === 'places'
              ? 'explore/search/places'
              : group === 'audio'
                ? 'explore/search/audio'
                : null;
      if (groupRoute && group) {
        return {
          route: groupRoute,
          path: withQuery(`/explore/search/${group}`),
          params: { ...params, tab: group === 'people' ? 'accounts' : group },
        };
      }
      if (parts[2]) {
        return {
          route: 'explore/search-results',
          path: withQuery(`/explore/search/${parts[2]}`),
          params: { ...params, query: parts[2] },
        };
      }
      return { route: 'explore/search', path: withQuery('/explore/search'), params };
    }
    /*
     * Hashtag page, short path:
     *   /explore/tag/napoli    app/explore/tag/[tag].tsx
     *   esogram://explore/tag/napoli
     */
    if (parts[1] === 'tag' && parts[2]) {
      return {
        route: 'explore/tag',
        path: withQuery(`/explore/tag/${parts[2]}`),
        params: { ...params, tag: parts[2] },
      };
    }
    /*
     * Place page and its map:
     *   /explore/place/:placeId        app/explore/place/[placeId]/index.tsx
     *   /explore/place/:placeId/map    app/explore/place/[placeId]/map.tsx
     */
    if (parts[1] === 'place' && parts[2]) {
      if (parts[3] === 'map') {
        return {
          route: 'explore/place',
          path: withQuery(`/explore/place/${parts[2]}/map`),
          params: { ...params, placeId: parts[2] },
        };
      }
      return {
        route: 'explore/place',
        path: withQuery(`/explore/place/${parts[2]}`),
        params: { ...params, placeId: parts[2] },
      };
    }
    if (parts[1] === 'hashtag' && parts[2]) {
      return {
        route: 'hashtag',
        path: withQuery(`/explore/hashtag/${parts[2]}`),
        params: { ...params, tag: parts[2] },
      };
    }
    // Instagram's own hashtag links use explore/tags/:tag. Both paths work.
    if (parts[1] === 'tags' && parts[2]) {
      return {
        route: 'hashtag',
        path: withQuery(`/explore/tags/${parts[2]}`),
        params: { ...params, tag: parts[2] },
      };
    }
    if (parts[1] === 'location' && parts[2]) {
      // /explore/location/nearby is a fixed screen, not a place id.
      if (parts[2] === 'nearby' && !parts[3]) {
        return {
          route: 'location',
          path: withQuery('/explore/location/nearby'),
          params,
        };
      }
      // /explore/location/:id/map opens the full-screen map.
      if (parts[3] === 'map') {
        return {
          route: 'location',
          path: withQuery(`/explore/location/${parts[2]}/map`),
          params: { ...params, locationId: parts[2] },
        };
      }
      return {
        route: 'location',
        path: withQuery(`/explore/location/${parts[2]}`),
        params: { ...params, locationId: parts[2] },
      };
    }
    if (parts[1] === 'category' && parts[2]) {
      return {
        route: 'explore/category',
        path: withQuery(`/explore/category/${parts[2]}`),
        params: { ...params, categoryId: parts[2] },
      };
    }
    if (parts[1] === 'trending') {
      return { route: 'explore/trending', path: withQuery('/explore/trending'), params };
    }
    if (parts[1] === 'people') {
      if (parts[2] === 'all') {
        return { route: 'suggested/all', path: '/explore/people/all', params };
      }
      return { route: 'suggested', path: withQuery('/explore/people'), params };
    }
  }

  /*
   * Stories. Every path is a file route under `app/story/`:
   *
   *   /story/camera      app/story/camera.tsx       esogram://story/camera (redirects to the Create picker)
   *   /story/drafts      app/story/drafts.tsx       esogram://story/drafts
   *   /story/settings    app/story/settings.tsx     esogram://story/settings
   *   /story/viewers/:id app/story/viewers/[storyId].tsx (redirects to /story/:id/viewers)
   *   /story/:username   app/story/[username].tsx   esogram://story/alex_travels
   *   /story/:storyId    app/story/[username].tsx   esogram://story/123
   *
   * The last two are the same shape: the viewer resolves the segment as a
   * story id first, then as a username.
   */
  if (parts[0] === 'story' && parts[1]) {
    const segment = parts[1];
    /*
     * Owner-only viewer routes. The id may also be a handle, exactly like
     * /story/:id. Each one is a file route, so a cold start works:
     *   /story/123/viewers   app/story/[username]/viewers.tsx
     *   /story/123/likes     app/story/[username]/likes.tsx
     *   /story/123/replies   app/story/[username]/replies.tsx
     *   /story/123/insights  app/story/[username]/insights.tsx
     */
    if (parts[2] && ['viewers', 'likes', 'replies', 'insights'].includes(parts[2])) {
      return {
        route: 'story',
        path: withQuery(`/story/${encodeURIComponent(segment)}/${parts[2]}`),
        params: { ...params, storyId: segment, username: segment },
      };
    }
    /*
     * Close Friends stories:
     *   /story/close-friends   app/story/close-friends.tsx
     *   esogram://story/close-friends
     * Checked before the generic handle, so "close-friends" never opens a profile.
     */
    if (segment === 'close-friends') {
      return { route: 'story/close-friends', path: '/story/close-friends', params };
    }
    if (segment === 'editor') {
      // Old Story editor links now open the Create picker in Story mode.
      return {
        route: 'story',
        path: '/create-flow/gallery?mode=story',
        params: { ...params, mode: 'story' },
      };
    }
    if (segment === 'camera' || segment === 'drafts' || segment === 'settings' || segment === 'tag-people') {
      return {
        route: 'story',
        path: withQuery(`/story/${segment}`),
        params,
      };
    }
    if (segment === 'viewers') {
      return {
        route: 'story',
        path: withQuery(`/story/viewers/${parts[2] ?? ''}`.replace(/\/$/, '')),
        params: { ...params, storyId: parts[2] ?? params.storyId ?? '' },
      };
    }
    const tail = parts.slice(1).map(encodeURIComponent).join('/');
    return {
      route: 'story',
      path: withQuery(`/story/${tail}`),
      params: { ...params, storyId: segment, username: segment },
    };
  }
  // /story with no segment is a cold start on the camera, not a blank screen.
  if (parts[0] === 'story') {
    return { route: 'story', path: '/story/camera', params };
  }

  /*
   * Suspended and restricted accounts. A suspension blocks all normal routes;
   * a restriction leaves browsing on. Keep these before the legacy disabled
   * block so /account/suspended never falls into that page.
   */
  if (parts[0] === 'account' && parts[1] === 'suspended') {
    if (parts[2] === 'appeal') {
      return { route: 'suspended/appeal', path: withQuery('/account/suspended/appeal'), params };
    }
    if (parts[2] === 'status') {
      return { route: 'suspended/status', path: withQuery('/account/suspended/status'), params };
    }
    if (parts[2] === 'learn') {
      return { route: 'suspended/learn', path: withQuery('/account/suspended/learn'), params };
    }
    return { route: 'suspended', path: withQuery('/account/suspended'), params };
  }

  if (parts[0] === 'account' && parts[1] === 'restricted') {
    if (parts[2] === 'learn') {
      return { route: 'restricted/learn', path: withQuery('/account/restricted/learn'), params };
    }
    return { route: 'restricted', path: withQuery('/account/restricted'), params };
  }

  /*
   * Disabled account. The root guard sends every other route here when the
   * account is blocked:
   *
   *   /account/disabled          app/account/disabled.tsx
   *   /account/disabled/appeal   app/account/disabled/appeal.tsx
   *   /account/disabled/status   app/account/disabled/status.tsx
   *   /account/disabled/learn    app/account/disabled/learn.tsx
   *
   * `?type=permanent|suspended|self` previews another state on the main page.
   */
  if (parts[0] === 'account' && parts[1] === 'disabled') {
    if (parts[2] === 'appeal') {
      return { route: 'disabled/appeal', path: withQuery('/account/disabled/appeal'), params };
    }
    if (parts[2] === 'status') {
      return { route: 'disabled/status', path: withQuery('/account/disabled/status'), params };
    }
    if (parts[2] === 'learn') {
      return { route: 'disabled/learn', path: withQuery('/account/disabled/learn'), params };
    }
    return { route: 'disabled', path: withQuery('/account/disabled'), params };
  }

  /*
   * Deleted / deactivated account. The root guard only lets these routes run
   * while the account is blocked:
   *
   *   /account/deactivated   app/account/deactivated.tsx
   *   /account/deleted       app/account/deleted.tsx   (?type=permanent)
   *   /account/reactivate    app/account/reactivate.tsx
   *
   * The settings forms parse through the general /settings tail below.
   */
  if (parts[0] === 'account' && parts[1] === 'deactivated') {
    return { route: 'deactivated', path: withQuery('/account/deactivated'), params };
  }
  if (parts[0] === 'account' && parts[1] === 'deleted') {
    return { route: 'deleted', path: withQuery('/account/deleted'), params };
  }
  if (parts[0] === 'account' && parts[1] === 'reactivate') {
    return { route: 'reactivate', path: withQuery('/account/reactivate'), params };
  }

  if (parts[0] === 'login') {
    return { route: 'login', path: withQuery('/login'), params };
  }

  if (parts[0] === 'signup') {
    return { route: 'signup', path: withQuery('/signup'), params };
  }

  /*
   * Activity. All three paths are file routes:
   *   /notifications                 app/notifications.tsx
   *   /notifications/follow-requests app/notifications/follow-requests.tsx
   *   /notifications/:id             app/notifications/[notificationId].tsx
   * The static path is checked first, so "follow-requests" is never an id.
   */
  if (parts[0] === 'notifications') {
    if (!parts[1]) {
      return { route: 'notifications', path: withQuery('/notifications'), params };
    }
    if (parts[1] === 'follow-requests') {
      // /notifications/follow-requests/:requestId opens one request.
      if (parts[2]) {
        return {
          route: 'notifications/follow-requests',
          path: withQuery(`/notifications/follow-requests/${encodeURIComponent(parts[2])}`),
          params: { ...params, requestId: parts[2] },
        };
      }
      return {
        route: 'notifications/follow-requests',
        path: withQuery('/notifications/follow-requests'),
        params,
      };
    }
    return {
      route: 'notifications/detail',
      path: withQuery(`/notifications/${parts[1]}`),
      params: { ...params, notificationId: parts[1] },
    };
  }

  /*
   * Live. The static screens are checked before the id, so "go" is never an
   * id. Every path below is a file route:
   *
   *   /live/go                     app/live/go.tsx
   *   /live/schedule               app/live/schedule.tsx
   *   /live/archive                app/live/archive.tsx
   *   /live/:liveId                app/live/[liveId].tsx
   *   /live/:liveId/comments       app/live/[liveId]/comments.tsx
   *   /live/:liveId/gifts          app/live/[liveId]/gifts.tsx
   *
   * An old `/live/:username` link still opens: the room resolves a handle to
   * the seeded live, or shows "This live has ended".
   */
  if (parts[0] === 'live') {
    if (!parts[1]) {
      return { route: 'live', path: withQuery('/live/schedule'), params };
    }
    if (parts[1] === 'go') {
      return { route: 'live', path: withQuery('/live/go'), params };
    }
    if (parts[1] === 'schedule') {
      return { route: 'live', path: withQuery('/live/schedule'), params };
    }
    if (parts[1] === 'archive') {
      return { route: 'live', path: withQuery('/live/archive'), params };
    }
    if (parts[1] === 'history') {
      if (parts[2]) {
        return {
          route: 'app',
          path: withQuery(`/live/history/${encodeURIComponent(parts[2])}`),
          params: { ...params, liveId: parts[2] },
        };
      }
      return { route: 'app', path: withQuery('/live/history'), params };
    }
    const liveId = parts[1];
    const tail = parts.slice(2).map(encodeURIComponent).join('/');
    /* Gifts during a stream: esogram://live/123/gift -> app/live/[liveId]/gift/index.tsx */
    if (parts[2] === 'gift') {
      return {
        route: 'live/gift',
        path: withQuery(`/live/${encodeURIComponent(liveId)}/${tail}`),
        params: { ...params, liveId },
      };
    }
    if (parts[2] === 'comments' || parts[2] === 'gifts') {
      return {
        route: 'live',
        path: withQuery(`/live/${encodeURIComponent(liveId)}/${tail}`),
        params: { ...params, liveId },
      };
    }
    if (tail) {
      return {
        route: 'app',
        path: withQuery(`/live/${encodeURIComponent(liveId)}/${tail}`),
        params: { ...params, liveId },
      };
    }
    return {
      route: 'live',
      path: withQuery(`/live/${encodeURIComponent(liveId)}`),
      params: { ...params, liveId, username: liveId },
    };
  }

  /*
   * Direct messages. Every path below is also a file route under `app/direct/`,
   * so a cold start, a warm link and a tap all land on the same screen.
   *
   *   /direct/inbox                     app/direct/inbox.tsx
   *   /direct/search                    app/direct/search.tsx
   *   /direct/new                       app/direct/new.tsx
   *   /direct/requests                  app/direct/requests.tsx
   *   /direct/requests/:threadId        app/direct/requests/[threadId].tsx
   *   /direct/forward/:messageId        app/direct/forward/[messageId].tsx
   *   /direct/group/create              app/direct/group/create.tsx
   *   /direct/settings                  app/direct/settings.tsx
   *   /direct/t/:threadId               app/direct/t/[threadId]/index.tsx
   *   /direct/t/:threadId/info          app/direct/t/[threadId]/info.tsx
   *   /direct/t/:threadId/media         app/direct/t/[threadId]/media.tsx
   *   /direct/t/:threadId/call/audio    app/direct/t/[threadId]/call/audio.tsx
   *   /direct/t/:threadId/call/video    app/direct/t/[threadId]/call/video.tsx
   *   /direct/:username                 app/direct/[username].tsx
   */
  if (parts[0] === 'direct') {
    const rest = parts.slice(1);
    if (rest.length === 0 || rest[0] === 'inbox') {
      return { route: 'dm/inbox', path: '/direct/inbox', params };
    }
    /*
     * Notes row:
     *   /direct/notes          app/direct/notes/index.tsx
     *   /direct/notes/create   app/direct/notes/create.tsx
     */
    if (rest[0] === 'notes') {
      if (rest[1] === 'create') {
        return { route: 'notes/create', path: withQuery('/direct/notes/create'), params };
      }
      if (rest[1] === 'music') {
        return { route: 'notes/music', path: withQuery('/direct/notes/music'), params };
      }
      if (rest[1]) {
        return {
          route: 'notes/view',
          path: withQuery(`/direct/notes/${encodeURIComponent(rest[1])}`),
          params: { ...params, username: rest[1] },
        };
      }
      return { route: 'notes', path: withQuery('/direct/notes'), params };
    }
    if (rest[0] === 'search') {
      return { route: 'dm/search', path: withQuery('/direct/search'), params };
    }
    if (rest[0] === 'new') {
      return { route: 'dm/new', path: withQuery('/direct/new'), params };
    }
    /*
     * Organisation:
     *   /direct/archived            app/direct/archived.tsx
     *   /direct/archived/t/:id      app/direct/archived/t/[threadId].tsx
     *   /direct/muted               app/direct/muted.tsx
     *   /direct/pinned              app/direct/pinned.tsx
     */
    if (rest[0] === 'archived') {
      if (rest[1] === 't' && rest[2]) {
        return {
          route: 'dm/archived/thread',
          path: withQuery(`/direct/archived/t/${encodeURIComponent(rest[2])}`),
          params: { ...params, threadId: rest[2] },
        };
      }
      return { route: 'dm/archived', path: withQuery('/direct/archived'), params };
    }
    if (rest[0] === 'muted') {
      return { route: 'dm/muted', path: withQuery('/direct/muted'), params };
    }
    if (rest[0] === 'pinned') {
      return { route: 'dm/pinned', path: withQuery('/direct/pinned'), params };
    }
    /*
     * Theme / wallpaper / emoji without a chat in the path. They open on your
     * most recent chat:
     *   /direct/theme      esogram://direct/theme
     *   /direct/wallpaper  esogram://direct/wallpaper
     *   /direct/emoji      esogram://direct/emoji
     */
    /*
     * Voice history:
     *   /direct/voice/history   app/direct/voice/history.tsx
     */
    /*
     * Sticker packs:
     *   /direct/stickers/pack/:packId  app/direct/stickers/pack/[packId].tsx
     *   /direct/stickers/packs         app/direct/stickers/packs.tsx
     *   esogram://direct/stickers/pack/456
     */
    /*
     * The gift shop and history:
     *   /gift/shop      app/gift/shop.tsx
     *   /gift/history   app/gift/history.tsx
     *   esogram://gift/shop
     */
    if (rest[0] === 'gift' && rest[1] === 'shop') {
      return { route: 'dm/gift-shop', path: '/gift/shop', params };
    }
    if (rest[0] === 'gift' && rest[1] === 'history') {
      return { route: 'dm/gift-history', path: '/gift/history', params };
    }
    if (rest[0] === 'stickers' && rest[1] === 'pack' && rest[2]) {
      return {
        route: 'dm/sticker-pack',
        path: `/direct/stickers/pack/${encodeURIComponent(rest[2])}`,
        params: { ...params, packId: rest[2] },
      };
    }
    if (rest[0] === 'stickers' && rest[1] === 'packs') {
      return { route: 'dm/sticker-packs', path: '/direct/stickers/packs', params };
    }
    if (rest[0] === 'voice' && rest[1] === 'history') {
      return { route: 'dm/voice/history', path: withQuery('/direct/voice/history'), params };
    }
    if (rest[0] === 'theme' && !rest[1]) {
      return { route: 'dm/theme', path: withQuery('/direct/theme'), params };
    }
    if (rest[0] === 'wallpaper' && !rest[1]) {
      return { route: 'dm/wallpaper', path: withQuery('/direct/wallpaper'), params };
    }
    if (rest[0] === 'emoji' && !rest[1]) {
      return { route: 'dm/emoji', path: withQuery('/direct/emoji'), params };
    }
    /*
     * Forward one message:
     *   /direct/forward/:messageId   app/direct/forward/[messageId].tsx
     *   esogram://direct/forward/456
     */
    if (rest[0] === 'forward' && rest[1]) {
      return {
        route: 'dm/forward',
        path: `/direct/forward/${encodeURIComponent(rest[1])}`,
        params: { ...params, messageId: rest[1] },
      };
    }
    /*
     * Blocked conversation:
     *   /direct/blocked/:username   app/direct/blocked/[username].tsx
     *   esogram://direct/blocked/alex_travels
     * The screen shows the history, a disabled input and an Unblock action.
     */
    if (rest[0] === 'blocked' && rest[1]) {
      return {
        route: 'dm/blocked',
        path: `/direct/blocked/${encodeURIComponent(rest[1])}`,
        params: { ...params, username: rest[1] },
      };
    }
    if (rest[0] === 'settings') {
      return { route: 'dm/settings', path: '/direct/settings', params };
    }
    /*
     * Calls:
     *   /direct/call/history        app/direct/call/history.tsx
     *   /direct/call/incoming/:id   app/direct/call/incoming/[callId].tsx
     */
    if (rest[0] === 'call' && rest[1] === 'history') {
      return { route: 'dm/call/history', path: '/direct/call/history', params };
    }
    if (rest[0] === 'call' && rest[1] === 'incoming' && rest[2]) {
      return {
        route: 'dm/call/incoming',
        path: `/direct/call/incoming/${encodeURIComponent(rest[2])}`,
        params: { ...params, callId: rest[2] },
      };
    }
    if (rest[0] === 'group' && rest[1] === 'create') {
      return { route: 'dm/group/create', path: withQuery('/direct/group/create'), params };
    }
    if (rest[0] === 'requests') {
      /*
       * The three pre-set views. They must come before the :threadId branch,
       * or "spam" would be read as a thread id.
       *
       *   /direct/requests/spam      app/direct/requests/spam.tsx
       *   /direct/requests/hidden    app/direct/requests/hidden.tsx
       *   /direct/requests/blocked   app/direct/requests/blocked.tsx
       */
      if (rest[1] === 'spam') {
        return { route: 'dm/requests/spam', path: withQuery('/direct/requests/spam'), params };
      }
      if (rest[1] === 'hidden') {
        return { route: 'dm/requests/hidden', path: withQuery('/direct/requests/hidden'), params };
      }
      if (rest[1] === 'blocked') {
        return { route: 'dm/requests/blocked', path: '/direct/requests/blocked', params };
      }
      if (rest[1]) {
        return {
          route: 'dm/request',
          path: withQuery(`/direct/requests/${rest[1]}`),
          params: { ...params, threadId: rest[1] },
        };
      }
      return { route: 'dm/requests', path: '/direct/requests', params };
    }
    if (rest[0] === 't' && rest[1]) {
      const threadId = rest[1];
      const base = `/direct/t/${threadId}`;
      if (rest[2] === 'info') {
        return { route: 'dm/thread/info', path: withQuery(`${base}/info`), params: { ...params, threadId } };
      }
      if (rest[2] === 'media') {
        return { route: 'dm/thread/media', path: withQuery(`${base}/media`), params: { ...params, threadId } };
      }
      /*
       * Chat theme, wallpaper and quick reaction:
       *   /direct/t/:id/theme      app/direct/t/[threadId]/theme.tsx
       *   /direct/t/:id/wallpaper  app/direct/t/[threadId]/wallpaper.tsx
       *   /direct/t/:id/emoji      app/direct/t/[threadId]/emoji.tsx
       */
      /*
       * Voice messages:
       *   /direct/t/:id/voice/:messageId  app/direct/t/[threadId]/voice/[messageId].tsx
       *   /direct/t/:id/voice/record      app/direct/t/[threadId]/voice/record.tsx
       */
      /*
       * The picker tabs as links. Each opens the chat with `?picker=`:
       *   /direct/t/:id/stickers   app/direct/t/[threadId]/stickers.tsx
       *   /direct/t/:id/gifs       app/direct/t/[threadId]/gifs.tsx
       *   /direct/t/:id/emojis     app/direct/t/[threadId]/emojis.tsx
       *   /direct/t/:id/avatars    app/direct/t/[threadId]/avatars.tsx
       */
      /*
       * Polls, questions and quizzes:
       *   /direct/t/:id/poll/:pollId          app/direct/t/[threadId]/poll/[pollId].tsx
       *   /direct/t/:id/poll/create           app/direct/t/[threadId]/poll/create.tsx
       *   /direct/t/:id/question/:questionId  app/direct/t/[threadId]/question/[questionId].tsx
       *   /direct/t/:id/question/create       app/direct/t/[threadId]/question/create.tsx
       *   /direct/t/:id/quiz/:quizId          app/direct/t/[threadId]/quiz/[quizId].tsx
       *   /direct/t/:id/quiz/create           app/direct/t/[threadId]/quiz/create.tsx
       */
      /*
       * Gifts in a chat:
       *   /direct/t/:id/gift/:giftId  app/direct/t/[threadId]/gift/[giftId].tsx
       *   /direct/t/:id/gift/send     app/direct/t/[threadId]/gift/send.tsx
       */
      if (rest[2] === 'gift' && rest[3] === 'send') {
        return {
          route: 'dm/thread/gift-send',
          path: `${base}/gift/send`,
          params: { ...params, threadId },
        };
      }
      if (rest[2] === 'gift' && rest[3]) {
        return {
          route: 'dm/thread/gift',
          path: `${base}/gift/${encodeURIComponent(rest[3])}`,
          params: { ...params, threadId, giftId: rest[3] },
        };
      }
      if (rest[2] === 'poll' && rest[3] === 'create') {
        return {
          route: 'dm/thread/poll-create',
          path: `${base}/poll/create`,
          params: { ...params, threadId },
        };
      }
      if (rest[2] === 'poll' && rest[3]) {
        return {
          route: 'dm/thread/poll',
          path: `${base}/poll/${encodeURIComponent(rest[3])}`,
          params: { ...params, threadId, pollId: rest[3] },
        };
      }
      if (rest[2] === 'question' && rest[3] === 'create') {
        return {
          route: 'dm/thread/question-create',
          path: `${base}/question/create`,
          params: { ...params, threadId },
        };
      }
      if (rest[2] === 'question' && rest[3]) {
        return {
          route: 'dm/thread/question',
          path: `${base}/question/${encodeURIComponent(rest[3])}`,
          params: { ...params, threadId, questionId: rest[3] },
        };
      }
      if (rest[2] === 'quiz' && rest[3] === 'create') {
        return {
          route: 'dm/thread/quiz-create',
          path: `${base}/quiz/create`,
          params: { ...params, threadId },
        };
      }
      if (rest[2] === 'quiz' && rest[3]) {
        return {
          route: 'dm/thread/quiz',
          path: `${base}/quiz/${encodeURIComponent(rest[3])}`,
          params: { ...params, threadId, quizId: rest[3] },
        };
      }
      if (rest[2] === 'stickers' || rest[2] === 'gifs' || rest[2] === 'emojis' || rest[2] === 'avatars') {
        return {
          route: `dm/thread/${rest[2]}` as DeepLinkRoute,
          path: `${base}/${rest[2]}`,
          params: { ...params, threadId },
        };
      }
      if (rest[2] === 'voice' && rest[3] === 'record') {
        return {
          route: 'dm/thread/voice-record',
          path: withQuery(`${base}/voice/record`),
          params: { ...params, threadId },
        };
      }
      if (rest[2] === 'voice' && rest[3]) {
        return {
          route: 'dm/thread/voice',
          path: withQuery(`${base}/voice/${encodeURIComponent(rest[3])}`),
          params: { ...params, threadId, messageId: rest[3] },
        };
      }
      if (rest[2] === 'theme') {
        return { route: 'dm/thread/theme', path: withQuery(`${base}/theme`), params: { ...params, threadId } };
      }
      if (rest[2] === 'wallpaper') {
        return {
          route: 'dm/thread/wallpaper',
          path: withQuery(`${base}/wallpaper`),
          params: { ...params, threadId },
        };
      }
      if (rest[2] === 'emoji') {
        return { route: 'dm/thread/emoji', path: withQuery(`${base}/emoji`), params: { ...params, threadId } };
      }
      if (rest[2] === 'call' && (rest[3] === 'audio' || rest[3] === 'video')) {
        return {
          route: 'dm/thread/call',
          path: withQuery(`${base}/call/${rest[3]}`),
          params: { ...params, threadId, mode: rest[3] },
        };
      }
      if (rest[2] === 'call' && rest[3] === 'group') {
        return {
          route: 'dm/thread/group-call',
          path: withQuery(`${base}/call/group`),
          params: { ...params, threadId, mode: 'group' },
        };
      }
      return { route: 'dm/thread', path: withQuery(base), params: { ...params, threadId } };
    }
    if (rest[0] === 'call' && rest[1] === 'ended') {
      return { route: 'app', path: withQuery('/direct/call/ended'), params };
    }
    if (rest[0]) {
      const tail = rest.map(encodeURIComponent).join('/');
      return {
        route: rest.length > 1 ? 'app' : 'dm/user',
        path: `/direct/${tail}`,
        params: { ...params, username: rest[0] },
      };
    }
  }

  /*
   * Short highlight links:
   *   /profile/highlight/create          app/profile/highlight/create.tsx
   *   /profile/highlight/edit/:id        app/profile/highlight/edit/[highlightId].tsx
   */
  if (parts[0] === 'profile' && parts[1] === 'highlight' && parts[2] === 'create') {
    return { route: 'profile/highlight', path: '/profile/highlight/create', params };
  }
  if (parts[0] === 'profile' && parts[1] === 'highlight' && parts[2] === 'edit' && parts[3]) {
    return {
      route: 'profile/highlight',
      path: `/profile/highlight/edit/${parts[3]}`,
      params: { ...params, highlightId: parts[3] },
    };
  }

  if (parts[0] === 'profile' && !parts[1]) {
    return { route: 'profile', path: withQuery('/profile'), params };
  }

  if (parts[0] === 'profile' && parts[1]) {
    const username = parts[1];
    const baseParams = { ...params, username };

    // profile/:username/highlight/:highlightId
    if (parts[2] === 'highlight') {
      if (parts[3] === 'create') {
        return { route: 'profile/highlight', path: `/profile/${username}/highlight/create`, params: baseParams };
      }
      if (parts[3] === 'edit' && parts[4]) {
        return {
          route: 'profile/highlight',
          path: `/profile/${username}/highlight/edit/${parts[4]}`,
          params: { ...baseParams, id: parts[4] },
        };
      }
      if (parts[3]) {
        return {
          route: 'profile/highlight',
          path: `/profile/${username}/highlight/${parts[3]}`,
          params: { ...baseParams, highlightId: parts[3] },
        };
      }
    }

    /*
     * Blocked profile preview:
     *   /profile/:username/blocked  app/profile/[username]/blocked.tsx
     * Reached from the Blocked accounts row. The normal profile keeps showing
     * "User not found", so the block stays private to the owner.
     */
    /*
     * Mutual followers:
     *   /profile/:username/mutual   app/profile/[username]/mutual.tsx
     *   esogram://profile/alex_travels/mutual
     */
    if (parts[2] === 'mutual') {
      return {
        route: 'profile/mutual',
        path: `/profile/${encodeURIComponent(username)}/mutual`,
        params: baseParams,
      };
    }
    /*
     * Profile Close Friends (owner only):
     *   /profile/:username/close-friends   app/profile/[username]/close-friends.tsx
     *   esogram://profile/alex_travels/close-friends
     */
    if (parts[2] === 'close-friends') {
      return {
        route: 'profile/close-friends',
        path: `/profile/${encodeURIComponent(username)}/close-friends`,
        params: baseParams,
      };
    }
    /*
     * Suggested on a profile:
     *   /profile/:username/suggested   app/profile/[username]/suggested.tsx
     *   esogram://profile/alex_travels/suggested
     */
    if (parts[2] === 'suggested') {
      return {
        route: 'suggested/profile',
        path: `/profile/${encodeURIComponent(username)}/suggested`,
        params: baseParams,
      };
    }
    if (parts[2] === 'blocked') {
      return {
        route: 'profile/blocked',
        path: `/profile/${encodeURIComponent(username)}/blocked`,
        params: baseParams,
      };
    }
    /*
     * Block and mute action pages:
     *   /profile/:username/block   app/profile/[username]/block.tsx
     *   /profile/:username/mute    app/profile/[username]/mute.tsx
     */
    if (parts[2] === 'block') {
      return {
        route: 'profile/block',
        path: `/profile/${encodeURIComponent(username)}/block`,
        params: baseParams,
      };
    }
    if (parts[2] === 'mute') {
      return {
        route: 'profile/mute',
        path: `/profile/${encodeURIComponent(username)}/mute`,
        params: baseParams,
      };
    }
    /*
     * Tagged tab:
     *   /profile/:username/tagged  app/profile/[username]/index.tsx?tab=tagged
     *   esogram://profile/alex_travels/tagged
     * The profile screen reads `tab` and opens the Tagged grid.
     */
    if (parts[2] === 'tagged') {
      return {
        route: 'profile',
        path: `/profile/${encodeURIComponent(username)}?tab=tagged`,
        params: { ...baseParams, tab: 'tagged' },
      };
    }
    if (parts[2] === 'edit') {
      return { route: 'profile/edit', path: `/profile/${username}/edit`, params: baseParams };
    }
    if (parts[2] === 'followers') {
      if (parts[3] === 'search') {
        return {
          route: 'profile/followers/search',
          path: withQuery(`/profile/${encodeURIComponent(username)}/followers/search`),
          params: baseParams,
        };
      }
      return {
        route: 'profile/followers',
        path: `/profile/${encodeURIComponent(username)}/followers`,
        params: baseParams,
      };
    }
    if (parts[2] === 'following') {
      if (parts[3] === 'search') {
        return {
          route: 'profile/following/search',
          path: withQuery(`/profile/${encodeURIComponent(username)}/following/search`),
          params: baseParams,
        };
      }
      if (parts[3] === 'categories') {
        return {
          route: 'profile/following/categories',
          path: `/profile/${encodeURIComponent(username)}/following/categories`,
          params: baseParams,
        };
      }
      return {
        route: 'profile/following',
        path: withQuery(`/profile/${encodeURIComponent(username)}/following`),
        params: baseParams,
      };
    }
    if (parts[2] === 'saved') {
      if (parts[3] === 'collection' && parts[4]) {
        return {
          route: 'profile/saved/collection',
          path: `/profile/${username}/saved/collection/${parts[4]}`,
          params: { ...baseParams, collectionId: parts[4] },
        };
      }
      return { route: 'profile/saved', path: `/profile/${username}/saved`, params: baseParams };
    }
    if (parts[2] === 'archive') {
      if (parts[3] === 'stories') {
        return {
          route: 'profile/archive',
          path: `/profile/${username}/archive/stories`,
          params: baseParams,
        };
      }
      return { route: 'profile/archive', path: `/profile/${username}/archive`, params: baseParams };
    }
    if (parts[2] === 'links') {
      return { route: 'profile/links', path: `/profile/${username}/links`, params: baseParams };
    }
    /*
     * Badge details:
     *   /profile/:username/verified  app/profile/[username]/verified.tsx
     *   esogram://profile/alex_travels/verified
     * A tapped tick opens the in-app sheet; this route is the shareable page.
     */
    if (parts[2] === 'verified') {
      return {
        route: 'profile/verified',
        path: `/profile/${encodeURIComponent(username)}/verified`,
        params: baseParams,
      };
    }
    if (!parts[2]) {
      return { route: 'profile', path: withQuery(`/profile/${username}`), params: baseParams };
    }
  }

  // Any other file route in the app tree opens through Expo Router.
  if (KNOWN_ROUTE_ROOTS.has(parts[0])) {
    const appPath = `/${parts.map(encodeURIComponent).join('/')}`;
    return { route: 'app', path: withQuery(appPath), params };
  }

  // Unknown path under our prefix: leave it to the browser.
  return null;
}

/** https://esogram.app/profile/alex_travels — used by every Share button. */
export function generateProfileLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}`;
}

/** https://esogram.app/profile/alex_travels/followers */
export function generateFollowersLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/followers`;
}

/** https://esogram.app/profile/alex_travels/following */
export function generateFollowingLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/following`;
}

/** https://esogram.app/profile/alex_travels/followers/search */
export function generateFollowersSearchLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/followers/search`;
}

/** https://esogram.app/profile/alex_travels/following/categories */
export function generateFollowingCategoriesLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/following/categories`;
}

/** https://esogram.app/profile/alex_travels/mutual */
export function generateMutualLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/mutual`;
}

/** https://esogram.app/settings/close-friends */
export function generateCloseFriendsLink(): string {
  return `${APP_DOMAIN}/settings/close-friends`;
}

/** https://esogram.app/profile/alex_travels/close-friends (owner only) */
export function generateProfileCloseFriendsLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/close-friends`;
}

/** https://esogram.app/settings/close-friends/add */
export function generateAddCloseFriendsLink(): string {
  return `${APP_DOMAIN}/settings/close-friends/add`;
}

/** https://esogram.app/story/close-friends */
export function generateCloseFriendsStoryLink(): string {
  return `${APP_DOMAIN}/story/close-friends`;
}

/** https://esogram.app/profile/alex_travels/verified — a shareable badge page. */
export function generateVerifiedBadgeLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/verified`;
}

/** https://esogram.app/post/123 */
export function generatePostLink(postId: string): string {
  return `${APP_DOMAIN}/post/${encodeURIComponent(postId)}`;
}

/** https://esogram.app/reel/456 */
export function generateReelLink(reelId: string): string {
  return `${APP_DOMAIN}/reel/${encodeURIComponent(reelId)}`;
}

/** https://esogram.app/reel/456/comments — a comment link in a DM. */
export function generateReelCommentsLink(reelId: string): string {
  return `${APP_DOMAIN}/reel/${encodeURIComponent(reelId)}/comments`;
}

/** https://esogram.app/explore — the wall. */
export function generateExploreLink(): string {
  return `${APP_DOMAIN}/explore`;
}

/** https://esogram.app/explore/search — the search screen. */
export function generateExploreSearchLink(): string {
  return `${APP_DOMAIN}/explore/search`;
}

/** https://esogram.app/explore/search/travel — a shareable result page. */
export function generateSearchLink(query: string): string {
  return `${APP_DOMAIN}/explore/search/${encodeURIComponent(query)}`;
}

/** https://esogram.app/explore/tags/travel — the hashtag share link. */
export function generateHashtagLink(tag: string): string {
  return `${APP_DOMAIN}/explore/tags/${encodeURIComponent(tag.replace(/^#/, ''))}`;
}

/** https://esogram.app/explore/location/lagos — the place share link. */
export function generateLocationLink(locationId: string): string {
  return `${APP_DOMAIN}/explore/location/${encodeURIComponent(locationId)}`;
}

/** https://esogram.app/explore/tag/napoli — the brief's short tag link. */
export function generateTagLink(tag: string): string {
  return `${APP_DOMAIN}/explore/tag/${encodeURIComponent(tag.replace(/^#/, ''))}`;
}

/** https://esogram.app/explore/place/naples — the brief's place link. */
export function generatePlaceLink(placeId: string): string {
  return `${APP_DOMAIN}/explore/place/${encodeURIComponent(placeId)}`;
}

/** https://esogram.app/explore/place/naples/map */
export function generatePlaceMapLink(placeId: string): string {
  return `${APP_DOMAIN}/explore/place/${encodeURIComponent(placeId)}/map`;
}

/** https://esogram.app/explore/search/people?q=alex — one tab, linkable. */
export function generateSearchTabLink(
  group: 'people' | 'tags' | 'places' | 'audio',
  query: string
): string {
  const base = `${APP_DOMAIN}/explore/search/${group}`;
  return query ? `${base}?q=${encodeURIComponent(query)}` : base;
}

/** https://esogram.app/explore/category/food */
export function generateCategoryLink(categoryId: string): string {
  return `${APP_DOMAIN}/explore/category/${encodeURIComponent(categoryId)}`;
}

/** https://esogram.app/explore/trending */
export function generateTrendingLink(): string {
  return `${APP_DOMAIN}/explore/trending`;
}

/** https://esogram.app/explore/people — Discover People. */
export function generatePeopleLink(): string {
  return `${APP_DOMAIN}/explore/people`;
}

/** https://esogram.app/explore/people — the suggested route name. */
export function generateSuggestedLink(): string {
  return `${APP_DOMAIN}/explore/people`;
}

/** https://esogram.app/explore/people/all */
export function generateSuggestedAllLink(): string {
  return `${APP_DOMAIN}/explore/people/all`;
}

/** https://esogram.app/feed/suggested */
export function generateSuggestedFeedLink(): string {
  return `${APP_DOMAIN}/feed/suggested`;
}

/** https://esogram.app/profile/alex_travels/suggested */
export function generateSuggestedProfileLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/suggested`;
}

/** https://esogram.app/settings/suggested */
export function generateSuggestedSettingsLink(): string {
  return `${APP_DOMAIN}/settings/suggested`;
}

/** https://esogram.app/reels/audio/:audioId — the audio page. */
export function generateAudioLink(audioId: string): string {
  return `${APP_DOMAIN}/reels/audio/${encodeURIComponent(audioId)}`;
}

/** https://esogram.app/reels/effects/:effectId — the effect page. */
export function generateEffectLink(effectId: string): string {
  return `${APP_DOMAIN}/reels/effects/${encodeURIComponent(effectId)}`;
}

export type DisabledLinkType = 'main' | 'appeal' | 'status' | 'learn';

/** esogram://account/disabled or https://esogram.app/account/disabled */
export function generateDisabledLink(type: DisabledLinkType = 'main'): string {
  return type === 'main'
    ? `${APP_DOMAIN}/account/disabled`
    : `${APP_DOMAIN}/account/disabled/${type}`;
}

/** esogram://account/disabled?type=permanent — a preview of another state. */
export function generateDisabledPreviewLink(type: 'temporary' | 'permanent' | 'suspended' | 'self'): string {
  return `${APP_DOMAIN}/account/disabled?type=${encodeURIComponent(type)}`;
}

export type SuspendedLinkType = 'main' | 'appeal' | 'status' | 'learn';

/** esogram://account/suspended or https://esogram.app/account/suspended */
export function generateSuspendedLink(type: SuspendedLinkType = 'main'): string {
  return type === 'main'
    ? `${APP_DOMAIN}/account/suspended`
    : `${APP_DOMAIN}/account/suspended/${type}`;
}

/** esogram://account/suspended?type=permanent */
export function generatePermanentSuspensionLink(): string {
  return `${APP_DOMAIN}/account/suspended?type=permanent`;
}

/** esogram://account/restricted or /account/restricted/learn */
export function generateRestrictedLink(type: 'main' | 'learn' = 'main'): string {
  return type === 'main'
    ? `${APP_DOMAIN}/account/restricted`
    : `${APP_DOMAIN}/account/restricted/learn`;
}

/** esogram://settings/account-status */
export function generateAccountStatusLink(): string {
  return `${APP_DOMAIN}/settings/account-status`;
}

export type DeletedAccountLinkType = 'deactivated' | 'deleted' | 'reactivate' | 'signup';

/**
 * esogram://account/deactivated
 * esogram://account/deleted
 * esogram://account/reactivate?username=alex_travels
 * esogram://signup
 * `https://esogram.app/...` uses the same paths.
 */
export function generateDeletedAccountLink(
  type: DeletedAccountLinkType = 'deactivated',
  username?: string
): string {
  const base = type === 'signup' ? `${APP_DOMAIN}/signup` : `${APP_DOMAIN}/account/${type}`;
  if (!username) return base;
  return `${base}?username=${encodeURIComponent(username)}`;
}

/** The settings forms: /settings/account/deactivate and /delete. */
export function generateAccountSettingsLink(type: 'deactivate' | 'delete'): string {
  return `${APP_DOMAIN}/settings/account/${type}`;
}

/** /settings/data/download — the archive page before deletion. */
export function generateDataDownloadLink(): string {
  return `${APP_DOMAIN}/settings/data/download`;
}

/** https://esogram.app/direct/notes/alex_travels */
/** https://esogram.app/direct/t/123/call/video */
export function generateCallLink(threadId: string, mode: 'audio' | 'video' | 'group' = 'video'): string {
  return `${APP_DOMAIN}/direct/t/${encodeURIComponent(threadId)}/call/${mode}`;
}

/** https://esogram.app/direct/call/incoming/456 */
export function generateIncomingCallLink(callId: string): string {
  return `${APP_DOMAIN}/direct/call/incoming/${encodeURIComponent(callId)}`;
}

export function generateNoteLink(username: string): string {
  return `${APP_DOMAIN}/direct/notes/${encodeURIComponent(username)}`;
}

/** https://esogram.app/profile/alex_travels/saved/collection/travel */
export function generateCollectionLink(username: string, collectionId: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/saved/collection/${encodeURIComponent(collectionId)}`;
}

/** https://esogram.app/profile/alex_travels/highlight/travel */
export function generateHighlightLink(username: string, highlightId: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/highlight/${encodeURIComponent(highlightId)}`;
}

/** https://esogram.app/story/:storyId — the Share Story link. */
export function generateStoryLink(storyId: string): string {
  return `${APP_DOMAIN}/story/${encodeURIComponent(storyId)}`;
}

/** https://esogram.app/story/:username — a profile's live story. */
export function generateStoryUserLink(username: string): string {
  return `${APP_DOMAIN}/story/${encodeURIComponent(username)}`;
}

/** esogram://story/camera — opens the camera tab from anywhere. */
export function generateStoryCameraLink(): string {
  return `${APP_SCHEME}story/camera`;
}

/** https://esogram.app/profile/alex_travels/archive/stories */
export function generateStoryArchiveLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/archive/stories`;
}

/** https://esogram.app/profile/alex_travels/links */
export function generateLinkInBioLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/links`;
}

/** https://esogram.app/direct/inbox — the DM inbox share link. */
export function generateDmInboxLink(): string {
  return `${APP_DOMAIN}/direct/inbox`;
}

/** https://esogram.app/direct/forward/456 — forward one message. */
export function generateForwardLink(messageId: string): string {
  return `${APP_DOMAIN}/direct/forward/${encodeURIComponent(messageId)}`;
}

/** https://esogram.app/direct/t/:threadId — used by "share conversation". */
export function generateThreadLink(threadId: string): string {
  return `${APP_DOMAIN}/direct/t/${encodeURIComponent(threadId)}`;
}

/** https://esogram.app/direct/:username — opens or starts a chat. */
export function generateDirectUserLink(username: string): string {
  return `${APP_DOMAIN}/direct/${encodeURIComponent(username)}`;
}

/** Every step of the create flow, in the order the user sees it. */
export type CreateLinkType =
  | 'post'
  | 'reel'
  | 'story'
  | 'live'
  | 'select'
  | 'edit'
  | 'caption'
  | 'tag-people'
  | 'add-location'
  | 'add-music'
  | 'advanced-settings'
  | 'drafts';

/**
 * https://esogram.app/create/select — used by the draft share sheet.
 * `esogram://create/select` opens the same route on the device.
 */
export function generateCreateLink(type: CreateLinkType = 'post'): string {
  return `${APP_DOMAIN}/create/${type}`;
}

/**
 * Reads a create deep link and returns the route plus its params.
 *
 *   esogram://create/caption?kind=reel -> { path: '/create/caption?kind=reel', ... }
 *   https://esogram.app/create/drafts     -> { path: '/create/drafts', ... }
 */
export function parseCreateLink(
  url: string | null | undefined
): { path: string; params: Record<string, string> } | null {
  const parsed = parseDeepLink(url);
  if (!parsed || parsed.route !== 'create') return null;
  return { path: parsed.path, params: parsed.params };
}

/* -------------------------------------------------------------------------- */
/* Blocked + Muted links                                                      */
/* -------------------------------------------------------------------------- */

/** https://esogram.app/settings/blocked */
export function generateBlockedLink(): string {
  return `${APP_DOMAIN}/settings/blocked`;
}

/** https://esogram.app/settings/muted */
export function generateMutedLink(): string {
  return `${APP_DOMAIN}/settings/muted`;
}

/** https://esogram.app/settings/muted/stories */
export function generateMutedStoriesLink(): string {
  return `${APP_DOMAIN}/settings/muted/stories`;
}

/** https://esogram.app/settings/muted/posts */
export function generateMutedPostsLink(): string {
  return `${APP_DOMAIN}/settings/muted/posts`;
}

/** https://esogram.app/settings/muted/messages */
export function generateMutedMessagesLink(): string {
  return `${APP_DOMAIN}/settings/muted/messages`;
}

/** https://esogram.app/profile/alex_travels/block */
export function generateBlockUserLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/block`;
}

/** https://esogram.app/profile/alex_travels/mute */
export function generateMuteUserLink(username: string): string {
  return `${APP_DOMAIN}/profile/${encodeURIComponent(username)}/mute`;
}
