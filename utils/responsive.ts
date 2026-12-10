/**
 * Responsive maths, without React.
 *
 * `wp` and `hp` are percentages of the live window. `RFValue` scales a font
 * from the 390-point design to the current width, with a floor and a ceiling so
 * text never gets tiny or huge. `getMaxWidth` is the one rule for a centred
 * column: 600 for the feed and profile, 1000 for the two-pane Direct screen.
 *
 * Screens should prefer `useResponsive()`; these helpers are for places that
 * need a number outside a component (a style factory, a test, an image size).
 */
import { Dimensions, PixelRatio } from 'react-native';

const DESIGN_WIDTH = 390;

export function windowWidth(): number {
  return Dimensions.get('window').width;
}

export function windowHeight(): number {
  return Dimensions.get('window').height;
}

/** wp(50) is half the window width. */
export function wp(percent: number): number {
  return (windowWidth() * percent) / 100;
}

/** hp(50) is half the window height. */
export function hp(percent: number): number {
  return (windowHeight() * percent) / 100;
}

/**
 * RFValue(14) on a 430 phone is about 15.4; on a 360 phone it is about 12.9.
 * The clamp keeps it readable on a very small or a very large screen.
 */
export function RFValue(size: number, standard = DESIGN_WIDTH, scale = 1): number {
  const width = windowWidth();
  const base = Math.round(PixelRatio.roundToNearestPixel((size * width) / standard));
  const scaled = base * scale;
  return Math.min(30, Math.max(10, Math.round(scaled)));
}

/** 3 on a phone, 4 on a tablet, 5 on a large tablet or an open fold. */
export function getColumns(width = windowWidth()): number {
  if (width > 900) return 5;
  if (width >= 600) return 4;
  return 3;
}

/** 600 for feed/profile/explore, 1000 for the DM split, full width on phone. */
export function getMaxWidth(width = windowWidth(), kind: 'content' | 'dm' = 'content'): number {
  if (kind === 'dm') return width > 900 ? 1000 : width;
  return width > 430 ? 600 : width;
}

/** A square media size that never passes the centred column. */
export function squareSize(width = windowWidth()): number {
  return Math.min(width, getMaxWidth(width));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
