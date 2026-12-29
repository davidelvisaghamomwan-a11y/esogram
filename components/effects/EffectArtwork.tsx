/**
 * Shared TikTok-style effect thumbnail badge for every effect surface.
 *
 * Renders a crisp, distinct colored icon badge per effect instead of
 * repeating a single stock photo.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  isNoEffect,
  type EffectArtworkRef,
} from '@/lib/effectArtwork';

type BadgeSpec = { bg: string; icon: keyof typeof Ionicons.glyphMap };

const EFFECT_BADGES: Record<string, BadgeSpec> = {
  sparkle: { bg: '#F59E0B', icon: 'sparkles' },
  glow: { bg: '#EC4899', icon: 'sunny' },
  vintage: { bg: '#92400E', icon: 'camera-outline' },
  blur: { bg: '#6366F1', icon: 'water-outline' },
  neon: { bg: '#06B6D4', icon: 'flash' },
  dreamy: { bg: '#A855F7', icon: 'cloud-outline' },
  film: { bg: '#374151', icon: 'film-outline' },
  sunset: { bg: '#EA580C', icon: 'partly-sunny' },
  confetti: { bg: '#10B981', icon: 'color-wand-outline' },
  prism: { bg: '#3B82F6', icon: 'prism-outline' },
  aurora: { bg: '#14B8A6', icon: 'planet-outline' },
  four: { bg: '#E11D48', icon: 'grid-outline' },
};

function effectKey(effect: EffectArtworkRef | string): string {
  if (typeof effect === 'string') return effect.toLowerCase();
  return String(effect.id ?? effect.kind ?? '').toLowerCase();
}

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
  if (isNoEffect(effect)) {
    return (
      <View style={[styles.fill, styles.normal, style]} pointerEvents="none">
        <Ionicons name="ban" size={iconSize} color={iconColor} />
      </View>
    );
  }
  const key = effectKey(effect);
  const badge = EFFECT_BADGES[key] ?? { bg: '#2A2A2E', icon: 'sparkles-outline' };
  return (
    <View style={[styles.fill, styles.badge, { backgroundColor: badge.bg }, style]} pointerEvents="none">
      <Ionicons name={badge.icon} size={iconSize} color={iconColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%', overflow: 'hidden' },
  normal: { backgroundColor: '#6B7280', alignItems: 'center', justifyContent: 'center' },
  badge: { alignItems: 'center', justifyContent: 'center' },
});
