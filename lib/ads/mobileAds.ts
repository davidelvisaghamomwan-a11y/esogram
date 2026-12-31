/**
 * The AdMob native SDK behind one small, safe door.
 *
 * `react-native-google-mobile-ads` contains native code, so it is not in Expo
 * Go and not on web. Every caller gets `null` there and shows the designed
 * placeholder instead, which keeps the app usable in a preview build. A real
 * dev/release build loads the module and shows real units.
 */
type AdsModule = {
  default?: () => { initialize: () => Promise<unknown> };
  BannerAd?: unknown;
  BannerAdSize?: unknown;
  InterstitialAd?: {
    createForAdRequest: (unitId: string, options?: { serverSideVerificationOptions?: { userId: string; customData: string } }) => {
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
  AdEventType?: { CLOSED: string; ERROR: string; OPENED: string; CLICKED: string };
  AdEventType?: { LOADED: string; CLOSED: string; ERROR: string; OPENED: string; CLICKED: string };
  TestIds?: Record<string, string>;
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

/** Resolve the EEA/UK consent gate without requiring AdMob itself to initialize. */
let consentPermission: Promise<boolean> | null = null;

export async function canRequestAds(): Promise<boolean> {
  if (consentPermission) return consentPermission;
  consentPermission = (async () => {
    const ads = getMobileAds() as (AdsModule & {
      AdsConsent?: {
        gatherConsent?: () => Promise<{ canRequestAds?: boolean }>;
        getConsentInfo?: () => Promise<{ canRequestAds?: boolean }>;
      };
    }) | null;
    const consent = ads?.AdsConsent;
    if (!consent) return false;
    try {
      if (consent.gatherConsent) {
        const result = await consent.gatherConsent();
        return Boolean(result?.canRequestAds);
      }
      if (consent.getConsentInfo) {
        const result = await consent.getConsentInfo();
        return Boolean(result?.canRequestAds);
      }
    } catch {
      try {
        const previous = await consent.getConsentInfo?.();
        return Boolean(previous?.canRequestAds);
      } catch {
        return false;
      }
    }
    return false;
  })();
  return consentPermission;
}

/** Starts AdMob once, after consent. InMobi uses canRequestAds() independently. */
let initialization: Promise<boolean> | null = null;

export async function initializeMobileAds(): Promise<boolean> {
  if (initialization) return initialization;
  initialization = (async () => {
    const ads = getMobileAds();
    if (!ads?.default || !(await canRequestAds())) return false;
    try {
      await ads.default().initialize();
      return true;
    } catch {
      return false;
    }
  })();
  return initialization;
}

export function hasNativeAds(): boolean {
  return Boolean(getMobileAds()?.BannerAd);
}
