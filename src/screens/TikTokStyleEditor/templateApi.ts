import { apiRequest } from '@/lib/api';
import { hasReusableEdits, parseReusableEditorTemplate, type ReusableEditorTemplate } from '@/lib/media/reusableEditorTemplate';
import { timelineDuration } from '@/src/store/editorStore';
import type { EditorClip, FilterName, StickerOverlay, TextOverlay } from '@/src/types/create';
import type { VideoSize, VideoTransform } from '@/lib/media/editorTimeline';
import type { PhotoRatio } from './photoCrop';

export type EditorTemplateChoice = { id: string; name: string; artwork_url: string | null; structure: ReusableEditorTemplate };
export async function fetchEditorTemplates(audioId: string, postId?: string): Promise<EditorTemplateChoice[]> {
  const path = `/api/audio/${encodeURIComponent(audioId)}/editor-templates${postId ? `?post=${encodeURIComponent(postId)}` : ''}`;
  const result = await apiRequest<{ templates?: EditorTemplateChoice[] }>(path);
  return Array.isArray(result.templates) ? result.templates.flatMap((item) => {
    const structure = parseReusableEditorTemplate(item.structure);
    return structure ? [{ ...item, structure }] : [];
  }) : [];
}

export function makeEditorTemplate(state: { clips: EditorClip[]; speed: number; texts: TextOverlay[]; stickers: StickerOverlay[] }, options: {
  filters: Record<string, { name: FilterName; intensity: number; online?: { id: string; name: string; lutText: string; licence: string; attribution: string } }>;
  photoRatios: Record<string, PhotoRatio>;
  photoTransforms: Record<string, VideoTransform>;
  transition: string;
  videoSize: VideoSize;
  videoTransform: VideoTransform;
  musicStart: number;
}): ReusableEditorTemplate | null {
  const duration = Math.max(0.001, timelineDuration(state.clips, state.speed));
  const normalized = (item: TextOverlay | StickerOverlay) => ({ ...item, start: item.start / duration, end: item.end / duration });
  const template = parseReusableEditorTemplate({
    version: 1,
    slots: state.clips.map((clip) => ({
      kind: clip.type,
      from: clip.sourceDuration > 0 ? clip.start / clip.sourceDuration : 0,
      to: clip.sourceDuration > 0 ? clip.end / clip.sourceDuration : 1,
      filter: options.filters[clip.id]?.name,
      intensity: options.filters[clip.id]?.intensity,
      ratio: options.photoRatios[clip.id],
      crop: options.photoTransforms[clip.id],
    })),
    speed: state.speed, transition: options.transition, videoRatio: options.videoSize, videoCrop: options.videoTransform,
    musicStart: options.musicStart,
    texts: state.texts.filter(({ text }) => text.trim()).map(normalized),
    stickers: state.stickers.filter(({ kind }) => kind === 'Emoji').map(normalized),
  });
  return hasReusableEdits(template) ? template : null;
}
