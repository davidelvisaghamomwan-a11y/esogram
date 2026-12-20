/**
 * Responsive helpers.
 *
 * One hook turns the window size and the safe-area insets into the few numbers
 * the screens need, so no screen has to invent a padding or a card width.
 * Content stays readable on a 320-pixel phone and on a tablet: media is always
 * a share of the width, and the feed stops growing past `contentMax`.
 */
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayoutDimensions } from '@/lib/layoutViewport';

/** Minimum touch target, in density-independent pixels. */
export const TOUCH_TARGET = 48;

/** Desktop web navigation and feed breakpoints; native layouts stay unchanged. */
export const WEB_NAV_BREAKPOINT = 768;
export const WEB_WIDE_NAV_BREAKPOINT = 1260;
export const WEB_ASIDE_BREAKPOINT = 1200;
export const WEB_NAV_WIDTH = 240;
export const WEB_COMPACT_NAV_WIDTH = 72;
export const WEB_ASIDE_WIDTH = 300;
export const WEB_FEED_WIDTH = 470;

/** Author names in feed and profile post cards. */
export const POST_AUTHOR_FONT_SIZE = 17;

/** Home story tray, measured to match the Instagram reference. */
export const STORY_AVATAR_SIZE = 68;
export const STORY_RING_THICKNESS = 3;
export const STORY_RING_GAP = 4;
/** Outer ring diameter: 68dp photo + 2 x (3dp ring + 4dp gap) = 82dp. */
export const STORY_RING_SIZE = STORY_AVATAR_SIZE + 2 * (STORY_RING_THICKNESS + STORY_RING_GAP);
export const STORY_TRAY_EDGE = 16;
export const STORY_ITEM_GAP = 14;
export const STORY_NAME_GAP = 6;
export const STORY_NAME_SIZE = 12;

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
  /** True when the window is wider than it is tall. */
  landscape: boolean;
  /** 3 on a phone, 4-5 on a portrait tablet, 6 on a landscape tablet. */
  gridColumns: number;
  /** Smallest comfortable tap target: 44 on phones, 48 on tablets. */
  touchTarget: number;
  /** Smallest readable body text: 14 on phones, 16 on tablets. */
  minFont: number;
  /** Type scale: smaller on small phones, larger on tablets. */
  fontScale: number;
  /** Widest grid: phones use the window, tablets use the full width. */
  gridMaxWidth: number;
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
  const { width, height } = useLayoutDimensions();
  const insets = useSafeAreaInsets();
  const small = width < 380;
  const normal = width >= 380 && width <= 430;
  const big = width > 430;
  const compact = small;
  const landscape = width > height;
  const tablet = width >= 600;
  const gutter = small ? 12 : tablet ? 24 : big ? 20 : 16;
  // Tablets get two-column layouts, so their content can be wider than a feed.
  const contentMax = tablet ? Math.min(width, landscape ? 1100 : 760) : big ? 600 : width;
  const gridColumns = tablet ? (landscape ? 6 : width > 900 ? 5 : 4) : 3;
  const touchTarget = tablet ? 48 : 44;
  const minFont = tablet ? 16 : 14;
  const fontScale = small ? 0.92 : tablet ? 1.08 : 1;
  const gridMaxWidth = tablet ? width : Math.min(width, 600);

  return {
    width,
    height,
    small,
    normal,
    big,
    compact,
    tablet,
    landscape,
    gridColumns,
    touchTarget,
    minFont,
    fontScale,
    gridMaxWidth,
    gutter,
    contentMax,
    mediaWidth: Math.min(width, contentMax),
    insets,
    headerTop: insets.top,
    safeBottom: insets.bottom,
  };
}

/**
 * The size a feed media card should use: its own ratio when the uploader
 * recorded one, otherwise 4:5 for both a photo and a video. The result is
 * clamped so a very tall file stops at 4:5 and a very wide one at 1.91:1.
 */
export function mediaAspectRatio(width?: number, height?: number): number {
  if (width && height) {
    const ratio = width / height;
    return Math.min(1.91, Math.max(0.8, ratio));
  }
  // A photo or a video without file dimensions uses the 4:5 portrait frame.
  return 4 / 5;
}
