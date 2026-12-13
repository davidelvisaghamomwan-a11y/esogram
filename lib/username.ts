/**
 * One username rule for every field: registration, the choose-username screen
 * and Edit profile. The Worker checks the same rule again on save, and the
 * administrator and platform moderators are exempt there.
 *
 *   6 to 30 characters, a-z, 0-9, _ and .
 *   no dot at the start or the end, and no two dots in a row
 */
export const USERNAME_MIN = 6;
export const USERNAME_MAX = 30;

export type UsernameProblem = 'empty' | 'short' | 'long' | 'chars' | 'dots';

/**
 * Lower-cased and trimmed, as every username field does it.
 *
 * Some phone keyboards type a full-width or ideographic full stop (`．`, `。`,
 * `｡`) instead of `.`. They look the same, so each one becomes a plain dot
 * here; without this the field says "Only letters, numbers, _ and . allowed".
 */
export function normalizeUsername(value: string): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[．。｡]/g, '.');
}

export function usernameProblem(value: string): UsernameProblem | null {
  const name = normalizeUsername(value);
  if (!name) return 'empty';
  if (name.length < USERNAME_MIN) return 'short';
  if (name.length > USERNAME_MAX) return 'long';
  if (!/^[a-z0-9._]+$/.test(name)) return 'chars';
  if (name.startsWith('.') || name.endsWith('.') || name.includes('..')) return 'dots';
  return null;
}

/** The sentence shown under the field, or null when the name is fine. */
export function usernameError(value: string): string | null {
  switch (usernameProblem(value)) {
    case 'empty':
      return 'Choose a username';
    case 'short':
      return 'Username must be at least 6 characters';
    case 'long':
      return 'Username must be max 30 characters';
    case 'chars':
      return 'Only letters, numbers, _ and . allowed';
    case 'dots':
      return 'A username cannot start or end with a dot, or contain two dots';
    default:
      return null;
  }
}

/** Shown when the Worker says another account holds the name. */
export const USERNAME_TAKEN = 'Username already taken, try another';
/** Shown in green when the name is free. */
export const USERNAME_AVAILABLE = 'Available';
/** The hint under the field. */
export const USERNAME_HELPER = '6 to 30 characters. Letters, numbers, _ and . only.';
