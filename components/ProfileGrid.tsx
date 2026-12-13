/**
 * Three-column square grid for the profile, saved and tagged tabs.
 *
 * Layout rules:
 *   - `FlatList numColumns={3}` keeps the Instagram-style three-column layout.
 *   - Each tile uses `aspectRatio: 4 / 5`, the portrait frame of the feed.
 *   - The list is at most 600 wide and centred, so a tablet does not stretch
 *     the three photo columns across a huge row.
 *   - `useWindowDimensions()` reads the live width; a rotation or an unfolded
 *     device re-renders with new tiles.
 *
 * The profile screen keeps its own ScrollView so the tabs can stay stuck to the
 * top. This list therefore has `scrollEnabled={false}`: it draws all rows and
 * the outer ScrollView does the scrolling, so there is no second scroll area.
 */
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '@/lib/theme';

export type GridItem = {
  key: string;
  id: string;
  type: 'post' | 'reel';
  image: string;
  /** Reels show a play icon and the view count. */
  views?: number;
  /** A carousel shows the stacked-squares mark in the top-right corner. */
  carousel?: boolean;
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
  emptyIcon = 'images-outline',
  loading = false,
  onPressPost,
  onPressReel,
  tagged = false,
  emptyDescription,
}: {
  items: GridItem[];
  emptyText: string;
  /** Icon under the empty text: the grid, a Reels camera or a tag. */
  emptyIcon?: keyof typeof Ionicons.glyphMap;
  /** True while the next 15-tile page is on its way. */
  loading?: boolean;
  onPressPost: (postId: string) => void;
  onPressReel?: (reelId: string) => void;
  /** Tagged thumbnails are square and always carry the person-tag marker. */
  tagged?: boolean;
  emptyDescription?: string;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  // Instagram-style profile grids stay three columns on every device.
  const columns = 3;
  // Two 1px gutters between three columns; the same on every device.
  const gridWidth = Math.min(width, MAX_WIDTH);
  // 3 columns on a phone, 4 on a tablet or an open fold.
  const tileWidth = Math.floor((gridWidth - 4) / columns);

  if (items.length === 0) {
    return (
      <View style={[styles.empty, { maxWidth: MAX_WIDTH, alignSelf: 'center' }]}>
        <Ionicons name={tagged ? 'pricetag-outline' : emptyIcon} size={tagged ? 58 : 38} color={theme.textMuted} />
        <Text style={[styles.emptyText, { color: theme.text, fontWeight: tagged ? '700' : '500', fontSize: tagged ? 16 : 14 }]}>{emptyText}</Text>
        {emptyDescription ? <Text style={[styles.emptyDescription, { color: theme.textMuted }]}>{emptyDescription}</Text> : null}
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
      ListFooterComponent={
        loading ? (
          <View style={styles.footer}>
            <ActivityIndicator color={theme.textMuted} />
          </View>
        ) : null
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => (item.type === 'reel' ? onPressReel?.(item.id) : onPressPost(item.id))}
          style={{ width: tileWidth, aspectRatio: tagged ? 1 : 4 / 5 }}
          accessibilityRole="button"
          accessibilityLabel={item.type === 'reel' ? `Open reel ${item.id}` : `Open post ${item.id}`}>
          <Image source={{ uri: item.image }} style={[styles.tile, { backgroundColor: theme.skeleton }]} />
          {tagged ? (
            <View style={styles.taggedBadge}>
              <Ionicons name="person-outline" size={17} color="#171717" />
            </View>
          ) : item.type === 'reel' ? (
            <View style={styles.badge}>
              <Ionicons name="play" size={13} color="#FFFFFF" />
              {typeof item.views === 'number' ? (
                <Text style={styles.badgeText}>{compact(item.views)}</Text>
              ) : null}
            </View>
          ) : null}
          {!tagged && item.carousel ? (
            <View style={styles.carouselBadge}>
              <Ionicons name="copy-outline" size={14} color="#FFFFFF" />
            </View>
          ) : null}
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  // No outer padding: the grid starts flush, with a 2 px gap between tiles.
  grid: { paddingVertical: 0 },
  row: { justifyContent: 'flex-start', gap: 2 },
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
  carouselBadge: { position: 'absolute', right: 7, top: 6 },
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8, width: '100%' },
  footer: { paddingVertical: 16, alignItems: 'center', width: '100%' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  emptyDescription: { fontSize: 13, textAlign: 'center', lineHeight: 19, maxWidth: 260 },
  taggedBadge: { position: 'absolute', right: 7, top: 7, width: 27, height: 27, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', elevation: 2 },
});
