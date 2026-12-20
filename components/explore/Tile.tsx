/**
 * One cell of an Explore wall.
 *
 * A photo is a plain square. A reel carries a play glyph and its view count in
 * the bottom-left corner. A carousel carries the stacked-squares glyph in the
 * top-right. A sponsored cell names its advertiser. A press shrinks the photo
 * to 0.98 and the cell fades in when it first appears, so the wall feels alive
 * without a single moving part.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { toImageSource } from '@/lib/feed';
import { formatViews, type ExploreTile } from '@/lib/exploreData';
import { useExplorePalette } from '@/lib/exploreTheme';

type Props = {
  tile: ExploreTile;
  size: number;
  onPress: () => void;
  onLongPress?: () => void;
  /** Stagger for the fade-in, in milliseconds. */
  delay?: number;
};

export function ExploreTileCell({ tile, size, onPress, onLongPress, delay = 0 }: Props) {
  const palette = useExplorePalette();
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 220,
      delay,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [opacity, delay]);

  const isReel = tile.kind === 'reel' || (tile.isVideo && tile.kind !== 'sponsored');
  const label =
    tile.kind === 'sponsored'
      ? `Sponsored post by ${tile.username}`
      : tile.kind === 'reel'
        ? `Reel by ${tile.username}, ${formatViews(tile.views ?? 0)} views`
        : `Post by ${tile.username}`;

  const handlePress = () => {
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.98, duration: 70, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 110, useNativeDriver: true }),
    ]).start();
    onPress();
  };

  return (
    <Animated.View style={{ width: size, height: size, opacity }}>
      <Pressable
        onPress={handlePress}
        onLongPress={onLongPress}
        delayLongPress={320}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.pressable}>
        <Animated.View style={{ flex: 1, transform: [{ scale }] }}>
          <Image
            source={toImageSource(tile.image)}
            style={[styles.image, { backgroundColor: palette.skeleton }]}
          />

          {isReel ? (
            <View style={styles.viewRow} pointerEvents="none">
              <Ionicons name="play" size={13} color="#FFFFFF" style={styles.shadow} />
              <Text style={[styles.viewText, styles.shadow]}>
                {formatViews(tile.views ?? tile.likes * 9)}
              </Text>
            </View>
          ) : null}

          {tile.isCarousel ? (
            <View style={styles.carousel} pointerEvents="none">
              <Ionicons name="copy" size={16} color="#FFFFFF" style={styles.shadow} />
            </View>
          ) : null}

          {tile.kind === 'sponsored' ? (
            <View style={styles.sponsoredWrap} pointerEvents="none">
              <View style={styles.sponsoredBadge}>
                <Text style={styles.sponsoredText}>Sponsored</Text>
              </View>
            </View>
          ) : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pressable: { flex: 1 },
  image: { width: '100%', height: '100%' },
  shadow: {
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  viewRow: { position: 'absolute', left: 5, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 },
  viewText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  carousel: { position: 'absolute', top: 5, right: 5 },
  sponsoredWrap: { position: 'absolute', left: 5, bottom: 5 },
  sponsoredBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  sponsoredText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
