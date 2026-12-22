/**
 * Rules for the TikTok-style filter rail in the editor.
 *
 * The filter row is one horizontal list of category groups. A fixed left
 * gutter (the "None" cell and its divider) decides which category is on
 * screen: when the first filter of the next group crosses that line, the
 * active tab changes once and stays stable until the next boundary.
 */
export const FILTER_RAIL_FALLBACK_ANCHOR = 86;
export const FILTER_RAIL_HYSTERESIS = 2;

export type FilterRailSection = {
  tab: string;
  start: number;
  end: number;
};

/**
 * Category for a horizontal scroll offset.
 * @param offsetX scroll offset of the filter row
 * @param anchor screen x of the left divider (right edge of the None gutter)
 * @param sections measured groups in display order
 * @param currentTab tab shown now, used for the small hysteresis dead band
 * @param maxOffset last reachable scroll offset (content width minus viewport)
 */
export function filterTabAtOffset(
  offsetX: number,
  anchor: number,
  sections: FilterRailSection[],
  currentTab?: string,
  hysteresis = FILTER_RAIL_HYSTERESIS,
  maxOffset = Number.POSITIVE_INFINITY
): string {
  const ordered = [...sections].filter((item) => item.end > item.start || item.start > 0).sort((a, b) => a.start - b.start);
  if (!ordered.length) return currentTab ?? 'Trending';
  // At the end of the rail the last category is on screen even when its first
  // filter stops short of the divider line (short groups such as B&W).
  if (Number.isFinite(maxOffset) && maxOffset > 0 && offsetX >= maxOffset - 1) return ordered[ordered.length - 1].tab;
  const line = offsetX + anchor;
  let rawIndex = 0;
  for (let index = 0; index < ordered.length; index += 1) {
    if (line >= ordered[index].start) rawIndex = index;
    else break;
  }
  const currentIndex = currentTab ? ordered.findIndex((item) => item.tab === currentTab) : -1;
  if (currentIndex < 0) return ordered[rawIndex].tab;
  if (rawIndex === currentIndex) return currentTab as string;
  if (rawIndex > currentIndex) {
    const nextStart = ordered[currentIndex + 1].start;
    return line >= nextStart + hysteresis ? ordered[rawIndex].tab : (currentTab as string);
  }
  const currentStart = ordered[currentIndex].start;
  return line < currentStart - hysteresis ? ordered[rawIndex].tab : (currentTab as string);
}

/** Scroll offset that puts the first filter of a tab at the divider line. */
export function filterTabScrollTarget(tab: string, anchor: number, sections: FilterRailSection[]): number {
  const ordered = [...sections].sort((a, b) => a.start - b.start);
  if (!ordered.length || tab === ordered[0].tab) return 0;
  const section = ordered.find((item) => item.tab === tab);
  return section ? Math.max(0, section.start - anchor) : 0;
}

/** Scroll offset for the tab row so the active tab is centred and fully visible. */
export function centeredTabScrollX(
  box: { x: number; width: number },
  viewportWidth: number,
  contentWidth: number
): number {
  const max = Math.max(0, contentWidth - viewportWidth);
  if (max <= 0 || viewportWidth <= 0) return 0;
  const target = box.x + box.width / 2 - viewportWidth / 2;
  return Math.min(max, Math.max(0, target));
}
