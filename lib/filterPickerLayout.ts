/** Measurements shared by the filter dock and the media frame. */
export function filterPickerLayout(width: number, height: number, topInset: number, bottomInset: number) {
  const cardWidth = Math.min(84, Math.max(64, (width - 96) / 4));
  const bottomPadding = Math.max(bottomInset, 12) + 12;
  const dockHeight = 10 + 44 + 6 + cardWidth + 6 + 18 + bottomPadding;
  const stageHeight = Math.max(1, Math.min(height * 0.58, height - (56 + topInset) - dockHeight));
  return { cardWidth, bottomPadding, dockHeight, stageHeight };
}
