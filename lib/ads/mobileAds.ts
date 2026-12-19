/**
 * The AdMob native SDK behind one small, safe door.
 *
 * Ads are account-gated: wait for Firebase to restore the signed-in session,
 * then pass a one-way SHA-256 identifier to Google's UMP consent sync. A new
 * phone signed into the same Esogram account therefore retrieves the account's
 * prior European consent decision before asking the user again.
 *
 * No raw Firebase UID, email address, or other direct identifier is sent to
 * Google. Logged-out sessions do not request ads or show a consent form, and
 * ads stay blocked while an account switch is in progress.
 */
import * as Crypto from 'expo-crypto';
import { auth } from '@/lib/firebase';

type ConsentInfo = { canRequestAds?: boolean };
type ConsentOptions = { consentSyncId?: string };

type AdsConsentApi = {
  gatherConsent?: (options?: ConsentOptions) => Promise<ConsentInfo>;
  getConsentInfo?: () => Promise<ConsentInfo>;
  showPrivacyOptionsForm?: () => Promise<unknown>;
  reset?: () => void;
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
/** The account whose consent the current session is allowed to use. */
let lastConsentUid: string | null = null;
let sdkInitialized = false;
let consentRefresh: Promise<void> | null = null;

/** True only after UMP says ads may be requested for the signed-in account. */
let adsAllowed = false;
const consentListeners = new Set<() => void>();

function setAdsAllowed(value: boolean): void {
  if (adsAllowed === value) return;
  adsAllowed = value;
  consentListeners.forEach((listener) => listener());
}

/** Snapshot for ad components: false until consent allows ad requests. */
export function getAdConsentAllowed(): boolean {
  return adsAllowed;
}

/** Subscribe to consent changes. Ad components show or hide without a reload. */
export function subscribeAdConsent(listener: () => void): () => void {
  consentListeners.add(listener);
  return () => {
    consentListeners.delete(listener);
  };
}

/** Test seam: forget module-level state between test cases. */
export function resetMobileAdsForTests(): void {
  if (authUnsubscribe) {
    try {
      authUnsubscribe();
    } catch {
      // The auth mock may not return an unsubscribe function.
    }
  }
  authUnsubscribe = null;
  initialization = null;
  lastConsentUid = null;
  sdkInitialized = false;
  consentRefresh = null;
  setAdsAllowed(false);
}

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

function clearConsentState(ads: AdsModule): void {
  setAdsAllowed(false);
  const consent = ads.AdsConsent;
  if (!consent?.reset) return;
  try {
    // UMP stores consent on the device. Clearing it on sign-out and account
    // switches stops the next account from inheriting this account's decision;
    // the next signed-in account fetches its own decision with its sync ID.
    consent.reset();
  } catch {
    // A reset failure must not keep the previous account's ads allowed.
  }
}

async function gatherForAccount(ads: AdsModule, uid: string): Promise<void> {
  if (consentRefresh) {
    await consentRefresh;
    return gatherForAccount(ads, uid);
  }
  consentRefresh = (async () => {
    const consent = ads.AdsConsent;
    if (!consent?.gatherConsent) return;
    if (lastConsentUid !== uid) return;
    const consentSyncId = await createConsentSyncId(uid);
    let canRequestAds = false;
    try {
      const result = await consent.gatherConsent({ consentSyncId });
      canRequestAds = Boolean(result?.canRequestAds);
    } catch {
      // Offline or failed update: never reuse another account's local decision.
      // Only a consent result already checked for this same account may allow ads.
      canRequestAds = false;
    }
    // The session may have switched accounts or signed out while UMP was busy.
    if (lastConsentUid !== uid) return;
    setAdsAllowed(canRequestAds);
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
        clearConsentState(ads);
        if (nextUid) void gatherForAccount(ads, nextUid).catch(() => {});
      });
    }

    if (!currentUid) {
      setAdsAllowed(false);
      return false;
    }
    try {
      await gatherForAccount(ads, currentUid);
      return adsAllowed;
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
  const uid = auth?.currentUser?.uid ?? null;
  // Withdrawing consent, or signing out, must stop ad requests immediately.
  const allowed = Boolean(updated?.canRequestAds) && Boolean(uid) && uid === lastConsentUid;
  setAdsAllowed(allowed);
  if (allowed) await initializeSdk(ads);
}

export function hasNativeAds(): boolean {
  return Boolean(getMobileAds()?.BannerAd);
}
