/**
 * Web has no AdMob native SDK. Metro picks this file for the web bundle, so the
 * native package is never imported there and the designed placeholders show.
 */
export function getMobileAds(): null {
  return null;
}

export async function initializeMobileAds(): Promise<boolean> {
  return false;
}

export function getAdConsentAllowed(): boolean {
  return false;
}

export function subscribeAdConsent(_listener: () => void): () => void {
  return () => {};
}

export async function showAdPrivacyOptions(): Promise<void> {
  throw new Error('Ad privacy controls are available only in the Android and iOS app.');
}

export function hasNativeAds(): boolean {
  return false;
}
