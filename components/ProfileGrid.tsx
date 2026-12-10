/**
 * Three-column square grid for the profile, saved and tagged tabs.
 *
 * Layout rules:
 *   - `FlatList numColumns={3}` adapts to a phone, a foldable or a tablet.
 *   - Each tile uses `aspectRatio: 1`, so it stays square at any width.
 *   - The list is at most 600 wide and centred, so a tablet does not stretch
 *     four photos across a huge row.
 *   - `useWindowDimensions()` reads the live width; a rotation or an unfolded
 *     device re-renders with new tiles.
 *
 * The profile screen keeps its own ScrollView so the tabs can stay stuck to the
 * top. This list therefore has `scrollEnabled={false}`: it draws all rows and
 * the outer ScrollView does the scrolling, so there is no second scroll area.
 */
import { Ionicons } from '@expo/vector-icons';
import { FlatList, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';

export type GridItem = {
  key: string;
  id: string;
  type: 'post' | 'reel';
  image: string;
  /** Reels show a play icon and the view count. */
  views?: number;
};

const MAX_WIDTH = 600;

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
  const { width } = useWindowDimensions();
  const { gridColumns } = useLayout();
  // Profile is 3 on a phone and 4 on a tablet or open Fold.
  const columns = Math.min(4, gridColumns);
  // Two 1px gutters between three columns; the same on every device.
  const gridWidth = Math.min(width, MAX_WIDTH);
  // 3 columns on a phone, 4 on a tablet or an open fold.
  const tileWidth = Math.floor((gridWidth - (columns + 1)) / columns);

  if (items.length === 0) {
    return (
      <View style={[styles.empty, { maxWidth: MAX_WIDTH, alignSelf: 'center' }]}>
        <Ionicons name="images-outline" size={38} color={theme.textMuted} />
        <Text style={[styles.emptyText, { color: theme.textMuted }]}>{emptyText}</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.key}
      // A new column count remounts the rows, so the measure stays correct.
      key={`grid-${columns}`}
      numColumns={columns}
      scrollEnabled={false}
      // The outer ScrollView owns the scroll, so every tile is rendered now.
      initialNumToRender={items.length}
      removeClippedSubviews={false}
      style={{ width: gridWidth, alignSelf: 'center' }}
      contentContainerStyle={styles.grid}
      columnWrapperStyle={styles.row}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => (item.type === 'reel' ? onPressReel?.(item.id) : onPressPost(item.id))}
          style={{ width: tileWidth, aspectRatio: 1, padding: 1 }}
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
      )}
    />
  );
}

const styles = StyleSheet.create({
  grid: { paddingVertical: 2 },
  row: { justifyContent: 'flex-start' },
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
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8, width: '100%' },
  emptyText: { fontSize: 14, textAlign: 'center' },
});
