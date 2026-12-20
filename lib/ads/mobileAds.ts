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
    createForAdRequest: (unitId: string) => {
      load: () => void;
      show: () => void;
      addAdEventListener: (event: string, handler: () => void) => () => void;
    };
  };
  RewardedAd?: {
    createForAdRequest: (unitId: string, requestOptions?: { serverSideVerificationOptions?: { userId: string; customData: string } }) => {
      load: () => void;
      show: () => void;
      addAdEventListener: (event: string, handler: (payload?: unknown) => void) => () => void;
    };
  };
  RewardedAdEventType?: { LOADED: string; EARNED_REWARD: string };
  AdEventType?: { LOADED: string; CLOSED: string; ERROR: string; OPENED: string; CLICKED: string; IMPRESSION: string };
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

/** Starts the SDK once. Safe to call on every mount. */
let initialization: Promise<boolean> | null = null;

/** Collect the current EEA/UK consent choice before the SDK requests ads. */
export async function initializeMobileAds(): Promise<boolean> {
  if (initialization) return initialization;
  initialization = (async () => {
    const ads = getMobileAds() as (AdsModule & {
      AdsConsent?: {
        gatherConsent?: () => Promise<{ canRequestAds?: boolean }>;
        getConsentInfo?: () => Promise<{ canRequestAds?: boolean }>;
      };
    }) | null;
    if (!ads?.default) return false;

    const consent = ads.AdsConsent;
    let canRequestAds = false;
    try {
      if (consent?.gatherConsent) {
        const result = await consent.gatherConsent();
        canRequestAds = Boolean(result?.canRequestAds);
      } else if (consent?.getConsentInfo) {
        const result = await consent.getConsentInfo();
        canRequestAds = Boolean(result?.canRequestAds);
      }
    } catch {
      // UMP can fail to refresh while offline. A valid prior-session choice
      // may still permit ads, but never bypass the consent gate.
      try {
        const previous = await consent?.getConsentInfo?.();
        canRequestAds = Boolean(previous?.canRequestAds);
      } catch {
        canRequestAds = false;
      }
    }
    if (!canRequestAds) return false;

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
