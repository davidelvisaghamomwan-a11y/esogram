/** Measured bounds for photo sheets on small screens and above the keyboard. */

/** Height of the rail chevron plus its gap; it stays pinned under the scrolling photo tools. */
export const PHOTO_RAIL_TOGGLE_HEIGHT = 38;

/** Primary rail tools plus the chevron when the photo tools are collapsed. */
export const PHOTO_RAIL_COLLAPSED_TOOLS = 6;
/** All photo rail tools (primary six plus the six extra tools) when expanded. */
export const PHOTO_RAIL_EXPANDED_TOOLS = 12;

/** The attach sheet sits below the top tabs, shrinks for the keyboard, and scrolls inside. */
export function attachSheetLayout(
  screenHeight: number,
  keyboardLift: number,
  insetTop: number,
  insetBottom: number,
  keyboardOpen: boolean,
) {
  const visibleHeight = Math.max(1, screenHeight - Math.max(0, keyboardLift));
  const tabsReserve = Math.max(24, insetTop + 56);
  return {
    maxHeight: Math.max(180, Math.floor(visibleHeight - tabsReserve)),
    paddingBottom: keyboardOpen ? 12 : insetBottom + 16,
  };
}

/** The filter panel may use the space above the keyboard but never enters the top safe area. */
export function filterPanelMaxHeight(screenHeight: number, keyboardLift: number, insetTop: number) {
  return Math.max(160, Math.floor(Math.max(1, screenHeight - Math.max(0, keyboardLift)) - insetTop));
}

/** Sticker picker: keep the search field and grid above the keyboard on short screens. */
export function stickerPickerSheetLayout(insetTop: number, insetBottom: number, keyboardOpen: boolean) {
  return {
    stripHeight: keyboardOpen ? Math.min(44, Math.max(24, insetTop + 16)) : Math.max(64, insetTop + 56),
    bottomPadding: keyboardOpen ? 8 : insetBottom + 8,
  };
}

/** Photo Adjust sheet height, capped so a short screen still shows the picture above it. */
export function photoAdjustSheetHeight(height: number, insetTop: number, photoMode: boolean) {
  if (!photoMode) return Math.max(250, Math.round(height * 0.45));
  const desired = Math.max(240, Math.round(height * 0.36));
  const available = Math.max(220, height - insetTop - 72);
  return Math.min(desired, available);
}

/** Photo crop ratio row: seven items fit a standard 430px phone; narrower widths scroll sideways. */
export const CROP_RATIO_ITEM_WIDTH = 54;
export const CROP_RATIO_ITEM_COUNT = 7;
export function cropRatioRowFitsWidth(width: number) {
  return width - 32 >= CROP_RATIO_ITEM_COUNT * CROP_RATIO_ITEM_WIDTH;
}
