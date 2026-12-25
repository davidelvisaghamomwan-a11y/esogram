/**
 * EffectOverlay — visual preview drawn over the user's video (or over the
 * empty "USER VIDEO WILL GO HERE - EMPTY" box) for the selected Reel effect.
 * It is always pointerEvents="none" so the video box stays tappable.
 *
 *   Normal   -> nothing
 *   Sparkle  -> PURPLE #9333EA → #A855F7 wash + WHITE / purple stars
 *   Glow     -> PINK #EC4899 → #F472B6 wash + WHITE glow rings
 *   Vintage  -> ORANGE #F97316 → #FBBF24 warm wash + grain
 *   Blur     -> BLUE #2196F3 → #60A5FA wash + motion streaks
 *   Neon / Dreamy / Film -> extra catalogue effects
 */
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { findReelEffect, type ReelEffect } from '@/lib/reelEffects';
import { editorEffectColors } from '@/lib/theme';
import { normalizeEffectStrength } from '@/lib/media/effectStrength';

type Props = {
  effect: ReelEffect | { id: string; name: string } | null;
  rounded?: number;
  /** Frame width in pixels. Fixed-size decals scale with it, so preview and 1080 px export match. */
  frameWidth?: number;
  strength?: number;
};

const SPARKLES: { top: string; left: string; size: number; color: string; icon: 'sparkles' | 'star' | 'star-outline' }[] = [
  { top: '5%', left: '8%', size: 30, color: '#FFFFFF', icon: 'sparkles' },
  { top: '12%', left: '62%', size: 34, color: '#A855F7', icon: 'star' },
  { top: '24%', left: '30%', size: 16, color: '#E9D5FF', icon: 'sparkles' },
  { top: '38%', left: '78%', size: 18, color: '#FFFFFF', icon: 'star' },
  { top: '52%', left: '14%', size: 22, color: '#C084FC', icon: 'star' },
  { top: '60%', left: '58%', size: 14, color: '#FFFFFF', icon: 'sparkles' },
  { top: '72%', left: '82%', size: 20, color: '#A855F7', icon: 'star' },
  { top: '78%', left: '24%', size: 26, color: '#FFFFFF', icon: 'sparkles' },
  { top: '88%', left: '68%', size: 16, color: '#E9D5FF', icon: 'star' },
];

const GRAIN = Array.from({ length: 42 }, (_, index) => ({
  top: `${(index * 37) % 96}%` as `${number}%`,
  left: `${(index * 53 + 11) % 96}%` as `${number}%`,
  opacity: 0.18 + ((index * 7) % 10) / 40,
}));

const STREAKS = [16, 30, 44, 58, 70, 84];
const CONFETTI = Array.from({ length: 28 }, (_, index) => ({
  top: `${(index * 53 + 19) % 97}%` as `${number}%`,
  left: `${(index * index * 19 + index * 31 + 11) % 97}%` as `${number}%`,
  color: editorEffectColors.confettiColors[index % editorEffectColors.confettiColors.length],
  rotation: `${(index * 47) % 180}deg` as `${number}deg`,
}));

const EFFECT_REFERENCE_WIDTH = 360;

