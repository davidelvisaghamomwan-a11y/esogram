/**
 * Shared thumbnail for the 28 AR effects.
 *
 * Every card uses the same bundled artwork, generated from
 * lib/arEffectArtwork.js. This keeps the grid, the camera quick carousel and
 * offline use identical, instant and independent of the thumbnail network
 * request. Unknown/remote effects still fall back to their catalogue image.
 */
import { Image } from 'expo-image';
import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ArEffect } from '@/lib/arEffects';
import { effectArtworkSource } from '@/lib/effectArtwork';
import { EffectArtwork } from './EffectArtwork';

export const ArEffectThumbnail = memo(function ArEffectThumbnail({
  effect,
  fallbackUri,
  style,
}: {
  effect: Pick<ArEffect, 'id' | 'palette'> & { name?: string };
  fallbackUri?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  if (effectArtworkSource(effect.id)) {
    return <EffectArtwork effect={{ id: effect.id, name: effect.name }} style={style} />;
  }
  if (fallbackUri) {
    return (
      <View style={[styles.fill, style]}>
        <Image
          source={{ uri: fallbackUri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
        />
      </View>
    );
  }
  return <View style={[styles.fill, style, { backgroundColor: effect.palette?.[0] || '#2A2A2E' }]} />;
});

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%', overflow: 'hidden' },
});
