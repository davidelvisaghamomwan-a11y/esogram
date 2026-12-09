import type { ReactElement } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toImageSource, type MediaSource } from '@/lib/feed';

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
 * they cannot drift apart.
 */
export function PostGrid({
  tiles,
  onPressTile,
  header,
  empty,
  refreshing = false,
  onRefresh,
}: PostGridProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const columns = 3;
  const size = Math.max(1, Math.floor(width / columns) - 2);

  return (
    <FlatList
      data={tiles}
      keyExtractor={(item) => item.id}
      numColumns={columns}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => onPressTile(item)}
          accessibilityRole="button"
          accessibilityLabel={`Post ${item.id}`}>
          <Image
            source={toImageSource(item.image)}
            style={{ width: size, height: size, margin: 1 }}
          />
        </Pressable>
      )}
      style={{ flex: 1 }}
      // Keep the last row above the phone navigation bar.
      contentContainerStyle={{ paddingBottom: 24 + insets.bottom }}
    />
  );
}
