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
  | 'post'
  | 'post/comments'
  | 'post/likes'
  | 'post/share'
  | 'post/report'
  | 'feed'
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
  | 'settings'
  | 'settings/verified'
  | 'settings/verified/request'
  | 'settings/verified/subscribe'
  | 'settings/verified/status'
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
  | 'account/disabled'
  | 'account/disabled/appeal'
  | 'account/disabled/status'
  | 'account/disabled/learn'
  | 'dm/inbox'
  | 'dm/thread'
  | 'dm/thread/info'
  | 'dm/thread/media'
  | 'dm/thread/call'
  | 'dm/user'
  | 'dm/new'
  | 'dm/search'
  | 'dm/requests'
  | 'dm/request'
  | 'dm/group/create'
  | 'dm/settings';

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
  if (parts[0] === 'account' && parts[1] === 'disabled') {
    const sub = parts[2];
    if (sub === 'appeal' || sub === 'status' || sub === 'learn') {
      return {
        route: `account/disabled/${sub}` as DeepLinkRoute,
        path: withQuery(`/account/disabled/${sub}`),
        params,
      };
    }
    return { route: 'account/disabled', path: withQuery('/account/disabled'), params };
  }

  if (parts[0] === 'settings') {
    if (parts.length === 1) return { route: 'settings', path: '/settings', params };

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
  if (parts[0] === 'feed') {
    if (parts[1] === 'saved') {
      return { route: 'feed/saved', path: '/feed/saved', params };
    }
    return { route: 'feed', path: '/feed', params };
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
    if (sub === 'comments' || sub === 'likes' || sub === 'share' || sub === 'report') {
      return {
        route: `post/${sub}` as DeepLinkRoute,
        path: withQuery(`/post/${postId}/${sub}`),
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
   *   /story/viewers/:id app/story/viewers.tsx      (?storyId=)
   *   /story/:username   app/story/[username].tsx   instaclone://story/alex_travels
   *   /story/:storyId    app/story/[username].tsx   instaclone://story/123
   *
   * The last two are the same shape: the viewer resolves the segment as a
   * story id first, then as a username.
   */
  if (parts[0] === 'story' && parts[1]) {
    const segment = parts[1];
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

  if (parts[0] === 'login') {
    return { route: 'login', path: '/login', params };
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
    if (rest[0] === 'search') {
      return { route: 'dm/search', path: withQuery('/direct/search'), params };
    }
    if (rest[0] === 'new') {
      return { route: 'dm/new', path: withQuery('/direct/new'), params };
    }
    if (rest[0] === 'settings') {
      return { route: 'dm/settings', path: '/direct/settings', params };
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
