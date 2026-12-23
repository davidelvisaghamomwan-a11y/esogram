/** Bounds the tool rail between the safe-area header and the measured dock. */
export function editorRailLayout(height: number, topInset: number, bottomInset: number, footerHeight: number) {
  const top = topInset + 64;
  const dock = footerHeight > 0 ? footerHeight : 150 + bottomInset;
  const available = Math.max(0, height - top - Math.max(bottomInset, dock));
  // Six 48dp targets with 6dp between them leave 24dp between 30dp glyphs.
  const contentHeight = 6 * 48 + 5 * 6;
  return { top, height: Math.min(contentHeight, available), scrollEnabled: available < contentHeight };
}
