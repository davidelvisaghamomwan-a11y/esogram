/**
 * Draws a filter over any media, and a circle thumbnail for the tray.
 *
 * The media sits inside one view that carries the `filter` style (brightness,
 * contrast, saturation, sepia, grayscale). The tint, warmth, fade, grain and
 * vignette layers sit on top, outside that view, so they are not filtered
 * twice. The same numbers give the same look on iOS, Android and web.
 */
import { Image as RNImage, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  filterStyle,
  overlayLayers,
  vignetteColor,
  type FilterParams,
} from '@/lib/filters';

const GRAIN = require('@/assets/images/filter-grain.png');

export function FilterOverlay({ params }: { params: FilterParams }) {
  const layers = overlayLayers(params);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {layers.map((layer, index) => (
        <View
          key={`${layer.color}-${index}`}
          style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, opacity: layer.opacity }]}
        />
      ))}
      {params.grain > 0 ? (
        <RNImage
          source={GRAIN}
          resizeMode="repeat"
          style={[StyleSheet.absoluteFill, { opacity: Math.min(0.5, params.grain * 0.5) }]}
        />
      ) : null}
      {params.vignette > 0 ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderWidth: 26,
              borderColor: vignetteColor(params),
              borderRadius: 28,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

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

/** A 56 px circle: the user's own media with the filter on it. */
export function FilterCircle({
  uri,
  params,
  size,
  selected,
  borderColor,
}: {
  uri: string;
  params: FilterParams;
  size: number;
  selected: boolean;
  borderColor: string;
}) {
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
          borderColor: selected ? borderColor : 'rgba(128,128,128,0.4)',
        },
      ]}>
      {uri ? (
        <FilteredLayer params={params} style={styles.circleInner}>
          <RNImage source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        </FilteredLayer>
      ) : (
        <View style={[styles.circleInner, { backgroundColor: '#3A3A3A' }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  circle: { padding: 2, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  circleInner: { width: '100%', height: '100%', borderRadius: 999, overflow: 'hidden' },
});
