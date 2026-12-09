/**
 * Responsive helpers.
 *
 * One hook turns the window size and the safe-area insets into the few numbers
 * the screens need, so no screen has to invent a padding or a card width.
 * Content stays readable on a 320-pixel phone and on a tablet: media is always
 * a share of the width, and the feed stops growing past `contentMax`.
 */
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Minimum touch target, in density-independent pixels. */
export const TOUCH_TARGET = 48;

export type Layout = {
  width: number;
  height: number;
  /** Phone width below 360: use the tighter gutter and smaller type. */
  compact: boolean;
  /** Tablets and foldables: the feed and the grids stop growing. */
  tablet: boolean;
  /** Horizontal padding from the screen edge. */
  gutter: number;
  /** Widest a column of content should get. */
  contentMax: number;
  /** Full-bleed media width, never wider than `contentMax`. */
  mediaWidth: number;
  insets: { top: number; right: number; bottom: number; left: number };
  /** Space a header needs above its content. */
  headerTop: number;
  /** Space a bottom bar needs below its content. */
  safeBottom: number;
};

export function useLayout(): Layout {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 360;
  const tablet = width >= 600;
  const gutter = compact ? 10 : tablet ? 24 : 16;
  const contentMax = tablet ? 620 : width;

  return {
    width,
    height,
    compact,
    tablet,
    gutter,
    contentMax,
    mediaWidth: Math.min(width, contentMax),
    insets,
    headerTop: insets.top,
    safeBottom: insets.bottom,
  };
}

/**
 * The size a media card should use: its own ratio when the uploader recorded
 * one, otherwise a square photo or a 9:16 video. The result is clamped so a
 * very tall or very wide file still fits the column.
 */
export function mediaAspectRatio(
  kind: 'image' | 'video',
  width?: number,
  height?: number
): number {
  if (width && height) {
    const ratio = width / height;
    return Math.min(1.91, Math.max(0.8, ratio));
  }
  return kind === 'video' ? 9 / 16 : 1;
}
