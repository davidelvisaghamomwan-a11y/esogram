/**
 * Native ad card — the ad that behaves like content.
 *
 * In the feed it follows the post layout used by the reference ads: advertiser
 * photo, username and an `Ad` line, full-width media, a CTA bar under the
 * media, and the like/comment/share/save row. The three-dot menu keeps
 * `Why this ad?`, report and hide one tap away.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEvent } from 'expo';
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
import { useAdStore } from '@/store/adStore';
import { useStaffStore } from '@/store/staffStore';
import { useTheme } from '@/lib/theme';
import { Icon } from '@/components/Icon';
import { InMobiNativeCard } from './InMobiNativeCard';
import { AdvertiserAvatar } from './AdvertiserAvatar';

type Props = {
  ad?: DeliveredAd | null;
  placement: 'feed' | 'reels';
  variant?: 'feed' | 'reels';
  /** True only while this card is the focused feed item. */
  active?: boolean;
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

export function NativeAdCard({ ad, placement, active = false, onHidden }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const adUnitId = placement === 'reels' ? AD_UNITS.nativeReels : AD_UNITS.nativeFeed;
  const isPremium = useAdStore((state) => state.isPremium);
  const adsRemoved = useAdStore((state) => state.adsRemoved);
  const hiddenAds = useAdStore((state) => state.hiddenAds);
  const mutedAdvertisers = useAdStore((state) => state.mutedAdvertisers);
  const hideAd = useAdStore((state) => state.hideAd);
  const reportAd = useAdStore((state) => state.reportAd);
  const staffAccess = useStaffStore((state) => state.hasAccess) === true;
  const recorded = useRef(false);
  const fade = useRef(new Animated.Value(0)).current;
  const [closed, setClosed] = useState(false);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);

  const advertiser = ad ? String(ad.advertiser_label || ad.advertiser_username || 'Advertiser') : 'Esogram';
  const unit = ad ? ad.id : adUnitId;
  const adsOff = !staffAccess && (isPremium || adsRemoved);
  const hiddenForUser = !staffAccess && (hiddenAds.includes(unit) || mutedAdvertisers.includes(advertiser));

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [fade]);

  // One impression per mount. The Worker dedupes nothing here: a scroll past
  // is a real view, as on Instagram.
  useEffect(() => {
    if (recorded.current || closed || adsOff || hiddenForUser || !ad) return;
    recorded.current = true;
    void recordAdEvent(ad.id, 'impression', placement.toUpperCase()).catch(() => {});
  }, [ad, adsOff, closed, hiddenForUser, placement]);

  if (closed || adsOff || hiddenForUser) return null;
  if (!ad) return <InMobiNativeCard placement={placement} onHidden={onHidden} />;

  const close = () => {
    setClosed(true);
    hideAd(unit, placement);
    onHidden?.();
  };

  const open = () => {
    void recordAdEvent(ad.id, 'click', placement.toUpperCase()).catch(() => {});
    // The advert destination opens in the phone's browser or its own app,
    // never inside an in-app web view.
    if (!ad.cta_url) return;
    void Linking.openURL(ad.cta_url).catch(() => {
      Alert.alert('Could not open link', 'Try again later.');
    });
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
      { text: 'Hide Ad', style: 'destructive', onPress: close },
      { text: 'Report Ad', onPress: report },
      { text: 'Why this ad?', onPress: whyThisAd },
    ]);
  };

  const cta = formatCta(ad.cta_type || 'LEARN_MORE');
  const logoUrl = ad.advertiser_logo_url ?? null;

  return (
    <Animated.View
      style={[styles.card, { opacity: fade, backgroundColor: theme.background, borderBottomColor: theme.border }]}
      accessibilityRole="none">
      <View style={styles.header}>
        <View style={styles.avatarWrap}>
          <AdvertiserAvatar uri={logoUrl} size={38} />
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
          <AdVideo uri={ad.media_url} active={active} />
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

function AdVideo({ uri, active }: { uri: string; active: boolean }) {
  // The feed's single viewability owner sends `active` to exactly one item, so
  // an advert never plays beside an organic post. Off-screen cards stay paused.
  const [muted, setMuted] = useState(true);
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    try {
      if (!active) {
        player.pause();
        return;
      }
      // The first play() can arrive before the video is ready and be dropped.
      // Start once the player reports that the first frame is ready.
      if (status === 'readyToPlay') player.play();
    } catch {
      // The player may be releasing while the list scrolls.
    }
  }, [active, player, status]);

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  return (
    <View style={[styles.media, { overflow: 'hidden' }]}>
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
