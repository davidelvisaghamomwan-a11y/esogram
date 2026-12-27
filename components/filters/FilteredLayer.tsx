/**
 * Draws a filter over any media, and a circle thumbnail for the tray.
 *
 * The media sits inside one view that carries the `filter` style (brightness,
 * contrast, saturation, sepia, grayscale). The tint, warmth, fade, grain and
 * vignette layers sit on top, outside that view, so they are not filtered
 * twice. The same numbers give the same look on iOS, Android and web.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { filterStyle, hasFilterEffect, type FilterParams } from '@/lib/filters';
import { FilterThumbnail } from './FilterThumbnail';
import { FilterOverlay } from './FilterOverlay';

export { FilterOverlay } from './FilterOverlay';
/** Media with a filter over it. Children keep their own layout. */
export function FilteredLayer({
  params,
  style,
  children,
}: {
  params: FilterParams;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.fill, style]}>
      <View style={[StyleSheet.absoluteFill, filterStyle(params)]}>{children}</View>
      <FilterOverlay params={params} />
    </View>
  );
}

/** A circle thumbnail on the shared sample photo with the same filter params. */
export function FilterCircle({
  params,
  size,
  selected,
  borderColor,
}: {
  uri?: string;
  params: FilterParams;
  size: number;
  selected: boolean;
  borderColor: string;
}) {
  return (
    <FilterThumbnail
      filterParams={params}
      size={size}
      borderRadius={size / 2}
      selected={selected}
      selectedBorderColor={borderColor}
      noFilter={!hasFilterEffect(params)}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
