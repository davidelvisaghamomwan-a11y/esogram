/**
 * One shared filter thumbnail: the same local sample photo with the exact
 * live filter style and tint used by the camera and editor preview.
 *
 * Built-in styles are precomputed once at module load. Online thumbnails use
 * the catalogue image when present, otherwise a cached LUT look over the same
 * sample photo. No filter shows the original photo with a small slash badge.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { memo } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FILTER_PRESETS, filterLook } from '@/src/data/editorPresets';
import type { FilterName } from '@/src/types/create';
import { lookFilterStyle, type LookParams } from '@/src/utils/filters';
import { DEFAULT_FILTER_STRENGTH, filterStyle, overlayLayers, type FilterParams } from '@/lib/filters';
import type { OnlineLook } from '@/lib/onlineFilters';
import { FilterOverlay } from './FilterOverlay';

export const FILTER_SAMPLE_PHOTO = require('@/assets/images/filter-sample.jpg');

const BUILT_IN_THUMBS = new Map(FILTER_PRESETS.map((preset) => [
  preset.name,
  {
    style: lookFilterStyle(filterLook(preset.name)) as unknown as ViewStyle,
    tint: preset.tint !== 'transparent' && preset.opacity > 0
      ? { color: preset.tint, opacity: preset.opacity * DEFAULT_FILTER_STRENGTH }
      : null,
  },
]));

export type FilterThumbnailProps = {
  size: number;
  borderRadius?: number;
  selected?: boolean;
  selectedBorderColor?: string;
  selectedBorderWidth?: number;
  noFilter?: boolean;
  presetName?: FilterName;
  look?: LookParams;
  overlays?: { color: string; opacity: number }[];
  filterParams?: FilterParams;
  onlineLook?: OnlineLook | null;
  imageUri?: string | null;
  loading?: boolean;
  onImageError?: () => void;
  style?: StyleProp<ViewStyle>;
};

export const FilterThumbnail = memo(function FilterThumbnail({
  size,
  borderRadius = 10,
  selected = false,
  selectedBorderColor = '#FFFFFF',
  selectedBorderWidth = 2,
  noFilter = false,
  presetName,
  look,
  overlays,
  filterParams,
  onlineLook,
  imageUri,
  loading = false,
  onImageError,
  style,
}: FilterThumbnailProps) {
  const builtIn = !noFilter && presetName ? BUILT_IN_THUMBS.get(presetName) : undefined;
  let imageStyle: ViewStyle | undefined;
  let layers: { color: string; opacity: number }[] = [];

  if (!noFilter && !imageUri) {
    if (onlineLook) {
      imageStyle = lookFilterStyle(onlineLook.look) as unknown as ViewStyle;
      layers = onlineLook.tint ? [onlineLook.tint] : [];
    } else if (builtIn) {
      imageStyle = builtIn.style;
      layers = builtIn.tint ? [builtIn.tint] : [];
    } else if (look) {
      imageStyle = lookFilterStyle(look) as unknown as ViewStyle;
      layers = overlays ?? [];
    } else if (filterParams) {
      imageStyle = filterStyle(filterParams) as unknown as ViewStyle;
      layers = overlayLayers(filterParams);
    }
  }

  return (
    <View
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius,
          borderWidth: selectedBorderWidth,
          borderColor: selected ? selectedBorderColor : 'transparent',
        },
        style,
      ]}>
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
          onError={onImageError}
        />
      ) : (
        <>
          <View style={[StyleSheet.absoluteFill, imageStyle]}>
            <Image
              source={FILTER_SAMPLE_PHOTO}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={0}
            />
          </View>
          {layers.map((layer, index) => (
            <View
              key={`${layer.color}-${index}`}
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, opacity: layer.opacity }]}
            />
          ))}
          {filterParams ? (
            <FilterOverlay
              params={filterParams}
              vignetteWidth={Math.max(2, Math.round(size * 0.08))}
              vignetteRadius={Math.max(4, Math.round(size * 0.12))}
            />
          ) : null}
        </>
      )}
      {noFilter ? (
        <View pointerEvents="none" style={styles.noFilterBadge}>
          <Ionicons name="ban-outline" size={Math.max(11, Math.round(size * 0.27))} color="#FFFFFF" />
        </View>
      ) : null}
      {loading ? (
        <View pointerEvents="none" style={styles.loading}>
          <ActivityIndicator size="small" color="#FFFFFF" />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noFilterBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
