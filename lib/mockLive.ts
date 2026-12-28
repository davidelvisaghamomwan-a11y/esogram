/**
 * Live data: types, gifts, topics, seed lives and the fixed black palette.
 *
 * Fixtures only, so they live in `lib/` with the other mock data. No stream URL
 * is invented for a real host: `SAMPLE_STREAM_URL` is a public test clip, used
 * only by the seeded viewer demo so the player has something to show.
 */
import { ALL_GIFT_SHEET_ITEMS } from '@/data/mockGifts';
import type { SettingsIcon } from '@/lib/settingsData';

/* -------------------------------------------------------------------------- */
/* Palette                                                                    */
/* -------------------------------------------------------------------------- */

/** Live is black, full-screen and white-on-dark, as the brief fixes it. */
export const LIVE = {
  background: '#000000',
  text: '#FFFFFF',
  muted: '#A8A8A8',
  red: '#ED4956',
  blue: '#0095F6',
  border: 'rgba(255,255,255,0.22)',
  scrim: 'rgba(0,0,0,0.45)',
  chip: 'rgba(0,0,0,0.55)',
  sheet: '#121212',
  green: '#2ECC71',
  gold: '#F2C14E',
} as const;

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type LiveAudience = 'everyone' | 'followers';

export type LiveTopic = 'Music' | 'Gaming' | 'Q&A' | 'Travel' | 'Cooking' | 'Fitness';

export type LiveComment = {
  id: string;
  username: string;
  avatar: string;
  text: string;
  /** ISO time. */
  createdAt: string;
  /** The host's own comments carry a HOST tag. */
  fromHost?: boolean;
  /** A gift row, or the crown row for a new top gifter. */
  kind?: 'gift' | 'top';
  /** Emoji of the gift, for the gift row. */
  giftEmoji?: string;
};

export type LiveGiftItem = {
  id: string;
  username: string;
  avatar: string;
  giftId: string;
  giftName: string;
  emoji: string;
  price: number;
  /** How many of the same gift in one send, shown as "x50". */
  quantity?: number;
  createdAt: string;
};

export type LiveSession = {
  id: string;
  hostUsername: string;
  hostName: string;
  hostAvatar: string;
  title: string;
  topic: LiveTopic | null;
  audience: LiveAudience;
  startedAt: string;
  viewers: number;
  /** Public test clip; a real host would send an RTMP/HLS URL. */
  streamUrl: string | null;
  /** The host's own picture, used behind the camera preview. */
  poster: string;
  peakViewers: number;
  totalViews: number;
  giftsEarned: number;
  commentsCount: number;
  /** Hearts sent in the stream, under the heart on the right rail. */
  hearts?: number;
};

export type ScheduledLive = {
  id: string;
  /** Missing on older device reminders that predate account scoping. */
  ownerId?: string;
  title: string;
  topic: LiveTopic | null;
  /** ISO time of the planned start. */
  startsAt: string;
  audience: LiveAudience;
  createdAt: string;
  notified: boolean;
};

export type LiveArchiveItem = {
  id: string;
  title: string;
  /** ISO time of the stream. */
  endedAt: string;
  durationSec: number;
  views: number;
  peakViewers: number;
  comments: number;
  giftsEarned: number;
  newFollowers: number;
  thumbnail: string;
  /** A replay reel made from the live, once "Share as Reel" is used. */
  reelId: string | null;
  saved: boolean;
  /** How many gifts were sent during the live, not the coins. */
  giftCount?: number;
  /** The ranking of the live, kept so the host can see it later. */
  topGifters?: { username: string; avatar: string; coins: number; gifts?: number }[];
};

/* -------------------------------------------------------------------------- */
/* Gifts                                                                      */
/* -------------------------------------------------------------------------- */

export type Gift = {
  id: string;
  name: string;
  emoji: string;
  price: number;
  /** The full-screen animation shows this for a bigger gift. */
  big: boolean;
};

/**
 * The six Live gifts, in the order the reference shows them. The price is in
 * coins, the same wallet the Reels, post and profile gifts use.
 */
export const GIFTS: Gift[] = [
  { id: 'rose', name: 'Rose', emoji: '🌹', price: 1, big: false },
  { id: 'heart', name: 'Heart', emoji: '💗', price: 5, big: false },
  { id: 'fire', name: 'Fire', emoji: '🔥', price: 50, big: true },
  { id: 'coffee', name: 'Coffee', emoji: '☕', price: 20, big: false },
  { id: 'panda', name: 'Panda', emoji: '🐼', price: 99, big: true },
  { id: 'star', name: 'Star', emoji: '⭐', price: 100, big: true },
];

export function giftById(id: string): Gift | undefined {
  const existing = GIFTS.find((gift) => gift.id === id);
  if (existing) return existing;
  const sheet = ALL_GIFT_SHEET_ITEMS.find((item) => item.id === id);
  if (!sheet) return undefined;
  return {
    id: sheet.id,
    name: sheet.name,
    emoji: sheet.emoji,
    price: sheet.priceCoins,
    big: sheet.priceCoins >= 50,
  };
}

