/**
 * The AdMob native SDK behind one small, safe door.
 *
 * Ads are account-gated: wait for Firebase to restore the signed-in session,
 * then pass a one-way SHA-256 identifier to Google's UMP consent sync. A new
 * phone signed into the same Esogram account therefore retrieves the account's
 * prior European consent decision before asking the user again.
 *
 * No raw Firebase UID, email address, or other direct identifier is sent to
 * Google. Logged-out sessions do not request ads or show a consent form.
 */
import * as Crypto from 'expo-crypto';
import { auth } from '@/lib/firebase';

type ConsentInfo = { canRequestAds?: boolean };
type ConsentOptions = { consentSyncId?: string };

type AdsConsentApi = {
  gatherConsent?: (options?: ConsentOptions) => Promise<ConsentInfo>;
  getConsentInfo?: () => Promise<ConsentInfo>;
  showPrivacyOptionsForm?: () => Promise<unknown>;
};

type AdsModule = {
  default?: () => { initialize: () => Promise<unknown> };
  BannerAd?: unknown;
  BannerAdSize?: unknown;
  InterstitialAd?: {
    createForAdRequest: (unitId: string) => {
      load: () => void;
      show: () => void;
      addAdEventListener: (event: string, handler: () => void) => () => void;
    };
  };
  RewardedAd?: {
    createForAdRequest: (unitId: string) => {
      load: () => void;
      show: () => void;
      addAdEventListener: (event: string, handler: (payload?: unknown) => void) => () => void;
    };
  };
  RewardedAdEventType?: { LOADED: string; EARNED_REWARD: string };
  AdEventType?: { LOADED: string; CLOSED: string; ERROR: string; OPENED: string; CLICKED: string };
  TestIds?: Record<string, string>;
  AdsConsent?: AdsConsentApi;
};

let cached: AdsModule | null | undefined;

/** The module, or null on web, Expo Go and any build without the native part. */
export function getMobileAds(): AdsModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('react-native-google-mobile-ads') as AdsModule;
  } catch {
    cached = null;
  }
  return cached ?? null;
}

let initialization: Promise<boolean> | null = null;
let authUnsubscribe: (() => void) | null = null;
let lastConsentUid: string | null = null;
let sdkInitialized = false;
let consentRefresh: Promise<void> | null = null;

/**
 * Google accepts UUIDs or 22–150 characters from its documented safe alphabet.
 * SHA-256 hex is 64 characters. The Firebase UID is opaque and high entropy;
 * the app-specific prefix prevents accidental cross-service correlation.
 */
async function createConsentSyncId(uid: string): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `com.esogram.ump-consent-sync.v1:${uid}`
  );
}

async function initializeSdk(ads: AdsModule): Promise<void> {
  if (sdkInitialized || !ads.default) return;
  await ads.default().initialize();
  sdkInitialized = true;
}

async function gatherForAccount(ads: AdsModule, uid: string): Promise<void> {
  if (consentRefresh) {
    await consentRefresh;
    return gatherForAccount(ads, uid);
  }
  consentRefresh = (async () => {
    const consent = ads.AdsConsent;
    if (!consent?.gatherConsent) return;
    const consentSyncId = await createConsentSyncId(uid);
    let canRequestAds = false;
    try {
      const result = await consent.gatherConsent({ consentSyncId });
      canRequestAds = Boolean(result?.canRequestAds);
    } catch {
      // A network failure must never bypass UMP. A valid local UMP decision
      // may still permit ads, but an unknown/invalid decision keeps ads closed.
      try {
        const previous = await consent.getConsentInfo?.();
        canRequestAds = Boolean(previous?.canRequestAds);
      } catch {
        canRequestAds = false;
      }
    }
    if (canRequestAds) await initializeSdk(ads);
  })().finally(() => {
    consentRefresh = null;
  });
  return consentRefresh;
}

/**
 * Collect consent only after Firebase has restored a signed-in account. The
 * auth listener handles first sign-in and account switching later in-session.
 * UMP itself decides whether a form is required; we never persist a local
 * "consented" flag or force a repeat prompt.
 */
export async function initializeMobileAds(): Promise<boolean> {
  if (initialization) return initialization;
  initialization = (async () => {
    const ads = getMobileAds();
    if (!ads?.default || !ads.AdsConsent) return false;

    if (!auth) return false;
    try {
      await auth.authStateReady();
    } catch {
      return false;
    }

    const currentUid = auth.currentUser?.uid ?? null;
    lastConsentUid = currentUid;

    if (!authUnsubscribe) {
      authUnsubscribe = auth.onAuthStateChanged((user) => {
        const nextUid = user?.uid ?? null;
        if (nextUid === lastConsentUid) return;
        lastConsentUid = nextUid;
        if (nextUid) void gatherForAccount(ads, nextUid).catch(() => {});
      });
    }

    if (!currentUid) return false;
    try {
      await gatherForAccount(ads, currentUid);
      return sdkInitialized;
    } catch {
      return false;
    }
  })();
  return initialization;
}

/** Opens Google's UMP privacy controls from Esogram Settings. */
export async function showAdPrivacyOptions(): Promise<void> {
  const ads = getMobileAds();
  const consent = ads?.AdsConsent;
  if (!ads || !consent?.showPrivacyOptionsForm) {
    throw new Error('Ad privacy controls are unavailable on this device.');
  }
  await consent.showPrivacyOptionsForm();
  const updated = await consent.getConsentInfo?.();
  if (updated?.canRequestAds) await initializeSdk(ads);
}

export function hasNativeAds(): boolean {
  return Boolean(getMobileAds()?.BannerAd);
}
