/**
 * The Explore wall.
 *
 * Phone: 3 tight columns, 1-pixel gaps, no padding. Tablet: 4 columns with
 * 2-pixel gaps. Large tablet / open Fold: 5 columns.
 *
 * Every so often a reel with real reach takes a 2x2 cell. The columns beside it
 * hold two photos each, so the row is always full. The maths uses the live
 * column count, which is why the wall does not stretch or leave a hole when a
 * Fold opens. "Suggested for you" appears after the first nine tiles.
 */
import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, Platform, StyleSheet, View } from 'react-native';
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
export function buildWallRows(tiles: ExploreTile[], showPeople: boolean, columns = 3): WallRow[] {
  const rows: WallRow[] = [];
  let index = 0;
  const cols = Math.max(3, columns);
  const sideCount = (cols - 2) * 2; // two photos beside each 2x2 reel
  while (index < tiles.length) {
    const block = tiles.slice(index, index + cols + sideCount);
    const largeIndex = block.findIndex(isLargeTile);
    if (block.length >= cols && largeIndex >= 0) {
      const large = block[largeIndex];
      const others = block.filter((_, position) => position !== largeIndex);
      rows.push({ key: `large-${large.id}`, kind: 'large', large, side: others.slice(0, sideCount) });
      const tail = others.slice(sideCount);
      for (let start = 0; start < tail.length; start += cols) {
        rows.push({ key: `row-${index}-tail-${start}`, kind: 'row', tiles: tail.slice(start, start + cols) });
      }
      index += block.length;
    } else {
      rows.push({ key: `row-${index}`, kind: 'row', tiles: block.slice(0, cols) });
      index += cols;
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
  const { width, contentMax, safeBottom, gridColumns } = useLayout();
  const snoozed = useExploreStore((state) => state.snoozeSuggested);
  const wallWidth = Math.min(width, contentMax);
  // Desktop web uses Instagram's slightly airier 4px grid; tablet 2px; phone tight 1px.
  const gap = Platform.OS === 'web' && gridColumns > 3 ? 4 : gridColumns > 3 ? 2 : GAP;
  const unit = (wallWidth - gap * (gridColumns - 1)) / gridColumns;
  const largeSize = 2 * unit + gap;
  const rows = buildWallRows(tiles, !snoozed, gridColumns);

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.7}
      refreshing={refreshing}
      onRefresh={onRefresh}
      style={{ flex: 1, minHeight: 0, backgroundColor: palette.background }}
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
            <View style={[styles.row, { height: largeSize, gap, width: wallWidth }]}>
              <ExploreTileCell
                tile={item.large}
                size={largeSize}
                onPress={() => onPressTile(item.large)}
                onLongPress={onLongPressTile ? () => onLongPressTile(item.large) : undefined}
              />
              {/* Two photos in each column beside the 2x2 reel. */}
              {Array.from({ length: Math.ceil(item.side.length / 2) }).map((_, group) => (
                <View key={`side-${group}`} style={{ width: unit, height: largeSize, gap }}>
                  {item.side.slice(group * 2, group * 2 + 2).map((tile, position) => (
                    <ExploreTileCell
                      key={tile.id}
                      tile={tile}
                      size={unit}
                      delay={40 + (group * 2 + position) * 40}
                      onPress={() => onPressTile(tile)}
                      onLongPress={onLongPressTile ? () => onLongPressTile(tile) : undefined}
                    />
                  ))}
                </View>
              ))}
            </View>
          );
        }
        return (
          <View style={[styles.row, { gap, width: wallWidth }]}>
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
            {/* Keep the last row aligned left when it holds fewer columns. */}
            {item.tiles.length < gridColumns
              ? Array.from({ length: gridColumns - item.tiles.length }).map((_, position) => (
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
