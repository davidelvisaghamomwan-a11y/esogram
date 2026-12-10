/**
 * Meta Verified data: statuses, plans, benefits, the request form and the
 * checklist a profile must pass.
 *
 * Fixtures only, so this lives in `lib/` with the other mock sets. The store
 * (`store/verifiedStore.ts`) is seeded from here and persists real changes.
 *
 * The prices and the save percentage are fixed strings, not computed at
 * runtime: the numbers are what the store sells and what a receipt repeats.
 */

export type VerifiedStatus = 'none' | 'pending' | 'approved' | 'rejected';

/** Meta is paid; legacy is the free review route or an old badge. */
export type VerifiedType = 'meta' | 'legacy' | 'none';

/**
 * The badge data every username surface reads. `isVerified` alone is enough for
 * the tick; the other fields answer the badge sheet and the profile card.
 */
export type VerifiedUser = {
  username: string;
  isVerified: boolean;
  verifiedType: VerifiedType;
  verifiedAt: string | null;
  subscriptionEnd: string | null;
};

/** The badge is a state, not a field the user edits. */
export type VerifiedPlanId = 'weekly' | 'monthly' | 'yearly';

export type PaymentMethodId = 'card' | 'paypal' | 'apple';

export type VerificationCategory =
  | 'creator'
  | 'business'
  | 'public'
  | 'brand'
  | 'journalist'
  | 'other';

/** What the request form sends. The three ID photos are local file URIs. */
export type VerifiedNewsLink = { title: string; url: string };

export type VerifiedRequest = {
  fullName: string;
  knownAs: string;
  category: VerificationCategory;
  /** Follower count the application states. */
  audience: string;
  /** Up to three news links, each with the article title and URL. */
  links: VerifiedNewsLink[];
  submittedAt: string;
  /** ISO time of the last review change. */
  updatedAt: string;
};

export type IdDocumentKind = 'front' | 'back' | 'selfie';

export type IdDocuments = Partial<Record<IdDocumentKind, string>>;

export type VerifiedReceipt = {
  id: string;
  /** ISO time the money was taken. */
  paidAt: string;
  amount: number;
  plan: VerifiedPlanId;
  method: PaymentMethodId;
  /** Last four card digits, when the method is a card. */
  last4?: string;
};

export type VerifiedSubscription = {
  plan: VerifiedPlanId;
  method: PaymentMethodId;
  last4?: string;
  startedAt: string;
  /** ISO time of the next charge. */
  renewsAt: string;
  /** One price for the chosen plan, monthly or yearly. */
  price: number;
};

/* -------------------------------------------------------------------------- */
/* Plans and payment                                                          */
/* -------------------------------------------------------------------------- */

export const VERIFIED_PRICES: Record<VerifiedPlanId, number> = {
  weekly: 1.99,
  monthly: 4.99,
  yearly: 49.99,
};

/** Compared with twelve monthly payments (€59.88), yearly saves about 17%. */
export const YEARLY_SAVING_PERCENT = Math.round((1 - VERIFIED_PRICES.yearly / (VERIFIED_PRICES.monthly * 12)) * 100);

export const VERIFIED_PLANS: {
  id: VerifiedPlanId;
  label: string;
  price: number;
  per: string;
  note: string;
  saving?: string;
}[] = [
  {
    id: 'weekly',
    label: 'Weekly',
    price: VERIFIED_PRICES.weekly,
    per: 'week',
    note: 'Billed every week. Cancel anytime.',
  },
  {
    id: 'monthly',
    label: 'Monthly',
    price: VERIFIED_PRICES.monthly,
    per: 'month',
    note: 'Billed every month. Cancel anytime.',
  },
  {
    id: 'yearly',
    label: 'Yearly',
    price: VERIFIED_PRICES.yearly,
    per: 'year',
    note: 'Billed once a year.',
    saving: `Save ${YEARLY_SAVING_PERCENT}%`,
  },
];

export const PAYMENT_METHODS: { id: PaymentMethodId; label: string; body: string }[] = [
  { id: 'card', label: 'Card', body: 'Visa, Mastercard or Amex' },
  { id: 'paypal', label: 'PayPal', body: 'Pay with your PayPal balance' },
  { id: 'apple', label: 'Apple Pay', body: 'Confirm with Face ID' },
];

/* -------------------------------------------------------------------------- */
/* Benefits                                                                   */
/* -------------------------------------------------------------------------- */

export const VERIFIED_BENEFITS: {
  id: string;
  title: string;
  body: string;
  icon: 'checkmark-circle' | 'shield-checkmark' | 'headset' | 'sparkles';
}[] = [
  {
    id: 'badge',
    title: 'Blue tick next to your name',
    body: 'A blue tick appears on your profile, comments, DMs, search, stories and reels.',
    icon: 'checkmark-circle',
  },
  {
    id: 'protection',
    title: 'Account protection',
    body: 'Proactive checks on impersonation and a faster path to support.',
    icon: 'shield-checkmark',
  },
  {
    id: 'support',
    title: 'Direct support',
    body: 'Chat with a person from Help when something goes wrong.',
    icon: 'headset',
  },
  {
    id: 'stickers',
    title: 'Exclusive stickers',
    body: 'Stickers and effects that only verified accounts can use.',
    icon: 'sparkles',
  },
];

