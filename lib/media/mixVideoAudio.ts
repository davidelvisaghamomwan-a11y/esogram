import AudioMixer, { type AudioMixOptions } from '@esogram/audio-mixer';
import { getAudiusStreamUrl } from '@/lib/audius';
import { persistEditorExport } from './persistEditorExport';

export type ReelAudioMixOptions = AudioMixOptions;

/**
 * Render the soundtrack into the video file. Failure is fatal to publishing:
 * callers must never upload the un-mixed original as a silent fallback.
 */
export async function mixVideoAudio(
  videoUri: string,
  audiusTrackId: string,
  options: ReelAudioMixOptions,
  persist = true,
): Promise<{ uri: string; durationMs: number }> {
  if (!audiusTrackId.trim()) throw new Error('Choose a valid Audius track before publishing.');
  const streamUri = getAudiusStreamUrl(audiusTrackId);
  if (!streamUri.startsWith('http://') && !streamUri.startsWith('https://')) {
    throw new Error('The selected Audius track does not have a valid stream URL.');
  }

  const result = await AudioMixer.mix(videoUri, streamUri, options);
  if (!persist) return result;
  const uri = await persistEditorExport(result.uri, `esogram-reel-mix-${Date.now()}.mp4`);
  return { uri, durationMs: result.durationMs };
}
