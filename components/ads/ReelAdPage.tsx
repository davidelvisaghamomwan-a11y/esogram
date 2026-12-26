/**
 * ReelAdPage — one sponsored Reel page.
 *
 * It sits in the Reels pager as its own full-screen page between videos, the
 * same size and snap as a Reel. It never covers a playing Reel: when it is on
 * screen no Reel plays, and its look is separate from the Reels around it.
 *
 * Layout matches a Reel: full-screen media, `Sponsored` label top-left, the
 * advertiser photo and name, the Learn More / Shop Now button, and the
 * like / comment / share rail on the right.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AD_COLORS, AD_SIZES, AD_UNITS } from '@/config/ads';
import { recordAdClick, recordAdImpression } from '@/lib/adsApi';
import { recordAdEvent, type DeliveredAd } from '@/lib/api';
import { useAdStore } from '@/store/adStore';
import { AdBadge, SponsoredLabel } from './AdBadge';
import { InMobiNativeCard } from './InMobiNativeCard';
import { AdvertiserAvatar } from './AdvertiserAvatar';
import { ReelScrim } from '@/components/reels/ReelScrim';

const HOUSE = {
  title: 'Go ad-free with Esogram Premium',
  description: 'Remove every ad, keep every feature. See the plans in Ad settings.',
  cta: 'SEE PLANS',
};

const REPORT_REASONS = ['Misleading', 'Adult content', 'Scam', 'Repeated ad', 'Other'];

type Props = {
  ad: DeliveredAd | null;
  /** True only while this page is the snapped page on screen. */
  active: boolean;
  muted?: boolean;
  topInset: number;
  /** Height of the tab bar, so the buttons stay above it. */
  bottomInset: number;
  onHidden?: (adId?: string) => void;
};

function formatCta(value: string): string {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function ReelAdPage(props: Props) {
  if (props.ad || Platform.OS !== 'android') return <SponsoredReel {...props} />;

  // Reuse the existing swipeable break. Keep the house promotion available
  // while loading or if neither network fills this slot.
  return (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 12 }}>
      <InMobiNativeCard
        placement="reels"
        placeholder={<View style={{ height: 320 }}><SponsoredReel {...props} active={false} topInset={0} bottomInset={0} /></View>}
      />
    </View>
  );
}

