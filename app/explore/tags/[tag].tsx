/**
 * /explore/tags/:tag — the hashtag page.
 *
 * Instagram's own links use `explore/tags/…`. The app has rendered this screen
 * at `/explore/hashtag/:tag` since the explore work, so this file points the
 * new path at the same component. Both deep links work:
 *   instaclone://explore/tags/travel
 *   instaclone://explore/hashtag/travel
 */
export { default } from '../hashtag/[tag]';
