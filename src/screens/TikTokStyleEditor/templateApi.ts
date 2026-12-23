import { apiRequest } from '@/lib/api';
import { hasReusableEdits, parseReusableEditorTemplate, type ReusableEditorTemplate } from '@/lib/media/reusableEditorTemplate';
import { timelineDuration } from '@/src/store/editorStore';
import type { EditorClip, FilterName, StickerOverlay, TextOverlay } from '@/src/types/create';
import type { VideoSize, VideoTransform } from '@/lib/media/editorTimeline';
import type { PhotoRatio } from './photoCrop';

/** Music that belongs to a template. `null` means the template has no music. */
export type TemplateMusic = {
  id: string;
  title: string;
  artist: string;
  isOriginal?: boolean;
  previewUrl?: string;
  trackDuration?: number;
};

export type EditorTemplateChoice = {
  id: string;
  name: string;
  artwork_url: string | null;
  structure: ReusableEditorTemplate;
  /** Built-in template music. Undefined only for older callers that did not supply one. */
  music?: TemplateMusic | null;
};

function parseTemplateMusic(raw: unknown): TemplateMusic | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === 'string' ? value.id.trim().slice(0, 200) : '';
  const title = typeof value.title === 'string' ? value.title.trim().slice(0, 160) : '';
  const artist = typeof value.artist === 'string' ? value.artist.trim().slice(0, 160) : '';
  if (!id || !title) return null;
  const duration = Number(value.trackDuration ?? value.duration);
  return {
    id,
    title,
    artist: artist || 'Esogram',
    isOriginal: value.isOriginal === true || value.is_original === true,
    previewUrl: typeof value.previewUrl === 'string' ? value.previewUrl : typeof value.preview_url === 'string' ? value.preview_url : undefined,
    trackDuration: Number.isFinite(duration) && duration > 0 ? duration : undefined,
  };
}

export async function fetchEditorTemplates(audioId: string, postId?: string): Promise<EditorTemplateChoice[]> {
  const path = `/api/audio/${encodeURIComponent(audioId)}/editor-templates${postId ? `?post=${encodeURIComponent(postId)}` : ''}`;
  const result = await apiRequest<{ templates?: EditorTemplateChoice[] }>(path);
  return Array.isArray(result.templates) ? result.templates.flatMap((item) => {
    const structure = parseReusableEditorTemplate(item.structure);
    if (!structure) return [];
    const music = parseTemplateMusic((item as { music?: unknown }).music);
    return [{ ...item, structure, ...(music === undefined ? {} : { music }) }];
  }) : [];
}

export function makeEditorTemplate(state: { clips: EditorClip[]; speed: number; texts: TextOverlay[]; stickers: StickerOverlay[] }, options: {
  filters: Record<string, { name: FilterName; intensity: number }>;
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
