/**
 * Deep link parsing and building.
 *
 * Supported prefixes (also declared in `app.json`):
 *   instaclone://profile/alex_travels
 *   esogram://profile/alex_travels            (the existing app scheme)
 *   https://instaclone.app/profile/alex_travels  (universal link)
 *
 * `parseDeepLink` turns any of those into one of the app routes below, so
 * `app/_layout.tsx` can navigate from `Linking.getInitialURL()` (cold start)
 * and from `Linking.addEventListener('url')` (warm start).
 */

export const INSTAGRAM_DOMAIN = 'https://instaclone.app';
export const APP_SCHEME = 'instaclone://';

/** Every prefix the app answers to, longest first so `esogram://` wins over `esogram:`. */
export const LINK_PREFIXES = [
  'instaclone://',
  'https://instaclone.app/',
  'https://instaclone.app',
  'https://www.instaclone.app/',
  'esogram://',
] as const;

export type DeepLinkRoute =
  | 'profile'
  | 'profile/edit'
  | 'profile/followers'
  | 'profile/following'
  | 'profile/highlight'
  | 'profile/saved'
  | 'profile/saved/collection'
  | 'profile/archive'
  | 'profile/links'
  | 'profile/blocked'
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
  | 'report'
  | 'settings'
  | 'settings/help'
  | 'settings/safety'
  | 'settings/blocked'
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
  | 'explore/search-results'
  | 'explore/category'
  | 'explore/trending'
  | 'explore/people'
  | 'notifications'
  | 'notifications/follow-requests'
  | 'notifications/detail'
  | 'live'
  | 'create'
  | 'login'
  | 'signup'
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
  | 'dm/thread/call'
  | 'dm/thread/group-call'
  | 'dm/call/incoming'
  | 'dm/call/history'
  | 'dm/user'
  | 'dm/new'
  | 'dm/search'
  | 'dm/requests'
  | 'dm/request'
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
  | 'subscriptions'
  | 'subscription/creator'
  | 'gifts'
  | 'threads/share';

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

