/**
 * Native ad card — the ad that behaves like content.
 *
 * Feed and Reels place it between posts, never over a video. It reads as a
 * post but says `Ad` and `Sponsored`, offers `Hide` and `Why this ad?`, and
 * opens the advertiser in the browser. The house fallback (Esogram Premium)
 * shows when no paid campaign is live, so the slot never renders empty.
 */
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { Image } from 'expo-image';
import { useOnScreen } from '@/lib/hooks/useOnScreen';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AD_COLORS, AD_SIZES, AD_UNITS } from '@/config/ads';
import { recordAdEvent, type DeliveredAd } from '@/lib/api';
import { recordAdClick, recordAdImpression } from '@/lib/adsApi';
import { useAdStore } from '@/store/adStore';
import { useTheme } from '@/lib/theme';
import { AdBadge, SponsoredLabel } from './AdBadge';
import { InMobiNativeCard } from './InMobiNativeCard';

type Props = {
  ad?: DeliveredAd | null;
  placement: 'feed' | 'reels';
  variant?: 'feed' | 'reels';
  onHidden?: () => void;
};

const HOUSE = {
  title: 'Go ad-free with Esogram Premium',
  description: 'Remove every ad, keep every feature. See the plans in Ad settings.',
  cta: 'SEE PLANS',
  url: '',
};

const REPORT_REASONS = ['Misleading', 'Adult content', 'Scam', 'Repeated ad', 'Other'];

