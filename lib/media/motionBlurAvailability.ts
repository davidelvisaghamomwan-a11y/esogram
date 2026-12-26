/** Enable only after the Android preview and export have been verified on a device. */
export const MOTION_BLUR_EDITING_READY = false;

/** Do not discard saved edits when this build cannot render them. */
export function assertNoUnsupportedMotionBlur(clips: readonly { motionBlur?: unknown }[]): void {
  if (!MOTION_BLUR_EDITING_READY && clips.some((clip) => clip.motionBlur !== undefined)) {
    throw new Error('Motion Blur edits are not available in this version of Esogram.');
  }
}
