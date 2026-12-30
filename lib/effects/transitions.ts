/**
 * Video transitions between clips — the full set TikTok and Instagram ship.
 *
 * Every transition is defined as a pair of clip styles (outgoing and incoming)
 * evaluated at a normalised progress t (0 → 1) across the cut, so the preview
 * and the exporter draw exactly the same frames.
 *
 * Original implementation — no third-party source is copied.
 */

export type TransitionId =
  | 'none'
  | 'fade'
  | 'flash'
  | 'zoom'
  // The full set below.
  | 'swipe-left'
  | 'swipe-right'
  | 'swipe-up'
  | 'swipe-down'
  | 'spin'
  | 'spin-reverse'
  | 'dissolve'
  | 'glitch'
  | 'whip-pan'
  | 'zoom-punch'
  | 'blur'
  | 'pixelate'
  | 'rgb-split'
  | 'film-burn'
  | 'light-leak'
  | 'mirror'
  | 'flip'
  | 'roll'
  | 'stretch';

export interface TransitionStyle {
  opacity: number;
  /** Degrees of rotation applied to the clip. */
  rotate: number;
  /** Uniform scale (1 = unchanged). */
  scale: number;
  /** Horizontal translate as a fraction of frame width. */
  translateX: number;
  /** Vertical translate as a fraction of frame height. */
  translateY: number;
  /** Blur radius in dp. */
  blur: number;
  /** Skew in degrees (horizontal). */
  skewX: number;
  /** Skew in degrees (vertical). */
  skewY: number;
  /** Horizontal pixel shift for chromatic aberration (0 = none). */
  rgbSplit: number;
  /** Pixelation block size (0 = none). */
  pixelSize: number;
  /** Mirror the clip horizontally. */
  mirrorX: boolean;
  /** Mirror the clip vertically. */
  mirrorY: boolean;
}

