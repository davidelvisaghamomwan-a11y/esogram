/**
 * The right action bar.
 *
 * It is a vertical stack on the right edge because the thumb reaches it with
 * one hand while the other holds the phone: avatar with a Follow badge, like,
 * comment, share, save, more, then the spinning audio disc. Counts are 12 px
 * bold white under each icon; the heart turns `#FF3040` when it is yours.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { formatCount, type Reel } from '@/lib/reels';

type Props = {
  reel: Reel;
  liked: boolean;
  saved: boolean;
  following: boolean;
  /** Bottom of the rail, above the tab bar. */
  bottom: number;
  onOpenProfile: () => void;
  onFollow: () => void;
  onLike: () => void;
  onComment: () => void;
  onShare: () => void;
  onSave: () => void;
  onMore: () => void;
  onAudio: () => void;
};

export function ReelActions({
  reel,
  liked,
  saved,
  following,
  bottom,
  onOpenProfile,
  onFollow,
  onLike,
  onComment,
  onShare,
  onSave,
  onMore,
  onAudio,
}: Props) {
  return (
    <View style={[styles.rail, { bottom }]}>
      <View style={styles.avatarWrap}>
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel={`Open ${reel.username}`}
          hitSlop={4}>
          <Image source={{ uri: reel.avatar as string }} style={styles.avatar} />
        </Pressable>
        <Pressable
          onPress={onFollow}
          accessibilityRole="button"
          accessibilityLabel={following ? `Unfollow ${reel.username}` : `Follow ${reel.username}`}
          style={[styles.followBadge, following ? styles.followBadgeOn : null]}
          hitSlop={6}>
          <Ionicons
            name={following ? 'checkmark' : 'add'}
            size={13}
            color="#FFFFFF"
          />
        </Pressable>
      </View>

      <Pressable
        onPress={onLike}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Unlike reel' : 'Like reel'}>
        <Icon
          name={liked ? 'heart-filled' : 'heart'}
          size={30}
          color={liked ? '#FF3040' : '#FFFFFF'}
        />
        <Text style={styles.count}>{formatCount(reel.likes)}</Text>
      </Pressable>

      <Pressable
        onPress={onComment}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel="Open comments">
        <Icon name="comment" size={28} color="#FFFFFF" />
        <Text style={styles.count}>{formatCount(reel.comments)}</Text>
      </Pressable>

      <Pressable
        onPress={onShare}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel="Share reel">
        <Icon name="share" size={28} color="#FFFFFF" />
        <Text style={styles.count}>{formatCount(reel.shares)}</Text>
      </Pressable>

      <Pressable
        onPress={onSave}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={saved ? 'Remove from saved' : 'Save reel'}>
        <Icon name={saved ? 'bookmark-filled' : 'bookmark'} size={26} color="#FFFFFF" />
      </Pressable>

      <Pressable
        onPress={onMore}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel="More options">
        <Icon name="more" size={24} color="#FFFFFF" />
      </Pressable>

      <Pressable
        onPress={onAudio}
        style={styles.discPress}
        accessibilityRole="button"
        accessibilityLabel="Open audio page">
        <SpinningDisc avatar={reel.avatar as string} />
      </Pressable>
    </View>
  );
}

/** The audio disc turns for as long as the player is mounted. */
function SpinningDisc({ avatar }: { avatar: string }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 8000,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <Animated.View style={[styles.disc, { transform: [{ rotate }] }]}>
      <Image source={{ uri: avatar }} style={styles.discImage} />
      <View style={styles.discNote}>
        <Ionicons name="musical-note" size={9} color="#000000" />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  rail: {
    position: 'absolute',
    right: 16,
    alignItems: 'center',
    gap: 20,
    // Sits above the scrim.
    zIndex: 3,
  },
  avatarWrap: { marginBottom: 2 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    backgroundColor: '#262626',
  },
  followBadge: {
    position: 'absolute',
    left: 14,
    bottom: -8,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FF3040',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#000000',
  },
  followBadgeOn: { backgroundColor: '#262626' },
  item: { alignItems: 'center', gap: 5, minWidth: 48, minHeight: 48, justifyContent: 'center' },
  count: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  discPress: { marginTop: 2 },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1E1E1E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  discImage: { width: 34, height: 34, borderRadius: 17 },
  discNote: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
