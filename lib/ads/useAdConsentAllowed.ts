import { useSyncExternalStore } from 'react';
import { getAdConsentAllowed, subscribeAdConsent } from './mobileAds';

/**
 * True only after Google UMP allows ad requests for the signed-in account.
 * Ad components use this so ads hide on sign-out and during account switches.
 */
export function useAdConsentAllowed(): boolean {
  return useSyncExternalStore(subscribeAdConsent, getAdConsentAllowed, getAdConsentAllowed);
}
