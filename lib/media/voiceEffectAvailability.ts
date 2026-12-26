export type VoiceEffectSupport = { pitch: boolean; filter: boolean };

const unsupported: VoiceEffectSupport = { pitch: false, filter: false };

/** Preserve unfinished voice edits until the native build can render them. */
export function assertNoUnsupportedVoiceEffects(
  clips: readonly { voicePitch?: unknown; voiceFilter?: unknown }[],
  support: VoiceEffectSupport = unsupported,
): void {
  const hasPitch = clips.some((clip) => clip.voicePitch !== undefined);
  const hasFilter = clips.some((clip) => clip.voiceFilter !== undefined);
  if ((hasPitch && !support.pitch) || (hasFilter && !support.filter)) {
    throw new Error('Voice effects are not available in this version of Esogram.');
  }
}