export function NativeAdCard({ ad, placement, variant = 'feed', onHidden }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const adUnitId = placement === 'reels' ? AD_UNITS.nativeReels : AD_UNITS.nativeFeed;
  const hiddenAds = useAdStore((state) => state.hiddenAds);
  const mutedAdvertisers = useAdStore((state) => state.mutedAdvertisers);
  const hideAd = useAdStore((state) => state.hideAd);
  const reportAd = useAdStore((state) => state.reportAd);
  const recorded = useRef(false);
  const fade = useRef(new Animated.Value(0)).current;
  const [closed, setClosed] = useState(false);

  const advertiser = ad ? String(ad.advertiser_label || 'Advertiser') : 'Esogram';
  const unit = ad ? ad.id : adUnitId;

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [fade]);

  // One impression per mount. The Worker dedupes nothing here: a scroll past
  // is a real view, as on Instagram.
  useEffect(() => {
    if (recorded.current || closed || !ad) return;
    if (hiddenAds.includes(unit) || mutedAdvertisers.includes(advertiser)) return;
    recorded.current = true;
    if (ad) void recordAdEvent(ad.id, 'impression', placement.toUpperCase()).catch(() => {});
    else void recordAdImpression({ adUnitId: unit, placement, type: 'NATIVE' });
  }, [advertiser, closed, hiddenAds, mutedAdvertisers, placement, unit]);

  if (closed) return null;
  if (hiddenAds.includes(unit) || mutedAdvertisers.includes(advertiser)) return null;
  if (!ad) return <InMobiNativeCard placement={placement} onHidden={onHidden} />;

  const close = () => {
    setClosed(true);
    hideAd(unit, placement, ad ? advertiser : undefined);
    onHidden?.();
  };

  const open = () => {
    if (ad) void recordAdEvent(ad.id, 'click', placement.toUpperCase()).catch(() => {});
    else void recordAdClick({ adUnitId: unit, placement, type: 'NATIVE' });
    if (ad?.cta_url) {
      Linking.openURL(ad.cta_url).catch(() => {});
    } else {
      router.push('/ads/settings' as never);
    }
  };

  const whyThisAd = () => {
    const muted = mutedAdvertisers.includes(advertiser);
    const options = [
      { text: 'Close', style: 'cancel' as const },
      {
        text: muted ? `Unmute ${advertiser}` : `Mute ${advertiser}`,
        onPress: () =>
          useAdStore.setState((state) => ({
            mutedAdvertisers: muted
              ? state.mutedAdvertisers.filter((name) => name !== advertiser)
              : [...state.mutedAdvertisers, advertiser],
          })),
      },
      { text: 'Ad settings', onPress: () => router.push('/ads/settings' as never) },
    ];
    Alert.alert(
      'Why this ad?',
      `This ad is paid for by ${advertiser}. It is shown by placement and your ad settings. You can hide it now or turn off personalized ads.`,
      options
    );
  };

  const report = () => {
    Alert.alert('Report this ad', 'Why is this ad wrong?', [
      { text: 'Cancel', style: 'cancel' },
      ...REPORT_REASONS.map((reason) => ({
        text: reason,
        onPress: () => {
          void reportAd(unit, placement, reason).then(() => {
            setClosed(true);
            onHidden?.();
          });
        },
      })),
    ]);
  };

  const dark = variant === 'reels';
  const title = ad ? ad.title : HOUSE.title;
  const description = ad ? ad.description ?? '' : HOUSE.description;
  const cta = ad ? ad.cta_type.replaceAll('_', ' ') : HOUSE.cta;

  return (
    <Animated.View
      style={[
        styles.card,
        {
          opacity: fade,
          backgroundColor: dark ? 'rgba(0,0,0,0.86)' : theme.background,
          borderColor: dark ? 'rgba(255,255,255,0.16)' : theme.border,
          padding: AD_SIZES.cardPadding,
          gap: AD_SIZES.gap,
        },
      ]}
      accessibilityRole="none">
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <AdBadge light={dark} />
          <SponsoredLabel light={dark} />
          <Text
            numberOfLines={1}
            style={[styles.advertiser, { color: dark ? '#D3D3D3' : theme.textMuted }]}>
            · {advertiser}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <Pressable onPress={whyThisAd} hitSlop={8} accessibilityLabel="Why this ad?">
            <Text style={[styles.why, { color: dark ? '#D3D3D3' : theme.textMuted }]}>
              Why this ad?
            </Text>
          </Pressable>
          <Pressable
            onPress={close}
            hitSlop={8}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Hide this ad">
            <Ionicons name="close" size={14} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`Open ${advertiser}`}>
        {ad?.media_url && ad.media_type === 'IMAGE' ? (
          <Image
            source={{ uri: ad.media_url }}
            style={styles.media}
            contentFit="cover"
            transition={160}
          />
        ) : ad?.media_url && ad.media_type === 'VIDEO' ? (
          <AdVideo uri={ad.media_url} />
        ) : (
          <View style={[styles.media, styles.mediaFallback]}>
            <Ionicons name="sparkles" size={26} color={AD_COLORS.ctaBg} />
            <Text style={styles.fallbackText}>Esogram Premium</Text>
          </View>
        )}

        <View style={styles.body}>
          <Text
            numberOfLines={2}
            style={[styles.title, { color: dark ? '#FFFFFF' : theme.text }]}>
            {title}
          </Text>
          {description ? (
            <Text
              numberOfLines={3}
              style={[styles.description, { color: dark ? '#D3D3D3' : theme.textMuted }]}>
              {description}
            </Text>
          ) : null}
          <View style={styles.ctaRow}>
            <Pressable
              onPress={open}
              style={styles.cta}
              accessibilityRole="button"
              accessibilityLabel={cta}>
              <Text style={styles.ctaText}>{cta}</Text>
            </Pressable>
            <Pressable onPress={report} hitSlop={8} accessibilityLabel="Report this ad">
              <Text style={[styles.report, { color: dark ? '#D3D3D3' : theme.textMuted }]}>
                Report
              </Text>
            </Pressable>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function AdVideo({ uri }: { uri: string }) {
  // The ad video follows the screen and its own place in the feed. Leaving Home
  // stops it, and so does scrolling the card out of view. It plays on from where
  // it stopped when the card comes back.
  const focused = useIsFocused();
  const { ref, visible } = useOnScreen();
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  const shouldPlay = focused && visible;

  useEffect(() => {
    if (shouldPlay) player.play();
    else player.pause();
  }, [player, shouldPlay]);

  return (
    <View ref={ref} style={[styles.media, { overflow: 'hidden' }]}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  advertiser: { fontSize: 11, fontWeight: '600', flexShrink: 1 },
  why: { fontSize: 11, fontWeight: '700', textDecorationLine: 'underline' },
  close: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AD_COLORS.closeBg,
  },
  media: {
    width: '100%',
    aspectRatio: 1.35,
    borderRadius: 10,
    backgroundColor: AD_COLORS.mediaBg,
  },
  mediaFallback: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  fallbackText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  body: { gap: 6, marginTop: 10 },
  title: { fontSize: 14, fontWeight: '700' },
  description: { fontSize: 13, lineHeight: 18 },
  ctaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cta: {
    minHeight: AD_SIZES.ctaHeight,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: AD_COLORS.ctaBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { color: AD_COLORS.ctaText, fontSize: 13, fontWeight: '800', letterSpacing: 0.3 },
  report: { fontSize: 11, fontWeight: '600' },
});
