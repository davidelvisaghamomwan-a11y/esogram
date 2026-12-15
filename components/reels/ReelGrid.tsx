/**
 * A grid of reels, used by Saved, the audio page and the effect page.
 *
 * Three columns of 9:16 posters with the play count on each tile, which is the
 * same shape as the Reels tab on a profile.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { cacheVideo } from '@/lib/videoCache';
import { formatCount, type Reel } from '@/lib/reels';
import { REEL_COLORS } from './ReelPage';
import { fonts2026 } from '@/src/theme/fonts2026';

type Props = {
  reels: Reel[];
  onPressReel: (reel: Reel) => void;
  onLongPressReel?: (reel: Reel) => void;
  emptyText?: string;
};

export function ReelGrid({ reels, onPressReel, onLongPressReel, emptyText }: Props) {
  const { width } = useWindowDimensions();
  const gap = 2;
  const columns = 3;
  const tile = Math.floor((Math.min(width, 620) - gap * (columns - 1)) / columns);
  // Download the first videos while the grid is on screen, so a tap starts
  // the reel from disk instead of hanging on the network.
  const requested = useRef(new Set<string>());
  useEffect(() => {
    for (const reel of reels.slice(0, 3)) {
      if (typeof reel.video !== 'string' || requested.current.has(reel.video)) continue;
      requested.current.add(reel.video);
      void cacheVideo(reel.video);
    }
  }, [reels]);

  if (reels.length === 0) {
    return (
      <View style={styles.empty}>
        <Ionicons name="film-outline" size={40} color={REEL_COLORS.muted} />
        <Text style={styles.emptyText}>{emptyText ?? 'Nothing here yet.'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.grid}>
      {reels.map((reel) => (
        <Pressable
          key={reel.id}
          onPress={() => onPressReel(reel)}
          onLongPress={onLongPressReel ? () => onLongPressReel(reel) : undefined}
          delayLongPress={400}
          style={{ width: tile, height: Math.round((tile * 16) / 9), marginBottom: gap }}
          accessibilityRole="button"
          accessibilityLabel={`Open reel by ${reel.username}`}>
          <Image
            source={typeof reel.poster === 'string' ? { uri: reel.poster } : reel.poster}
            style={styles.poster}
            resizeMode="cover"
          />
          <View style={styles.badge} pointerEvents="none">
            <Ionicons name="play" size={11} color="#FFFFFF" />
            <Text style={styles.badgeText}>{formatCount(reel.views)}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 620,
  },
  poster: { width: '100%', height: '100%', backgroundColor: REEL_COLORS.surface },
  badge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  badgeText: { color: '#FFFFFF', fontFamily: fonts2026.monoMedium, fontSize: 11 },
  empty: { alignItems: 'center', paddingVertical: 56, gap: 10 },
  emptyText: { color: REEL_COLORS.muted, fontSize: 14, textAlign: 'center', paddingHorizontal: 32 },
});
