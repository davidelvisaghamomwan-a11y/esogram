/**
 * A plain three-column tile grid for the pages that list one hashtag, one
 * place, one category or one search. Same cells as the Explore wall (play icon,
 * view count, carousel glyph) but no 2x2 cell, so the order stays literal.
 */
import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useLayout } from '@/lib/layout';
import type { ExploreTile } from '@/lib/exploreData';
import { useExplorePalette } from '@/lib/exploreTheme';
import { ExploreTileCell } from './Tile';

type Props = {
  tiles: ExploreTile[];
  header?: ReactElement | null;
  empty?: ReactElement | null;
  refreshing?: boolean;
  onRefresh?: () => void;
  onEndReached?: () => void;
  loadingMore?: boolean;
  onPressTile: (tile: ExploreTile) => void;
  onLongPressTile?: (tile: ExploreTile) => void;
};

export function TileGrid({
  tiles,
  header,
  empty,
  refreshing = false,
  onRefresh,
  onEndReached,
  loadingMore = false,
  onPressTile,
  onLongPressTile,
}: Props) {
  const palette = useExplorePalette();
  const { width, contentMax, safeBottom } = useLayout();
  const wallWidth = Math.min(width, contentMax);
  const unit = (wallWidth - 2) / 3;

  const rows: ExploreTile[][] = [];
  for (let index = 0; index < tiles.length; index += 3) {
    rows.push(tiles.slice(index, index + 3));
  }

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.map((tile) => tile.id).join('-')}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      showsVerticalScrollIndicator={false}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.7}
      refreshing={refreshing}
      onRefresh={onRefresh}
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        width: '100%',
        maxWidth: contentMax,
        alignSelf: 'center',
        paddingBottom: 24 + safeBottom,
      }}
      ListFooterComponent={
        loadingMore ? (
          <View style={styles.footer}>
            <ActivityIndicator color={palette.secondary} />
          </View>
        ) : null
      }
      renderItem={({ item }) => (
        <View style={{ flexDirection: 'row', gap: 1 }}>
          {item.map((tile, position) => (
            <ExploreTileCell
              key={tile.id}
              tile={tile}
              size={unit}
              delay={position * 25}
              onPress={() => onPressTile(tile)}
              onLongPress={onLongPressTile ? () => onLongPressTile(tile) : undefined}
            />
          ))}
          {item.length < 3
            ? Array.from({ length: 3 - item.length }).map((_, position) => (
                <View key={`blank-${position}`} style={{ width: unit, height: unit }} />
              ))
            : null}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  footer: { paddingVertical: 20, alignItems: 'center' },
});
