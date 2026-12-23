/** Bounds the tool rail between the safe-area header and the measured dock. */
export function editorRailLayout(height: number, topInset: number, bottomInset: number, footerHeight: number, visibleTools = 6) {
  const top = topInset + 64;
  const dock = footerHeight > 0 ? footerHeight : 150 + bottomInset;
  const available = Math.max(0, height - top - Math.max(bottomInset, dock));
  const itemHeight = 46;
  const itemGap = 2;
  const contentHeight = visibleTools * itemHeight + Math.max(0, visibleTools - 1) * itemGap;
  return { top, height: Math.min(contentHeight, available), scrollEnabled: available < contentHeight };
}
