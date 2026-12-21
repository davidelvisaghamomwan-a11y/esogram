/**
 * Native ad card — the ad that behaves like content.
 *
 * In the feed it follows the post layout used by the reference ads: advertiser
 * photo, username and an `Ad` line, full-width media, a CTA bar under the
 * media, and the like/comment/share/save row. The three-dot menu keeps
 * `Why this ad?`, report and hide one tap away.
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
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AD_COLORS, AD_UNITS } from '@/config/ads';
import { recordAdEvent, type DeliveredAd } from '@/lib/api';
import { recordAdClick, recordAdImpression } from '@/lib/adsApi';
import { useAdStore } from '@/store/adStore';
import { useTheme } from '@/lib/theme';
import { Icon } from '@/components/Icon';
import { InMobiNativeCard } from './InMobiNativeCard';

type Props = {
  ad?: DeliveredAd | null;
  placement: 'feed' | 'reels';
  variant?: 'feed' | 'reels';
  onHidden?: () => void;
};

const REPORT_REASONS = ['Misleading', 'Adult content', 'Scam', 'Repeated ad', 'Other'];

function formatCta(value: string): string {
  switch (value.toUpperCase()) {
    case 'SHOP_NOW':
      return 'Shop now';
    case 'INSTALL_APP':
      return 'Install app';
    case 'SIGN_UP':
      return 'Sign up';
    case 'WATCH_MORE':
      return 'Watch more';
    case 'LEARN_MORE':
    default:
      return 'See details';
  }
}

export function NativeAdCard({ ad, placement, onHidden }: Props) {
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
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);

  const advertiser = ad ? String(ad.advertiser_label || ad.advertiser_username || 'Advertiser') : 'Esogram';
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
    void recordAdEvent(ad.id, 'impression', placement.toUpperCase()).catch(() => {});
  }, [ad, advertiser, closed, hiddenAds, mutedAdvertisers, placement, unit]);

  if (closed) return null;
  if (hiddenAds.includes(unit) || mutedAdvertisers.includes(advertiser)) return null;
  if (!ad) return <InMobiNativeCard placement={placement} onHidden={onHidden} />;

  const close = () => {
    setClosed(true);
    hideAd(unit, placement, advertiser);
    onHidden?.();
  };

  const open = () => {
    void recordAdEvent(ad.id, 'click', placement.toUpperCase()).catch(() => {});
    if (ad.cta_url) {
      Linking.openURL(ad.cta_url).catch(() => {});
    } else {
      router.push('/ads/settings' as never);
    }
  };

  const share = () => {
    void recordAdEvent(ad.id, 'click', placement.toUpperCase()).catch(() => {});
    const message = [ad.title, ad.description, ad.cta_url].filter(Boolean).join('\n');
    void Share.share({ message, title: ad.title }).catch(() => {});
  };

  const whyThisAd = () => {
    Alert.alert(
      'Why this ad?',
      `This ad is paid for by ${advertiser}. It is shown by placement and your ad settings. You can hide it now or turn off personalized ads.`,
      [
        { text: 'Close', style: 'cancel' },
        { text: 'Ad settings', onPress: () => router.push('/ads/settings' as never) },
      ]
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

  const openMenu = () => {
    Alert.alert('Ad options', `Paid for by ${advertiser}.`, [
      { text: 'Why this ad?', onPress: whyThisAd },
      { text: 'Report ad', onPress: report },
      { text: 'Hide ad', style: 'destructive', onPress: close },
    ]);
  };

  const cta = formatCta(ad.cta_type || 'LEARN_MORE');
  const avatarUrl = ad.advertiser_avatar_url ?? '';
  const initial = advertiser.replace(/^@+/, '').slice(0, 1).toUpperCase() || 'A';

  return (
    <Animated.View
      style={[styles.card, { opacity: fade, backgroundColor: theme.background, borderBottomColor: theme.border }]}
      accessibilityRole="none">
      <View style={styles.header}>
        <View style={styles.avatarWrap}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatarImage} contentFit="cover" transition={120} />
          ) : (
            <View style={[styles.avatarImage, styles.avatarFallback, { backgroundColor: theme.accent }]}>
              <Text style={styles.avatarLetter}>{initial}</Text>
            </View>
          )}
        </View>
        <View style={styles.headerText}>
          <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
            {advertiser}
          </Text>
          <Text style={[styles.adLabel, { color: theme.textMuted }]} numberOfLines={1}>
            Ad
          </Text>
        </View>
        <Pressable
          onPress={openMenu}
          style={styles.moreButton}
          accessibilityRole="button"
          accessibilityLabel="Ad options">
          <Icon name="more" size={22} color={theme.text} />
        </Pressable>
      </View>

      <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`Open ${advertiser}`}>
        {ad.media_type === 'IMAGE' && ad.media_url ? (
          <Image
            source={{ uri: ad.media_url }}
            style={styles.media}
            contentFit="cover"
            transition={160}
          />
        ) : ad.media_type === 'VIDEO' && ad.media_url ? (
          <AdVideo uri={ad.media_url} />
        ) : (
          <View style={[styles.media, styles.mediaFallback]}>
            <Ionicons name="sparkles" size={26} color={AD_COLORS.ctaBg} />
            <Text style={styles.fallbackText}>Esogram Premium</Text>
          </View>
        )}
      </Pressable>

      <Pressable
        onPress={open}
        style={[styles.ctaBar, { backgroundColor: AD_COLORS.ctaBarBg }]}
        accessibilityRole="button"
        accessibilityLabel={cta}>
        <Text style={styles.ctaBarText} numberOfLines={1}>
          {cta}
        </Text>
        <Ionicons name="chevron-forward" size={22} color={AD_COLORS.ctaBarText} />
      </Pressable>

      <View style={styles.actions}>
        <View style={styles.actionsLeft}>
          <Pressable
            onPress={() => setLiked((value) => !value)}
            style={styles.actionButton}
            accessibilityRole="button"
            accessibilityLabel={liked ? 'Unlike ad' : 'Like ad'}>
            <Icon
              name={liked ? 'heart-filled' : 'heart'}
              size={24}
              color={liked ? theme.heartAccent : theme.text}
            />
          </Pressable>
          <Pressable
            onPress={() => Alert.alert('Comments', 'Comments are off for ads.')}
            style={styles.actionButton}
            accessibilityRole="button"
            accessibilityLabel="Comment on ad">
            <Icon name="comment" size={24} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={share}
            style={styles.actionButton}
            accessibilityRole="button"
            accessibilityLabel="Share ad">
            <Icon name="share" size={24} color={theme.text} />
          </Pressable>
        </View>
        <Pressable
          onPress={() => setSaved((value) => !value)}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove from saved' : 'Save ad'}>
          <Icon
            name={saved ? 'bookmark-filled' : 'bookmark'}
            size={24}
            color={theme.text}
          />
        </Pressable>
      </View>

      <View style={styles.caption}>
        <Text style={[styles.captionText, { color: theme.text }]} numberOfLines={2}>
          <Text style={styles.captionUser}>{advertiser}</Text>
          {ad.title ? ` ${ad.title}` : ''}
        </Text>
        {ad.description ? (
          <Text style={[styles.description, { color: theme.textMuted }]} numberOfLines={3}>
            {ad.description}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}

function AdVideo({ uri }: { uri: string }) {
  // The ad video follows the screen and its own place in the feed. Leaving Home
  // stops it, and so does scrolling the card out of view. It plays on from where
  // it stopped when the card comes back.
  const focused = useIsFocused();
  const { ref, visible } = useOnScreen();
  const [muted, setMuted] = useState(true);
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  const shouldPlay = focused && visible;

  useEffect(() => {
    if (shouldPlay) player.play();
    else player.pause();
  }, [player, shouldPlay]);

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  return (
    <View ref={ref} style={[styles.media, { overflow: 'hidden' }]}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />
      <Pressable
        onPress={(event) => {
          event.stopPropagation?.();
          setMuted((value) => !value);
        }}
        style={styles.muteButton}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={muted ? 'Unmute ad' : 'Mute ad'}>
        <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={17} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 4,
    minHeight: 58,
  },
  avatarWrap: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: AD_COLORS.mediaBg,
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    marginLeft: 10,
    justifyContent: 'center',
  },
  username: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 19,
  },
  adLabel: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
  },
  moreButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  media: {
    width: '100%',
    aspectRatio: 4 / 5,
    backgroundColor: AD_COLORS.mediaBg,
  },
  mediaFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fallbackText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  muteButton: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBar: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ctaBarText: {
    flex: 1,
    color: AD_COLORS.ctaBarText,
    fontSize: 15,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  actionsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 3,
  },
  captionText: {
    fontSize: 13,
    lineHeight: 18,
  },
  captionUser: {
    fontWeight: '700',
  },
  description: {
    fontSize: 13,
    lineHeight: 18,
  },
});
