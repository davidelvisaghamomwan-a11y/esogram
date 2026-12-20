import { Platform, requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import { createElement, type ComponentType } from 'react';

export type InMobiNativeAdProps = {
  accountId: string;
  placementId: number;
  style?: object;
  onAdLoaded?: (event: { nativeEvent: { title: string; advertiser: string; description: string } }) => void;
  onAdFailed?: (event: { nativeEvent: { message: string } }) => void;
  onAdImpression?: () => void;
  onAdClicked?: () => void;
};

let NativeInMobiView: ComponentType<InMobiNativeAdProps> | null = null;
if (Platform.OS === 'android' && requireOptionalNativeModule('EsogramInMobi')) {
  try {
    NativeInMobiView = requireNativeViewManager<InMobiNativeAdProps>('EsogramInMobi');
  } catch {
    // Older installed builds and Expo Go do not contain this native module.
    NativeInMobiView = null;
  }
}

export function isInMobiNativeAvailable(): boolean {
  return NativeInMobiView != null;
}

/** In-feed native placement. No interstitial or full-screen format is exposed. */
export function InMobiNativeAd(props: InMobiNativeAdProps) {
  if (!NativeInMobiView) return null;
  return createElement(NativeInMobiView, props);
}
