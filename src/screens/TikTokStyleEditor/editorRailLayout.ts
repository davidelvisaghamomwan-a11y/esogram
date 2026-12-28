/** Bounds the tool rail between the safe-area header and the measured dock. */
export function editorRailLayout(height: number, topInset: number, bottomInset: number, footerHeight: number, visibleTools = 6, reserveHeight = 0, compact = false) {
  const top = topInset + 64;
  const dock = footerHeight > 0 ? footerHeight : 150 + bottomInset;
  const available = Math.max(0, height - top - Math.max(bottomInset, dock));
  const toolHeight = compact ? 42 : 48;
  const gap = compact ? 2 : 6;
  const contentHeight = visibleTools * toolHeight + Math.max(0, visibleTools - 1) * gap + Math.max(0, reserveHeight);
  return { top, height: Math.min(contentHeight, available), scrollEnabled: available < contentHeight };
}
