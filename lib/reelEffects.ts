/**
 * Reel effects catalogue and preview types.
 *
 * The backend in this repo has no /effects/trending or /effects/search route
 * (worker/src has no such endpoint), so the catalogue lives here and the
 * screen filters it live as the user types. The list includes the five
 * required effects (Normal, Sparkle, Glow, Vintage, Blur) plus more rows that
 * appear when the circle row scrolls.
 */
export type ReelEffectKind =
  | 'normal'
  | 'sparkle'
  | 'glow'
  | 'vintage'
  | 'blur'
  | 'neon'
  | 'dreamy'
  | 'film'
  | 'sunset'
  | 'confetti'
  | 'prism'
  | 'aurora';

export type ReelEffectCategory = 'forYou' | 'glow' | 'retro' | 'fun' | 'nature';

export const REEL_EFFECT_CATEGORIES: { id: ReelEffectCategory; label: string }[] = [
  { id: 'forYou', label: 'Trending' },
  { id: 'glow', label: 'Light' },
  { id: 'retro', label: 'Retro' },
  { id: 'fun', label: 'Motion' },
  { id: 'nature', label: 'Atmosphere' },
];

/** The reference's Four effect is enabled in the editor only when supported. */
export const FOUR_EFFECT: ReelEffectItem = { id: 'four', name: 'Four', kind: 'normal' };

export type ReelEffectItem = {
  id: string;
  name: string;
  kind: ReelEffectKind;
  /** One category in the editor picker; For You and Normal show in every list. */
  category?: Exclude<ReelEffectCategory, 'forYou'>;
};

export type ReelEffect = {
  id: string;
  name: string;
};

export const REEL_EFFECTS: ReelEffectItem[] = [
  { id: 'normal', name: 'Normal', kind: 'normal' },
  { id: 'sparkle', name: 'Sparkle', kind: 'sparkle', category: 'glow' },
  { id: 'glow', name: 'Glow', kind: 'glow', category: 'glow' },
  { id: 'vintage', name: 'Vintage', kind: 'vintage', category: 'retro' },
  { id: 'blur', name: 'Blur', kind: 'blur', category: 'retro' },
  { id: 'neon', name: 'Neon', kind: 'neon', category: 'fun' },
  { id: 'dreamy', name: 'Dreamy', kind: 'dreamy', category: 'glow' },
  { id: 'film', name: 'Film', kind: 'film', category: 'retro' },
  { id: 'sunset', name: 'Sunset', kind: 'sunset', category: 'nature' },
  { id: 'confetti', name: 'Confetti', kind: 'confetti', category: 'fun' },
  { id: 'prism', name: 'Prism', kind: 'prism', category: 'nature' },
  { id: 'aurora', name: 'Aurora', kind: 'aurora', category: 'nature' },
];

/** Effect lookup for the preview overlay. */
export function findReelEffect(id: string | null | undefined): ReelEffectItem | null {
  if (!id) return null;
  if (id === FOUR_EFFECT.id) return FOUR_EFFECT;
  return REEL_EFFECTS.find((item) => item.id === id) ?? null;
}

/**
 * Trending effects (Normal first), or the matching effects when a query is
 * given. Search is live and never throws.
 */
export async function fetchReelEffects(query = ''): Promise<ReelEffectItem[]> {
  const needle = query.trim().toLowerCase();
  if (!needle) return REEL_EFFECTS;
  return REEL_EFFECTS.filter(
    (item) => item.id !== 'normal' && (item.name.toLowerCase().includes(needle) || item.kind.includes(needle)),
  );
}
