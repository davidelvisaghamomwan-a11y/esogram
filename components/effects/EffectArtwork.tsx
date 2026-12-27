/**
 * Shared effect thumbnail image for every effect surface.
 *
 * The artwork source comes from lib/effectArtwork.ts. Normal has no effect
 * image and keeps a neutral "none" tile.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  effectArtworkSource,
  isNoEffect,
  type EffectArtworkRef,
} from '@/lib/effectArtwork';

export function EffectArtwork({
  effect,
  style,
  iconColor = '#FFFFFF',
  iconSize = 24,
}: {
  effect: EffectArtworkRef | string;
  style?: StyleProp<ViewStyle>;
  iconColor?: string;
  iconSize?: number;
}) {
  const source = effectArtworkSource(effect);
  if (source) {
    return (
      <View style={[styles.fill, style]} pointerEvents="none">
        <Image
          source={source}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
        />
      </View>
    );
  }
  if (isNoEffect(effect)) {
    return (
      <View style={[styles.fill, styles.normal, style]} pointerEvents="none">
        <Ionicons name="ban" size={iconSize} color={iconColor} />
      </View>
    );
  }
  return <View style={[styles.fill, styles.fallback, style]} pointerEvents="none" />;
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%', overflow: 'hidden' },
  normal: { backgroundColor: '#6B7280', alignItems: 'center', justifyContent: 'center' },
  fallback: { backgroundColor: '#2A2A2E' },
});