/* -------------------------------------------------------------------------- */
/* Topics and audience                                                        */
/* -------------------------------------------------------------------------- */

export const LIVE_TOPICS: { value: LiveTopic; icon: SettingsIcon }[] = [
  { value: 'Music', icon: 'musical-notes-outline' },
  { value: 'Gaming', icon: 'game-controller-outline' },
  { value: 'Q&A', icon: 'help-circle-outline' },
  { value: 'Travel', icon: 'airplane-outline' },
  { value: 'Cooking', icon: 'restaurant-outline' },
  { value: 'Fitness', icon: 'barbell-outline' },
];

export const LIVE_AUDIENCES: { value: LiveAudience; label: string; body: string; icon: SettingsIcon }[] = [
  { value: 'everyone', label: 'Everyone', body: 'Anyone can watch, including people who do not follow you.', icon: 'earth-outline' },
  { value: 'followers', label: 'Followers', body: 'Only people who follow you can join.', icon: 'people-outline' },
];

/* -------------------------------------------------------------------------- */
/* Seed lives                                                                 */
/* -------------------------------------------------------------------------- */

export const SAMPLE_STREAM_URL =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4';

const SEED_START = new Date(Date.now() - 12 * 60 * 1000).toISOString();

/** One live that is on air, so a deep link to /live/:id has a real screen. */
export const SEED_LIVE: LiveSession = {
  id: 'live-maya-1',
  hostUsername: 'maya.films',
  hostName: 'Maya Okafor',
  hostAvatar: 'https://picsum.photos/seed/maya-films/400/400',
  title: 'Golden hour on the roof — ask me anything',
  topic: 'Q&A',
  audience: 'everyone',
  startedAt: SEED_START,
  viewers: 1247,
  streamUrl: SAMPLE_STREAM_URL,
  poster: 'https://picsum.photos/seed/live-roof/900/1600',
  peakViewers: 1840,
  totalViews: 5210,
  giftsEarned: 96,
  commentsCount: 342,
  hearts: 84200,
};

export const SEED_COMMENTS: LiveComment[] = [
  {
    id: 'c1',
    username: 'lina_bakes',
    avatar: 'https://picsum.photos/seed/lina-bakes/100/100',
    text: 'The light is unreal 😍',
    createdAt: new Date(Date.now() - 90 * 1000).toISOString(),
  },
  {
    id: 'c2',
    username: 'jordan_hikes',
    avatar: 'https://picsum.photos/seed/jordan/100/100',
    text: 'What lens are you using?',
    createdAt: new Date(Date.now() - 60 * 1000).toISOString(),
  },
  {
    id: 'c3',
    username: 'theo_wanders',
    avatar: 'https://picsum.photos/seed/theo/100/100',
    text: 'Hello from Porto 👋',
    createdAt: new Date(Date.now() - 30 * 1000).toISOString(),
  },
];

/** Lines the demo viewers "type" while you watch. */
export const LIVE_CHATTER = [
  'This is so good',
  'Hello from Brazil 🇧🇷',
  'Can you show the skyline?',
  'First time here!',
  '🔥🔥🔥',
  'How long are you live?',
  'The audio is perfect',
  'Send my love to Lina',
  'What camera is that?',
  'Best live today',
];

export const SEED_ARCHIVE: LiveArchiveItem[] = [
  {
    id: 'arc-1',
    title: 'Night market walk',
    endedAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000).toISOString(),
    durationSec: 2740,
    views: 18400,
    peakViewers: 2310,
    comments: 1890,
    giftsEarned: 412,
    newFollowers: 168,
    thumbnail: 'https://picsum.photos/seed/live-market/400/600',
    reelId: null,
    saved: true,
  },
  {
    id: 'arc-2',
    title: 'Sunrise over the harbour',
    endedAt: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString(),
    durationSec: 1510,
    views: 9200,
    peakViewers: 1180,
    comments: 640,
    giftsEarned: 87,
    newFollowers: 54,
    thumbnail: 'https://picsum.photos/seed/live-harbour/400/600',
    reelId: null,
    saved: true,
  },
  {
    id: 'arc-3',
    title: 'Editing a reel with me',
    endedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
    durationSec: 3620,
    views: 23100,
    peakViewers: 3400,
    comments: 2210,
    giftsEarned: 730,
    newFollowers: 240,
    thumbnail: 'https://picsum.photos/seed/live-edit/400/600',
    reelId: null,
    saved: true,
  },
];

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

/** 1247 -> "1.2K", 18400 -> "18.4K". */
export function formatViewers(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 10_000) return `${Math.round(count / 1000)}K`;
  if (count >= 1_000) return `${(count / 1000).toFixed(1)}K`;
  return `${count}`;
}

/** 2740 -> "45:40". */
export function formatLiveDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/** "Today at 20:00", "Sun 14 Dec at 20:00". */
export function formatScheduleTime(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Today at ${time}`;
  return `${date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at ${time}`;
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
