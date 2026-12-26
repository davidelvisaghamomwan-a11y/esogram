import type { MediaAsset } from '../types/create';
import type { Project } from '../screens/TikTokStyleEditor/editorDraft';

export type GalleryEntry = { kind: 'media'; media: MediaAsset } | { kind: 'drafts'; latest: Project; count: number };

/** One shortcut precedes the gallery; the gallery's existing order is preserved. */
export function galleryEntries(media: MediaAsset[], drafts: Project[], showDrafts: boolean): GalleryEntry[] {
  const entries: GalleryEntry[] = media.map((item) => ({ kind: 'media', media: item }));
  if (!showDrafts || !drafts.length) return entries;
  const timestamp = (draft: Project) => Number.isFinite(draft.updatedAt) ? draft.updatedAt : 0;
  const latest = drafts.reduce((a, b) => timestamp(b) > timestamp(a) ? b : a);
  return [{ kind: 'drafts', latest, count: drafts.length }, ...entries];
}
