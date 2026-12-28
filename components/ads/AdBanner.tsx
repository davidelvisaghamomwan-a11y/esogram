/**
 * Bottom banner. 320x50, dismissible, and only on the screens where a banner
 * cannot cover content: never Live, Reels, Stories or the camera.
 *
 * A real `BannerAd` renders in a dev/release build. Without the native SDK
 * (web, Expo Go) the same slot draws a labelled placeholder so layout, close
 * and impression logging can be tested.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AD_COLORS, AD_SIZES, AD_UNITS } from '@/config/ads';
import { recordAdClick, recordAdImpression } from '@/lib/adsApi';
import { getMobileAds } from '@/lib/ads/mobileAds';
import { useAdStore } from '@/store/adStore';
import { useStaffStore } from '@/store/staffStore';
import { useTheme } from '@/lib/theme';
import { AdBadge } from './AdBadge';

type Props = { placement: 'feed' | 'profile' | 'shop' };

const UNIT_FOR = {
  feed: AD_UNITS.bannerFeed,
  profile: AD_UNITS.bannerProfile,
  shop: AD_UNITS.bannerShop,
} as const;

export function AdBanner({ placement }: Props) {
  const theme = useTheme();
  const adsRemoved = useAdStore((state) => state.adsRemoved);
  const isPremium = useAdStore((state) => state.isPremium);
  const hiddenAds = useAdStore((state) => state.hiddenAds);
  const hideAd = useAdStore((state) => state.hideAd);
  const staffAccess = useStaffStore((state) => state.hasAccess) === true;
  const checkStaff = useStaffStore((state) => state.check);
  const unitId = UNIT_FOR[placement];
  const recorded = useRef(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    void checkStaff();
  }, [checkStaff]);

  const allowed =
    !hiddenAds.includes(unitId) && !dismissed && (staffAccess || (!adsRemoved && !isPremium));

  useEffect(() => {
    if (!allowed || recorded.current) return;
    recorded.current = true;
    void recordAdImpression({ adUnitId: unitId, placement, type: 'BANNER' });
  }, [allowed, placement, unitId, staffAccess]);

  const ads = getMobileAds() as
    | { BannerAd?: unknown; BannerAdSize?: { BANNER?: string }; AdEventType?: { CLICKED?: string } }
    | null;
  const Banner = ads?.BannerAd as
    | ComponentType<{
        unitId: string;
        size: string;
        onAdEvent?: (event: string) => void;
        onPaid?: (payload: unknown) => void;
      }>
    | undefined;

  // Android monetization is InMobi-only, and never show a fake placeholder box
  // when the native BannerAd SDK is not available (e.g. web).
  if (Platform.OS === 'android' || !allowed || !Banner || !ads?.BannerAdSize?.BANNER) return null;

  return (
    <View
      style={[
        styles.wrap,
        {
          width: AD_SIZES.bannerWidth,
          height: AD_SIZES.bannerHeight,
          borderColor: theme.border,
        },
      ]}>
      {Banner && ads?.BannerAdSize?.BANNER ? (
        <Banner
          unitId={unitId}
          size={ads.BannerAdSize.BANNER}
          onAdEvent={(event: string) => {
            if (event === 'clicked') {
              void recordAdClick({ adUnitId: unitId, placement, type: 'BANNER' });
            }
          }}
          onPaid={() => {}}
        />
      ) : (
        <Pressable
          style={styles.fallback}
          onPress={() => void recordAdClick({ adUnitId: unitId, placement, type: 'BANNER' })}
          accessibilityRole="link"
          accessibilityLabel="Banner ad space">
          <AdBadge />
          <Text style={[styles.label, { color: theme.textMuted }]}>AdMob banner · 320×50</Text>
        </Pressable>
      )}
      <Pressable
        onPress={() => {
          setDismissed(true);
          hideAd(unitId, placement);
        }}
        style={styles.close}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Close banner">
        <Ionicons name="close" size={12} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: AD_COLORS.badgeBg,
    marginVertical: 6,
  },
  fallback: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
  },
  label: { fontSize: 11, fontWeight: '700' },
  close: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: AD_COLORS.closeBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
