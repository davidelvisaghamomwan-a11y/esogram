/**
 * Fixtures for the smaller systems: notes, effects, subscriptions,
 * gifts and Meta accounts.
 *
 * These rows are demo data, not network responses. A real API call stays in the
 * matching store, and a missing Worker route falls back to this file.
 * Music is not in this file: every music list reads the global catalogue in
 * `lib/globalMusic.ts`.
 */
export type Effect = {
  id: string;
  name: string;
  creator: string;
  category: 'Beauty' | 'Funny' | 'World' | 'Vintage' | 'Light';
  uses: number;
};

export const MOCK_EFFECTS: Effect[] = [
  { id: 'glitter', name: 'Glitter', creator: 'alex_travels', category: 'Beauty', uses: 128400 },
  { id: 'film-grain', name: 'Film Grain', creator: 'maya.films', category: 'Vintage', uses: 64200 },
  { id: 'big-eyes', name: 'Big Eyes', creator: 'theo_wanders', category: 'Funny', uses: 98100 },
  { id: 'golden-hour', name: 'Golden Hour', creator: 'juno', category: 'Light', uses: 52100 },
  { id: 'tokyo-neon', name: 'Tokyo Neon', creator: 'kaito', category: 'World', uses: 31700 },
  { id: 'soft-focus', name: 'Soft Focus', creator: 'nora_shoots', category: 'Beauty', uses: 28400 },
];

export type NoteMusic = {
  title: string;
  artist: string;
  audioId: string;
};

export type Note = {
  id: string;
  username: string;
  avatarUrl: string;
  text: string;
  music: NoteMusic | null;
  videoUrl: string | null;
  /** Still frame for the bubble; generated from a recorded clip. */
  videoPoster: string | null;
  createdAt: string;
  /** createdAt + 24 hours. */
  expiresAt: string;
  isOwn: boolean;
  hasReplied: boolean;
  liked: boolean;
  /** Who can see and reply to the note. */
  audience: 'followers' | 'close';
};

/** No bundled friend notes; notes are loaded from the signed-in account and Worker feed. */
export function seedNotes(): Note[] {
  return [];
}

export type SubscriptionPlan = 'monthly' | 'yearly';

export const SUBSCRIPTION_PLANS: { id: SubscriptionPlan; label: string; price: string; note: string }[] = [
  { id: 'monthly', label: 'Monthly', price: '$4.99', note: 'Billed each month' },
  { id: 'yearly', label: 'Yearly', price: '$49.99', note: 'Save 16%' },
];

export const SUBSCRIPTION_BENEFITS = [
  'Exclusive Stories',
  'Exclusive Posts',
  'Subscriber Badge',
  'Subscriber Chat',
  'Early Access',
];

export type Gift = {
  id: string;
  name: string;
  emoji: string;
  coins: number;
  usd: number;
};

export const GIFTS: Gift[] = [
  { id: 'rose', name: 'Rose', emoji: '🌹', coins: 1, usd: 1 },
  { id: 'heart', name: 'Heart', emoji: '💗', coins: 5, usd: 5 },
  { id: 'diamond', name: 'Diamond', emoji: '💎', coins: 10, usd: 10 },
  { id: 'car', name: 'Car', emoji: '🚗', coins: 50, usd: 50 },
  { id: 'rocket', name: 'Rocket', emoji: '🚀', coins: 100, usd: 100 },
];

export const COIN_PACKS = [
  { coins: 100, price: '$0.99' },
  { coins: 500, price: '$4.99' },
  { coins: 1200, price: '$9.99' },
];

export type GiftReceipt = {
  id: string;
  giftId: string;
  from: string;
  to: string;
  at: string;
  context: 'live' | 'reel';
};

export type MetaAccount = {
  provider: 'instagram' | 'facebook' | 'threads';
  name: string;
  handle: string;
  connected: boolean;
};

export const META_ACCOUNTS: MetaAccount[] = [
  { provider: 'instagram', name: 'Instagram', handle: 'alex_travels', connected: true },
  { provider: 'facebook', name: 'Facebook', handle: 'Alex Johnson', connected: false },
  { provider: 'threads', name: 'Threads', handle: 'alex_travels', connected: true },
];
