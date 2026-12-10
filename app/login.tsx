/**
 * /login — the same login screen as `/`.
 *
 * The disabled-account flow and its deep links use `/login` (for example after
 * Log Out or an approved appeal). Keeping this alias means both `/` and
 * `/login` reach the existing sign-in form without a second copy.
 */
export { default } from './index';
