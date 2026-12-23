import type { EditorClip, FilterName, StickerOverlay, TextOverlay } from '../../src/types/create';
export type FrameRatio = 'original' | '1:1' | '3:4' | '4:5' | '9:16' | '16:9';
type Transform = { scale: number; x: number; y: number };
export type ReusableEditorTemplate = {
  version: 1;
  slots: Array<{ kind: EditorClip['type']; from: number; to: number; filter: FilterName; intensity: number; ratio: FrameRatio; crop: Transform }>;
  texts: Omit<TextOverlay, 'id' | 'text'>[];
  stickers: Omit<StickerOverlay, 'id' | 'kind' | 'label'>[];
  speed: number;
  transition: 'none' | 'fade' | 'flash' | 'zoom';
  musicStart: number;
  videoRatio: Exclude<FrameRatio, 'original'>;
  videoCrop: Transform;
};
export function parseReusableEditorTemplate(raw: unknown): ReusableEditorTemplate | null;
export function hasReusableEdits(template: ReusableEditorTemplate | null): boolean;
export function fitTemplateClips(clips: EditorClip[], template: ReusableEditorTemplate): EditorClip[];
