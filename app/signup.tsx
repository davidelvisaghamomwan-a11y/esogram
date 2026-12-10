/**
 * /signup — the same account form as `/createaccount`.
 *
 * Deep links:
 *   instaclone://signup
 *   https://instaclone.app/signup
 *
 * The deleted/deactivated pages use this path for [Create New Account]. The
 * form clears the blocked state after a successful sign-up, so the root guard
 * does not send the new account back to the deleted page.
 */
export { default } from './createaccount';
