/**
 * Small navigation helpers.
 *
 * Expo Router types every route when `typedRoutes` is on, but the profile
 * screens build paths from data (usernames, post ids, hashtags). These helpers
 * take a plain string path and keep one cast in one place.
 */
import { router, type Href } from 'expo-router';

/** Push a path with params already filled in. */
export function go(path: string) {
  router.push(path as Href);
}

/** Replace the current screen, so Back does not return to a dead screen. */
export function goReplace(path: string) {
  router.replace(path as Href);
}

/**
 * Close the screens the create flow pushed (picker, editor, caption) and open a
 * profile. Back from the profile then shows the tabs, not an editor that has no
 * photo left to show.
 */
export function goProfileAfterCreate(username: string, publishedPostId?: string) {
  if (router.canDismiss()) router.dismissAll();
  const query = publishedPostId ? `?publishedPostId=${encodeURIComponent(publishedPostId)}` : '';
  router.push(`/profile/${encodeURIComponent(username)}${query}` as Href);
}

/** Go back when there is a screen behind; otherwise open a safe fallback. */
export function goBack(fallback = '/profile') {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallback as Href);
}
