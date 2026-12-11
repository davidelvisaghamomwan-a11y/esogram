/**
 * AdMob state (Zustand + AsyncStorage).
 *
 * One store for the ad rules the app shares:
 *   - premium / no-ads, coins and AI credits earned from rewarded ads;
 *   - the banner whitelist and the interstitial gap;
 *   - hidden ads and muted advertisers (the "hide" and "why this ad" paths).
 *
 * Coins are also kept by the Worker (`user_coins`). The local number is the
 * offline copy; a successful sync replaces it. A reward is granted by the
 * Worker, never by the device alone, so a reinstall cannot farm coins.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  AD_REWARDS,
  AD_UNITS,
  PLACEMENTS,
  type AdPlacement,
  type AdReward,
} from '@/config/ads';
import {
  claimAdReward,
  fetchAdEarnings,
  fetchAdSettings,
  hideAdRemote,
  removeAdsOnServer,
  reportAdRemote,
  updateAdSettings,
  type RewardClaim,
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
  /** Coins earned from rewarded ads since the last sync. */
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
  claimPending: boolean;

  hydrate: () => Promise<void>;
  sync: () => Promise<void>;
  showBanner: (placement: AdPlacement) => boolean;
  showInterstitial: (placement: AdPlacement) => boolean;
  closeInterstitial: () => void;
  showRewarded: (reward: AdReward) => AdReward | null;
  claimReward: (reward: AdReward) => Promise<RewardClaim | null>;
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
  aiCredits: 0,
  lastInterstitialAt: 0,
  personalizedAds: true,
  hiddenAds: [],
  mutedAdvertisers: [],
  interstitialVisible: false,
  interstitialPlacement: null,
  status: 'idle',
  claimPending: false,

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

  /** Between actions only: never during a live stream or a full-screen video. */
  showInterstitial: (placement) => {
    if (get().adsRemoved || get().isPremium) return false;
    if (HIDE_BANNER.includes(placement)) return false;
    const elapsed = Date.now() - get().lastInterstitialAt;
    if (elapsed < PLACEMENTS.interstitialMinGapMs) return false;
    set({
      lastInterstitialAt: Date.now(),
      interstitialVisible: true,
      interstitialPlacement: placement,
    });
    persist(get());
    return true;
  },

  closeInterstitial: () => set({ interstitialVisible: false, interstitialPlacement: null }),

  showRewarded: (reward) => {
    // Premium removes every ad, including the optional ones.
    if (get().adsRemoved || get().isPremium) return null;
    return AD_REWARDS.find((item) => item.type === reward.type) ?? null;
  },

  claimReward: async (reward) => {
    if (get().claimPending) return null;
    set({ claimPending: true });
    try {
      const result = await claimAdReward({
        adUnitId: AD_UNITS[reward.unit],
        placement: 'ai_studio',
        rewardType: reward.type,
      });
      if (!result) return null;
      set((state) => ({
        coins: result.balance ?? state.coins,
        aiCredits: result.aiCredits ?? state.aiCredits,
        rewardBalance:
          result.granted && result.rewardType === 'COINS'
            ? state.rewardBalance + result.rewardAmount
            : state.rewardBalance,
      }));
      persist(get());
      return result;
    } finally {
      set({ claimPending: false });
    }
  },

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
      aiCredits: 0,
      lastInterstitialAt: 0,
      personalizedAds: true,
      hiddenAds: [],
      mutedAdvertisers: [],
      interstitialVisible: false,
      interstitialPlacement: null,
      status: 'idle',
      claimPending: false,
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

/** Loads the store once; the root layout also calls this. */
if (typeof window !== 'undefined') {
  void useAdStore.getState().hydrate();
}
