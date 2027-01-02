/** Last story-ring center, in window coordinates, so a close can shrink back to it. */
let origin: { x: number; y: number } | null = null;

export function rememberStoryOpenOrigin(x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  origin = { x, y };
}

export function storyOpenOrigin(): { x: number; y: number } | null {
  return origin;
}
