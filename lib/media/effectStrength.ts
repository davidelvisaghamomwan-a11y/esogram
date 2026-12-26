/** Old drafts have no strength and keep the original full effect. */
export function normalizeEffectStrength(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.max(0, Math.min(100, value)))
    : 100;
}
