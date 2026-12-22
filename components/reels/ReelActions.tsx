import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Icon } from '@/components/Icon';
import { formatCount, type Reel } from '@/lib/reels';
import { fonts2026 } from '@/src/theme/fonts2026';

type Props = {
  reel: Reel;
  liked: boolean;
  saved: boolean;
  /** Bottom of the rail, above the tab bar. */
  bottom: number;
  onLike: () => void;
  onComment: () => void;
  allowComments?: boolean;
  onShare: () => void;
  onSave?: () => void;
  /** The viewer has reposted this reel. */
  reposted?: boolean;
  reposts?: number;
  onRepost?: () => void;
  onOptions?: () => void;
  onAudio: () => void;
  pageHeight: number;
};

export function ReelActions({
  reel,
  liked,
  saved,
  bottom,
  onLike,
  onComment,
  allowComments = true,
  onShare,
  onSave,
  reposted = false,
  reposts = 0,
  onRepost,
  onOptions,
  onAudio,
  pageHeight,
}: Props) {
  const rows = 3 + Number(allowComments) + Number(Boolean(onSave)) + Number(Boolean(onOptions)) + Number(Boolean(onRepost));
  const contentHeight = 3 * 46 + (rows - 3) * 30;
  const gap = Math.max(8, Math.min(18, (pageHeight / 2 - bottom - contentHeight) / (rows - 1)));
  return (
    <View style={[styles.rail, { bottom, gap }]}>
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

      {allowComments ? (
        <Pressable
          onPress={onComment}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel={`Open comments, ${formatCount(reel.comments)}`}>
          <Icon name="comment" size={30} color="#FFFFFF" />
          <Text style={styles.count}>{formatCount(reel.comments)}</Text>
        </Pressable>
      ) : null}

      <Pressable
        onPress={onShare}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={`Share reel, ${formatCount(reel.shares)}`}>
        <Icon name="share" size={28} color="#FFFFFF" />
        <Text style={styles.count}>{formatCount(reel.shares)}</Text>
      </Pressable>

      {onRepost ? (
        <Pressable
          onPress={onRepost}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel={reposted ? 'Remove repost' : `Repost reel, ${formatCount(reposts)}`}
          accessibilityState={{ selected: reposted }}>
          <Ionicons name="repeat" size={30} color={reposted ? '#A78BFA' : '#FFFFFF'} />
          <Text style={[styles.count, reposted ? { color: '#A78BFA' } : null]}>{formatCount(reposts)}</Text>
        </Pressable>
      ) : null}

      {onSave ? (
        <Pressable onPress={onSave} style={styles.item} touchSize={44} accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove reel from saved' : 'Save reel'}>
          <Icon name={saved ? 'bookmark-filled' : 'bookmark'} size={28} color="#FFFFFF" />
        </Pressable>
      ) : null}
      {onOptions ? (
        <Pressable onPress={onOptions} style={styles.item} touchSize={44} accessibilityRole="button"
          accessibilityLabel="More reel options">
          <Ionicons name="ellipsis-vertical" size={24} color="#FFFFFF" />
        </Pressable>
      ) : null}

      <Pressable
        onPress={onAudio}
        style={styles.item}
        touchSize={44}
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
    right: 12,
    alignItems: 'center',
    // Sits above the scrim.
    zIndex: 3,
  },
  item: { alignItems: 'center', gap: 2, width: 44, minHeight: 30, justifyContent: 'center' },
  count: { color: '#FFFFFF', fontFamily: fonts2026.sansSemiBold, fontSize: 12, lineHeight: 14 },
  disc: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#1E1E1E',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  discImage: { width: 26, height: 26, borderRadius: 7 },
  discNote: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
