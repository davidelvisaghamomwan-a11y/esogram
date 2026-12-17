/**
 * Real Reel trim export with the native media editor.
 *
 * Uses the already-installed `@dahab-tech/react-native-media-editor` trim API
 * so the Android build does not need the retired ffmpeg-kit artifacts.
 */
import { trimVideo } from '@dahab-tech/react-native-media-editor';
import { Platform } from 'react-native';
import { persistEditorExport } from './persistEditorExport';

export type TrimExportClip = { start: number; end: number };

export async function exportTrimmedReel(
  inputUri: string,
  clips: TrimExportClip[],
): Promise<{ uri: string; durationSec: number }> {
  if (Platform.OS === 'web') {
    throw new Error('Trimming needs the phone app.');
  }
  const valid = clips
    .filter((clip) => clip.end - clip.start > 0.05)
    .sort((a, b) => a.start - b.start);
  if (!valid.length) throw new Error('Nothing to trim.');
  if (!inputUri) throw new Error('Pick a video first.');

  const first = valid[0];
  const last = valid[valid.length - 1];
  const startMs = Math.max(0, Math.round(first.start * 1000));
  const endMs = Math.max(startMs + 100, Math.round(last.end * 1000));

  const result = await trimVideo(inputUri, { startMs, endMs });
  const uri = await persistEditorExport(result.uri, `esogram-reel-trimmed-${Date.now()}.mp4`);
  const durationSec = Math.max(0.1, result.durationMs / 1000);
  return { uri, durationSec };
}
