/**
 * Delete account — /settings/account/delete
 *
 * Deep link: instaclone://settings/account/delete
 *
 * The brief lists both `/settings/delete-account` and
 * `/settings/account/delete`. This file is the second path and re-exports the
 * same screen, so the two links can never show different steps.
 */
export { default } from '@/app/settings/delete-account';
