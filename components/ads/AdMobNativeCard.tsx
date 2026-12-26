import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AD_COLORS, AD_UNITS } from '@/config/ads';
import { getMobileAds } from '@/lib/ads/mobileAds';
import { useAdStore } from '@/store/adStore';
import { useStaffStore } from '@/store/staffStore';
import { useTheme } from '@/lib/theme';

type Props = { placement: 'feed' | 'reels'; onHidden?: () => void; placeholder?: React.ReactNode };

type NativeAdObject = {
  headline?: string;
  body?: string;
  advertiser?: string;
  callToAction?: string;
  icon?: { url?: string };
  destroy?: () => void;
};

export function AdMobNativeCard({ placement, onHidden, placeholder = null }: Props) {
  const theme = useTheme();
  const hiddenAds = useAdStore((state) => state.hiddenAds);
  const adsRemoved = useAdStore((state) => state.adsRemoved);
  const isPremium = useAdStore((state) => state.isPremium);
  const hideAd = useAdStore((state) => state.hideAd);
  const staffAccess = useStaffStore((state) => state.hasAccess) === true;
  const adsOff = !staffAccess && (adsRemoved || isPremium);
  const unitId = placement === 'reels' ? AD_UNITS.nativeReels : AD_UNITS.nativeFeed;
  const [nativeAd, setNativeAd] = useState<NativeAdObject | null>(null);
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState(false);

  const sdk = getMobileAds() as any;
  const NativeAdView = sdk?.NativeAdView;
  const NativeAsset = sdk?.NativeAsset;
  const NativeMediaView = sdk?.NativeMediaView;
  const NativeAssetType = sdk?.NativeAssetType;
  const NativeAd = sdk?.NativeAd;

  useEffect(() => {
    let active = true;
    if (adsOff || hiddenAds.includes(unitId)) return;
    if (!NativeAd?.createForAdRequest) {
      setFailed(true);
      return;
    }
    NativeAd.createForAdRequest(unitId)
      .then((loaded: NativeAdObject) => {
        if (!active) {
          loaded.destroy?.();
          return;
        }
        setNativeAd(loaded);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [NativeAd, adsOff, hiddenAds, unitId]);

  useEffect(() => () => nativeAd?.destroy?.(), [nativeAd]);

  // Hard safety guard: this legacy Google native-ad component must never serve on Android.
  if (Platform.OS === 'android' || adsOff || closed || hiddenAds.includes(unitId) || failed || !nativeAd ||
      !NativeAdView || !NativeAsset || !NativeMediaView || !NativeAssetType) {
    return placeholder;
  }

  const close = () => {
    setClosed(true);
    hideAd(unitId, placement);
    onHidden?.();
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
      <View style={styles.header}>
        <View style={styles.identity}>
          <View style={styles.identityText}>
            <Text style={[styles.headline, { color: theme.text }]}>Sponsored</Text>
          </View>
          <Text style={styles.adBadge}>Ad</Text>
        </View>
        <Pressable onPress={close} hitSlop={8} accessibilityRole="button" accessibilityLabel="Hide this ad">
          <Text style={[styles.close, { color: theme.textMuted }]}>×</Text>
        </Pressable>
      </View>
      <NativeAdView nativeAd={nativeAd}>
        {nativeAd.icon?.url ? (
          <NativeAsset assetType={NativeAssetType.ICON}>
            <Image source={{ uri: nativeAd.icon.url }} style={styles.assetIcon} />
          </NativeAsset>
        ) : null}
        <NativeAsset assetType={NativeAssetType.HEADLINE}>
          <Text style={[styles.headline, { color: theme.text }]}>{nativeAd.headline}</Text>
        </NativeAsset>
        {nativeAd.advertiser ? (
          <NativeAsset assetType={NativeAssetType.ADVERTISER}>
            <Text style={[styles.meta, { color: theme.textMuted }]}>{nativeAd.advertiser}</Text>
          </NativeAsset>
        ) : null}
        {nativeAd.body ? (
          <NativeAsset assetType={NativeAssetType.BODY}>
            <Text style={[styles.body, { color: theme.textMuted }]}>{nativeAd.body}</Text>
          </NativeAsset>
        ) : null}
        <NativeMediaView style={styles.media} />
        {nativeAd.callToAction ? (
          <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
            <Text style={styles.cta}>{nativeAd.callToAction}</Text>
          </NativeAsset>
        ) : null}
      </NativeAdView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 14, gap: 10, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 },
  identityText: { flex: 1, gap: 2 },
  headline: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 11 },
  adBadge: { color: '#FFFFFF', backgroundColor: '#777777', overflow: 'hidden', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, fontSize: 10, fontWeight: '800' },
  close: { fontSize: 22, lineHeight: 24, paddingHorizontal: 4 },
  assetIcon: { width: 42, height: 42, borderRadius: 8 },
  body: { fontSize: 13, lineHeight: 18, marginVertical: 6 },
  media: { width: '100%', aspectRatio: 1.5, borderRadius: 10, backgroundColor: AD_COLORS.mediaBg },
  cta: { alignSelf: 'flex-start', color: '#FFFFFF', backgroundColor: AD_COLORS.ctaBg, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 11, overflow: 'hidden', fontWeight: '800', marginTop: 8 },
});
