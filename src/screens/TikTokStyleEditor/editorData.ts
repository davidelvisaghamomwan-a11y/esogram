/**
 * The editor settings a post was made with, saved on the post as `editor_data`.
 * Only what the editor actually has is written: filter, strength, text and
 * sticker overlays with their timing, drawings, and playback speed. Cover
 * settings are not part of it yet.
 */

/** One finger stroke. Points are 0 to 1 of the frame's width and height. */
export type DrawStroke = {
  color: string;
  /** Brush diameter in px at a 360 px wide frame. */
  size: number;
  points: [number, number][];
};

export type EditorDataSource = {
  filter: string;
  filterIntensity: number;
  speed: number;
  texts: unknown[];
  stickers: unknown[];
  drawings: DrawStroke[];
};

/** Four decimals are plenty for a 1080 px frame and keep the saved JSON small. */
function roundPoint([x, y]: [number, number]): [number, number] {
  return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
}

export function buildEditorData(state: EditorDataSource): Record<string, unknown> {
  return {
    version: 1,
    filter: { name: state.filter, intensity: state.filterIntensity },
    speed: state.speed,
    texts: state.texts,
    stickers: state.stickers,
    drawings: state.drawings.map((stroke) => ({
      color: stroke.color,
      size: stroke.size,
      points: stroke.points.map(roundPoint),
    })),
  };
}
