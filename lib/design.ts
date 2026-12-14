/**
 * Spacing, corners, borders and elevation.
 *
 * One 4-point scale for every gap and padding, one set of radii, and three
 * shadow levels. A screen picks a step; it never writes `padding: 13`.
 */
import { Platform, type ViewStyle } from 'react-native';

/** The spacing scale, in density-independent pixels. */
export const SPACE = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
  giant: 48,
} as const;

export type SpaceToken = keyof typeof SPACE;

/** Corner radii. `pill` is for chips and round buttons. */
export const RADIUS = {
  none: 0,
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 28,
  pill: 999,
} as const;

export type RadiusToken = keyof typeof RADIUS;

/** Hairline for dividers, 1 for inputs and buttons, 2 for a focus ring. */
export const BORDER = {
  hairline: 0.5,
  thin: 1,
  focus: 2,
} as const;

/**
 * Three shadow levels. iOS and web use the shadow props; Android uses
 * `elevation`, so both get a real shadow from the same token.
 */
export const ELEVATION: Record<'none' | 'low' | 'medium' | 'high', ViewStyle> = {
  none: {},
  low: Platform.select<ViewStyle>({
    android: { elevation: 1 },
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.06,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
    },
  }) as ViewStyle,
  medium: Platform.select<ViewStyle>({
    android: { elevation: 3 },
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.1,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
    },
  }) as ViewStyle,
  high: Platform.select<ViewStyle>({
    android: { elevation: 8 },
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.16,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 10 },
    },
  }) as ViewStyle,
};

/** Motion: short for a press, medium for a sheet, long for a screen change. */
export const MOTION = {
  fast: 120,
  base: 200,
  slow: 320,
} as const;

/** Opacity for a pressed control, so every press feels the same. */
export const PRESSED_OPACITY = 0.72;
