/**
 * Three-column square grid for the profile, saved and tagged tabs.
 *
 * The profile screen keeps its own ScrollView so the tabs can stay stuck to the
 * top, so this grid is laid out as rows instead of a nested FlatList (a nested
 * list of the same direction would stop the outer scroll and log a warning).
 * Every tile is a square: width is one third of the screen, height uses
 * `aspectRatio: 1`.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';

export type GridItem = {
  key: string;
  id: string;
  type: 'post' | 'reel';
  image: string;
  /** Reels show a play icon and the view count. */
  views?: number;
};

function compact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}K`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

export function ProfileGrid({
  items,
  emptyText,
  onPressPost,
  onPressReel,
}: {
  items: GridItem[];
  emptyText: string;
  onPressPost: (postId: string) => void;
  onPressReel?: (reelId: string) => void;
}) {
  const theme = useTheme();
  const { width } = useLayout();
  const tileSize = Math.floor((width - 2) / 3);

  if (items.length === 0) {
    return (
      <View style={styles.empty}>
        <Ionicons name="images-outline" size={38} color={theme.textMuted} />
        <Text style={[styles.emptyText, { color: theme.textMuted }]}>{emptyText}</Text>
      </View>
    );
  }

  return (
    <View style={styles.grid}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          onPress={() => (item.type === 'reel' ? onPressReel?.(item.id) : onPressPost(item.id))}
          style={{ width: tileSize, height: tileSize, padding: 1 }}
          accessibilityRole="button"
          accessibilityLabel={item.type === 'reel' ? `Open reel ${item.id}` : `Open post ${item.id}`}>
          <Image source={{ uri: item.image }} style={[styles.tile, { backgroundColor: theme.skeleton }]} />
          {item.type === 'reel' ? (
            <View style={styles.badge}>
              <Ionicons name="play" size={13} color="#FFFFFF" />
              {typeof item.views === 'number' ? (
                <Text style={styles.badgeText}>{compact(item.views)}</Text>
              ) : null}
            </View>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    left: 7,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8 },
  emptyText: { fontSize: 14 },
});
