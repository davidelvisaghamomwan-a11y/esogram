/**
 * The type system.
 *
 * One sans-serif stack, one scale, one set of line heights. Screens take a
 * style from `type` instead of writing `fontSize` and `fontWeight` by hand, so
 * headings, labels and captions stay the same across the app.
 *
 * All app text uses Roboto (the Instagram Android reference family): Roboto
 * Medium, SemiBold, Bold and ExtraBold for headings, names, counts and
 * buttons, with the native platform face (Roboto on Android, San Francisco
 * on iOS) for ordinary reading text. DM Sans ExtraBold stays only on the
 * Esogram brand wordmark.
 */
import type { TextStyle } from 'react-native';
import { fonts2026 } from '@/src/theme/fonts2026';

/** The one font family. Native uses the system face; web gets the CSS stack. */
/** Body text uses the system face: SF Pro on iOS, Roboto on Android. */
export const FONT_FAMILY = fonts2026.body;

/** Weights, named so a screen never writes a number. */
export const WEIGHT = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  heavy: '800',
} as const;

export type TypeToken =
  | 'display'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'body'
  | 'bodyStrong'
  | 'label'
  | 'button'
  | 'caption'
  | 'overline';

/**
 * The scale. Sizes follow a 1.2 step from 13 to 34, so a heading is always a
 * clear jump from the body text under it.
 */
export const type: Record<TypeToken, TextStyle> = {
  /** A number or a hero line: 34 / 40. */
  display: {
    fontFamily: fonts2026.sansHeadline,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: WEIGHT.bold,
    letterSpacing: -0.6,
  },
  /** Screen title: 28 / 34. */
  h1: {
    fontFamily: fonts2026.sansBold,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: WEIGHT.bold,
    letterSpacing: -0.4,
  },
  /** Section title: 22 / 28. */
  h2: {
    fontFamily: fonts2026.sansBold,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: WEIGHT.bold,
    letterSpacing: -0.2,
  },
  /** Card title: 18 / 24. */
  h3: {
    fontFamily: fonts2026.sansMedium,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: WEIGHT.semibold,
    letterSpacing: -0.1,
  },
  /** Reading text: 15 / 22. */
  body: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: WEIGHT.regular,
  },
  /** A name or a value that must stand out in body text: 15 / 22. */
  bodyStrong: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: WEIGHT.semibold,
  },
  /** Form labels and list titles: 14 / 20. */
  label: {
    fontFamily: fonts2026.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: WEIGHT.medium,
  },
  /** Button text: 15 / 20. */
  button: {
    fontFamily: fonts2026.sansBold,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: WEIGHT.semibold,
  },
  /** Timestamps, hints and helper lines: 12 / 16. */
  caption: {
    fontFamily: FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: WEIGHT.regular,
  },
  /** Small all-caps section labels: 11 / 14. */
  overline: {
    fontFamily: FONT_FAMILY,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: WEIGHT.semibold,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
};

/** A token with one override, e.g. `text('h2', { color })`. */
export function text(token: TypeToken, extra?: TextStyle): TextStyle {
  return extra ? { ...type[token], ...extra } : type[token];
}
