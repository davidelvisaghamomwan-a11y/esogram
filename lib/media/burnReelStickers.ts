/**
 * Reel sticker overlays are kept in the editor draft. The retired ffmpeg-kit
 * dependency is not shipped in the Android build, so the original video is
 * returned unchanged and Share still works.
 */
import type { ReelStickerItem } from '@/lib/reelStickers';

export async function burnStickersIntoReel(
  videoUri: string,
  stickers: ReelStickerItem[],
): Promise<string> {
  if (!stickers.length) return videoUri;
  return videoUri;
}
