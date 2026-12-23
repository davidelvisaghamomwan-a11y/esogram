export type MusicDetent = 'peek' | 'expanded';

export function musicSheetDetents(height: number, topInset: number) {
  const expanded = Math.max(0, height - topInset - 64);
  return { peek: Math.min(expanded, height * 0.6), expanded };
}

export function nearestMusicDetent(height: number, velocity: number, detents: ReturnType<typeof musicSheetDetents>): MusicDetent {
  const projected = height - velocity * 75;
  return projected > (detents.peek + detents.expanded) / 2 ? 'expanded' : 'peek';
}
