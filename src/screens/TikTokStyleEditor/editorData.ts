/**
 * The editor settings a post was made with, saved on the post as `editor_data`.
 * Only what the editor actually has is written: filter, strength, text and
 * sticker overlays with their timing, and playback speed. Drawing and cover
 * settings are not part of it yet.
 */
export type EditorDataSource = {
  filter: string;
  filterIntensity: number;
  speed: number;
  texts: unknown[];
  stickers: unknown[];
};

export function buildEditorData(state: EditorDataSource): Record<string, unknown> {
  return {
    version: 1,
    filter: { name: state.filter, intensity: state.filterIntensity },
    speed: state.speed,
    texts: state.texts,
    stickers: state.stickers,
  };
}
