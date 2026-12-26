import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { InMobiNativeAd, isInMobiNativeAvailable } from '@esogram/inmobi';
import { canRequestAds, initializeMobileAds } from '@/lib/ads/mobileAds';
import { useAdStore } from '@/store/adStore';
import { useStaffStore } from '@/store/staffStore';

const INMOBI_ACCOUNT_ID = '68186f3734764728a496310f21827591';
const INMOBI_NATIVE_PLACEMENT_ID = 10000937021;
const INMOBI_HIDDEN_UNIT = { feed: 'inmobi:native:feed', reels: 'inmobi:native:reels' } as const;

type Props = { placement: 'feed' | 'reels'; onHidden?: () => void; placeholder?: React.ReactNode };

/** Direct InMobi native placement on Android. Failed InMobi requests stay empty; never fall back to Google. */
export function InMobiNativeCard({ placement, onHidden, placeholder = null }: Props) {
  const unit = INMOBI_HIDDEN_UNIT[placement];
  const premiumOrRemoved = useAdStore(s => s.adsRemoved || s.isPremium);
  const hidden = useAdStore(s => s.hiddenAds.includes(unit));
  const staffAccess = useStaffStore(s => s.hasAccess) === true;
  const disabled = hidden || (!staffAccess && premiumOrRemoved);
  const hideAd = useAdStore(s => s.hideAd);
  const [closed, setClosed] = useState(false);
  const [fallback, setFallback] = useState(Platform.OS !== 'android' || !isInMobiNativeAvailable());
  const [loaded, setLoaded] = useState(false);
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (disabled || closed) return;
    let active = true;
    void canRequestAds().then(ready => { if (active) setAllowed(ready); });
    return () => { active = false; };
  }, [disabled, closed]);

  useEffect(() => {
    if (!allowed || disabled || closed || loaded || fallback) return;
    const timer = setTimeout(() => setFallback(true), 15000);
    return () => clearTimeout(timer);
  }, [allowed, disabled, closed, loaded, fallback]);

  if (disabled || closed || !allowed) return placeholder;
  const hide = () => {
    hideAd(unit, placement);
    setClosed(true);
    onHidden?.();
  };
  if (fallback) return placeholder;

  return (
    <View style={{ width: '100%', overflow: 'hidden', borderRadius: 14 }}>
      {!loaded && placeholder}
      <View style={loaded ? undefined : { position: 'absolute', width: '100%', opacity: 0 }} pointerEvents={loaded ? 'auto' : 'none'}>
        <InMobiNativeAd
          accountId={INMOBI_ACCOUNT_ID}
          placementId={INMOBI_NATIVE_PLACEMENT_ID}
          style={{ width: '100%', height: 320 }}
          onAdLoaded={() => setLoaded(true)}
          onAdFailed={() => setFallback(true)}
        />
      </View>
      {loaded && (
        <Pressable onPress={hide} accessibilityRole="button" accessibilityLabel={`Hide ${placement} advertisement`} style={{ position: 'absolute', top: 4, right: 54, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: '#555' }}>
          <Text style={{ color: '#fff', fontSize: 14 }}>×</Text>
        </Pressable>
      )}
    </View>
  );
}
