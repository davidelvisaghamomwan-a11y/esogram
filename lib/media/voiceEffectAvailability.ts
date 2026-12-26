/** Preserve unfinished voice edits until playback and export are supported. */
export function assertNoUnsupportedVoiceEffects(clips: readonly { voicePitch?: unknown; voiceFilter?: unknown }[]): void {
  if (clips.some((clip) => clip.voicePitch !== undefined || clip.voiceFilter !== undefined)) {
    throw new Error('Voice effects are not available in this version of Esogram.');
  }
}
