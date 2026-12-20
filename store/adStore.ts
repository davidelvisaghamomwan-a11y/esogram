/**
 * AdMob state (Zustand + AsyncStorage).
 *
 * One store for the ad rules the app shares:
 *   - premium / no-ads, non-transferable reward points and AI credits;
 *   - the banner whitelist and the interstitial gap;
 *   - hidden ads and muted advertisers (the "hide" and "why this ad" paths).
 *
 * Gift coins are kept in the Worker paid/bonus wallets. The local number is the
 * offline copy; a successful sync replaces it. AdMob rewards are separate non-transferable points granted only after Google's
 * server-side verification, never by the device alone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  AD_UNITS,
  PLACEMENTS,
  type AdPlacement,
  type AdReward,
} from '@/config/ads';
import {
  fetchAdEarnings,
  fetchAdSettings,
  hideAdRemote,
  removeAdsOnServer,
  reportAdRemote,
  updateAdSettings,
} from '@/lib/adsApi';

const STORAGE_KEY = 'esogram.ads.v1';

type Persisted = {
  coins: number;
  aiCredits: number;
  adsRemoved: boolean;
  isPremium: boolean;
  personalizedAds: boolean;
  hiddenAds: string[];
  mutedAdvertisers: string[];
  lastInterstitialAt: number;
};

export type AdState = {
  isPremium: boolean;
  adsRemoved: boolean;
  coins: number;
  /** Non-transferable rewarded-ad points, separate from gift coins. */
  rewardCoins: number;
  /** Non-transferable reward points credited by verified AdMob callbacks. */
  rewardBalance: number;
  aiCredits: number;
  lastInterstitialAt: number;
  personalizedAds: boolean;
  hiddenAds: string[];
  mutedAdvertisers: string[];
  /** The global interstitial host reads this. */
  interstitialVisible: boolean;
  interstitialPlacement: AdPlacement | null;
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  sync: () => Promise<void>;
  showBanner: (placement: AdPlacement) => boolean;
  showInterstitial: (placement: AdPlacement) => boolean;
  closeInterstitial: () => void;
  showRewarded: (reward: AdReward) => AdReward | null;
  hideAd: (adUnitId: string, placement: AdPlacement, advertiser?: string) => void;
  reportAd: (adUnitId: string, placement: AdPlacement, reason: string) => Promise<boolean>;
  setPersonalized: (value: boolean) => Promise<void>;
  removeAds: () => Promise<boolean>;
  reset: () => void;
};

function persist(state: AdState) {
  const data: Persisted = {
    coins: state.coins,
    aiCredits: state.aiCredits,
    adsRemoved: state.adsRemoved,
    isPremium: state.isPremium,
    personalizedAds: state.personalizedAds,
    hiddenAds: state.hiddenAds,
    mutedAdvertisers: state.mutedAdvertisers,
    lastInterstitialAt: state.lastInterstitialAt,
  };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

const SHOW_BANNER: readonly string[] = PLACEMENTS.showBannerIn;
const HIDE_BANNER: readonly string[] = PLACEMENTS.hideBannerIn;

export const useAdStore = create<AdState>((set, get) => ({
  isPremium: false,
  adsRemoved: false,
  coins: 0,
  rewardBalance: 0,
  rewardCoins: 0,
  aiCredits: 0,
  lastInterstitialAt: 0,
  personalizedAds: true,
  hiddenAds: [],
  mutedAdvertisers: [],
  interstitialVisible: false,
  interstitialPlacement: null,
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    let data: Partial<Persisted> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) data = JSON.parse(raw) as Partial<Persisted>;
    } catch {
      // A corrupt blob starts from the defaults.
    }
    set({
      coins: data.coins ?? 0,
      aiCredits: data.aiCredits ?? 0,
      adsRemoved: Boolean(data.adsRemoved),
      isPremium: Boolean(data.isPremium),
      personalizedAds: data.personalizedAds ?? true,
      hiddenAds: Array.isArray(data.hiddenAds) ? data.hiddenAds : [],
      mutedAdvertisers: Array.isArray(data.mutedAdvertisers) ? data.mutedAdvertisers : [],
      lastInterstitialAt: data.lastInterstitialAt ?? 0,
      status: 'ready',
    });
    void get().sync();
  },

  sync: async () => {
    const [settings, earnings] = await Promise.all([fetchAdSettings(), fetchAdEarnings()]);
    if (!settings && !earnings) return;
    set((state) => ({
      adsRemoved: settings ? settings.hideAds || state.adsRemoved : state.adsRemoved,
      personalizedAds: settings?.personalizedAds ?? state.personalizedAds,
      hiddenAds: settings?.hiddenAds?.length ? settings.hiddenAds : state.hiddenAds,
      mutedAdvertisers: settings?.mutedAdvertisers?.length
        ? settings.mutedAdvertisers
        : state.mutedAdvertisers,
      coins: earnings ? earnings.coins : state.coins,
      rewardCoins: earnings ? earnings.reward_coins : state.rewardCoins,
      aiCredits: earnings ? earnings.ai_credits : state.aiCredits,
    }));
    persist(get());
  },

  /** A banner shows only on the allowed screens and never for a premium account. */
  showBanner: (placement) => {
    if (get().adsRemoved || get().isPremium) return false;
    if (HIDE_BANNER.includes(placement)) return false;
    return SHOW_BANNER.includes(placement);
  },

  /** Esogram policy: never show full-screen/interstitial ads. */
  showInterstitial: (_placement) => false,

  closeInterstitial: () => set({ interstitialVisible: false, interstitialPlacement: null }),

  /** A rewarded video runs unless this account already has ads removed. */
  showRewarded: (reward) => (get().adsRemoved || get().isPremium || !AD_UNITS[reward.unit] ? null : reward),

  hideAd: (adUnitId, placement, advertiser) => {
    set((state) => ({
      hiddenAds: [...new Set([...state.hiddenAds, adUnitId])],
      mutedAdvertisers:
        advertiser && !state.mutedAdvertisers.includes(advertiser)
          ? [...state.mutedAdvertisers, advertiser]
          : state.mutedAdvertisers,
    }));
    persist(get());
    void hideAdRemote({ adUnitId, placement, advertiser, reason: 'hidden_by_user' });
  },

  reportAd: async (adUnitId, placement, reason) => {
    set((state) => ({ hiddenAds: [...new Set([...state.hiddenAds, adUnitId])] }));
    persist(get());
    return reportAdRemote({ adUnitId, placement, reason });
  },

  setPersonalized: async (value) => {
    set({ personalizedAds: value });
    persist(get());
    await updateAdSettings({ personalizedAds: value });
  },

  removeAds: async () => {
    const result = await removeAdsOnServer();
    if (!result?.adsRemoved) return false;
    set({ adsRemoved: true, isPremium: true });
    persist(get());
    return true;
  },

  reset: () => {
    set({
      isPremium: false,
      adsRemoved: false,
      coins: 0,
      rewardBalance: 0,
      rewardCoins: 0,
      aiCredits: 0,
      lastInterstitialAt: 0,
      personalizedAds: true,
      hiddenAds: [],
      mutedAdvertisers: [],
      interstitialVisible: false,
      interstitialPlacement: null,
      status: 'idle',
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

/** Loads the store once; the root layout also calls this. */
if (typeof window !== 'undefined') {
  void useAdStore.getState().hydrate();
}
