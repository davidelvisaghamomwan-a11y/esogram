import { Platform, requireNativeViewManager } from 'expo-modules-core';
import type { ComponentType } from 'react';

export type InMobiNativeAdProps = {
  accountId: string;
  placementId: number;
  style?: object;
  onAdLoaded?: (event: { nativeEvent: { title: string; advertiser: string; description: string } }) => void;
  onAdFailed?: (event: { nativeEvent: { message: string } }) => void;
  onAdImpression?: () => void;
  onAdClicked?: () => void;
};

const NativeInMobiView: ComponentType<InMobiNativeAdProps> | null =
  Platform.OS === 'android'
    ? requireNativeViewManager<InMobiNativeAdProps>('EsogramInMobi')
    : null;

/** In-feed native placement. No interstitial or full-screen format is exposed. */
export function InMobiNativeAd(props: InMobiNativeAdProps) {
  if (!NativeInMobiView) return null;
  return <NativeInMobiView {...props} />;
}
