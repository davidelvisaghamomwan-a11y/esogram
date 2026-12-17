/**
 * Reel text overlays are kept in the editor draft. The retired ffmpeg-kit
 * dependency is not shipped in the Android build, so the original video is
 * returned unchanged and Share still works.
 */
import type { ReelTextItem } from '@/src/navigation/reelDraft';

export async function burnTextsIntoReel(videoUri: string, texts: ReelTextItem[]): Promise<string> {
  if (!texts.length) return videoUri;
  return videoUri;
}
