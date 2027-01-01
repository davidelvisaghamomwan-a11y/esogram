/**
 * Shared TikTok-style effect thumbnail badge for every effect surface.
 *
 * Each effect gets its own GIPHY sticker, looked up by effect name, with a
 * distinct colored Ionicons fallback while the sticker loads or when GIPHY is
 * offline.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  isNoEffect,
  type EffectArtworkRef,
} from '@/lib/effectArtwork';
import { cachedEffectSticker, getEffectStickerUrl } from '@/lib/effectStickers';

type BadgeSpec = { bg: string; icon: keyof typeof Ionicons.glyphMap };

const EFFECT_BADGES: Record<string, BadgeSpec> = {
  // Reel / camera looks.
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

  // AR catalogue.
  'trending-pulse-hearts': { bg: '#E11D48', icon: 'heart' },
  'trending-neon-shades': { bg: '#7C3AED', icon: 'glasses-outline' },
  'new-aurora-butterflies': { bg: '#0D9488', icon: 'leaf-outline' },
  'new-golden-halo': { bg: '#D97706', icon: 'radio-button-on' },
  'mask-cat': { bg: '#DB2777', icon: 'paw' },
  'mask-superhero': { bg: '#2563EB', icon: 'shield-checkmark-outline' },
  'animal-puppy': { bg: '#B45309', icon: 'happy-outline' },
  'animal-bunny': { bg: '#A855F7', icon: 'body-outline' },
  'beauty-glow': { bg: '#F472B6', icon: 'sunny-outline' },
  'beauty-rose': { bg: '#BE123C', icon: 'flower' },
  'funny-big-eyes': { bg: '#16A34A', icon: 'eye-outline' },
  'funny-mustache': { bg: '#78350F', icon: 'glasses' },
  'char-robot': { bg: '#0284C7', icon: 'construct-outline' },
  'char-dragon': { bg: '#15803D', icon: 'flame-outline' },
  'neon-horns': { bg: '#C026D3', icon: 'flash-outline' },
  'neon-visor': { bg: '#0891B2', icon: 'scan-outline' },
  'magic-stars': { bg: '#CA8A04', icon: 'star' },
  'magic-portal': { bg: '#6D28D9', icon: 'aperture-outline' },
  'fire-breath': { bg: '#EA580C', icon: 'flame' },
  'smoke-halo': { bg: '#64748B', icon: 'cloud' },
  'hearts-float': { bg: '#F43F5E', icon: 'heart-outline' },
  'particles-confetti': { bg: '#059669', icon: 'color-palette-outline' },
  'bg-galaxy': { bg: '#4338CA', icon: 'telescope-outline' },
  'bg-neon-frame': { bg: '#9333EA', icon: 'tv-outline' },
  'anim-rainbow': { bg: '#0EA5E9', icon: 'rainy-outline' },
  'anim-butterflies': { bg: '#EC4899', icon: 'flower-outline' },
  'interactive-wink-star': { bg: '#D97706', icon: 'star-outline' },
  'interactive-fireworks': { bg: '#DC2626', icon: 'rocket-outline' },
};

/** Effect names that differ from their catalogue id. */
const BADGE_ALIASES: Record<string, string> = {
  'pulse-hearts': 'trending-pulse-hearts',
  'neon-shades': 'trending-neon-shades',
  'aurora-butterflies': 'new-aurora-butterflies',
  'golden-halo': 'new-golden-halo',
  'cat-mask': 'mask-cat',
  'superhero-mask': 'mask-superhero',
  'puppy-face': 'animal-puppy',
  'bunny-ears': 'animal-bunny',
  'soft-glow': 'beauty-glow',
  'rose-blush': 'beauty-rose',
  'googly-eyes': 'funny-big-eyes',
  'disguise-mustache': 'funny-mustache',
  'robot-buddy': 'char-robot',
  'baby-dragon': 'char-dragon',
  'neon-devil-horns': 'neon-horns',
  'star-crown': 'magic-stars',
  'heart-shower': 'hearts-float',
  'confetti-pop': 'particles-confetti',
  'galaxy-frame': 'bg-galaxy',
  'neon-frame': 'bg-neon-frame',
  'rainbow-arc': 'anim-rainbow',
  'flutter-friends': 'anim-butterflies',
  'wink-star': 'interactive-wink-star',
  'mouth-fireworks': 'interactive-fireworks',
};

function normalize(value: unknown) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function effectRef(effect: EffectArtworkRef | string): EffectArtworkRef {
  return typeof effect === 'string' ? { id: effect } : effect;
}

function effectBadge(ref: EffectArtworkRef): BadgeSpec {
  for (const candidate of [ref.id, ref.kind, ref.name]) {
    const key = normalize(candidate);
    if (!key) continue;
    const badge = EFFECT_BADGES[BADGE_ALIASES[key] ?? key];
    if (badge) return badge;
  }
  return { bg: '#2A2A2E', icon: 'sparkles-outline' };
}

function stickerQuery(ref: EffectArtworkRef | string): string {
  const value = effectRef(ref);
  return String(value.name ?? value.id ?? value.kind ?? '').replace(/-/g, ' ').trim();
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
  const noEffect = isNoEffect(effect);
  const ref = effectRef(effect);
  const query = stickerQuery(effect);
  const [stickerUrl, setStickerUrl] = useState<string | null>(() => cachedEffectSticker(query));
  const [stickerFailed, setStickerFailed] = useState(false);

  useEffect(() => {
    setStickerFailed(false);
    if (noEffect || !query) {
      setStickerUrl(null);
      return;
    }
    const cached = cachedEffectSticker(query);
    if (cached) {
      setStickerUrl(cached);
      return;
    }
    let alive = true;
    void getEffectStickerUrl(query).then((url) => {
      if (alive) setStickerUrl(url);
    });
    return () => { alive = false; };
  }, [noEffect, query]);

  if (noEffect) {
    return (
      <View style={[styles.fill, styles.normal, style]} pointerEvents="none">
        <Ionicons name="ban" size={iconSize} color={iconColor} />
      </View>
    );
  }

  const badge = effectBadge(ref);
  const showSticker = Boolean(stickerUrl) && !stickerFailed;
  return (
    <View
      style={[styles.fill, styles.badge, { backgroundColor: showSticker ? '#1C1C1E' : badge.bg }, style]}
      pointerEvents="none">
      {showSticker && stickerUrl ? (
        <Image
          source={{ uri: stickerUrl }}
          style={styles.sticker}
          contentFit="contain"
          autoplay
          cachePolicy="memory-disk"
          transition={80}
          onError={() => setStickerFailed(true)}
        />
      ) : (
        <Ionicons name={badge.icon} size={iconSize} color={iconColor} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%', overflow: 'hidden' },
  normal: { backgroundColor: '#6B7280', alignItems: 'center', justifyContent: 'center' },
  badge: { alignItems: 'center', justifyContent: 'center' },
  sticker: { width: '86%', height: '86%' },
});
