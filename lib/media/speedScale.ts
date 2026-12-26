/** The reference scale spaces these speeds equally, with linear steps between them. */
export const SPEED_SCALE_ANCHORS = [0.1, 1, 2, 5, 10] as const;

export function speedAtPosition(position: number): number {
  const scaled = Math.max(0, Math.min(1, position)) * (SPEED_SCALE_ANCHORS.length - 1);
  const index = Math.min(SPEED_SCALE_ANCHORS.length - 2, Math.floor(scaled));
  return Math.round((SPEED_SCALE_ANCHORS[index] + (SPEED_SCALE_ANCHORS[index + 1] - SPEED_SCALE_ANCHORS[index]) * (scaled - index)) * 10) / 10;
}

export function speedPosition(speed: number): number {
  const index = Math.max(0, Math.min(SPEED_SCALE_ANCHORS.length - 2, SPEED_SCALE_ANCHORS.findIndex((value, i) => i > 0 && speed <= value) - 1));
  if (speed >= 10) return 1;
  return (index + Math.max(0, (speed - SPEED_SCALE_ANCHORS[index]) / (SPEED_SCALE_ANCHORS[index + 1] - SPEED_SCALE_ANCHORS[index]))) / (SPEED_SCALE_ANCHORS.length - 1);
}
