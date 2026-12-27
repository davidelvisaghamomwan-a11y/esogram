/** Bounds the tool rail between the safe-area header and the measured dock. */
export function editorRailLayout(height: number, topInset: number, bottomInset: number, footerHeight: number, visibleTools = 6, reserveHeight = 0) {
  const top = topInset + 64;
  const dock = footerHeight > 0 ? footerHeight : 150 + bottomInset;
  const available = Math.max(0, height - top - Math.max(bottomInset, dock));
  const contentHeight = visibleTools * 48 + Math.max(0, visibleTools - 1) * 6 + Math.max(0, reserveHeight);
  return { top, height: Math.min(contentHeight, available), scrollEnabled: available < contentHeight };
}
