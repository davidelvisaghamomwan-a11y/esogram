/**
 * EffectOverlay — the visual layer drawn over the user's video or photo for
 * the selected Reel effect. Each effect is built from layered light, particles
 * and frames (not a full-screen colour wash), so the footage stays visible.
 * It is always pointerEvents="none". Sizes scale with frameWidth so preview and
 * 1080 px export match.
 */
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { findReelEffect, type ReelEffect } from '@/lib/reelEffects';
import { normalizeEffectStrength } from '@/lib/media/effectStrength';

type Props = {
  effect: ReelEffect | { id: string; name: string } | null;
  rounded?: number;
  /** Frame width in pixels. Fixed-size decals scale with it, so preview and 1080 px export match. */
  frameWidth?: number;
  strength?: number;
};

type Spark = {
  top: string;
  left: string;
  size: number;
  color: string;
  icon: 'sparkles' | 'star' | 'star-outline' | 'flash';
};

const SPARKLES: Spark[] = [
  { top: '6%', left: '7%', size: 36, color: '#FFF6DC', icon: 'sparkles' },
  { top: '11%', left: '66%', size: 24, color: '#FFE9A8', icon: 'star' },
  { top: '20%', left: '31%', size: 15, color: '#FFFFFF', icon: 'sparkles' },
  { top: '27%', left: '82%', size: 14, color: '#FFE9A8', icon: 'star-outline' },
  { top: '38%', left: '12%', size: 22, color: '#FFFFFF', icon: 'star' },
  { top: '45%', left: '60%', size: 13, color: '#FFE9A8', icon: 'sparkles' },
  { top: '54%', left: '86%', size: 19, color: '#FFFFFF', icon: 'sparkles' },
  { top: '63%', left: '24%', size: 12, color: '#FFF6DC', icon: 'star-outline' },
  { top: '72%', left: '70%', size: 24, color: '#FFFFFF', icon: 'sparkles' },
  { top: '81%', left: '10%', size: 17, color: '#FFE9A8', icon: 'star' },
  { top: '87%', left: '46%', size: 11, color: '#FFFFFF', icon: 'sparkles' },
  { top: '92%', left: '78%', size: 15, color: '#FFE9A8', icon: 'star-outline' },
];

const STARDUST = Array.from({ length: 26 }, (_, index) => ({
  top: `${(index * 37 + 9) % 95}%` as `${number}%`,
  left: `${(index * 61 + 17) % 95}%` as `${number}%`,
  size: 2 + (index % 3),
  opacity: 0.35 + ((index * 13) % 40) / 100,
}));

const BOKEH = [
  { top: '8%', left: '9%', size: 20, color: 'rgba(255,236,214,0.26)' },
  { top: '17%', left: '72%', size: 30, color: 'rgba(255,224,214,0.22)' },
  { top: '30%', left: '22%', size: 13, color: 'rgba(255,255,255,0.34)' },
  { top: '42%', left: '84%', size: 17, color: 'rgba(255,238,206,0.28)' },
  { top: '55%', left: '12%', size: 26, color: 'rgba(255,220,224,0.20)' },
  { top: '66%', left: '64%', size: 14, color: 'rgba(255,246,222,0.30)' },
  { top: '78%', left: '30%', size: 32, color: 'rgba(255,228,218,0.18)' },
  { top: '88%', left: '80%', size: 18, color: 'rgba(255,244,222,0.26)' },
  { top: '92%', left: '18%', size: 11, color: 'rgba(255,255,255,0.30)' },
];

const DUST = Array.from({ length: 46 }, (_, index) => ({
  top: `${(index * 41 + 13) % 94}%` as `${number}%`,
  left: `${(index * 57 + 7) % 94}%` as `${number}%`,
  size: 2.5 + ((index * 5) % 3),
  opacity: 0.16 + ((index * 11) % 22) / 100,
}));

const CONFETTI_COLORS = ['#FFE066', '#FF7AA8', '#FFFFFF', '#7CE7FF', '#FFB266', '#C6A8FF', '#8CFFC1'];
const CONFETTI = Array.from({ length: 40 }, (_, index) => ({
  top: `${(index * 53 + 7) % 96}%` as `${number}%`,
  left: `${(index * 29 + (index % 5) * 17 + 3) % 96}%` as `${number}%`,
  color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
  rotation: `${(index * 47 + 15) % 180}deg` as `${number}deg`,
  width: 5 + (index % 3) * 2,
  height: 9 + (index % 4) * 2,
  round: index % 4 === 0,
  opacity: 0.7 + (index % 3) * 0.1,
}));

