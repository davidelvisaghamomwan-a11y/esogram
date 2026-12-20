import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { InMobiNativeAd, isInMobiNativeAvailable } from '@esogram/inmobi';
import { initializeMobileAds } from '@/lib/ads/mobileAds';
import { AdMobNativeCard } from './AdMobNativeCard';

const INMOBI_ACCOUNT_ID = '68186f3734764728a496310f21827591';
const INMOBI_NATIVE_PLACEMENT_ID = 10000937021;

type Props = { placement: 'feed' | 'reels'; onHidden?: () => void };

/** Direct InMobi native placement on Android; AdMob remains the fallback and iOS provider. */
export function InMobiNativeCard({ placement, onHidden }: Props) {
  const [fallback, setFallback] = useState(Platform.OS !== 'android');
  const [loaded, setLoaded] = useState(false);
  const [consentReady, setConsentReady] = useState(Platform.OS !== 'android');

  useEffect(() => {
    if (Platform.OS === 'android' && !isInMobiNativeAvailable()) {
      setFallback(true);
      return;
    }
    if (Platform.OS === 'android') {
      let active = true;
      void initializeMobileAds().then((allowed) => { if (active) setConsentReady(allowed); });
      return () => { active = false; };
    }
    return undefined;
  }, []);

  if (fallback) return <AdMobNativeCard placement={placement} onHidden={onHidden} />;
  if (!consentReady) return null;

  return (
    <View style={{ width: '100%', minHeight: loaded ? 240 : 0, overflow: 'hidden', borderRadius: 14 }}>
      <InMobiNativeAd
        accountId={INMOBI_ACCOUNT_ID}
        placementId={INMOBI_NATIVE_PLACEMENT_ID}
        style={{ width: '100%' }}
        onAdLoaded={() => setLoaded(true)}
        onAdFailed={() => setFallback(true)}
      />
      <Pressable onPress={onHidden} accessibilityRole="button" accessibilityLabel={`Hide ${placement} advertisement`} style={{ position: 'absolute', top: 6, right: 6, zIndex: 2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, backgroundColor: '#555' }}>
        <Text style={{ color: '#fff', fontSize: 14 }}>×</Text>
      </Pressable>
    </View>
  );
}
