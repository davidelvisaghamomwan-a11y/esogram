/**
 * Text boxes on a reel.
 *
 * One record per box. `x` and `y` are the centre of the box as a fraction of
 * the preview (0.5, 0.3 is a little above the middle), so the text stays in
 * place when the preview changes size.
 *
 * The presets map to the four looks the editor offers:
 *   classic  white text with a soft shadow
 *   glow     the text glows in its own colour
 *   box      a dark box behind the text
 *   shadow   a hard offset shadow, like a sticker
 */
export type ReelTextStyle = 'classic' | 'glow' | 'box' | 'shadow';

export type ReelTextOverlay = {
  id: string;
  text: string;
  x: number;
  y: number;
  /** Font size in points. */
  size: number;
  color: string;
  style: ReelTextStyle;
};

export const REEL_TEXT_STYLES: { id: ReelTextStyle; name: string }[] = [
  { id: 'classic', name: 'Classic' },
  { id: 'glow', name: 'Glow' },
  { id: 'box', name: 'Box' },
  { id: 'shadow', name: 'Shadow' },
];

export const REEL_TEXT_COLORS = ['#FFFFFF', '#000000', '#FFD60A', '#FF453A', '#0A84FF', '#30D158'];

export const REEL_TEXT_SIZES = [18, 24, 32, 42];

/** A new box starts in the middle, a little above centre. */
export function createReelText(text: string): ReelTextOverlay {
  return {
    id: `reel-text-${Date.now()}`,
    text,
    x: 0.5,
    y: 0.3,
    size: 32,
    color: '#FFFFFF',
    style: 'classic',
  };
}
