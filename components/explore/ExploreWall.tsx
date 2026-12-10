/**
 * The Explore wall.
 *
 * Three tight columns, one-pixel gaps and no padding: the photos ARE the page.
 * Every so often a reel with real reach takes a 2x2 cell, and a stacked column
 * of two photos fills the third column beside it, which gives the wall its
 * rhythm without breaking the grid maths. "Suggested for you" appears after the
 * first nine tiles.
 */
import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useLayout } from '@/lib/layout';
import { isLargeTile, type ExploreTile } from '@/lib/exploreData';
import { useExplorePalette } from '@/lib/exploreTheme';
import { useExploreStore } from '@/store/exploreStore';
import { ExploreTileCell } from './Tile';
import { SuggestedPeopleCard } from './SuggestedPeopleCard';

const GAP = 1;

type WallRow =
  | { key: string; kind: 'large'; large: ExploreTile; side: ExploreTile[] }
  | { key: string; kind: 'row'; tiles: ExploreTile[] }
  | { key: string; kind: 'people' };

/**
 * Packs tiles into rows. A group of six holds one large reel in a 2x2 cell plus
 * two photos stacked at its right; that is three rows of wall in two rows of
 * layout. Groups without an eligible reel stay plain rows of three.
 */
export function buildWallRows(tiles: ExploreTile[], showPeople: boolean): WallRow[] {
  const rows: WallRow[] = [];
  let index = 0;
  while (index < tiles.length) {
    const block = tiles.slice(index, index + 6);
    const largeIndex = block.findIndex(isLargeTile);
    if (block.length >= 3 && largeIndex >= 0) {
      const large = block[largeIndex];
      const others = block.filter((_, position) => position !== largeIndex);
      rows.push({ key: `large-${large.id}`, kind: 'large', large, side: others.slice(0, 2) });
      if (others.length > 2) {
        rows.push({ key: `row-${index}-tail`, kind: 'row', tiles: others.slice(2) });
      }
      index += block.length;
    } else {
      rows.push({ key: `row-${index}`, kind: 'row', tiles: block.slice(0, 3) });
      index += 3;
    }
  }

  if (showPeople && rows.length) {
    let insertAt = rows.length;
    let seen = 0;
    for (let position = 0; position < rows.length; position += 1) {
      const row = rows[position];
      seen += row.kind === 'large' ? 1 : row.kind === 'row' ? row.tiles.length : 0;
      if (seen >= 9) {
        insertAt = position + 1;
        break;
      }
    }
    rows.splice(insertAt, 0, { key: 'people', kind: 'people' });
  }
  return rows;
}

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

export function ExploreWall({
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
  const snoozed = useExploreStore((state) => state.snoozeSuggested);
  const wallWidth = Math.min(width, contentMax);
  const unit = (wallWidth - 2 * GAP) / 3;
  const largeSize = 2 * unit + GAP;
  const rows = buildWallRows(tiles, !snoozed);

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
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
      renderItem={({ item }) => {
        if (item.kind === 'people') {
          return <SuggestedPeopleCard />;
        }
        if (item.kind === 'large') {
          return (
            <View style={[styles.row, { height: largeSize, gap: GAP, width: wallWidth }]}>
              <ExploreTileCell
                tile={item.large}
                size={largeSize}
                onPress={() => onPressTile(item.large)}
                onLongPress={onLongPressTile ? () => onLongPressTile(item.large) : undefined}
              />
              <View style={{ width: unit, height: largeSize, gap: GAP }}>
                {item.side.map((tile, position) => (
                  <ExploreTileCell
                    key={tile.id}
                    tile={tile}
                    size={unit}
                    delay={40 + position * 40}
                    onPress={() => onPressTile(tile)}
                    onLongPress={onLongPressTile ? () => onLongPressTile(tile) : undefined}
                  />
                ))}
              </View>
            </View>
          );
        }
        return (
          <View style={[styles.row, { gap: GAP, width: wallWidth }]}>
            {item.tiles.map((tile, position) => (
              <ExploreTileCell
                key={tile.id}
                tile={tile}
                size={unit}
                delay={position * 35}
                onPress={() => onPressTile(tile)}
                onLongPress={onLongPressTile ? () => onLongPressTile(tile) : undefined}
              />
            ))}
            {/* Keep the last row aligned left when it holds fewer than three. */}
            {item.tiles.length < 3
              ? Array.from({ length: 3 - item.tiles.length }).map((_, position) => (
                  <View key={`blank-${position}`} style={{ width: unit, height: unit }} />
                ))
              : null}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  footer: { paddingVertical: 20, alignItems: 'center' },
});
