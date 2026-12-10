/**
 * A square photo grid that adapts by width.
 *
 * Columns: 3 on a phone, 4 on a tablet, 5 on a large tablet or an open Fold.
 * Each cell is `aspectRatio: 1`, so a thumb is never stretched. The list is
 * keyed by the column count: when a Fold opens, the rows remount at the new
 * size instead of keeping the old measurements.
 *
 * `scrollEnabled` defaults to false, for use inside a screen ScrollView (the
 * profile). Set it to true for a standalone grid.
 */
import type { ReactElement } from 'react';
import { FlatList, View } from 'react-native';
import { useResponsive } from '@/hooks/useResponsive';

export function ResponsiveGrid<T>({
  data,
  renderItem,
  keyExtractor,
  columns,
  gap = 1,
  maxWidth,
  scrollEnabled = false,
  ListEmptyComponent,
  ListHeaderComponent,
}: {
  data: T[];
  renderItem: (item: T, index: number) => ReactElement;
  keyExtractor: (item: T) => string;
  columns?: number;
  gap?: number;
  maxWidth?: number;
  scrollEnabled?: boolean;
  ListEmptyComponent?: ReactElement;
  ListHeaderComponent?: ReactElement;
}) {
  const { columns: deviceColumns, maxWidth: contentMax, width } = useResponsive();
  const cols = columns ?? deviceColumns;
  const limit = maxWidth ?? contentMax;
  const gridWidth = Math.min(width, limit);
  const tile = Math.floor((gridWidth - gap * (cols - 1)) / cols);

  return (
    <FlatList
      key={`responsive-grid-${cols}`}
      data={data}
      numColumns={cols}
      scrollEnabled={scrollEnabled}
      initialNumToRender={data.length}
      removeClippedSubviews={false}
      keyExtractor={keyExtractor}
      style={{ width: gridWidth, alignSelf: 'center' }}
      columnWrapperStyle={gap ? { gap } : undefined}
      contentContainerStyle={gap ? { gap } : undefined}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={ListEmptyComponent}
      renderItem={({ item, index }) => (
        <View style={{ width: tile, aspectRatio: 1 }}>{renderItem(item, index)}</View>
      )}
    />
  );
}

