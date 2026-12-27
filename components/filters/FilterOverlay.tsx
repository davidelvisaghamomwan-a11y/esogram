/**
 * Tint, warmth, fade, grain and vignette layers drawn over filtered media.
 * Kept separate so both the full preview and the shared thumbnail use the
 * exact same overlay code without a circular import.
 */
import { Image as RNImage, StyleSheet, View } from 'react-native';
import { overlayLayers, vignetteColor, type FilterParams } from '@/lib/filters';

const GRAIN = require('@/assets/images/filter-grain.png');

export function FilterOverlay({
  params,
  vignetteWidth = 26,
  vignetteRadius = 28,
}: {
  params: FilterParams;
  vignetteWidth?: number;
  vignetteRadius?: number;
}) {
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
              borderWidth: vignetteWidth,
              borderColor: vignetteColor(params),
              borderRadius: vignetteRadius,
            },
          ]}
        />
      ) : null}
    </View>
  );
}