/* -------------------------------------------------------------------------- */
/* Request form                                                               */
/* -------------------------------------------------------------------------- */

export const VERIFICATION_CATEGORIES: { value: VerificationCategory; label: string }[] = [
  { value: 'creator', label: 'Creator' },
  { value: 'business', label: 'Business' },
  { value: 'public', label: 'Public figure' },
  { value: 'brand', label: 'Brand or organisation' },
  { value: 'journalist', label: 'Journalist' },
  { value: 'other', label: 'Other' },
];

export const MAX_NEWS_LINKS = 3;

export const ID_DOCUMENTS: {
  kind: IdDocumentKind;
  title: string;
  body: string;
}[] = [
  {
    kind: 'front',
    title: 'Government ID · front',
    body: 'Passport, ID card or driving licence. Photo page only.',
  },
  {
    kind: 'back',
    title: 'Government ID · back',
    body: 'The side with the barcode or the address.',
  },
  {
    kind: 'selfie',
    title: 'Selfie with your ID',
    body: 'Hold the ID next to your face. The text must be readable.',
  },
];

/**
 * The four checks from the brief. `fixPath` is the screen that fixes it, so a
 * red row is never a dead end.
 */
export type VerificationCheck = {
  id: string;
  title: string;
  body: string;
  ok: boolean;
  fixLabel?: string;
  fixPath?: string;
};

export function verificationChecklist(input: {
  username: string;
  avatar: string | null;
  bio: string;
  postCount: number;
  isPrivate: boolean;
}): VerificationCheck[] {
  return [
    {
      id: 'photo',
      title: 'Profile photo',
      body: 'A photo of you or your brand. No logo on a plain background.',
      ok: Boolean(input.avatar),
      fixLabel: 'Fix',
      fixPath: `/profile/${input.username}/edit`,
    },
    {
      id: 'bio',
      title: 'A bio',
      body: 'At least a few words about you or the account.',
      ok: input.bio.trim().length >= 3,
      fixLabel: 'Fix',
      fixPath: `/profile/${input.username}/edit`,
    },
    {
      id: 'post',
      title: 'One post',
      body: 'A public post so reviewers can see what you publish.',
      ok: input.postCount > 0,
      fixLabel: 'Fix',
      fixPath: '/create/post',
    },
    {
      id: 'public',
      title: 'Public account',
      body: 'Private accounts cannot be reviewed.',
      ok: !input.isPrivate,
      fixLabel: 'Fix',
      fixPath: '/settings/privacy',
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Euro pricing, formatted consistently for Esogram subscriptions. */
export function money(value: number): string {
  return new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(value);
}

/** "Dec 10, 2026" */
export function formatVerifiedDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** The next charge date for a plan, from now. */
export function nextRenewal(plan: VerifiedPlanId, from = new Date()): string {
  const date = new Date(from);
  if (plan === 'weekly') date.setDate(date.getDate() + 7);
  else if (plan === 'yearly') date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);
  return date.toISOString();
}

export function planLabel(plan: VerifiedPlanId): string {
  if (plan === 'weekly') return 'Weekly';
  return plan === 'yearly' ? 'Yearly' : 'Monthly';
}

export function paymentLabel(method: PaymentMethodId): string {
  if (method === 'paypal') return 'PayPal';
  if (method === 'apple') return 'Apple Pay';
  return 'Card';
}

/** 4242 4242 4242 4242 → "4242". */
export function lastFour(cardNumber: string): string | undefined {
  const digits = cardNumber.replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : undefined;
}

/** Groups card digits in fours while typing. */
export function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

/** Keeps MM/YY typing sane: 1 → 1, 12 → 12/, 123 → 12/3. */
export function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

/** A card is valid for this form when every field passes the simple rules. */
export function isCardValid(card: {
  number: string;
  expiry: string;
  cvc: string;
  name: string;
}): boolean {
  const digits = card.number.replace(/\D/g, '');
  if (digits.length < 15 || digits.length > 16) return false;
  if (!/^\d{2}\/\d{2}$/.test(card.expiry)) return false;
  const month = Number(card.expiry.slice(0, 2));
  if (month < 1 || month > 12) return false;
  const year = 2000 + Number(card.expiry.slice(3));
  const now = new Date();
  const end = new Date(year, month, 1);
  if (end <= now) return false;
  if (!/^\d{3,4}$/.test(card.cvc)) return false;
  return card.name.trim().length >= 3;
}

/** A link is accepted when it is an http(s) URL with a dot in the host. */
export function isNewsLink(value: string): boolean {
  const text = value.trim();
  if (!/^https?:\/\//i.test(text)) return false;
  try {
    const url = new URL(text);
    return url.hostname.includes('.');
  } catch {
    return false;
  }
}