const IDENTITY: TransitionStyle = {
  opacity: 1,
  rotate: 0,
  scale: 1,
  translateX: 0,
  translateY: 0,
  blur: 0,
  skewX: 0,
  skewY: 0,
  rgbSplit: 0,
  pixelSize: 0,
  mirrorX: false,
  mirrorY: false,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Ease helpers — keep the motion natural like the reference apps. */
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const easeIn = (t: number) => t * t;
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Evaluate a transition for one side of the cut.
 *
 * @param id       transition kind
 * @param t        0 → 1 progress across the cut
 * @param role     'out' = the clip leaving, 'in' = the clip arriving
 * @param total    total transition duration (used by some effects)
 */
export function transitionStyle(
  id: TransitionId,
  t: number,
  role: 'out' | 'in',
): TransitionStyle {
  const c = { ...IDENTITY };
  const p = role === 'out' ? Math.min(t, 1) : Math.max(0, t);
  const out = role === 'out';
  const k = out ? p : 1 - p; // how far into "leaving" we are

  switch (id) {
    case 'none':
      break;

    case 'fade':
      c.opacity = out ? 1 - p : p;
      break;

    case 'flash':
      c.opacity = out ? 1 - p : p;
      c.scale = out ? lerp(1, 1.08, easeOut(p)) : lerp(1.08, 1, easeOut(1 - p));
      break;

    case 'zoom':
      c.scale = out ? lerp(1, 0.8, easeInOut(p)) : lerp(1.2, 1, easeInOut(1 - p));
      c.opacity = out ? 1 - p * 0.8 : p;
      c.blur = out ? p * 8 : (1 - p) * 8;
      break;

    case 'swipe-left':
      c.translateX = out ? -p : 1 - p;
      break;

    case 'swipe-right':
      c.translateX = out ? p : -(1 - p);
      break;

    case 'swipe-up':
      c.translateY = out ? -p : 1 - p;
      break;

    case 'swipe-down':
      c.translateY = out ? p : -(1 - p);
      break;

    case 'spin':
      c.rotate = out ? p * 90 : (1 - p) * -90;
      c.scale = out ? lerp(1, 0.6, easeIn(p)) : lerp(0.6, 1, easeOut(1 - p));
      c.opacity = out ? 1 - p * 0.6 : Math.min(1, p * 2);
      break;

    case 'spin-reverse':
      c.rotate = out ? -p * 90 : (1 - p) * 90;
      c.scale = out ? lerp(1, 0.6, easeIn(p)) : lerp(0.6, 1, easeOut(1 - p));
      c.opacity = out ? 1 - p * 0.6 : Math.min(1, p * 2);
      break;

    case 'dissolve':
      c.opacity = out ? 1 - easeInOut(p) : easeInOut(p);
      c.blur = out ? p * 6 : (1 - p) * 6;
      break;

    case 'glitch': {
      // Hard cuts with a horizontal tear — matches the "glitch" feel.
      const step = Math.floor(p * 8) / 8;
      c.opacity = out ? (step < 0.6 ? 1 : 0) : step >= 0.4 ? 1 : 0;
      c.rgbSplit = 6 * (1 - Math.abs(p - 0.5) * 2);
      c.translateX = (Math.random() - 0.5) * 0.06 * (1 - Math.abs(p - 0.5) * 2);
      break;
    }

    case 'whip-pan':
      c.translateX = out ? -easeIn(p) * 1.4 : easeOut(1 - p) * 1.4;
      c.blur = Math.sin(p * Math.PI) * 24;
      break;

    case 'zoom-punch':
      c.scale = out ? lerp(1, 1.6, easeIn(p)) : lerp(0.4, 1, easeOutExpo(1 - p));
      c.opacity = out ? 1 - easeIn(p) : Math.min(1, (1 - p) * 3);
      c.blur = out ? p * 12 : (1 - p) * 4;
      break;

    case 'blur':
      c.blur = out ? p * 30 : (1 - p) * 30;
      c.opacity = out ? 1 - p * 0.5 : Math.min(1, p * 2);
      c.scale = out ? lerp(1, 1.1, p) : lerp(1.1, 1, 1 - p);
      break;

    case 'pixelate':
      c.pixelSize = Math.round(lerp(1, 24, Math.sin(p * Math.PI)));
      c.opacity = out ? 1 - p * 0.4 : Math.min(1, p * 2);
      break;

    case 'rgb-split':
      c.rgbSplit = Math.sin(p * Math.PI) * 18;
      c.opacity = out ? 1 - p * 0.5 : Math.min(1, p * 2);
      break;

    case 'film-burn':
      c.opacity = out ? 1 - easeIn(p) : Math.min(1, (1 - p) * 2);
      c.scale = out ? lerp(1, 1.15, easeIn(p)) : lerp(0.85, 1, easeOut(1 - p));
      c.rotate = out ? p * 4 : (1 - p) * -4;
      break;

    case 'light-leak':
      c.opacity = out ? 1 - p * 0.7 : Math.min(1, p * 2);
      c.scale = out ? lerp(1, 1.05, p) : lerp(1.05, 1, 1 - p);
      break;

    case 'mirror':
      c.mirrorX = p >= 0.5;
      c.scale = out ? lerp(1, 0.9, Math.abs(p - 0.5) * 2) : lerp(0.9, 1, Math.abs(p - 0.5) * 2);
      break;

    case 'flip':
      c.skewY = out ? p * 80 : (1 - p) * -80;
      c.opacity = out ? 1 - Math.abs(p - 0.5) : Math.abs(p - 0.5) * 2;
      c.scale = out ? lerp(1, 0.7, Math.abs(p - 0.5) * 2) : lerp(0.7, 1, Math.abs(p - 0.5) * 2);
      break;

    case 'roll':
      c.translateY = out ? -easeIn(p) * 1.4 : easeOut(1 - p) * 1.4;
      c.rotate = out ? p * 12 : (1 - p) * -12;
      break;

    case 'stretch':
      c.scale = out ? lerp(1, 0.3, easeIn(p)) : lerp(1.8, 1, easeOut(1 - p));
      c.skewX = out ? p * 20 : (1 - p) * -20;
      c.opacity = out ? 1 - p * 0.4 : Math.min(1, p * 2);
      break;
  }

  return c;
}

/** How long each transition runs (seconds). */
export const TRANSITION_DURATIONS: Record<TransitionId, number> = {
  none: 0,
  fade: 0.5,
  flash: 0.3,
  zoom: 0.5,
  'swipe-left': 0.4,
  'swipe-right': 0.4,
  'swipe-up': 0.4,
  'swipe-down': 0.4,
  spin: 0.6,
  'spin-reverse': 0.6,
  dissolve: 0.6,
  glitch: 0.3,
  'whip-pan': 0.35,
  'zoom-punch': 0.4,
  blur: 0.5,
  pixelate: 0.4,
  'rgb-split': 0.4,
  'film-burn': 0.6,
  'light-leak': 0.6,
  mirror: 0.5,
  flip: 0.5,
  roll: 0.45,
  stretch: 0.5,
};

export const TRANSITIONS: { id: TransitionId; label: string; category: string }[] = [
  { id: 'none', label: 'None', category: 'Basic' },
  { id: 'fade', label: 'Fade', category: 'Basic' },
  { id: 'flash', label: 'Flash', category: 'Basic' },
  { id: 'zoom', label: 'Zoom', category: 'Basic' },
  { id: 'dissolve', label: 'Dissolve', category: 'Basic' },

  { id: 'swipe-left', label: 'Swipe ←', category: 'Slide' },
  { id: 'swipe-right', label: 'Swipe →', category: 'Slide' },
  { id: 'swipe-up', label: 'Swipe ↑', category: 'Slide' },
  { id: 'swipe-down', label: 'Swipe ↓', category: 'Slide' },
  { id: 'whip-pan', label: 'Whip Pan', category: 'Slide' },
  { id: 'roll', label: 'Roll', category: 'Slide' },

  { id: 'spin', label: 'Spin', category: 'Dynamic' },
  { id: 'spin-reverse', label: 'Spin Rev', category: 'Dynamic' },
  { id: 'zoom-punch', label: 'Zoom Punch', category: 'Dynamic' },
  { id: 'flip', label: 'Flip', category: 'Dynamic' },
  { id: 'stretch', label: 'Stretch', category: 'Dynamic' },

  { id: 'glitch', label: 'Glitch', category: 'Creative' },
  { id: 'rgb-split', label: 'RGB Split', category: 'Creative' },
  { id: 'pixelate', label: 'Pixelate', category: 'Creative' },
  { id: 'blur', label: 'Blur', category: 'Creative' },
  { id: 'mirror', label: 'Mirror', category: 'Creative' },

  { id: 'film-burn', label: 'Film Burn', category: 'Cinematic' },
  { id: 'light-leak', label: 'Light Leak', category: 'Cinematic' },
];

export function findTransition(id: TransitionId) {
  return TRANSITIONS.find((t) => t.id === id) ?? TRANSITIONS[0];
}
