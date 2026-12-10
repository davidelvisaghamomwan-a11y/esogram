/**
 * /feed — the same screen as the home tab.
 *
 * `instaclone://feed` and `https://instaclone.app/feed` land here. The app has
 * one feed: this file re-exports it instead of building a second one, so a
 * like, a save or a hidden post is the same state everywhere.
 */
export { default } from './home';
