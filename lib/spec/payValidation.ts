/**
 * Card and billing checks.
 *
 * Pure functions, no React, so `scripts/screens.test.mts` can run them on
 * Node. Every message is the exact copy from APPSPEC §03 (Add New Card and
 * Confirm Card Details), so the form and the test agree.
 */

export type CardForm = {
  number: string;
  expiry: string;
  cvv: string;
  holder: string;
  email: string;
  phone: string;
  street: string;
  unit: string;
  city: string;
  state: string;
  zip: string;
  country: string;
};

export type CardErrors = Partial<Record<keyof CardForm, string>>;

/** Only the digits of a card number. */
export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, '');
}

/** Group 16 digits as "4111 1111 1111 1111" while the user types. */
export function formatCardNumber(value: string): string {
  const digits = digitsOnly(value).slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

/** Add a slash after MM while the user types "12/27". */
export function formatExpiry(value: string): string {
  const digits = digitsOnly(value).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

/**
 * The Luhn check. A typo in one digit fails it, so the form can say
 * "Enter valid credit card number" before the card leaves the device.
 */
export function passesLuhn(value: string): boolean {
  const digits = digitsOnly(value);
  if (digits.length < 12 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

/** "Visa", "Mastercard", "Amex" or "Card" from the first digits. */
export function cardBrand(value: string): string {
  const digits = digitsOnly(value);
  if (/^4/.test(digits)) return 'Visa';
  if (/^5[1-5]/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Card';
}

/** The last four digits, for "Visa ••• 4242". */
export function last4(value: string): string {
  return digitsOnly(value).slice(-4);
}

export type ExpiryCheck = { valid: boolean; expired: boolean };

/** MM/YY, month 1-12, and not before `now`. */
export function checkExpiry(value: string, now: Date = new Date()): ExpiryCheck {
  const match = /^(\d{2})\/(\d{2})$/.exec(value.trim());
  if (!match) return { valid: false, expired: false };
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return { valid: false, expired: false };
  // The card is good through the last second of its month.
  const end = new Date(year, month, 1).getTime();
  return { valid: true, expired: end <= now.getTime() };
}

/** Three digits, or four for an American Express card. */
export function checkCvv(value: string, cardNumber = ''): boolean {
  const digits = digitsOnly(value);
  if (cardBrand(cardNumber) === 'Amex') return digits.length === 4;
  return digits.length === 3 || digits.length === 4;
}

export function checkEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

/** A US phone number with 10 digits (or 11 with a leading 1). */
export function checkPhone(value: string): boolean {
  const digits = digitsOnly(value);
  return digits.length === 10 || (digits.length === 11 && digits.startsWith('1'));
}

/** Five digits, or ZIP+4. */
export function checkZip(value: string): boolean {
  return /^\d{5}(-\d{4})?$/.test(value.trim());
}

/**
 * Every message the form can show. The order is the order on the screen, so
 * the first key of the result is the field to focus.
 */
export function validateCard(form: CardForm, now: Date = new Date()): CardErrors {
  const errors: CardErrors = {};
  if (!passesLuhn(form.number)) errors.number = 'Enter valid credit card number';

  const expiry = checkExpiry(form.expiry, now);
  if (!expiry.valid) errors.expiry = 'Enter valid expiration';
  else if (expiry.expired) errors.expiry = 'Enter valid expiration';

  if (!checkCvv(form.cvv, form.number)) errors.cvv = 'Enter valid CVV';
  if (form.holder.trim().length < 2) errors.holder = 'Enter the name on the card';
  if (!checkEmail(form.email)) errors.email = 'Please enter a valid email';
  if (!checkPhone(form.phone)) errors.phone = 'Please enter a valid phone number';
  return errors;
}

/** The billing block: only the fields the user can see. */
export function validateBilling(form: CardForm): CardErrors {
  const errors: CardErrors = {};
  if (form.street.trim().length < 3) errors.street = 'Enter a street address';
  if (form.city.trim().length < 2) errors.city = 'Enter a city';
  if (!form.state.trim()) errors.state = 'Select a state';
  if (!checkZip(form.zip)) errors.zip = 'Enter a valid ZIP code';
  if (!form.country.trim()) errors.country = 'Enter a country';
  return errors;
}

/** True when the Save button can turn on. */
export function canSaveCard(form: CardForm, billingOpen: boolean, now: Date = new Date()): boolean {
  const errors = { ...validateCard(form, now), ...(billingOpen ? validateBilling(form) : {}) };
  return Object.keys(errors).length === 0;
}

/** "Expires 08/27", or "Expired 12/24" when the card is old. */
export function expiryLabel(value: string, now: Date = new Date()): string {
  const check = checkExpiry(value, now);
  if (!check.valid) return 'No expiry';
  return `${check.expired ? 'Expired' : 'Expires'} ${value}`;
}

/** The 50 states, in the order the spec's picker lists them. */
export const US_STATES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut',
  'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa',
  'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan',
  'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire',
  'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio',
  'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota',
  'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia',
  'Wisconsin', 'Wyoming',
] as const;
