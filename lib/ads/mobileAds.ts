/**
 * The AdMob native SDK behind one small, safe door.
 *
 * Ads are account-gated: wait for Firebase to restore the signed-in session,
 * then pass a one-way SHA-256 identifier to Google's UMP consent sync. Reuse on a new
 * phone depends on AdMob consent group membership and decision validity.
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
  requestInfoUpdate: (options: ConsentOptions) => Promise<ConsentInfo>;
  loadAndShowConsentFormIfRequired: () => Promise<ConsentInfo>;
  getConsentInfo?: () => Promise<ConsentInfo>;
  showPrivacyOptionsForm: () => Promise<unknown>;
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
// UMP has one native store and presenter. Serialize updates and forms, even
// across logout and immediate re-login to the same Firebase account.
let session = 0;
let umpQueue = Promise.resolve();
let privacyPending = false;

function isCurrent(uid: string, generation: number): boolean {
  return generation === session && uid === lastConsentUid && uid === auth?.currentUser?.uid;
}

function runUmp(action: () => Promise<void>): Promise<void> {
  const result = umpQueue.then(action);
  umpQueue = result.catch(() => {});
  return result;
}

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
  session++;
  umpQueue = Promise.resolve();
  privacyPending = false;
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

function gatherForAccount(ads: AdsModule, uid: string): Promise<void> {
  const generation = session;
  return runUmp(async () => {
    const consent = ads.AdsConsent;
    if (!consent || !isCurrent(uid, generation)) return;
    const consentSyncId = await createConsentSyncId(uid);
    if (!isCurrent(uid, generation)) return;
    await consent.requestInfoUpdate({ consentSyncId });
    // Unlike gatherConsent(), check for account changes before presenting UI.
    if (!isCurrent(uid, generation)) return;
    const info = await consent.loadAndShowConsentFormIfRequired();
    if (!isCurrent(uid, generation) || !info.canRequestAds) return;
    await initializeSdk(ads);
    if (isCurrent(uid, generation)) setAdsAllowed(true);
  });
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
        session++;
        setAdsAllowed(false);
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
  const uid = lastConsentUid;
  const generation = session;
  if (!uid || !isCurrent(uid, generation)) {
    throw new Error('Sign in to manage advertising privacy.');
  }
  if (privacyPending) return;
  privacyPending = true;
  try {
    await runUmp(async () => {
      if (!isCurrent(uid, generation)) return;
      setAdsAllowed(false);
      // Refresh explicitly so Settings can recover after an offline launch.
      const consentSyncId = await createConsentSyncId(uid);
      if (!isCurrent(uid, generation)) return;
      await consent.requestInfoUpdate({ consentSyncId });
      if (!isCurrent(uid, generation)) return;
      await consent.showPrivacyOptionsForm();
      if (!isCurrent(uid, generation)) return;
      const updated = await consent.getConsentInfo?.();
      if (!isCurrent(uid, generation) || !updated?.canRequestAds) return;
      await initializeSdk(ads);
      if (isCurrent(uid, generation)) setAdsAllowed(true);
    });
  } finally {
    privacyPending = false;
  }
}

export function hasNativeAds(): boolean {
  return Boolean(getMobileAds()?.BannerAd);
}
