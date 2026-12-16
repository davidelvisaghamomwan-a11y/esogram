/**
 * Burns Reel text overlays into the video with FFmpeg drawtext.
 * Called by ReelShare before upload, so the posted reel shows the text on
 * every device with no overlay needed.
 *
 * Text position is stored as x/y in 0..1 of the video box, so drawtext uses
 * x=(w*{x}-tw/2), y=(h*{y}-th/2). Time range comes from the text bar in
 * ReelEditor: enable='between(t,start,end)'.
 */
import { FFmpegKit, ReturnCode } from 'ffmpeg-kit-react-native';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { persistEditorExport } from './persistEditorExport';
import type { ReelTextItem } from '@/src/navigation/reelDraft';

function escapeDrawtext(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/,/g, '\\,')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\n/g, ' ');
}

function fontColor(hex: string): string {
  const clean = hex.replace('#', '');
  return `0x${clean.length >= 6 ? clean.slice(0, 6) : 'FFFFFF'}`;
}

function fontFile(): string {
  return Platform.OS === 'ios'
    ? '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
    : '/system/fonts/Roboto-Bold.ttf';
}

export async function burnTextsIntoReel(videoUri: string, texts: ReelTextItem[]): Promise<string> {
  if (Platform.OS === 'web') throw new Error('Text burn-in needs the phone app.');
  const list = texts.filter((item) => item.text.trim().length > 0);
  if (!list.length) return videoUri;
  if (!videoUri) throw new Error('Pick a video first.');

  const source = videoUri.replace(/^file:\/\//, '');
  const rawOut = new File(Paths.cache, `esogram-reel-text-${Date.now()}.mp4`);
  const target = rawOut.uri.replace(/^file:\/\//, '');

  const filters = list
    .map((item) => {
      const fontSize = Math.round(Math.max(12, item.size) * 2.4);
      const xExpr = `(w*${item.x.toFixed(4)}-tw/2)`;
      const yExpr = `(h*${item.y.toFixed(4)}-th/2)`;
      const enable = `between(t,${Math.max(0, item.start).toFixed(2)},${Math.max(0, item.end).toFixed(2)})`;
      return `drawtext=fontfile='${fontFile()}':text='${escapeDrawtext(item.text)}':fontcolor=${fontColor(item.color)}:fontsize=${fontSize}:x=${xExpr}:y=${yExpr}:enable='${enable}'`;
    })
    .join(',');

  const command = `-y -i "${source}" -vf "${filters}" -c:v libx264 -preset veryfast -c:a copy -movflags +faststart "${target}"`;
  const session = await FFmpegKit.execute(command);
  const code = await session.getReturnCode();
  if (!ReturnCode.isSuccess(code)) {
    const output = (await session.getOutput()) ?? '';
    throw new Error(
      output.trim() ? `Text burn-in failed: ${output.trim().slice(-200)}` : 'Could not add text to the video.',
    );
  }
  return persistEditorExport(rawOut.uri, `esogram-reel-text-${Date.now()}.mp4`);
}