const FILM_HOLES = [0, 1, 2, 3, 4, 5, 6, 7];
const STREAKS = [
  { top: '10%', left: '4%', width: '64%', opacity: 0.24 },
  { top: '22%', left: '18%', width: '54%', opacity: 0.18 },
  { top: '35%', left: '2%', width: '42%', opacity: 0.14 },
  { top: '48%', left: '30%', width: '50%', opacity: 0.15 },
  { top: '61%', left: '4%', width: '58%', opacity: 0.2 },
  { top: '74%', left: '22%', width: '62%', opacity: 0.2 },
  { top: '87%', left: '8%', width: '48%', opacity: 0.16 },
];
const PRISM_BANDS = ['#FF5C7A', '#FFA34D', '#FFE45C', '#6BE88A', '#5CD8FF', '#8E7CFF'];
const AURORA_BANDS = [
  { top: '6%', left: '-26%', width: 118, height: 26, rotate: '-14deg', colors: ['rgba(80,255,180,0)', 'rgba(80,255,180,0.42)', 'rgba(80,255,180,0)'] },
  { top: '14%', left: '-10%', width: 108, height: 22, rotate: '8deg', colors: ['rgba(110,205,255,0)', 'rgba(110,205,255,0.38)', 'rgba(110,205,255,0)'] },
  { top: '24%', left: '-22%', width: 112, height: 24, rotate: '-6deg', colors: ['rgba(178,128,255,0)', 'rgba(178,128,255,0.38)', 'rgba(178,128,255,0)'] },
  { top: '34%', left: '-2%', width: 96, height: 18, rotate: '13deg', colors: ['rgba(70,255,220,0)', 'rgba(70,255,220,0.32)', 'rgba(70,255,220,0)'] },
];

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
            colors={['rgba(255,236,190,0.40)', 'rgba(255,214,150,0.14)', 'rgba(255,214,150,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.softBlob, { left: -46 * s, top: -36 * s, width: 236 * s, height: 204 * s, borderRadius: 118 * s }]}
          />
          <LinearGradient
            colors={['rgba(255,255,255,0.22)', 'rgba(255,244,214,0)']}
            start={{ x: 1, y: 1 }}
            end={{ x: 0, y: 0 }}
            style={[styles.softBlob, { right: -36 * s, bottom: -28 * s, width: 190 * s, height: 180 * s, borderRadius: 95 * s }]}
          />
          {STARDUST.map((dot, index) => (
            <View key={`dust-${index}`} style={[styles.abs, { top: dot.top as never, left: dot.left as never, width: dot.size * s, height: dot.size * s, borderRadius: dot.size * s, opacity: dot.opacity, backgroundColor: '#FFF8E4' }]} />
          ))}
          {SPARKLES.map((star, index) => (
            <View key={`spark-${index}`} style={[styles.abs, { top: star.top as never, left: star.left as never, shadowColor: star.color, shadowOpacity: 0.9, shadowRadius: 6 * s }]}>
              <Ionicons name={star.icon} size={star.size * s} color={star.color} />
            </View>
          ))}
        </>
      ) : null}

      {kind === 'glow' ? (
        <>
          <LinearGradient
            colors={['rgba(255,246,226,0.30)', 'rgba(255,220,190,0.10)', 'rgba(255,220,190,0)']}
            start={{ x: 0.8, y: 0 }}
            end={{ x: 0.2, y: 1 }}
            style={[styles.softBlob, { right: -54 * s, top: -48 * s, width: 250 * s, height: 232 * s, borderRadius: 125 * s }]}
          />
          <View style={styles.center}>
            <View style={[styles.glowRing, { width: 224 * s, height: 224 * s, borderRadius: 112 * s, borderWidth: 1.2 * s, borderColor: 'rgba(255,238,210,0.22)' }]} />
            <View style={[styles.glowRing, { width: 164 * s, height: 164 * s, borderRadius: 82 * s, borderWidth: 1.5 * s, borderColor: 'rgba(255,246,226,0.34)', shadowColor: '#FFEBC4', shadowOpacity: 0.55, shadowRadius: 18 * s }]} />
            <View style={[styles.glowRing, { width: 108 * s, height: 108 * s, borderRadius: 54 * s, borderWidth: 2 * s, borderColor: 'rgba(255,252,240,0.46)' }]} />
            <LinearGradient
              colors={['rgba(255,255,250,0.72)', 'rgba(255,232,190,0.22)', 'rgba(255,232,190,0)']}
              start={{ x: 0.5, y: 0.3 }}
              end={{ x: 0.5, y: 1 }}
              style={[styles.glowCore, { width: 56 * s, height: 56 * s, borderRadius: 28 * s, shadowColor: '#FFE9BE', shadowOpacity: 0.95, shadowRadius: 24 * s }]}
            />
          </View>
          {BOKEH.slice(0, 6).map((orb, index) => (
            <View key={`glow-orb-${index}`} style={[styles.abs, styles.softOrb, {
              top: orb.top as never, left: orb.left as never, width: orb.size * 2.1 * s, height: orb.size * 2.1 * s, borderRadius: orb.size * 1.05 * s,
              backgroundColor: orb.color, shadowColor: '#FFEFCF', shadowOpacity: 0.55, shadowRadius: 10 * s,
            }]} />
          ))}
          {STARDUST.slice(0, 12).map((dot, index) => (
            <View key={`glow-dust-${index}`} style={[styles.abs, { top: dot.top as never, left: dot.left as never, width: dot.size * 0.8 * s, height: dot.size * 0.8 * s, borderRadius: dot.size, opacity: dot.opacity * 0.8, backgroundColor: '#FFF7E6' }]} />
          ))}
        </>
      ) : null}

      {kind === 'vintage' ? (
        <>
          <LinearGradient
            colors={['rgba(255,196,112,0.44)', 'rgba(255,176,92,0.16)', 'rgba(255,176,92,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.softBlob, { left: -56 * s, top: -48 * s, width: 244 * s, height: 220 * s, borderRadius: 122 * s }]}
          />
          <LinearGradient
            colors={['rgba(255,170,90,0.30)', 'rgba(255,160,80,0.10)', 'rgba(255,160,80,0)']}
            start={{ x: 1, y: 1 }}
            end={{ x: 0, y: 0 }}
            style={[styles.softBlob, { right: -44 * s, bottom: -40 * s, width: 196 * s, height: 190 * s, borderRadius: 98 * s }]}
          />
          <View style={[styles.insetFrame, { top: 5 * s, left: 5 * s, right: 5 * s, bottom: 5 * s, borderWidth: 1.5 * s, borderColor: 'rgba(250,235,208,0.26)' }]} />
          {DUST.map((dot, index) => (
            <View key={`grain-${index}`} style={[styles.abs, { top: dot.top, left: dot.left, width: dot.size * s, height: dot.size * s, borderRadius: dot.size, opacity: dot.opacity * 1.15, backgroundColor: '#FFF3DC' }]} />
          ))}
          <View style={[styles.scratch, { left: '22%', top: '10%', height: '26%', width: Math.max(1, 1.1 * s), opacity: 0.22 }]} />
          <View style={[styles.scratch, { left: '71%', top: '58%', height: '20%', width: Math.max(1, 1.1 * s), opacity: 0.16 }]} />
          <View style={[styles.filmEdge, styles.top, { height: 14 * s, backgroundColor: 'rgba(18,12,8,0.58)' }]} />
          <View style={[styles.filmEdge, styles.bottom, { height: 14 * s, backgroundColor: 'rgba(18,12,8,0.58)' }]} />
          {FILM_HOLES.slice(0, 7).map((hole) => (
            <View key={`vintage-hole-${hole}`} style={[styles.sprocket, {
              top: 3.5 * s, left: `${8 + hole * 13}%` as never, width: 5 * s, height: 7 * s, borderRadius: 1.4 * s, backgroundColor: 'rgba(255,236,204,0.5)',
            }]} />
          ))}
        </>
      ) : null}

      {kind === 'blur' ? (
        <>
          {STREAKS.map((streak, index) => (
            <LinearGradient
              key={`streak-${index}`}
              colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.7)', 'rgba(255,255,255,0)']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={[styles.streak, { top: streak.top as never, left: streak.left as never, width: streak.width as never, height: 9 * s, borderRadius: 5 * s, opacity: streak.opacity }]}
            />
          ))}
          {BOKEH.slice(0, 6).map((orb, index) => (
            <View key={`blur-orb-${index}`} style={[styles.abs, styles.softOrb, {
              top: orb.top as never, left: orb.left as never, width: orb.size * 2.6 * s, height: orb.size * 2.1 * s, borderRadius: orb.size * 1.2 * s,
              backgroundColor: orb.color, opacity: 0.8,
            }]} />
          ))}
          <LinearGradient
            colors={['rgba(210,230,255,0.22)', 'rgba(210,230,255,0.04)', 'rgba(210,230,255,0)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={[styles.softBlob, { left: 0, top: 0, width: '100%' as never, height: 110 * s, borderRadius: 0 }]}
          />
        </>
      ) : null}

      {kind === 'neon' ? (
        <>
          <View style={[styles.insetFrame, { top: 12 * s, left: 12 * s, right: 12 * s, bottom: 12 * s, borderWidth: 2.2 * s, borderColor: 'rgba(48,232,255,0.92)', borderRadius: 10 * s, shadowColor: '#2DE7FF', shadowOpacity: 0.9, shadowRadius: 14 * s }]} />
          <View style={[styles.insetFrame, { top: 23 * s, left: 23 * s, right: 23 * s, bottom: 23 * s, borderWidth: 1.6 * s, borderColor: 'rgba(255,64,186,0.82)', borderRadius: 7 * s, shadowColor: '#FF3FB4', shadowOpacity: 0.85, shadowRadius: 12 * s }]} />
          <View style={[styles.insetFrame, { top: 34 * s, left: 34 * s, right: 34 * s, bottom: 34 * s, borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', borderRadius: 4 * s }]} />
          <LinearGradient
            colors={['rgba(45,231,255,0.26)', 'rgba(45,231,255,0)', 'rgba(255,64,186,0.22)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.softBlob, { left: -40 * s, top: -38 * s, width: 190 * s, height: 150 * s, borderRadius: 95 * s }]}
          />
          <LinearGradient
            colors={['rgba(255,64,186,0.22)', 'rgba(255,64,186,0)', 'rgba(45,231,255,0.24)']}
            start={{ x: 1, y: 1 }}
            end={{ x: 0, y: 0 }}
            style={[styles.softBlob, { right: -42 * s, bottom: -40 * s, width: 190 * s, height: 160 * s, borderRadius: 95 * s }]}
          />
          {[{ top: 8, left: 8 }, { top: 8, right: 8 }, { bottom: 8, left: 8 }, { bottom: 8, right: 8 }].map((corner, index) => (
            <View key={`neon-corner-${index}`} style={[styles.abs, styles.neonCorner, corner as never, { width: 16 * s, height: 16 * s, borderColor: 'rgba(255,255,255,0.85)' }]} />
          ))}
        </>
      ) : null}

      {kind === 'dreamy' ? (
        <>
          <LinearGradient
            colors={['rgba(255,224,244,0.28)', 'rgba(202,196,255,0.10)', 'rgba(202,196,255,0)']}
            start={{ x: 0.7, y: 0 }}
            end={{ x: 0.3, y: 1 }}
            style={[styles.softBlob, { left: -42 * s, top: -44 * s, width: 244 * s, height: 238 * s, borderRadius: 122 * s }]}
          />
          {BOKEH.map((orb, index) => {
            const tint = index % 3 === 0 ? 'rgba(255,212,236,0.56)' : index % 3 === 1 ? 'rgba(208,206,255,0.54)' : 'rgba(200,236,255,0.52)';
            return (
              <View key={`dream-bubble-${index}`} style={[styles.abs, styles.bubble, {
                top: orb.top as never, left: orb.left as never, width: orb.size * 2.3 * s, height: orb.size * 2.3 * s, borderRadius: orb.size * 1.15 * s,
                borderColor: tint, borderWidth: 1.1 * s, backgroundColor: index % 2 === 0 ? 'rgba(255,230,246,0.10)' : 'rgba(220,224,255,0.08)',
                shadowColor: tint, shadowOpacity: 0.5, shadowRadius: 8 * s,
              }]} />
            );
          })}
          {STARDUST.slice(0, 16).map((dot, index) => (
            <View key={`dream-dust-${index}`} style={[styles.abs, { top: dot.top as never, left: dot.left as never, width: dot.size * 0.9 * s, height: dot.size * 0.9 * s, borderRadius: dot.size, opacity: dot.opacity, backgroundColor: '#FFF2FA' }]} />
          ))}
        </>
      ) : null}

      {kind === 'film' ? (
        <>
          <View style={[styles.filmEdge, styles.top, { height: 22 * s, backgroundColor: 'rgba(8,7,6,0.82)' }]} />
          <View style={[styles.filmEdge, styles.bottom, { height: 22 * s, backgroundColor: 'rgba(8,7,6,0.82)' }]} />
          {FILM_HOLES.map((hole) => (
            <View key={`film-top-${hole}`} style={[styles.sprocket, {
              top: 6.5 * s, left: `${6 + hole * 11.6}%` as never, width: 10 * s, height: 8 * s, borderRadius: 2 * s, backgroundColor: 'rgba(240,224,196,0.5)',
            }]} />
          ))}
          {FILM_HOLES.map((hole) => (
            <View key={`film-bottom-${hole}`} style={[styles.sprocket, {
              bottom: 6.5 * s, left: `${6 + hole * 11.6}%` as never, width: 10 * s, height: 8 * s, borderRadius: 2 * s, backgroundColor: 'rgba(240,224,196,0.5)',
            }]} />
          ))}
          <LinearGradient
            colors={['rgba(255,156,66,0)', 'rgba(255,156,66,0.34)', 'rgba(255,196,104,0.08)', 'rgba(255,156,66,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={[styles.softBlob, { right: 0, top: 0, bottom: 0, width: 50 * s }]}
          />
          <LinearGradient
            colors={['rgba(255,208,128,0)', 'rgba(255,208,128,0.24)', 'rgba(255,208,128,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={[styles.softBlob, { left: -28 * s, top: '42%' as never, width: 64 * s, height: 84 * s, borderRadius: 32 * s }]}
          />
          <View style={[styles.insetFrame, { top: 22 * s, left: 22 * s, right: 22 * s, bottom: 22 * s, borderWidth: 1, borderColor: 'rgba(255,244,224,0.12)' }]} />
          {DUST.slice(0, 24).map((dot, index) => (
            <View key={`film-grain-${index}`} style={[styles.abs, { top: dot.top, left: dot.left, width: dot.size * 0.9 * s, height: dot.size * 0.9 * s, borderRadius: dot.size, opacity: dot.opacity, backgroundColor: '#FFE9CF' }]} />
          ))}
        </>
      ) : null}

      {kind === 'sunset' ? (
        <>
          <LinearGradient
            colors={['rgba(255,140,78,0.38)', 'rgba(255,170,92,0.12)', 'rgba(255,170,92,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.softBlob, { right: -66 * s, top: -58 * s, width: 260 * s, height: 240 * s, borderRadius: 130 * s }]}
          />
          <LinearGradient
            colors={['rgba(255,190,120,0)', 'rgba(255,198,130,0.36)', 'rgba(255,220,170,0.06)', 'rgba(255,190,120,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={[styles.sunsetRay, { top: '22%' as never, left: '-18%' as never, width: 300 * s, height: 24 * s, borderRadius: 12 * s, transform: [{ rotate: '-18deg' }] }]}
          />
          <LinearGradient
            colors={['rgba(255,170,100,0)', 'rgba(255,170,100,0.22)', 'rgba(255,170,100,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={[styles.sunsetRay, { top: '56%' as never, left: '-10%' as never, width: 250 * s, height: 12 * s, borderRadius: 6 * s, transform: [{ rotate: '-16deg' }] }]}
          />
          <View style={[styles.center, { alignItems: 'flex-end', justifyContent: 'flex-start' }]}>
            <View style={[styles.sunCore, { marginTop: 66 * s, marginRight: 44 * s, width: 52 * s, height: 52 * s, borderRadius: 26 * s, backgroundColor: 'rgba(255,244,210,0.78)', shadowColor: '#FFC078', shadowOpacity: 0.95, shadowRadius: 26 * s }]} />
          </View>
          <View style={[styles.abs, styles.softOrb, { right: 66 * s, top: 92 * s, width: 150 * s, height: 150 * s, borderRadius: 75 * s, borderWidth: 1.4 * s, borderColor: 'rgba(255,220,164,0.34)', backgroundColor: 'rgba(255,190,120,0.08)' }]} />
          <View style={[styles.abs, styles.softOrb, { right: 124 * s, top: 190 * s, width: 26 * s, height: 26 * s, borderRadius: 13 * s, backgroundColor: 'rgba(255,232,190,0.36)' }]} />
          <View style={[styles.abs, styles.softOrb, { right: 88 * s, top: 250 * s, width: 14 * s, height: 14 * s, borderRadius: 7 * s, backgroundColor: 'rgba(255,232,190,0.30)' }]} />
          <View style={[styles.abs, styles.softOrb, { right: 152 * s, top: 310 * s, width: 9 * s, height: 9 * s, borderRadius: 5 * s, backgroundColor: 'rgba(255,232,190,0.26)' }]} />
        </>
      ) : null}

      {kind === 'aurora' ? (
        <>
          {AURORA_BANDS.map((band, index) => (
            <LinearGradient
              key={`aurora-${index}`}
              colors={band.colors as [string, string, string]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={[styles.auroraBand, {
                top: band.top as never, left: `${band.left}%` as never, width: band.width * s, height: band.height * s,
                borderRadius: band.height * s, transform: [{ rotate: band.rotate }],
              }]}
            />
          ))}
          {STARDUST.slice(0, 18).map((dot, index) => (
            <View key={`aurora-star-${index}`} style={[styles.abs, { top: dot.top as never, left: dot.left as never, width: dot.size * 0.9 * s, height: dot.size * 0.9 * s, borderRadius: dot.size, opacity: dot.opacity, backgroundColor: '#EAFFF8' }]} />
          ))}
          <LinearGradient
            colors={['rgba(96,255,206,0.22)', 'rgba(96,255,206,0)', 'rgba(160,120,255,0.18)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.softBlob, { left: -44 * s, top: -46 * s, width: 196 * s, height: 164 * s, borderRadius: 98 * s }]}
          />
        </>
      ) : null}

      {kind === 'prism' ? (
        <>
          <View style={[styles.prismWrap, { right: -52 * s, top: -22 * s, width: 250 * s, height: 270 * s, transform: [{ rotate: '-31deg' }] }]}>
            {PRISM_BANDS.map((color, index) => (
              <View key={`prism-${index}`} style={[styles.prismBand, {
                left: index * 19 * s, width: 16 * s, backgroundColor: color, opacity: 0.26,
                shadowColor: color, shadowOpacity: 0.6, shadowRadius: 6 * s,
              }]} />
            ))}
          </View>
          <LinearGradient
            colors={['rgba(255,255,255,0.26)', 'rgba(255,240,214,0.08)', 'rgba(255,255,255,0)']}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={[styles.softBlob, { right: -38 * s, top: -32 * s, width: 180 * s, height: 166 * s, borderRadius: 90 * s }]}
          />
          <View style={[styles.abs, styles.softOrb, { right: '24%' as never, top: '19%' as never, width: 22 * s, height: 22 * s, borderRadius: 11 * s, backgroundColor: 'rgba(255,250,230,0.72)', shadowColor: '#FFF2CC', shadowOpacity: 0.9, shadowRadius: 12 * s }]} />
          <Ionicons name="sparkles" size={18 * s} color="rgba(255,255,255,0.85)" style={{ position: 'absolute', right: '18%' as never, top: '26%' as never }} />
          <Ionicons name="sparkles" size={11 * s} color="rgba(255,255,255,0.7)" style={{ position: 'absolute', right: '32%' as never, top: '13%' as never }} />
        </>
      ) : null}

      {kind === 'confetti' ? (
        <>
          {CONFETTI.map((piece, index) => (
            <View key={`confetti-${index}`} style={[styles.abs, {
              top: piece.top, left: piece.left, width: piece.width * s, height: (piece.round ? piece.width : piece.height) * s,
              borderRadius: piece.round ? piece.width * s : 1.2 * s, backgroundColor: piece.color, opacity: piece.opacity,
              transform: [{ rotate: piece.rotation }],
            }]} />
          ))}
          {STARDUST.slice(0, 8).map((dot, index) => (
            <View key={`confetti-dot-${index}`} style={[styles.abs, { top: dot.top, left: dot.left, width: dot.size * s, height: dot.size * s, borderRadius: dot.size, opacity: dot.opacity, backgroundColor: '#FFFFFF' }]} />
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  abs: { position: 'absolute' },
  softBlob: { position: 'absolute' },
  softOrb: { borderWidth: 0 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  glowRing: { position: 'absolute', backgroundColor: 'transparent' },
  glowCore: { position: 'absolute' },
  insetFrame: { position: 'absolute' },
  scratch: { position: 'absolute', backgroundColor: 'rgba(255,244,222,0.8)' },
  filmEdge: { position: 'absolute', left: 0, right: 0 },
  top: { top: 0 },
  bottom: { bottom: 0 },
  sprocket: { position: 'absolute' },
  streak: { position: 'absolute' },
  bubble: { borderStyle: 'solid' },
  sunsetRay: { position: 'absolute' },
  sunCore: { position: 'absolute' },
  neonCorner: { borderWidth: 2.2 },
  auroraBand: { position: 'absolute' },
  prismWrap: { position: 'absolute', overflow: 'hidden', borderRadius: 60 },
  prismBand: { position: 'absolute', top: -20, bottom: -20, borderRadius: 10 },
});
