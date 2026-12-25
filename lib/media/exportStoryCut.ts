import AudioMixer from '@esogram/audio-mixer';
import { deleteEditorTemp } from './editorTimeline';

export async function exportStoryCut(uri: string, end: number, signal?: AbortSignal) {
  if (signal?.aborted) throw new Error('Cancelled.');
  const result = await AudioMixer.exportVideo(uri, { segments: [{ startMs: 0, endMs: Math.round(end * 1000) }], overlays: [] });
  const release = () => { void deleteEditorTemp(result.uri); };
  if (signal?.aborted || !Number.isFinite(result.durationMs) || Math.abs(result.durationMs - end * 1000) > 100) {
    release();
    throw new Error(signal?.aborted ? 'Cancelled.' : 'Could not trim this video to the Story length.');
  }
  return { uri: result.uri, durationSec: end, mimeType: 'video/mp4', release };
}
