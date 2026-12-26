/** Combine the project, capture and clip speed before applying the player limits. */
export function resolvePlaybackSpeed(speed: number, captureSpeed = 1, clipSpeed = 1): number {
  const combined = speed * captureSpeed * clipSpeed;
  return Number.isFinite(combined) ? Math.max(0.25, Math.min(4, combined)) : 0.25;
}