export default function EffectOverlay({ effect, rounded = 0, frameWidth = EFFECT_REFERENCE_WIDTH, strength = 100 }: Props) {
  const item = findReelEffect(effect?.id);
  const kind = item?.kind ?? 'normal';
  if (kind === 'normal') return null;
  const s = Math.max(0.25, frameWidth / EFFECT_REFERENCE_WIDTH);

  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap, { borderRadius: rounded, opacity: normalizeEffectStrength(strength) / 100 }]} pointerEvents="none">
      {kind === 'sparkle' ? (
        <>
          <LinearGradient
            colors={['rgba(147,51,234,0.50)', 'rgba(168,85,247,0.18)', 'rgba(88,28,135,0.45)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          {SPARKLES.map((star, index) => (
            <View key={`pos-${index}`} style={[styles.starAbs, { top: star.top as never, left: star.left as never }]}>
              <Ionicons name={star.icon} size={star.size * s} color={star.color} />
            </View>
          ))}
        </>
      ) : null}

      {kind === 'glow' ? (
        <>
          <LinearGradient
            colors={['rgba(236,72,153,0.42)', 'rgba(244,114,182,0.16)', 'rgba(236,72,153,0.38)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.glowCenter}>
            <View style={[styles.glowRingOuter, { width: 210 * s, height: 210 * s, borderRadius: 105 * s }]} />
            <View style={[styles.glowRingMid, { width: 138 * s, height: 138 * s, borderRadius: 69 * s }]} />
            <View style={[styles.glowCore, { width: 76 * s, height: 76 * s, borderRadius: 38 * s }]} />
          </View>
        </>
      ) : null}

      {kind === 'vintage' ? (
        <>
          <LinearGradient
            colors={['rgba(249,115,22,0.46)', 'rgba(251,191,36,0.26)', 'rgba(180,83,9,0.42)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          {GRAIN.map((dot, index) => (
            <View
              key={index}
              style={[styles.grainDot, { top: dot.top, left: dot.left, opacity: dot.opacity, width: 2.5 * s, height: 2.5 * s, borderRadius: 1.5 * s }]}
            />
          ))}
          <View style={[styles.vintageLine, { height: Math.max(1, s) }]} />
        </>
      ) : null}

      {kind === 'blur' ? (
        <>
          <LinearGradient
            colors={['rgba(33,150,243,0.50)', 'rgba(96,165,250,0.26)', 'rgba(33,150,243,0.42)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          {STREAKS.map((top, index) => (
            <View
              key={index}
              style={[
                styles.blurStreak,
                {
                  top: `${top}%` as never,
                  width: `${50 + ((index * 13) % 40)}%` as never,
                  height: 10 * s,
                  borderRadius: 5 * s,
                },
              ]}
            />
          ))}
          <View style={[styles.blurCore, { width: 120 * s, height: 120 * s, borderRadius: 60 * s }]} />
        </>
      ) : null}

      {kind === 'neon' ? (
        <>
          <LinearGradient
            colors={['rgba(124,58,237,0.42)', 'rgba(34,211,238,0.28)', 'rgba(147,51,234,0.40)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.neonRing, { width: 150 * s, height: 150 * s, borderRadius: 75 * s, borderWidth: 3 * s }]} />
        </>
      ) : null}

      {kind === 'dreamy' ? (
        <>
          <LinearGradient
            colors={['rgba(244,114,182,0.40)', 'rgba(192,132,252,0.28)', 'rgba(96,165,250,0.32)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.dreamyBubbleOne, { width: 140 * s, height: 140 * s, borderRadius: 70 * s }]} />
          <View style={[styles.dreamyBubbleTwo, { width: 110 * s, height: 110 * s, borderRadius: 55 * s }]} />
        </>
      ) : null}

      {kind === 'film' ? (
        <>
          <LinearGradient
            colors={['rgba(180,83,9,0.45)', 'rgba(245,158,11,0.24)', 'rgba(68,64,60,0.45)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.filmBarTop, { height: 22 * s }]} />
          <View style={[styles.filmBarBottom, { height: 22 * s }]} />
        </>
      ) : null}

      {kind === 'sunset' ? (
        <LinearGradient colors={editorEffectColors.sunsetGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill} />
      ) : null}

      {kind === 'aurora' ? (
        <LinearGradient colors={editorEffectColors.auroraGradient} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill} />
      ) : null}

      {kind === 'prism' ? (
        <LinearGradient colors={editorEffectColors.prismGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          locations={[0, 0.4, 0.6, 1]} style={StyleSheet.absoluteFill} />
      ) : null}

      {kind === 'confetti' ? CONFETTI.map((piece, index) => (
        <View key={index} style={[styles.confetti, {
          top: piece.top, left: piece.left, backgroundColor: piece.color,
          width: 5 * s, height: 11 * s, transform: [{ rotate: piece.rotation }],
        }]} />
      )) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  confetti: { position: 'absolute', opacity: 0.85 },
  wrap: {
    overflow: 'hidden',
  },
  starAbs: {
    position: 'absolute',
  },
  glowCenter: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowRingOuter: {
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  glowRingMid: {
    position: 'absolute',
    width: 138,
    height: 138,
    borderRadius: 69,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  glowCore: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  grainDot: {
    position: 'absolute',
    width: 2.5,
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: '#FFFFFF',
  },
  vintageLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '48%',
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  blurStreak: {
    position: 'absolute',
    left: '6%',
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.20)',
  },
  blurCore: {
    position: 'absolute',
    right: '14%',
    top: '36%',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  neonRing: {
    position: 'absolute',
    left: '12%',
    top: '18%',
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 3,
    borderColor: 'rgba(34,211,238,0.75)',
  },
  dreamyBubbleOne: {
    position: 'absolute',
    left: '10%',
    top: '14%',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  dreamyBubbleTwo: {
    position: 'absolute',
    right: '8%',
    bottom: '12%',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  filmBarTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  filmBarBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
});
