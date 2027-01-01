/**
 * Web has no AdMob native SDK. Metro picks this file for the web bundle, so the
 * native package is never imported there and the designed placeholders show.
 */
export function getMobileAds(): null {
  return null;
}

export async function canRequestAds(): Promise<boolean> {
  return false;
}

export async function initializeMobileAds(): Promise<boolean> {
  return false;
}

export function hasNativeAds(): boolean {
  return false;
}
