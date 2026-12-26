/** Preserve saved Curve edits until this native build can preview and export them. */
export function assertNoUnsupportedSpeedCurves(clips: readonly { speedCurve?: unknown }[], supported = false): void {
  if (!supported && clips.some((clip) => clip.speedCurve !== undefined)) {
    throw new Error('Speed Curve edits are not available in this version of Esogram.');
  }
}
