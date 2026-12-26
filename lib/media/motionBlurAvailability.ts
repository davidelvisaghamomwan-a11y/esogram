/** Preserve saved Motion Blur edits until this native build can preview and export them. */
export function assertNoUnsupportedMotionBlur(clips: readonly { motionBlur?: unknown }[], supported = false): void {
  if (!supported && clips.some((clip) => clip.motionBlur !== undefined)) {
    throw new Error('Motion Blur edits are not available in this version of Esogram.');
  }
}
