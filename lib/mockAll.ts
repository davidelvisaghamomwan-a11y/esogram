/**
 * Fixtures for the smaller systems: notes, music, effects, subscriptions,
 * gifts and Meta accounts.
 *
 * These rows are demo data, not network responses. A real API call stays in the
 * matching store, and a missing Worker route falls back to this file.
 */
export type AudioTrack = {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  /** Username of the account that owns an original sound. */
  creator: string;
  uses: number;
  mood: 'For You' | 'Trending' | 'Original Audio';
  /** Demo 15-second streaming clip for a note preview. */
  previewUrl: string;
};

export const MOCK_AUDIO: AudioTrack[] = [
  { id: '789', title: 'Night Market', artist: 'Kaito', durationSec: 15, creator: 'kaito', uses: 12400, mood: 'Trending', previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3' },
  { id: 'audio-slow-morning', title: 'Slow Morning', artist: 'Maya Okafor', durationSec: 15, creator: 'maya.films', uses: 8600, mood: 'For You', previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3' },
  { id: 'audio-coast-road', title: 'Coast Road', artist: 'The Wanders', durationSec: 15, creator: 'theo_wanders', uses: 22100, mood: 'Trending', previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3' },
  { id: 'audio-city-lights', title: 'City Lights', artist: 'Lagos Nights', durationSec: 15, creator: 'lagosnights', uses: 9400, mood: 'For You', previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3' },
  { id: 'audio-golden-hour', title: 'Golden Hour', artist: 'Juno Park', durationSec: 15, creator: 'juno', uses: 45200, mood: 'Trending', previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3' },
  { id: 'audio-original-alex', title: 'Original audio', artist: 'alex_travels', durationSec: 15, creator: 'alex_travels', uses: 318, mood: 'Original Audio', previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3' },
];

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

/**
 * Demo friend notes. Times are relative, so a cold start never shows a note
 * that looks months old. The avatar is filled from profileStore in the row, so
 * a real account photo always replaces this fallback.
 */
export function seedNotes(): Note[] {
  const now = Date.now();
  const make = (
    username: string,
    text: string,
    music: NoteMusic | null = null,
    liked = false,
    videoUrl: string | null = null,
    videoPoster: string | null = null,
    audience: 'followers' | 'close' = 'followers'
  ): Note => ({
    id: `note-${username}`,
    username,
    avatarUrl: `https://i.pravatar.cc/120?u=${encodeURIComponent(username)}`,
    text,
    music,
    videoUrl,
    videoPoster,
    createdAt: new Date(now - 1000 * 60 * 35).toISOString(),
    expiresAt: new Date(now + 1000 * 60 * 60 * 23).toISOString(),
    isOwn: false,
    hasReplied: false,
    liked,
    audience,
  });
  return [
    make('maya.films', 'Golden hour in Lisbon'),
    make('theo_wanders', 'One more trail before dark', {
      title: 'Coast Road',
      artist: 'The Wanders',
      audioId: 'audio-coast-road',
    }),
    make('nora_shoots', 'New roll, who dis', null, true),
    make('lina_bakes', 'A small note for my close friends', null, false, null, null, 'close'),
    make(
      'kaito',
      'Tokyo, 2 a.m.',
      null,
      false,
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      'https://picsum.photos/seed/note-video/180/120'
    ),
  ];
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

/** Trending search words on the music page. */
export const MUSIC_TRENDING = ['Golden Hour', 'Night Market', 'Coast Road', 'original audio'];