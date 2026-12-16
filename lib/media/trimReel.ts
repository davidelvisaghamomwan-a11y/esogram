/**
 * Real Reel trim export with FFmpeg Kit.
 *
 * One clip:   ffmpeg -ss start -to end -i input output (re-encoded for an exact cut)
 * Many clips: each clip is trimmed and the clips are concatenated in order
 *             (split / delete / duplicate all change the exported video).
 *
 * The result is copied from the cache into documents with persistEditorExport so
 * ReelEditor, ReelShare and the upload keep the trimmed file.
 */
import { FFmpegKit, ReturnCode } from 'ffmpeg-kit-react-native';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { persistEditorExport } from './persistEditorExport';

export type TrimExportClip = { start: number; end: number };

function f(value: number): string {
  return Math.max(0, value).toFixed(3);
}

function stripScheme(uri: string): string {
  return uri.replace(/^file:\/\//, '');
}

async function run(command: string): Promise<{ ok: boolean; output: string }> {
  const session = await FFmpegKit.execute(command);
  const code = await session.getReturnCode();
  const output = (await session.getOutput()) ?? '';
  return { ok: ReturnCode.isSuccess(code), output };
}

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

  const source = stripScheme(inputUri);
  const rawOut = new File(Paths.cache, `esogram-reel-trim-${Date.now()}.mp4`);
  const target = stripScheme(rawOut.uri);

  let command: string;
  if (valid.length === 1) {
    const clip = valid[0];
    command = `-y -ss ${f(clip.start)} -to ${f(clip.end)} -i "${source}" -c:v libx264 -preset veryfast -c:a aac -movflags +faststart "${target}"`;
  } else {
    const trims = valid
      .map(
        (clip, index) =>
          `[0:v]trim=start=${f(clip.start)}:end=${f(clip.end)},setpts=PTS-STARTPTS[v${index}];[0:a]atrim=start=${f(clip.start)}:end=${f(clip.end)},asetpts=PTS-STARTPTS[a${index}]`,
      )
      .join(';');
    const pairs = valid.map((_, index) => `[v${index}][a${index}]`).join('');
    command = `-y -i "${source}" -filter_complex "${trims};${pairs}concat=n=${valid.length}:v=1:a=1[v][a]" -map "[v]" -map "[a]" -c:v libx264 -preset veryfast -c:a aac -movflags +faststart "${target}"`;
  }

  let result = await run(command);

  // A silent clip has no audio stream: concat again with video only.
  if (!result.ok && valid.length > 1) {
    const trims = valid
      .map(
        (clip, index) =>
          `[0:v]trim=start=${f(clip.start)}:end=${f(clip.end)},setpts=PTS-STARTPTS[v${index}]`,
      )
      .join(';');
    const pairs = valid.map((_, index) => `[v${index}]`).join('');
    command = `-y -i "${source}" -filter_complex "${trims};${pairs}concat=n=${valid.length}:v=1:a=0[v]" -map "[v]" -c:v libx264 -preset veryfast -movflags +faststart "${target}"`;
    result = await run(command);
  }

  if (!result.ok) {
    const tail = result.output.trim().slice(-240);
    throw new Error(tail ? `Trim failed: ${tail}` : 'Could not trim the video. Try again.');
  }

  const durationSec = valid.reduce((sum, clip) => sum + (clip.end - clip.start), 0);
  const uri = await persistEditorExport(rawOut.uri, `esogram-reel-trimmed-${Date.now()}.mp4`);
  return { uri, durationSec: Math.max(0.1, durationSec) };
}
