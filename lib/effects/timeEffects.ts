/**
 * Time-based effects — reverse, boomerang, freeze frame, speed ramps.
 *
 * These change *when* frames play, not what they look like.  The editor
 * stores a per-clip time effect and the preview / exporter maps the
 * playhead through `mapTime()` before seeking the player.
 *
 * Original implementation.
 */

export type TimeEffectId =
  | 'none'
  | 'reverse'
  | 'boomerang'
  | 'freeze-start'
  | 'freeze-end'
  | 'slow-mo'
  | 'fast-motion'
  | 'speed-ramp-in' // slow → fast
  | 'speed-ramp-out'; // fast → slow

export interface TimeEffect {
  id: TimeEffectId;
  label: string;
  description: string;
}

export const TIME_EFFECTS: TimeEffect[] = [
  { id: 'none', label: 'Normal', description: 'Play normally' },
  { id: 'reverse', label: 'Reverse', description: 'Play backwards' },
  { id: 'boomerang', label: 'Boomerang', description: 'Forward then backward, loops' },
  { id: 'freeze-start', label: 'Freeze Start', description: 'Hold first frame, then play' },
  { id: 'freeze-end', label: 'Freeze End', description: 'Play, then hold last frame' },
  { id: 'slow-mo', label: 'Slow Motion', description: '0.5× speed' },
  { id: 'fast-motion', label: 'Fast Motion', description: '2× speed' },
  { id: 'speed-ramp-in', label: 'Ramp In', description: 'Slow start → fast end' },
  { id: 'speed-ramp-out', label: 'Ramp Out', description: 'Fast start → slow end' },
];

/**
 * Map a normalised playhead position (0-1 within the clip) through the
 * time effect.  Returns the position the player should seek to.
 *
 * @param effect   time effect id
 * @param t        0-1 position in the *output* timeline
 * @param duration clip duration in seconds
 */
export function mapTime(effect: TimeEffectId, t: number, duration: number): number {
  switch (effect) {
    case 'none':
      return t;

    case 'reverse':
      return 1 - t;

    case 'boomerang':
      // 0→1 then 1→0, period = 2
      return t < 0.5 ? t * 2 : 2 - t * 2;

    case 'freeze-start':
      // Hold the first 20 % of output on frame 0, then play the rest.
      return t < 0.2 ? 0 : (t - 0.2) / 0.8;

    case 'freeze-end':
      // Play the first 80 %, hold the last frame.
      return t < 0.8 ? t / 0.8 : 1;

    case 'slow-mo':
      // Output is twice as long; play at half speed.
      return t * 0.5 + 0.25; // centre the visible window

    case 'fast-motion':
      // Output is half as long; play at double speed.
      return t * 2;

    case 'speed-ramp-in':
      // Quadratic ease-in: slow at start, fast at end.
      return t * t;

    case 'speed-ramp-out':
      // Quadratic ease-out: fast at start, slow at end.
      return 1 - (1 - t) ** 2;

    default:
      return t;
  }
}

/**
 * The playback rate at position `t` (0-1) — used to drive the player's
 * `rate` prop so slow-mo / fast-motion actually render at the right speed.
 */
export function playbackRate(effect: TimeEffectId, t: number): number {
  switch (effect) {
    case 'slow-mo':
      return 0.5;
    case 'fast-motion':
      return 2;
    case 'speed-ramp-in':
      return 0.4 + t * 1.6; // 0.4× → 2×
    case 'speed-ramp-out':
      return 2 - t * 1.6; // 2× → 0.4×
    default:
      return 1;
  }
}

/** How long the output clip is, relative to the source duration. */
export function outputDurationFactor(effect: TimeEffectId): number {
  switch (effect) {
    case 'boomerang':
      return 1; // loop handles it
    case 'slow-mo':
      return 2;
    case 'fast-motion':
      return 0.5;
    default:
      return 1;
  }
}

export function findTimeEffect(id: TimeEffectId): TimeEffect {
  return TIME_EFFECTS.find((e) => e.id === id) ?? TIME_EFFECTS[0];
}
