/**
 * One artwork registry for every effect screen.
 *
 * Reuses the existing camera-effect PNGs and AR-effect PNGs. Only the mock
 * editorial effects without a matching local image have new files in
 * assets/effect-artwork.
 */
import type { ImageSource } from 'expo-image';

export type EffectArtworkRef = {
  id?: string;
  name?: string;
  kind?: string;
};

const ARTWORK: Record<string, ImageSource> = {
  // Reel Effects / camera artwork (existing).
  sparkle: require('@/assets/camera-effects/sparkle.png'),
  glow: require('@/assets/camera-effects/glow.png'),
  vintage: require('@/assets/camera-effects/vintage.png'),
  blur: require('@/assets/camera-effects/blur.png'),
  neon: require('@/assets/camera-effects/neon.png'),
  dreamy: require('@/assets/camera-effects/dreamy.png'),
  film: require('@/assets/camera-effects/film.png'),
  sunset: require('@/assets/camera-effects/sunset.png'),
  confetti: require('@/assets/camera-effects/confetti.png'),
  prism: require('@/assets/camera-effects/prism.png'),
  aurora: require('@/assets/camera-effects/aurora.png'),

  // Existing AR Googly Eyes artwork, shared with the Big Eyes mock effect.
  'funny-big-eyes': require('@/assets/ar-effects/funny-big-eyes.png'),

  // Remaining editorial/mock effects with unique new artwork.
  glitter: require('@/assets/effect-artwork/glitter.png'),
  'golden-hour': require('@/assets/effect-artwork/golden-hour.png'),
  'tokyo-neon': require('@/assets/effect-artwork/tokyo-neon.png'),
  'soft-focus': require('@/assets/effect-artwork/soft-focus.png'),
  vhs: require('@/assets/effect-artwork/vhs.png'),

  // AR effect artwork (existing).
  'trending-pulse-hearts': require('@/assets/ar-effects/trending-pulse-hearts.png'),
  'trending-neon-shades': require('@/assets/ar-effects/trending-neon-shades.png'),
  'new-aurora-butterflies': require('@/assets/ar-effects/new-aurora-butterflies.png'),
  'new-golden-halo': require('@/assets/ar-effects/new-golden-halo.png'),
  'mask-cat': require('@/assets/ar-effects/mask-cat.png'),
  'mask-superhero': require('@/assets/ar-effects/mask-superhero.png'),
  'animal-puppy': require('@/assets/ar-effects/animal-puppy.png'),
  'animal-bunny': require('@/assets/ar-effects/animal-bunny.png'),
  'beauty-glow': require('@/assets/ar-effects/beauty-glow.png'),
  'beauty-rose': require('@/assets/ar-effects/beauty-rose.png'),
  'funny-mustache': require('@/assets/ar-effects/funny-mustache.png'),
  'char-robot': require('@/assets/ar-effects/char-robot.png'),
  'char-dragon': require('@/assets/ar-effects/char-dragon.png'),
  'neon-horns': require('@/assets/ar-effects/neon-horns.png'),
  'neon-visor': require('@/assets/ar-effects/neon-visor.png'),
  'magic-stars': require('@/assets/ar-effects/magic-stars.png'),
  'magic-portal': require('@/assets/ar-effects/magic-portal.png'),
  'fire-breath': require('@/assets/ar-effects/fire-breath.png'),
  'smoke-halo': require('@/assets/ar-effects/smoke-halo.png'),
  'hearts-float': require('@/assets/ar-effects/hearts-float.png'),
  'particles-confetti': require('@/assets/ar-effects/particles-confetti.png'),
  'bg-galaxy': require('@/assets/ar-effects/bg-galaxy.png'),
  'bg-neon-frame': require('@/assets/ar-effects/bg-neon-frame.png'),
  'anim-rainbow': require('@/assets/ar-effects/anim-rainbow.png'),
  'anim-butterflies': require('@/assets/ar-effects/anim-butterflies.png'),
  'interactive-wink-star': require('@/assets/ar-effects/interactive-wink-star.png'),
  'interactive-fireworks': require('@/assets/ar-effects/interactive-fireworks.png'),
};

/** Different names for the same visual look share the same source file. */
const ALIASES: Record<string, string> = {
  'film-grain': 'film',
  'big-eyes': 'funny-big-eyes',
};

function normalize(value: unknown) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isNoEffect(effect: EffectArtworkRef | string | null | undefined) {
  const ref = typeof effect === 'string' ? { id: effect } : effect ?? {};
  return normalize(ref.id) === 'normal' || normalize(ref.kind) === 'normal';
}

export function effectArtworkSource(effect: EffectArtworkRef | string | null | undefined): ImageSource | null {
  const ref = typeof effect === 'string' ? { id: effect } : effect ?? {};
  for (const candidate of [ref.id, ref.kind, ref.name]) {
    const key = normalize(candidate);
    if (!key) continue;
    const source = ARTWORK[ALIASES[key] ?? key];
    if (source) return source;
  }
  return null;
}