/** Removes the scheme or the https host. Returns null for an unknown prefix. */
function stripPrefix(url: string): string | null {
  for (const prefix of LINK_PREFIXES) {
    if (url.toLowerCase().startsWith(prefix.toLowerCase())) {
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
  const rest = stripPrefix(url.trim());
  if (rest === null) return null;

  const { path, query } = splitUrl(rest);
  const params = parseQuery(query);
  const parts = path.split('/').filter(Boolean).map((part) => decodeURIComponent(part));

  /** Keeps any `?tab=` value on the profile path. */
  const withQuery = (base: string) => (query ? `${base}?${query}` : base);

  if (parts.length === 0) {
    return { route: 'profile', path: '/profile', params };
  }

  /* The Home tab. `instaclone://home` lands on /home; /feed is the alias. */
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
   *   /settings/account/personal-details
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
   *   /report/:type/:id        app/report/[type]/[id].tsx
   *
   *   instaclone://report/post/123
   *   instaclone://report/user/maya.films
   *   https://instaclone.app/help/report-problem
   */
  if (parts[0] === 'help') {
    if (parts[1] === 'report-problem' || parts[1] === 'report') {
      return { route: 'help/report-problem', path: withQuery('/help/report-problem'), params };
    }
    return { route: 'help', path: withQuery('/settings/help'), params };
  }

  if (parts[0] === 'report' && parts[1] && parts[2]) {
    const type = parts[1];
    if (['post', 'user', 'comment', 'reel', 'story'].includes(type)) {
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
   *   instaclone://direct/notes
   */
  if (parts[0] === 'notes') {
    return { route: 'notes', path: withQuery('/direct/notes'), params };
  }

  /*
   * Music library:
   *   /music          app/music/index.tsx
   *   /music/search   app/music/search.tsx
   *   /music/saved    app/music/saved.tsx
   */
  if (parts[0] === 'music') {
    if (parts[1] === 'search') return { route: 'music/search', path: '/music/search', params };
    if (parts[1] === 'saved') return { route: 'music/saved', path: '/music/saved', params };
    return { route: 'music', path: '/music', params };
  }

  /*
   * Filters / effects:
   *   /filters        app/filters/index.tsx
   *   /filters/saved  app/filters/saved.tsx
   */
  if (parts[0] === 'filters') {
    if (parts[1] === 'saved') return { route: 'filters/saved', path: '/filters/saved', params };
    return { route: 'filters', path: '/filters', params };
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

  /* Gifts: /gifts → app/gifts/index.tsx */
  if (parts[0] === 'gifts') {
    return { route: 'gifts', path: '/gifts', params };
  }

  /*
   * Threads share:
   *   /threads/share/:postId → app/threads/share/[postId].tsx
   */
  if (parts[0] === 'threads' && parts[1] === 'share' && parts[2]) {
    return {
      route: 'threads/share',
      path: `/threads/share/${encodeURIComponent(parts[2])}`,
      params: { ...params, postId: parts[2] },
    };
  }

  if (parts[0] === 'settings') {
    if (parts.length === 1) return { route: 'settings', path: '/settings', params };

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
     *   instaclone://settings/privacy/blocked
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
    if (parts[1] === 'blocked') return { route: 'settings/blocked', path: '/settings/blocked', params };
    if (parts[1] === 'appeal') return { route: 'settings/appeal', path: '/settings/appeal', params };
    /*
     * Display settings, three names on purpose:
     *   /settings/display  instaclone://settings/display
     *   /feed              instaclone://feed (opens the Home tab)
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
     * instaclone://settings/verified/subscribe and the https form both parse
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
   * The Home tab lives at /home. `instaclone://feed` and `/feed` are the
   * Instagram-style aliases, so they point straight at the tab instead of a
   * redirect screen. `/feed/saved` stays its own stack screen.
   */
  if (parts[0] === 'feed') {
    if (parts[1] === 'saved') {
      return { route: 'feed/saved', path: '/feed/saved', params };
    }
    return { route: 'feed', path: '/home', params };
  }

  if (parts[0] === 'post' && parts[1]) {
    const postId = parts[1];
    const sub = parts[2];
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
     *   instaclone://post/123/tags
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
     *   instaclone://post/123/video
     * The screen reads the card the feed cached, then auto-plays it.
     */
    if (sub === 'video') {
      return {
        route: 'post/video',
        path: withQuery(`/post/${postId}/video`),
        params: { ...params, postId },
      };
    }
    return { route: 'post', path: withQuery(`/post/${postId}`), params: { ...params, postId } };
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
    return { route: 'reel', path: withQuery(`/reel/${reelId}`), params: { ...params, reelId } };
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
    return {
      route: 'create',
      path: withQuery(`/create/${parts[1]}`),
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
      // `instaclone://search?q=travel` opens the results, not an empty field.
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
      if (parts[2]) {
        return {
          route: 'explore/search-results',
          path: withQuery(`/explore/search/${parts[2]}`),
          params: { ...params, query: parts[2] },
        };
      }
      return { route: 'explore/search', path: withQuery('/explore/search'), params };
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
      return { route: 'explore/people', path: withQuery('/explore/people'), params };
    }
  }

  /*
   * Stories. Every path is a file route under `app/story/`:
   *
   *   /story/camera      app/story/camera.tsx       instaclone://story/camera
   *   /story/editor      app/story/editor.tsx
   *   /story/drafts      app/story/drafts.tsx       instaclone://story/drafts
   *   /story/settings    app/story/settings.tsx     instaclone://story/settings
   *   /story/viewers/:id app/story/viewers/[storyId].tsx (redirects to /story/:id/viewers)
   *   /story/:username   app/story/[username].tsx   instaclone://story/alex_travels
   *   /story/:storyId    app/story/[username].tsx   instaclone://story/123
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
    if (segment === 'camera' || segment === 'editor' || segment === 'drafts' || segment === 'settings') {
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
    return {
      route: 'story',
      path: withQuery(`/story/${encodeURIComponent(segment)}`),
      params: { ...params, storyId: segment, username: segment },
    };
  }
  // /story with no segment is a cold start on the camera, not a blank screen.
  if (parts[0] === 'story') {
    return { route: 'story', path: '/story/camera', params };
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
    const liveId = parts[1];
    if (parts[2] === 'comments' || parts[2] === 'gifts') {
      return {
        route: 'live',
        path: withQuery(`/live/${encodeURIComponent(liveId)}/${parts[2]}`),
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
     * Blocked conversation:
     *   /direct/blocked/:username   app/direct/blocked/[username].tsx
     *   instaclone://direct/blocked/alex_travels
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
    if (rest[0]) {
      return {
        route: 'dm/user',
        path: `/direct/${encodeURIComponent(rest[0])}`,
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
    if (parts[2] === 'blocked') {
      return {
        route: 'profile/blocked',
        path: `/profile/${encodeURIComponent(username)}/blocked`,
        params: baseParams,
      };
    }
    /*
     * Tagged tab:
     *   /profile/:username/tagged  app/profile/[username]/index.tsx?tab=tagged
     *   instaclone://profile/alex_travels/tagged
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
      return { route: 'profile/followers', path: `/profile/${username}/followers`, params: baseParams };
    }
    if (parts[2] === 'following') {
      return { route: 'profile/following', path: `/profile/${username}/following`, params: baseParams };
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
     *   instaclone://profile/alex_travels/verified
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

  // Unknown path under our prefix: open the profile instead of a blank screen.
  return null;
}

/** https://instaclone.app/profile/alex_travels — used by every Share button. */
export function generateProfileLink(username: string): string {
  return `${INSTAGRAM_DOMAIN}/profile/${encodeURIComponent(username)}`;
}

/** https://instaclone.app/profile/alex_travels/verified — a shareable badge page. */
export function generateVerifiedBadgeLink(username: string): string {
  return `${INSTAGRAM_DOMAIN}/profile/${encodeURIComponent(username)}/verified`;
}

/** https://instaclone.app/post/123 */
export function generatePostLink(postId: string): string {
  return `${INSTAGRAM_DOMAIN}/post/${encodeURIComponent(postId)}`;
}

/** https://instaclone.app/reel/456 */
export function generateReelLink(reelId: string): string {
  return `${INSTAGRAM_DOMAIN}/reel/${encodeURIComponent(reelId)}`;
}

/** https://instaclone.app/reel/456/comments — a comment link in a DM. */
export function generateReelCommentsLink(reelId: string): string {
  return `${INSTAGRAM_DOMAIN}/reel/${encodeURIComponent(reelId)}/comments`;
}

/** https://instaclone.app/explore — the wall. */
export function generateExploreLink(): string {
  return `${INSTAGRAM_DOMAIN}/explore`;
}

/** https://instaclone.app/explore/search — the search screen. */
export function generateExploreSearchLink(): string {
  return `${INSTAGRAM_DOMAIN}/explore/search`;
}

/** https://instaclone.app/explore/search/travel — a shareable result page. */
export function generateSearchLink(query: string): string {
  return `${INSTAGRAM_DOMAIN}/explore/search/${encodeURIComponent(query)}`;
}

/** https://instaclone.app/explore/tags/travel — the hashtag share link. */
export function generateHashtagLink(tag: string): string {
  return `${INSTAGRAM_DOMAIN}/explore/tags/${encodeURIComponent(tag.replace(/^#/, ''))}`;
}

/** https://instaclone.app/explore/location/lagos — the place share link. */
export function generateLocationLink(locationId: string): string {
  return `${INSTAGRAM_DOMAIN}/explore/location/${encodeURIComponent(locationId)}`;
}

/** https://instaclone.app/explore/category/food */
export function generateCategoryLink(categoryId: string): string {
  return `${INSTAGRAM_DOMAIN}/explore/category/${encodeURIComponent(categoryId)}`;
}

/** https://instaclone.app/explore/trending */
export function generateTrendingLink(): string {
  return `${INSTAGRAM_DOMAIN}/explore/trending`;
}

/** https://instaclone.app/explore/people */
export function generatePeopleLink(): string {
  return `${INSTAGRAM_DOMAIN}/explore/people`;
}

/** https://instaclone.app/reels/audio/:audioId — the audio page. */
export function generateAudioLink(audioId: string): string {
  return `${INSTAGRAM_DOMAIN}/reels/audio/${encodeURIComponent(audioId)}`;
}

/** https://instaclone.app/reels/effects/:effectId — the effect page. */
export function generateEffectLink(effectId: string): string {
  return `${INSTAGRAM_DOMAIN}/reels/effects/${encodeURIComponent(effectId)}`;
}

export type DisabledLinkType = 'main' | 'appeal' | 'status' | 'learn';

/** instaclone://account/disabled or https://instaclone.app/account/disabled */
export function generateDisabledLink(type: DisabledLinkType = 'main'): string {
  return type === 'main'
    ? `${INSTAGRAM_DOMAIN}/account/disabled`
    : `${INSTAGRAM_DOMAIN}/account/disabled/${type}`;
}

/** instaclone://account/disabled?type=permanent — a preview of another state. */
export function generateDisabledPreviewLink(type: 'temporary' | 'permanent' | 'suspended' | 'self'): string {
  return `${INSTAGRAM_DOMAIN}/account/disabled?type=${encodeURIComponent(type)}`;
}

export type DeletedAccountLinkType = 'deactivated' | 'deleted' | 'reactivate' | 'signup';

/**
 * instaclone://account/deactivated
 * instaclone://account/deleted
 * instaclone://account/reactivate?username=alex_travels
 * instaclone://signup
 * `https://instaclone.app/...` uses the same paths.
 */
export function generateDeletedAccountLink(
  type: DeletedAccountLinkType = 'deactivated',
  username?: string
): string {
  const base = type === 'signup' ? `${INSTAGRAM_DOMAIN}/signup` : `${INSTAGRAM_DOMAIN}/account/${type}`;
  if (!username) return base;
  return `${base}?username=${encodeURIComponent(username)}`;
}

/** The settings forms: /settings/account/deactivate and /delete. */
export function generateAccountSettingsLink(type: 'deactivate' | 'delete'): string {
  return `${INSTAGRAM_DOMAIN}/settings/account/${type}`;
}

/** /settings/data/download — the archive page before deletion. */
export function generateDataDownloadLink(): string {
  return `${INSTAGRAM_DOMAIN}/settings/data/download`;
}

/** https://instaclone.app/direct/notes/alex_travels */
/** https://instaclone.app/direct/t/123/call/video */
export function generateCallLink(threadId: string, mode: 'audio' | 'video' | 'group' = 'video'): string {
  return `${INSTAGRAM_DOMAIN}/direct/t/${encodeURIComponent(threadId)}/call/${mode}`;
}

/** https://instaclone.app/direct/call/incoming/456 */
export function generateIncomingCallLink(callId: string): string {
  return `${INSTAGRAM_DOMAIN}/direct/call/incoming/${encodeURIComponent(callId)}`;
}

export function generateNoteLink(username: string): string {
  return `${INSTAGRAM_DOMAIN}/direct/notes/${encodeURIComponent(username)}`;
}

/** https://instaclone.app/profile/alex_travels/saved/collection/travel */
export function generateCollectionLink(username: string, collectionId: string): string {
  return `${INSTAGRAM_DOMAIN}/profile/${encodeURIComponent(username)}/saved/collection/${encodeURIComponent(collectionId)}`;
}

/** https://instaclone.app/profile/alex_travels/highlight/travel */
export function generateHighlightLink(username: string, highlightId: string): string {
  return `${INSTAGRAM_DOMAIN}/profile/${encodeURIComponent(username)}/highlight/${encodeURIComponent(highlightId)}`;
}

/** https://instaclone.app/story/:storyId — the Share Story link. */
export function generateStoryLink(storyId: string): string {
  return `${INSTAGRAM_DOMAIN}/story/${encodeURIComponent(storyId)}`;
}

/** https://instaclone.app/story/:username — a profile's live story. */
export function generateStoryUserLink(username: string): string {
  return `${INSTAGRAM_DOMAIN}/story/${encodeURIComponent(username)}`;
}

/** instaclone://story/camera — opens the camera tab from anywhere. */
export function generateStoryCameraLink(): string {
  return `${APP_SCHEME}story/camera`;
}

/** https://instaclone.app/profile/alex_travels/archive/stories */
export function generateStoryArchiveLink(username: string): string {
  return `${INSTAGRAM_DOMAIN}/profile/${encodeURIComponent(username)}/archive/stories`;
}

/** https://instaclone.app/profile/alex_travels/links */
export function generateLinkInBioLink(username: string): string {
  return `${INSTAGRAM_DOMAIN}/profile/${encodeURIComponent(username)}/links`;
}

/** https://instaclone.app/direct/inbox — the DM inbox share link. */
export function generateDmInboxLink(): string {
  return `${INSTAGRAM_DOMAIN}/direct/inbox`;
}

/** https://instaclone.app/direct/t/:threadId — used by "share conversation". */
export function generateThreadLink(threadId: string): string {
  return `${INSTAGRAM_DOMAIN}/direct/t/${encodeURIComponent(threadId)}`;
}

/** https://instaclone.app/direct/:username — opens or starts a chat. */
export function generateDirectUserLink(username: string): string {
  return `${INSTAGRAM_DOMAIN}/direct/${encodeURIComponent(username)}`;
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
 * https://instaclone.app/create/select — used by the draft share sheet.
 * `instaclone://create/select` opens the same route on the device.
 */
export function generateCreateLink(type: CreateLinkType = 'post'): string {
  return `${INSTAGRAM_DOMAIN}/create/${type}`;
}

/**
 * Reads a create deep link and returns the route plus its params.
 *
 *   instaclone://create/caption?kind=reel -> { path: '/create/caption?kind=reel', ... }
 *   https://instaclone.app/create/drafts     -> { path: '/create/drafts', ... }
 */
export function parseCreateLink(
  url: string | null | undefined
): { path: string; params: Record<string, string> } | null {
  const parsed = parseDeepLink(url);
  if (!parsed || parsed.route !== 'create') return null;
  return { path: parsed.path, params: parsed.params };
}
