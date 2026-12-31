/** Measurements shared by the filter dock and the media frame. */
export function filterPickerLayout(width: number, height: number, topInset: number, bottomInset: number) {
  const cardWidth = Math.min(62, Math.max(48, (width - 48) / 5.6));
  const bottomPadding = Math.max(bottomInset, 12) + 10;
  const dockHeight = 8 + 44 + 1 + 10 + cardWidth + 22 + 40 + bottomPadding;
  const stageHeight = Math.max(1, Math.min(height * 0.58, height - (56 + topInset) - dockHeight));
  return { cardWidth, bottomPadding, dockHeight, stageHeight };
}
