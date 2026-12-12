/**
 * The gift catalogue, coin packs and demo gifts.
 *
 * A gift is bought with coins. Coins are bought with money (mock payment in
 * this build). A live host keeps 80% of a gift's coins; the platform keeps 20%.
 *
 * Premium gifts are gold; every other gift is pink.
 */

export type GiftCategory = 'flowers' | 'hearts' | 'animals' | 'luxury' | 'food';
export type GiftStatus = 'sent' | 'accepted' | 'claimed' | 'expired';

export type GiftItem = {
  id: string;
  name: string;
  emoji: string;
  priceCoins: number;
  priceUSD: number;
  category: GiftCategory;
  isPremium: boolean;
};

export type Gift = {
  id: string;
  itemId: string;
  name: string;
  emoji: string;
  priceCoins: number;
  senderId: string;
  senderUsername: string;
  receiverId: string;
  /** The DM thread a gift was sent in, when it came from a chat. */
  threadId?: string;
  /** What the gift was for: one post, the person, or a live. */
  postType?: 'video' | 'photo' | 'profile' | 'live';
  /** Thumbnail of the post the gift was for, shown in Earnings. */
  postThumbnail?: string;
  /** Live room or post the gift belongs to. */
  liveId?: string;
  postId?: string;
  message: string;
  createdAt: string;
  status: GiftStatus;
  isPremium: boolean;
  /** The receiver already sent a thank-you message in the chat. */
  thanked?: boolean;
};

export const GIFT_CATEGORIES: { key: GiftCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'flowers', label: 'Flowers' },
  { key: 'hearts', label: 'Hearts' },
  { key: 'animals', label: 'Animals' },
  { key: 'luxury', label: 'Luxury' },
  { key: 'food', label: 'Food' },
];

export const GIFT_ITEMS: GiftItem[] = [
  { id: 'gift-rose', name: 'Rose', emoji: '🌹', priceCoins: 10, priceUSD: 0.99, category: 'flowers', isPremium: false },
  { id: 'gift-tulip', name: 'Tulip', emoji: '🌷', priceCoins: 15, priceUSD: 1.49, category: 'flowers', isPremium: false },
  { id: 'gift-bouquet', name: 'Bouquet', emoji: '💐', priceCoins: 50, priceUSD: 3.99, category: 'flowers', isPremium: false },
  { id: 'gift-cherry', name: 'Cherry Blossom', emoji: '🌸', priceCoins: 25, priceUSD: 1.99, category: 'flowers', isPremium: false },
  { id: 'gift-heart', name: 'Heart', emoji: '❤️', priceCoins: 5, priceUSD: 0.49, category: 'hearts', isPremium: false },
  { id: 'gift-sparkle', name: 'Sparkle Heart', emoji: '💖', priceCoins: 20, priceUSD: 1.49, category: 'hearts', isPremium: false },
  { id: 'gift-cupid', name: 'Cupid', emoji: '🏹', priceCoins: 100, priceUSD: 7.99, category: 'hearts', isPremium: true },
  { id: 'gift-teddy', name: 'Teddy', emoji: '🧸', priceCoins: 60, priceUSD: 4.99, category: 'animals', isPremium: false },
  { id: 'gift-puppy', name: 'Puppy', emoji: '🐶', priceCoins: 30, priceUSD: 2.49, category: 'animals', isPremium: false },
  { id: 'gift-unicorn', name: 'Unicorn', emoji: '🦄', priceCoins: 200, priceUSD: 14.99, category: 'animals', isPremium: true },
  { id: 'gift-diamond', name: 'Diamond', emoji: '💎', priceCoins: 500, priceUSD: 34.99, category: 'luxury', isPremium: true },
  { id: 'gift-crown', name: 'Crown', emoji: '👑', priceCoins: 300, priceUSD: 19.99, category: 'luxury', isPremium: true },
  { id: 'gift-ring', name: 'Ring', emoji: '💍', priceCoins: 400, priceUSD: 24.99, category: 'luxury', isPremium: true },
  { id: 'gift-car', name: 'Sports Car', emoji: '🏎️', priceCoins: 800, priceUSD: 49.99, category: 'luxury', isPremium: true },
  { id: 'gift-cake', name: 'Cake', emoji: '🎂', priceCoins: 40, priceUSD: 2.99, category: 'food', isPremium: false },
  { id: 'gift-donut', name: 'Donut', emoji: '🍩', priceCoins: 8, priceUSD: 0.79, category: 'food', isPremium: false },
  { id: 'gift-champagne', name: 'Champagne', emoji: '🍾', priceCoins: 150, priceUSD: 9.99, category: 'food', isPremium: false },
  { id: 'gift-coffee', name: 'Coffee', emoji: '☕', priceCoins: 12, priceUSD: 0.99, category: 'food', isPremium: false },
];

/**
 * The four gifts the chat sheet offers, in the order the reference shows.
 * Prices are fixed in coins and their dollar value.
 */
export const SEND_GIFT_ITEMS: GiftItem[] = [
  { id: 'gift-card', name: 'Gift Card', emoji: '🎁', priceCoins: 500, priceUSD: 5, category: 'luxury', isPremium: false },
  { id: 'gift-roses', name: 'Roses', emoji: '🌹', priceCoins: 50, priceUSD: 0.5, category: 'flowers', isPremium: false },
  { id: 'gift-hearts', name: 'Hearts', emoji: '💕', priceCoins: 100, priceUSD: 1, category: 'hearts', isPremium: false },
  { id: 'gift-cake', name: 'Cake', emoji: '🧁', priceCoins: 200, priceUSD: 2, category: 'food', isPremium: false },
];

