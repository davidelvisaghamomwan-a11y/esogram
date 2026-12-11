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
    createForAdRequest: (unitId: string) => {
      load: () => void;
      show: () => void;
      addAdEventListener: (event: string, handler: (payload?: unknown) => void) => () => void;
    };
  };
  RewardedAdEventType?: { LOADED: string; EARNED_REWARD: string };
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

/** Starts the SDK once. Safe to call on every mount. */
export async function initializeMobileAds(): Promise<boolean> {
  const ads = getMobileAds();
  if (!ads?.default) return false;
  try {
    await ads.default().initialize();
    return true;
  } catch {
    return false;
  }
}

export function hasNativeAds(): boolean {
  return Boolean(getMobileAds()?.BannerAd);
}
