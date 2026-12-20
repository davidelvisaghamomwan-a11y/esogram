/**
 * The block at the bottom left, as on Instagram:
 *
 *   [photo]  username  [Follow]
 *   caption, two lines with "more"
 *   Followed by someone_you_know
 *   ♪ track · artist                 📍 place
 *
 * The photo wears the story ring so the author is recognised from the tray.
 * The Follow button is a white outline pill next to the name, not a badge on
 * the rail: the right edge belongs to the actions.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Avatar } from '@/components/Avatar';
import { lightHaptic } from '@/lib/haptics';
import { CaptionText } from '@/components/profile/CaptionText';
import { StoryRing } from '@/components/story/StoryRing';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { formatCount, type Reel } from '@/lib/reels';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus';
import { fonts2026 } from '@/src/theme/fonts2026';

type Props = {
  reel: Reel;
  following: boolean;
  /** Bottom of the block, above the progress line and tab bar. */
  bottom: number;
  onFollow: () => void;
  onOpenProfile: () => void;
  onAudio: () => void;
  onLocation: () => void;
};

export function ReelInfo({
  reel,
  following,
  bottom,
  onFollow,
  onOpenProfile,
  onAudio,
  onLocation,
}: Props) {
  const { width } = useWindowDimensions();
  const { offline, checked } = useNetworkStatus();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const requested = usePrivateStore((state) => state.requested.includes(reel.username));
  const [expanded, setExpanded] = useState(false);
  const longCaption = reel.caption.length > 64;
  const isMine = reel.username === me;

  const handleFollow = () => {
    if (offline || !checked) {
      Alert.alert('You are offline', 'Connect to the internet to follow this account.');
      return;
    }
    lightHaptic();
    onFollow();
  };

  // Someone I follow who also follows the author, the way Instagram labels it.
  const followedBy = useMemo(() => {
    if (isMine) return null;
    return (followingMap[me] ?? []).find(
      (name) => name !== reel.username && (followingMap[name] ?? []).includes(reel.username)
    );
  }, [followingMap, me, isMine, reel.username]);

  return (
    <View style={[styles.wrap, { bottom, maxWidth: width - 84 }]}>
      <View style={styles.ownerRow}>
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel={`Open ${reel.username}`}
          hitSlop={4}>
          <StoryRing size={46} thickness={2.5} gap={1.5} backgroundColor="#000000">
            <Avatar source={(users[reel.username]?.avatar || reel.avatar) as string} name={reel.username} size={36} />
          </StoryRing>
        </Pressable>

        <Text style={styles.username} numberOfLines={1}>
          {reel.username}
        </Text>
        <VerifiedBadge
          username={reel.username}
          isVerified={Boolean(users[reel.username]?.isVerified || reel.isVerified)}
          showUsername={false}
          size={14}
        />

        {!isMine && !following ? (
          <Pressable
            onPress={handleFollow}
            disabled={!checked || offline}
            style={[styles.followPill, offline && styles.followPillOffline]}
            accessibilityRole="button"
            accessibilityLabel={following ? `Following ${reel.username}` : requested ? `Follow request sent to ${reel.username}` : `Follow ${reel.username}`}
            touchSize={32}>
            <Text style={styles.followText}>{offline ? 'Offline' : requested ? 'Requested' : 'Follow'}</Text>
          </Pressable>
        ) : null}
      </View>

      {reel.caption ? (
        expanded ? (
          <CaptionText caption={reel.caption} style={styles.caption} tapColor="#FFFFFF" />
        ) : (
          <Pressable
            onPress={() => longCaption && setExpanded(true)}
            accessibilityRole={longCaption ? 'button' : undefined}
            accessibilityLabel={longCaption ? 'Read the full caption' : undefined}>
            <Text style={styles.caption} numberOfLines={2}>
              {reel.caption}
              {longCaption ? <Text style={styles.more}> more</Text> : null}
            </Text>
          </Pressable>
        )
      ) : null}

      {/* The view count, as the single-reel page shows under the caption. */}
      <Text style={styles.views}>{formatCount(reel.views)} views</Text>

      {followedBy ? (
        <View style={styles.followedRow}>
          <Avatar source={users[followedBy]?.avatar} name={followedBy} size={18} />
          <Text style={styles.followedText} numberOfLines={1}>
            Followed by {followedBy}
          </Text>
        </View>
      ) : null}

      <View style={styles.metaRow}>
        <Pressable
          onPress={onAudio}
          style={styles.audioPill}
          touchSize={30}
          accessibilityRole="button"
          accessibilityLabel={`Open audio ${reel.audio.name}`}>
          <Ionicons name="musical-note" size={13} color="#FFFFFF" />
          <Marquee text={`${reel.audio.name} · ${reel.audio.artist}`} />
        </Pressable>

        {reel.location ? (
          <Pressable
            onPress={onLocation}
            style={styles.audioPill}
            touchSize={30}
            accessibilityRole="button"
            accessibilityLabel={`Open ${reel.location}`}>
            <Ionicons name="location-sharp" size={12} color="#FFFFFF" />
            <Text style={styles.locationText} numberOfLines={1}>
              {reel.location}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Long audio names scroll once instead of being cut off. */
function Marquee({ text }: { text: string }) {
  const [containerWidth, setContainerWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const shift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (textWidth <= containerWidth || containerWidth === 0) {
      shift.setValue(0);
      return;
    }
    const distance = textWidth - containerWidth + 24;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1200),
        Animated.timing(shift, {
          toValue: -distance,
          duration: Math.max(2400, distance * 45),
          useNativeDriver: true,
        }),
        Animated.delay(600),
        Animated.timing(shift, { toValue: 0, duration: 300, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [containerWidth, textWidth, shift]);

  return (
    <View
      style={styles.marquee}
      onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}>
      <Animated.Text
        style={[styles.audioText, { transform: [{ translateX: shift }] }]}
        numberOfLines={1}
        onLayout={(event) => setTextWidth(event.nativeEvent.layout.width)}>
        {text}
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    gap: 6,
    zIndex: 3,
  },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  username: { color: '#FFFFFF', fontFamily: fonts2026.sansBold, fontSize: 15, flexShrink: 1 },
  followPill: {
    borderWidth: 1,
    borderColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  followText: { color: '#FFFFFF', fontFamily: fonts2026.sansBold, fontSize: 13 },
  followPillOffline: { backgroundColor: '#777777', borderColor: '#777777' },
  caption: { color: '#FFFFFF', fontSize: 14, lineHeight: 19, paddingLeft: 2 },
  more: { color: '#D3D3D3', fontWeight: '600' },
  views: { color: 'rgba(255,255,255,0.75)', fontSize: 12, paddingLeft: 2 },
  followedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 2 },
  followedText: { color: '#FFFFFF', fontSize: 12, flexShrink: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 2, flexWrap: 'wrap' },
  audioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 250,
  },
  marquee: { overflow: 'hidden', maxWidth: 200 },
  audioText: { color: '#FFFFFF', fontSize: 12 },
  locationText: { color: '#FFFFFF', fontSize: 12, maxWidth: 150 },
});
