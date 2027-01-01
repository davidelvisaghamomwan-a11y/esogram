/**
 * Story palette.
 *
 * The brief fixes the Story colours, and they are the same in light and dark
 * mode: a story is always full-screen black. Every story screen reads these
 * tokens, never a local hex value.
 */
export const STORY = {
  background: '#000000',
  text: '#FFFFFF',
  muted: '#737373',
  progressTrack: 'rgba(255, 255, 255, 0.35)',
  progressFill: '#FFFFFF',
  input: '#262626',
  inputBorder: 'rgba(255, 255, 255, 0.35)',
  heart: '#FF3040',
  blue: '#0095F6',
  green: '#1DB954',
  scrim: 'rgba(0, 0, 0, 0.45)',
  sheet: '#1C1C1E',
  sheetBorder: '#333333',
} as const;

/** Photo, text and boomerang timings, in milliseconds. */
export const STORY_DURATION = {
  photo: 15000,
  text: 15000,
  boomerang: 3000,
  videoFallback: 60000,
} as const;
