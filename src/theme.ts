/** Design tokens for the Esogram Create flow (Edits v457.0, November 2026). */
export const colors = {
  background: '#000000',
  card: '#1A1A1A',
  sheet: '#1A1A1A',
  text: '#FFFFFF',
  secondary: '#A8A8A8',
  primary: '#0095F6',
  firstDraft: '#00D95F',
  danger: '#FF3040',
  border: '#262626',
  overlayFill: 'rgba(255, 255, 255, 0.14)',
  overlaySurface: 'rgba(0, 0, 0, 0.55)',
  scrim: 'rgba(0, 0, 0, 0.6)',
} as const;

export const radius = {
  sm: 8,
  md: 16,
  lg: 28,
  pill: 999,
} as const;

/** Minimum size of a touch target. */
export const TOUCH = 48;

/** Safe zones of a 1080x1920 reel, as shares of the frame. */
export const SAFE_ZONE = {
  top: 269 / 1920,
  bottom: 672 / 1920,
  side: 65 / 1080,
} as const;
