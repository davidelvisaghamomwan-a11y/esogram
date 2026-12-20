/**
 * The right action bar: like, comment, share, more, and the audio disc.
 *
 * It is a vertical stack on the right edge, as on Instagram: only the heart
 * carries its count, so the rail stays quiet next to the video. The avatar and
 * the Follow button live beside the username at the bottom left, not here.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Icon } from '@/components/Icon';
import { useTheme } from '@/lib/theme';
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
  onShare: () => void;
  onSave: () => void;
  onMore: () => void;
  onAudio: () => void;
  /** Gifts already sent on this reel. */
  gifts: number;
  onGift: () => void;
  muted: boolean;
  onToggleMute: () => void;
};

export function ReelActions({
  reel,
  liked,
  saved,
  bottom,
  onLike,
  onComment,
  onShare,
  onSave,
  onMore,
  onAudio,
  gifts,
  onGift,
  muted,
  onToggleMute,
}: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.rail, { bottom }]}>
      <Pressable
        onPress={onLike}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Unlike reel' : 'Like reel'}>
        <Icon
          name={liked ? 'heart-filled' : 'heart'}
          size={32}
          color={liked ? '#FF3040' : '#FFFFFF'}
        />
        <Text style={styles.count}>{formatCount(reel.likes)}</Text>
      </Pressable>

      <Pressable
        onPress={onComment}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={`Open comments, ${formatCount(reel.comments)}`}>
        <Icon name="comment" size={30} color="#FFFFFF" />
        <Text style={styles.count}>{formatCount(reel.comments)}</Text>
      </Pressable>

      <Pressable
        onPress={onShare}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={`Share reel, ${formatCount(reel.shares)}`}>
        <Icon name="share" size={28} color="#FFFFFF" />
        <Text style={styles.count}>{formatCount(reel.shares)}</Text>
      </Pressable>

      <Pressable
        onPress={onSave}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={saved ? 'Remove reel from saved' : 'Save reel'}>
        <Icon
          name={saved ? 'bookmark-filled' : 'bookmark'}
          size={27}
          color="#FFFFFF"
        />
      </Pressable>

      <Pressable
        onPress={onMore}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel="More options">
        <Icon name="more" size={26} color="#FFFFFF" />
      </Pressable>

      {/* The gold gift: the bottom of the icon stack, as on Instagram. */}
      <Pressable
        onPress={onGift}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={`Send a gift, ${gifts} sent`}>
        <Ionicons name="gift" size={30} color={theme.giftAccent} />
        <Text style={styles.count}>{formatCount(gifts)}</Text>
      </Pressable>

      <Pressable
        onPress={onToggleMute}
        style={styles.item}
        accessibilityRole="button"
        accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}>
        <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={27} color="#FFFFFF" />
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
    right: 12,
    alignItems: 'center',
    gap: 18,
    // Sits above the scrim.
    zIndex: 3,
  },
  item: { alignItems: 'center', gap: 4, minWidth: 48, minHeight: 44, justifyContent: 'center' },
  count: { color: '#FFFFFF', fontFamily: fonts2026.sansSemiBold, fontSize: 12 },
  discPress: { marginTop: 2 },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#1E1E1E',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  discImage: { width: 34, height: 34, borderRadius: 7 },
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
