/**
 * Date of birth rules.
 *
 * Sign-up, the Google/Facebook finish page and the edit screen all check the
 * date here, so the age rule is written once.
 */
export const MIN_SIGNUP_AGE = 13;

/** The three boxes the form shows. Kept as typed text, not numbers. */
export type DobParts = { day: string; month: string; year: string };

export function partsFromISO(iso: string | null | undefined): DobParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!match) return { day: '', month: '', year: '' };
  return { year: match[1], month: match[2], day: match[3] };
}

/** Year-month-day, as the Worker stores it. Empty until all three boxes have a value. */
export function isoFromParts(parts: DobParts): string {
  if (!parts.day || !parts.month || parts.year.length !== 4) return '';
  return `${parts.year}-${parts.month.padStart(2, '0')}-${parts.day.padStart(2, '0')}`;
}

/** Whole years from an ISO date, or null when the date is not real. */
export function ageFromISO(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - year;
  const beforeBirthday =
    today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

/** A message for the form, or null when the date is good. */
export function dobProblem(iso: string): string | null {
  if (!iso) return 'Enter your date of birth.';
  const age = ageFromISO(iso);
  if (age === null) return 'Enter a real date, for example 12 / 05 / 1996.';
  if (age < MIN_SIGNUP_AGE) return `You must be ${MIN_SIGNUP_AGE} or older to use Esogram.`;
  if (age > 120) return 'Enter a real date of birth.';
  return null;
}
