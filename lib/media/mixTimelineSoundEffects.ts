import AudioMixer from '@esogram/audio-mixer';
import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { renderSoundEffects, type TimelineSoundCue } from './timelineSoundEffects';

/** The native mixer receives a single PCM track; its leading silence preserves cue timings. */
export async function mixTimelineSoundEffects(input: {
  uri: string; durationMs: number; offsetMs?: number; cameraGain: number; still?: boolean;
  cues: readonly TimelineSoundCue[]; ensureGain?: boolean; signal: AbortSignal;
}) {
  if (input.signal.aborted) throw new Error('Cancelled.');
  if (!input.cues.length && !input.ensureGain) return null;
  // A slide may begin after the cue timeline ends. It can still need gain
  // applied to its original audio, using a short silent track for the mixer.
  const track = renderSoundEffects(input.cues, input.durationMs, input.offsetMs, input.ensureGain) ??
    (input.ensureGain ? renderSoundEffects([], input.durationMs, 0, true) : null);
  if (!track) return null;
  const source = createSoundPreviewSource(track.bytes);
  try {
    const mixed = await AudioMixer.mix(input.uri, source.uri, {
      ...(input.still ? { sourceIsPhoto: true } : {}),
      musicStartMs: 0, musicDurationMs: track.durationMs, videoDurationMs: input.durationMs,
      videoVolume: input.cameraGain, musicVolume: 1,
    });
    if (input.signal.aborted) {
      try { new File(mixed.uri).delete(); } catch { /* Cache cleanup is best effort. */ }
      throw new Error('Cancelled.');
    }
    return mixed;
  } finally {
    source.release();
  }
}

export function createSoundPreviewSource(bytes: Uint8Array<ArrayBuffer>) {
  if (Platform.OS === 'web') {
    const uri = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    return { uri, release: () => URL.revokeObjectURL(uri) };
  }
  const file = new File(Paths.cache, `timeline-audio-${randomUUID()}.wav`);
  const release = () => {
    try { if (file.exists) file.delete(); } catch { /* Cache cleanup is best effort. */ }
  };
  try {
    file.create();
    file.write(bytes);
  } catch (error) {
    release();
    throw error;
  }
  return { uri: file.uri, release };
}
