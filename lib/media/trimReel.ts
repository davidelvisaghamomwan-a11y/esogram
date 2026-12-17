/**
 * Real Reel trim export with the native media exporter.
 *
 * Keeps every remaining clip as its own source segment, so deleted gaps stay
 * out of the exported video. Uses the local Expo module (Media3 Transformer),
 * not the retired ffmpeg-kit package.
 */
import { exportReelVideo } from './reelExport';

export type TrimExportClip = { start: number; end: number };

export async function exportTrimmedReel(
  inputUri: string,
  clips: TrimExportClip[],
): Promise<{ uri: string; durationSec: number }> {
  const valid = clips.filter((clip) => clip.end - clip.start > 0.05);
  if (!valid.length) throw new Error('Nothing to trim.');
  if (!inputUri) throw new Error('Pick a video first.');

  return exportReelVideo(
    inputUri,
    valid.map((clip) => ({ start: clip.start, end: clip.end })),
  );
}