function SponsoredReel({ ad, active, muted = false, topInset, bottomInset, onHidden }: Props) {
  const router = useRouter();
  const hideAd = useAdStore((state) => state.hideAd);
  const reportAd = useAdStore((state) => state.reportAd);
  const [liked, setLiked] = useState(false);
  const recorded = useRef(false);

  const advertiser = ad ? String(ad.advertiser_label || 'Advertiser') : 'Esogram';
  const unit = ad ? ad.id : AD_UNITS.nativeReels;
  const title = ad ? ad.title : HOUSE.title;
  const description = ad ? ad.description ?? '' : HOUSE.description;
  const cta = ad ? formatCta(ad.cta_type || 'LEARN_MORE') : HOUSE.cta;

  // One impression when the page snaps into view.
  useEffect(() => {
    if (!active || recorded.current) return;
    recorded.current = true;
    if (ad) void recordAdEvent(ad.id, 'impression', 'REELS').catch(() => {});
    else void recordAdImpression({ adUnitId: unit, placement: 'reels', type: 'NATIVE' });
  }, [active, ad, unit]);

  const open = () => {
    if (ad) {
      void recordAdEvent(ad.id, 'click', 'REELS').catch(() => {});
      // The advert destination opens outside the app with Linking.openURL.
      if (ad.cta_url) {
        void Linking.openURL(ad.cta_url).catch(() => {
          Alert.alert('Could not open link', 'Try again later.');
        });
      }
      return;
    }
    void recordAdClick({ adUnitId: unit, placement: 'reels', type: 'NATIVE' });
    router.push('/ads/settings' as never);
  };

  const hide = () => {
    hideAd(unit, 'reels');
    onHidden?.(ad?.id);
  };

  const report = () => {
    Alert.alert('Report Ad', 'Why is this ad wrong?', [
      { text: 'Cancel', style: 'cancel' },
      ...REPORT_REASONS.map((reason) => ({
        text: reason,
        onPress: () => {
          void reportAd(unit, 'reels', reason).then(() => onHidden?.(ad?.id));
        },
      })),
    ]);
  };

  const whyThisAd = () => {
    Alert.alert(
      'Why this ad?',
      `This ad is paid for by ${advertiser}. It appears between Reels by placement and your ad settings.`,
      [
        { text: 'Close', style: 'cancel' },
        { text: 'Ad settings', onPress: () => router.push('/ads/settings' as never) },
      ]
    );
  };

  return (
    <View style={styles.page}>
      <AdMedia ad={ad} active={active} muted={muted} />

      <ReelScrim edge="top" height={topInset + 110} maxOpacity={0.6} />
      <ReelScrim edge="bottom" height={360} maxOpacity={0.86} />

      {/* Sponsored label: top left, alone, never mixed with a Reel header. */}
      <View style={[styles.sponsoredRow, { top: topInset + 14 }]} pointerEvents="none">
        <View style={styles.sponsoredPill}>
          <AdBadge light />
          <SponsoredLabel light />
        </View>
      </View>

      {/* Advertiser photo + name, title, CTA: bottom left. */}
      <View style={[styles.info, { bottom: bottomInset + 22 }]}>
        <View style={styles.advertiserRow}>
          <AdvertiserAvatar uri={ad?.advertiser_logo_url ?? null} size={40} bordered />
          <View style={styles.advertiserText}>
            <Text style={styles.advertiserName} numberOfLines={1}>
              {advertiser}
            </Text>
            <Text style={styles.advertiserLabel} numberOfLines={1}>
              Sponsored
            </Text>
          </View>
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {description ? (
          <Text style={styles.description} numberOfLines={2}>
            {description}
          </Text>
        ) : null}
        <View style={styles.ctaRow}>
          <Pressable
            onPress={open}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={cta}>
            <Text style={styles.ctaText}>{cta}</Text>
            <Ionicons name="arrow-forward" size={14} color={AD_COLORS.ctaText} />
          </Pressable>
          <Pressable onPress={hide} hitSlop={8} accessibilityRole="button" accessibilityLabel="Hide Ad">
            <Text style={styles.smallLink}>Hide Ad</Text>
          </Pressable>
          <Pressable onPress={report} hitSlop={8} accessibilityRole="button" accessibilityLabel="Report Ad">
            <Text style={styles.smallLink}>Report Ad</Text>
          </Pressable>
          <Pressable onPress={whyThisAd} hitSlop={8} accessibilityRole="button" accessibilityLabel="Why this ad?">
            <Text style={styles.smallLink}>Why this ad?</Text>
          </Pressable>
        </View>
      </View>

      {/* Right rail: like, comment, share, like the Reels rail. */}
      <View style={[styles.rail, { bottom: bottomInset + 34 }]}>
        <Pressable
          onPress={() => setLiked((value) => !value)}
          style={styles.railButton}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike ad' : 'Like ad'}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={32} color={liked ? '#FF3040' : '#FFFFFF'} />
        </Pressable>
        <Pressable
          onPress={() => Alert.alert('Comments', 'Comments are off for sponsored Reels.')}
          style={styles.railButton}
          accessibilityRole="button"
          accessibilityLabel="Comment on ad">
          <Ionicons name="chatbubble-outline" size={30} color="#FFFFFF" />
        </Pressable>
        <Pressable
          onPress={() => {
            if (ad) {
              if (ad.cta_url) {
                void Linking.openURL(ad.cta_url).catch(() => {
                  Alert.alert('Could not open link', 'Try again later.');
                });
              }
            } else {
              router.push('/ads/settings' as never);
            }
          }}
          style={styles.railButton}
          accessibilityRole="button"
          accessibilityLabel="Share ad">
          <Ionicons name="paper-plane-outline" size={30} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}

function AdMedia({ ad, active, muted }: { ad: DeliveredAd | null; active: boolean; muted: boolean }) {
  if (ad?.media_url && ad.media_type === 'VIDEO') {
    return <AdVideo uri={ad.media_url} active={active} muted={muted} />;
  }
  if (ad?.media_url) {
    return (
      <Image
        source={{ uri: ad.media_url }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={120}
        accessibilityLabel="Sponsored media"
      />
    );
  }
  return (
    <View style={styles.house}>
      <Ionicons name="sparkles" size={54} color={AD_COLORS.ctaBg} />
      <Text style={styles.houseTitle}>Esogram Premium</Text>
      <Text style={styles.houseText}>No ads. Every feature.</Text>
    </View>
  );
}

function AdVideo({ uri, active, muted }: { uri: string; active: boolean; muted: boolean }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = muted;
  });

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (active) {
      try {
        player.currentTime = 0;
      } catch {
        // The player may still be loading.
      }
      player.play();
    } else {
      player.pause();
    }
  }, [active, player]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  sponsoredRow: { position: 'absolute', left: 14, right: 14, zIndex: 4 },
  sponsoredPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  info: { position: 'absolute', left: 14, right: 84, gap: 6, zIndex: 4 },
  advertiserRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  advertiserText: { flex: 1, minWidth: 0 },
  advertiserName: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  advertiserLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 11, fontWeight: '600' },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', lineHeight: 21 },
  description: { color: '#D3D3D3', fontSize: 13, lineHeight: 18 },
  ctaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 8 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: AD_SIZES.ctaHeight,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: AD_COLORS.ctaBg,
  },
  pressed: { opacity: 0.75 },
  ctaText: { color: AD_COLORS.ctaText, fontSize: 13, fontWeight: '800', letterSpacing: 0.2 },
  smallLink: { color: '#E6E6E6', fontSize: 12, fontWeight: '600' },
  rail: { position: 'absolute', right: 8, alignItems: 'center', gap: 22, zIndex: 4 },
  railButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  house: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0E1318',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  houseTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  houseText: { color: '#D3D3D3', fontSize: 14 },
});
