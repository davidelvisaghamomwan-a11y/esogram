/**
 * Burns Reel sticker cards into the video with FFmpeg drawtext boxes.
 * Each sticker is drawn as a colored rounded label with its text at x/y for
 * its start..end time, so the sticker stays visible on the posted reel.
 *
 * GIF stickers with an image are skipped here (they stay as sticker metadata);
 * all other sticker types draw their summary text in the sticker color.
 */
import { FFmpegKit, ReturnCode } from 'ffmpeg-kit-react-native';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { SMILEY_COLOR, stickerMeta, stickerSummary, type ReelStickerItem } from '@/lib/reelStickers';
import { persistEditorExport } from './persistEditorExport';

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

function colorHex(hex: string): string {
  const clean = hex.replace('#', '');
  return `0x${clean.length >= 6 ? clean.slice(0, 6) : '2196F3'}`;
}

function fontFile(): string {
  return Platform.OS === 'ios'
    ? '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
    : '/system/fonts/Roboto-Bold.ttf';
}

export async function burnStickersIntoReel(videoUri: string, stickers: ReelStickerItem[]): Promise<string> {
  if (Platform.OS === 'web') throw new Error('Sticker burn-in needs the phone app.');
  if (!stickers.length) return videoUri;
  if (!videoUri) throw new Error('Pick a video first.');

  const source = videoUri.replace(/^file:\/\//, '');
  const rawOut = new File(Paths.cache, `esogram-reel-stickers-${Date.now()}.mp4`);
  const target = rawOut.uri.replace(/^file:\/\//, '');

  const drawable = stickers.filter((item) => !(item.type === 'gif' && item.data.giphyUrl));
  if (!drawable.length) return videoUri;

  const filters = drawable
    .map((item) => {
      const meta = stickerMeta(item.type);
      const bg = item.type === 'smiley' ? SMILEY_COLOR : meta.color;
      const text = item.type === 'smiley' ? '☺' : stickerSummary(item);
      const fontSize = Math.round(26 * Math.max(0.5, Math.min(2, item.size || 1)));
      const xExpr = `(w*${item.x.toFixed(4)}-tw/2)`;
      const yExpr = `(h*${item.y.toFixed(4)}-th/2)`;
      const enable = `between(t,${Math.max(0, item.start).toFixed(2)},${Math.max(0, item.end).toFixed(2)})`;
      return `drawtext=fontfile='${fontFile()}':text='${escapeDrawtext(text)}':fontcolor=0xFFFFFF:fontsize=${fontSize}:box=1:boxcolor=${colorHex(bg)}:boxborderw=10:x=${xExpr}:y=${yExpr}:enable='${enable}'`;
    })
    .join(',');

  const command = `-y -i "${source}" -vf "${filters}" -c:v libx264 -preset veryfast -c:a copy -movflags +faststart "${target}"`;
  const session = await FFmpegKit.execute(command);
  const code = await session.getReturnCode();
  if (!ReturnCode.isSuccess(code)) {
    const output = (await session.getOutput()) ?? '';
    throw new Error(
      output.trim() ? `Sticker burn-in failed: ${output.trim().slice(-200)}` : 'Could not add stickers to the video.',
    );
  }
  return persistEditorExport(rawOut.uri, `esogram-reel-stickers-${Date.now()}.mp4`);
}
