import type { ReactElement } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet } from 'react-native';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';

/** What every grid in the app renders: a post id and one image. */
export type GridTile = {
  id: string;
  image: MediaSource;
};

type PostGridProps = {
  tiles: GridTile[];
  onPressTile: (tile: GridTile) => void;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  refreshing?: boolean;
  onRefresh?: () => void;
};

/**
 * Three-column post grid shared by the profile, Explore and Search screens so
 * they cannot drift apart. Squares are a share of the width, never a fixed
 * pixel size, so they fit a 320-pixel phone and a tablet alike.
 */
export function PostGrid({
  tiles,
  onPressTile,
  header,
  empty,
  refreshing = false,
  onRefresh,
}: PostGridProps) {
  const theme = useTheme();
  const { width, contentMax, safeBottom } = useLayout();
  const columns = width >= 900 ? 5 : width >= 600 ? 4 : 3;
  const available = Math.min(width, contentMax) - 2;
  const size = Math.max(1, Math.floor(available / columns) - 2);

  return (
    <FlatList
      data={tiles}
      keyExtractor={(item) => item.id}
      numColumns={columns}
      key={`grid-${columns}`}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.textMuted}
          />
        ) : undefined
      }
      columnWrapperStyle={styles.row}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => onPressTile(item)}
          accessibilityRole="button"
          accessibilityLabel={`Post ${item.id}`}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
          <Image
            source={toImageSource(item.image)}
            style={{ width: size, height: size, backgroundColor: theme.skeleton }}
          />
        </Pressable>
      )}
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={[
        { paddingBottom: 24 + safeBottom, width: '100%', maxWidth: contentMax, alignSelf: 'center' },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 2,
    paddingHorizontal: 1,
  },
  emptyWrap: {
    flexGrow: 1,
  },
});