/**
 * The six gifts the gift sheet offers: Reels, a feed post and a profile all use
 * this one list, in the order the reference shows it. The gift is public: the
 * creator is paid at once and the count under the gift icon goes up.
 */
export const GIFT_SHEET_ITEMS: GiftItem[] = [
  { id: 'gift-reel-rose', name: 'Rose', emoji: '🌹', priceCoins: 50, priceUSD: 0.5, category: 'flowers', isPremium: false },
  { id: 'gift-reel-heart', name: 'Heart', emoji: '❤️', priceCoins: 100, priceUSD: 1, category: 'hearts', isPremium: false },
  { id: 'gift-reel-sparkle', name: 'Sparkle', emoji: '✨', priceCoins: 200, priceUSD: 2, category: 'hearts', isPremium: false },
  { id: 'gift-reel-cake', name: 'Cake', emoji: '🎂', priceCoins: 500, priceUSD: 5, category: 'food', isPremium: false },
  { id: 'gift-reel-coffee', name: 'Coffee', emoji: '☕', priceCoins: 100, priceUSD: 1, category: 'food', isPremium: false },
  { id: 'gift-reel-hot', name: 'Hot', emoji: '🔥', priceCoins: 300, priceUSD: 3, category: 'luxury', isPremium: false },
];

/** The four coin packs, in the order the shop shows them. */
export const COIN_PACKS: {
  id: string;
  coins: number;
  priceUSD: number;
  description: string;
  popular: boolean;
}[] = [
  {
    id: 'coins-100',
    coins: 100,
    priceUSD: 0.99,
    description: 'Best for trying out gifts',
    popular: false,
  },
  {
    id: 'coins-500',
    coins: 500,
    priceUSD: 4.99,
    description: 'Most value for creators',
    popular: true,
  },
  {
    id: 'coins-1000',
    coins: 1000,
    priceUSD: 9.99,
    description: 'Great for regular supporters',
    popular: false,
  },
  {
    id: 'coins-5000',
    coins: 5000,
    priceUSD: 49.99,
    description: 'Best value · 20% bonus savings',
    popular: false,
  },
];

/** 1000 coins = $10 when a creator withdraws. */
export const COIN_VALUE_USD = 0.01;
/** A live host keeps 80% of the coins a viewer sends. */
export const HOST_SHARE = 0.8;
/** The person who receives a gift keeps 70%; the app fee is the other 30%. */
export const RECEIVER_SHARE = 0.7;
/** A gift that is not accepted in seven days expires and is refunded. */
export const GIFT_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

export function itemById(itemId: string): GiftItem {
  return GIFT_ITEMS.find((item) => item.id === itemId) ?? GIFT_ITEMS[0];
}

export function giftStatusLabel(status: GiftStatus): string {
  if (status === 'accepted') return 'Accepted';
  if (status === 'claimed') return 'Claimed';
  if (status === 'expired') return 'Expired';
  return 'Pending';
}

export function giftStatusColor(status: GiftStatus): string {
  if (status === 'accepted') return '#00D400';
  if (status === 'claimed') return '#0095F6';
  if (status === 'expired') return '#8E8E8E';
  return '#E0A800';
}

export function coinsLabel(coins: number): string {
  return `${coins.toLocaleString('en-US')} 🪙`;
}

export function usdFromCoins(coins: number): string {
  return `$${(coins * COIN_VALUE_USD).toFixed(2)}`;
}

/** Gift id -> the item, so a stored gift keeps its look. */
export function giftVisual(gift: Gift): GiftItem {
  return {
    id: gift.itemId,
    name: gift.name,
    emoji: gift.emoji,
    priceCoins: gift.priceCoins,
    priceUSD: gift.priceCoins * COIN_VALUE_USD,
    category: 'flowers',
    isPremium: gift.isPremium,
  };
}

const at = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();

export const DEMO_GIFTS: Gift[] = [
  {
    id: 'gift-demo-1',
    itemId: 'gift-rose',
    name: 'Rose',
    emoji: '🌹',
    priceCoins: 10,
    senderId: 'jordan_hikes',
    senderUsername: 'jordan_hikes',
    receiverId: 'alex_travels',
    threadId: 'dm-jordan',
    message: 'For the sunrise photo',
    createdAt: at(1),
    status: 'sent',
    isPremium: false,
  },
  {
    id: 'gift-demo-2',
    itemId: 'gift-teddy',
    name: 'Teddy',
    emoji: '🧸',
    priceCoins: 60,
    senderId: 'alex_travels',
    senderUsername: 'alex_travels',
    receiverId: 'lina_bakes',
    threadId: 'dm-lina',
    message: 'Thank you for the buns',
    createdAt: at(3),
    status: 'accepted',
    isPremium: false,
  },
  {
    id: 'gift-demo-3',
    itemId: 'gift-diamond',
    name: 'Diamond',
    emoji: '💎',
    priceCoins: 500,
    senderId: 'maya.films',
    senderUsername: 'maya.films',
    receiverId: 'alex_travels',
    message: 'You deserve it',
    createdAt: at(12),
    status: 'claimed',
    isPremium: true,
  },
  {
    id: 'gift-demo-4',
    itemId: 'gift-cake',
    name: 'Cake',
    emoji: '🎂',
    priceCoins: 40,
    senderId: 'alex_travels',
    senderUsername: 'alex_travels',
    receiverId: 'jordan_hikes',
    threadId: 'dm-jordan',
    message: 'Happy birthday!',
    createdAt: at(30),
    status: 'expired',
    isPremium: false,
  },
];
