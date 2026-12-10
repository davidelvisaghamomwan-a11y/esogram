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
  /**
   * Breakpoints:
   *   small  < 380            small phone: smaller type, smaller story rings
   *   normal 380 - 430        base design
   *   big    > 430            centre the feed, max 600 wide
   *   tablet > 700            two-pane DM, four-column grids
   */
  small: boolean;
  normal: boolean;
  big: boolean;
  /** Kept for older screens: same as `small`. */
  compact: boolean;
  tablet: boolean;
  /** 4 on a tablet or an open fold, 3 on a phone. */
  gridColumns: number;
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
  const small = width < 380;
  const normal = width >= 380 && width <= 430;
  const big = width > 430;
  const compact = small;
  const tablet = width >= 600;
  const gutter = small ? 12 : tablet ? 24 : big ? 20 : 16;
  const contentMax = big ? 600 : width;
  const gridColumns = width > 900 ? 5 : tablet ? 4 : 3;

  return {
    width,
    height,
    small,
    normal,
    big,
    compact,
    tablet,
    gridColumns,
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
  // A feed video without file dimensions keeps the 4:5 portrait default.
  return kind === 'video' ? 4 / 5 : 1;
}
