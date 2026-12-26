/** Keep unfinished Curve edits intact until this build can preview and export them. */
export function assertNoUnsupportedSpeedCurves(clips: readonly { speedCurve?: unknown }[]): void {
  if (clips.some((clip) => clip.speedCurve !== undefined)) {
    throw new Error('Speed Curve edits are not available in this version of Esogram.');
  }
}
/** Enable only after full device playback, draft and export verification. */
export const CURVE_EDITING_READY = false;
