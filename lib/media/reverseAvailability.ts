/** Preserve saved Reverse edits until this native build can preview and export them. */
export function assertNoUnsupportedReverse(clips: readonly { reverse?: unknown }[], supported = false): void {
  if (!supported && clips.some((clip) => clip.reverse === true)) {
    throw new Error('Reverse clips are not available in this version of Esogram.');
  }
}
