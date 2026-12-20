/**
 * AdMob units, placements and the ad design tokens.
 *
 * Test unit ids are Google's public test ids, so development never earns or
 * costs money. Set EXPO_PUBLIC_ADMOB_* to the real unit ids for a release
 * build. The Worker answers the same ids from `GET /api/ads/config`.
 */
import { Platform } from 'react-native';

const TEST = {
  android: {
    appId: 'ca-app-pub-3940256099942544~3347511713',
    banner: 'ca-app-pub-3940256099942544/6300978111',
    native: 'ca-app-pub-3940256099942544/2247696110',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  },
  ios: {
    appId: 'ca-app-pub-3940256099942544~1458002511',
    banner: 'ca-app-pub-3940256099942544/2934735716',
    native: 'ca-app-pub-3940256099942544/3986624511',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
  },
} as const;

const units = TEST[Platform.OS === 'ios' ? 'ios' : 'android'];

export const AD_UNITS = {
  bannerFeed: process.env.EXPO_PUBLIC_ADMOB_BANNER_FEED || 'ca-app-pub-7512724792621012/3913124882',
  bannerProfile: process.env.EXPO_PUBLIC_ADMOB_BANNER_PROFILE || 'ca-app-pub-7512724792621012/3913124882',
  bannerShop: process.env.EXPO_PUBLIC_ADMOB_BANNER_SHOP || 'ca-app-pub-7512724792621012/3913124882',
  interstitialPublish: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_PUBLISH || units.interstitial,
  interstitialLiveEnd: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_LIVE_END || units.interstitial,
  rewardedAI: __DEV__ ? units.rewarded : (process.env.EXPO_PUBLIC_ADMOB_REWARDED_AI || ''),
  rewardedCoins: __DEV__ ? units.rewarded : (process.env.EXPO_PUBLIC_ADMOB_REWARDED_COINS || ''),
  // Production Android native unit supplied for Esogram. Keep iOS on Google's test unit until an iOS unit is provided.
  nativeFeed: process.env.EXPO_PUBLIC_ADMOB_NATIVE_FEED || (Platform.OS === 'android' ? 'ca-app-pub-7512724792621012/3968965209' : units.native),
  nativeReels: process.env.EXPO_PUBLIC_ADMOB_NATIVE_REELS || (Platform.OS === 'android' ? 'ca-app-pub-7512724792621012/3968965209' : units.native),
} as const;

export type AdUnitKey = keyof typeof AD_UNITS;

/** Test app ids for the Expo config plugin. */
export const ADMOB_APP_ID = {
  android: process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID || 'ca-app-pub-7512724792621012~4786067904',
  ios: process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID || TEST.ios.appId,
};

/**
 * Placement rules. A banner never sits in a full-screen video or camera view,
 * and an interstitial keeps a gap so it cannot run twice in a row.
 */
export const PLACEMENTS = {
  feedEvery: 5,
  /** One full-screen ad page after every 5 Reels. */
  reelsEvery: 5,
  showBannerIn: ['feed', 'profile', 'shop'] as const,
  hideBannerIn: ['live', 'reels', 'stories', 'camera'] as const,
  interstitialMinGapMs: 3 * 60 * 1000,
  rewardedDurationSec: 15,
  rewardedCloseAfterSec: 5,
};

export type AdPlacement =
  | 'feed'
  | 'reels'
  /** The break after every 5 swipes in Reels, never over a playing reel. */
  | 'reels_break'
  | 'publish'
  | 'live_end'
  | 'profile'
  | 'shop'
  | 'stories'
  | 'camera'
  | 'live'
  | 'ai_studio';

/** The reward a user picks before a rewarded ad. */
export type AdReward = {
  type: 'COINS' | 'AI_GENERATION';
  amount: number;
  label: string;
  detail: string;
  unit: AdUnitKey;
};

export const AD_REWARDS: AdReward[] = [
  {
    type: 'COINS',
    amount: 50,
    label: '+50 Reward points',
    detail: 'Personal in-app rewards only. Cannot be gifted or withdrawn.',
    unit: 'rewardedCoins',
  },
  {
    type: 'AI_GENERATION',
    amount: 1,
    label: '+1 AI Generation',
    detail: 'One more image or caption in AI Studio.',
    unit: 'rewardedAI',
  },
];

/** Colours fixed by the ad design, separate from the app theme. */
export const AD_COLORS = {
  badgeBg: '#F5F5F5',
  badgeText: '#737373',
  ctaBg: '#0095F6',
  ctaText: '#FFFFFF',
  rewardBg: '#FFC107',
  rewardText: '#000000',
  closeBg: 'rgba(0,0,0,0.5)',
  mediaBg: '#111111',
} as const;

export const AD_SIZES = {
  cardPadding: 16,
  gap: 12,
  ctaHeight: 40,
  bannerWidth: 320,
  bannerHeight: 50,
  largeBannerHeight: 90,
} as const;
