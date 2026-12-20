import { PostHeader } from '@/components/posts/PostHeader';
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Avatar } from '@/components/Avatar';
import { CaptionText } from '@/components/profile/CaptionText';
import { formatCount, type Reel } from '@/lib/reels';
import { useProfileStore } from '@/store/profileStore';

type Props = {
  reel: Reel;
  /** Bottom of the block, above the progress line and tab bar. */
  bottom: number;
  onFollow: () => void;
  onOpenProfile: () => void;
  onMore: () => void;
  onLocation: () => void;
};

export function ReelInfo({
  reel,
  bottom,
  onFollow,
  onOpenProfile,
  onMore,
  onLocation,
}: Props) {
  const { width } = useWindowDimensions();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const [expanded, setExpanded] = useState(false);
  const longCaption = reel.caption.length > 64;
  const isMine = reel.username === me;

  // Someone I follow who also follows the author, the way Instagram labels it.
  const followedBy = useMemo(() => {
    if (isMine) return null;
    return (followingMap[me] ?? []).find(
      (name) => name !== reel.username && (followingMap[name] ?? []).includes(reel.username)
    );
  }, [followingMap, me, isMine, reel.username]);

  return (
    <View style={[styles.wrap, { bottom, width: Math.max(0, width - 84) }]}>
      <PostHeader
        post={{
          author: { id: reel.username, username: reel.username, avatar: reel.avatar, isVerified: reel.isVerified },
          audio: reel.audio,
        }}
        overlay inline
        onOpenProfile={onOpenProfile}
        onOpenLocation={onLocation}
        onOpenOptions={onMore}
        onFollow={onFollow}
      />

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

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    gap: 6,
    zIndex: 3,
  },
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
  locationText: { color: '#FFFFFF', fontSize: 12, maxWidth: 150 },
});
