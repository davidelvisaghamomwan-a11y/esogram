import { useState } from 'react';
import { Platform, View } from 'react-native';
import { InMobiNativeAd } from '@esogram/inmobi';
import { AD_UNITS } from '@/config/ads';
import { AdMobNativeCard } from './AdMobNativeCard';

const INMOBI_ACCOUNT_ID = '68186f3734764728a496310f21827591';
const INMOBI_NATIVE_PLACEMENT_ID = 10000937021;

type Props = { placement: 'feed' | 'reels'; onHidden?: () => void };

/** Direct InMobi native placement on Android; AdMob remains the fallback and iOS provider. */
export function InMobiNativeCard({ placement, onHidden }: Props) {
  const [fallback, setFallback] = useState(Platform.OS !== 'android');
  const [loaded, setLoaded] = useState(false);

  if (fallback) return <AdMobNativeCard placement={placement} onHidden={onHidden} />;

  return (
    <View style={{ width: '100%', minHeight: loaded ? 240 : 0, overflow: 'hidden', borderRadius: 14 }}>
      <InMobiNativeAd
        accountId={INMOBI_ACCOUNT_ID}
        placementId={INMOBI_NATIVE_PLACEMENT_ID}
        style={{ width: '100%' }}
        onAdLoaded={() => setLoaded(true)}
        onAdFailed={() => setFallback(true)}
      />
    </View>
  );
}
