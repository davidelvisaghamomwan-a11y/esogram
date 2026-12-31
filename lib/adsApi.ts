/**
 * AdMob-facing calls. The app sends its own events so earnings, rewards and
 * settings belong to the signed-in account. Network revenue stays on Google's
 * side; `fetchAdEarnings` returns it only when the Worker has AdMob keys.
 */
import { apiRequest } from '@/lib/api';
import type { AdPlacement, AdReward } from '@/config/ads';

export type AdType = 'BANNER' | 'INTERSTITIAL' | 'REWARDED' | 'NATIVE';

export type AdSettings = {
  personalizedAds: boolean;
  hideAds: boolean;
  mutedAdvertisers: string[];
  hiddenAds: string[];
};

export type AdEarnings = {
  impressions: number;
  clicks: number;
  rewards: number;
  coins: number;
  ai_credits: number;
  by_placement: { placement: string; impressions: number; clicks: number }[];
  by_type: { type: AdType; impressions: number }[];
  recent: { id: string; ad_unit_id: string; placement: string; type: AdType; created_at: string; clicked: boolean }[];
  revenue: { available: boolean; currency?: string; total?: number; note?: string };
};

export type AdConfig = {
  units: Record<string, string>;
  placements: {
    feedEvery: number;
    reelsEvery: number;
    showBannerIn: string[];
    hideBannerIn: string[];
    interstitialMinGapMs: number;
  };
  rewards: AdReward[];
  dailyRewardLimit: number;
};

/** GET /api/ads/config */
export async function fetchAdConfig(): Promise<AdConfig | null> {
  try {
    return await apiRequest<AdConfig>('/api/ads/config');
  } catch {
    return null;
  }
}

/** POST /api/ads/impression */
export function recordAdImpression(input: {
  adUnitId: string;
  placement: AdPlacement;
  type: AdType;
  rewardType?: string;
  rewardAmount?: number;
}): Promise<{ id: string } | null> {
  return apiRequest<{ id: string }>('/api/ads/impression', {
    method: 'POST',
    body: JSON.stringify(input),
  }).catch(() => null);
}

/** POST /api/ads/click */
export function recordAdClick(input: {
  adUnitId: string;
  placement: AdPlacement;
  type: AdType;
  impressionId?: string;
}): Promise<boolean> {
  return apiRequest<{ ok: boolean }>('/api/ads/click', {
    method: 'POST',
    body: JSON.stringify(input),
  })
    .then(() => true)
    .catch(() => false);
}

export type RewardClaim = {
  granted: boolean;
  rewardType: 'COINS' | 'AI_GENERATION';
  rewardAmount: number;
  balance: number;
  aiCredits: number;
  alreadyClaimed: boolean;
  message?: string;
};

/** POST /api/ads/reward/claim */
export async function claimAdReward(input: {
  adUnitId: string;
  placement: AdPlacement;
  rewardType: 'COINS' | 'AI_GENERATION';
}): Promise<RewardClaim | null> {
  try {
    return await apiRequest<RewardClaim>('/api/ads/reward/claim', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  } catch {
    return null;
  }
}

/** GET /api/ads/earnings */
export async function fetchAdEarnings(): Promise<AdEarnings | null> {
  try {
    return await apiRequest<AdEarnings>('/api/ads/earnings');
  } catch {
    return null;
  }
}

/** GET /api/ads/settings */
export async function fetchAdSettings(): Promise<AdSettings | null> {
  try {
    return await apiRequest<AdSettings>('/api/ads/settings');
  } catch {
    return null;
  }
}

/** PATCH /api/ads/settings */
export async function updateAdSettings(patch: Partial<AdSettings>): Promise<AdSettings | null> {
  try {
    return await apiRequest<AdSettings>('/api/ads/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  } catch {
    return null;
  }
}

/** POST /api/ads/premium/remove-ads */
export async function removeAdsOnServer(): Promise<{ adsRemoved: boolean; premiumUntil?: string | null } | null> {
  try {
    return await apiRequest<{ adsRemoved: boolean; premiumUntil?: string | null }>(
      '/api/ads/premium/remove-ads',
      { method: 'POST' }
    );
  } catch {
    return null;
  }
}

/** POST /api/ads/hide — one ad unit, or one advertiser. */
export async function hideAdRemote(input: {
  adUnitId: string;
  placement: AdPlacement;
  advertiser?: string;
  reason?: string;
}): Promise<boolean> {
  return apiRequest<{ ok: boolean }>('/api/ads/hide', {
    method: 'POST',
    body: JSON.stringify(input),
  })
    .then(() => true)
    .catch(() => false);
}

/** POST /api/ads/report — why this ad is wrong. */
export async function reportAdRemote(input: {
  adUnitId: string;
  placement: AdPlacement;
  reason: string;
  details?: string;
}): Promise<boolean> {
  return apiRequest<{ ok: boolean }>('/api/ads/report', {
    method: 'POST',
    body: JSON.stringify(input),
  })
    .then(() => true)
    .catch(() => false);
}


export type AdRewardSession = {
  sessionId: string;
  customData: string;
  userId: string;
  adUnitId: string;
  rewardAmount: 2;
  rewardItem: 'AI_CREDITS';
  expiresAt: string;
};

export async function createAdRewardSession(): Promise<AdRewardSession | null> {
  try {
    return await apiRequest<AdRewardSession>(
      '/api/ads/reward/sessions',
      { method: 'POST' },
      20000,
      false,
      true
    );
  } catch {
    return null;
  }
}

export type AdRewardSessionStatus = {
  status: 'pending' | 'completed' | 'expired';
  rewardedAt: string | null;
  aiCredits: number;
};

export async function fetchAdRewardSession(
  sessionId: string
): Promise<AdRewardSessionStatus | null> {
  try {
    return await apiRequest<AdRewardSessionStatus>(
      `/api/ads/reward/sessions/${encodeURIComponent(sessionId)}`,
      undefined,
      10000,
      false,
      true
    );
  } catch {
    return null;
  }
}


export async function cancelAdRewardSession(sessionId: string): Promise<void> {
  await apiRequest(
    `/api/ads/reward/sessions/${encodeURIComponent(sessionId)}/cancel`,
    { method: 'POST' },
    10000,
    false,
    true
  ).catch(() => undefined);
}
