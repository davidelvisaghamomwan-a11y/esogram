/**
 * Shared draft between the Story Draw page and the Story Editor.
 *
 * drawings = [{ pen: 'marker' | 'neon', color: '#EF4444', size: 5,
 *               points: [{ x, y }] }] with x and y as shares of the photo box.
 * The Editor passes its current strokes in when it opens the page, reads the
 * saved strokes on Done, and leaves them unchanged when the page cancels.
 */
export type StoryDrawPen = 'marker' | 'neon';

export type StoryDrawStroke = {
  id: string;
  pen: StoryDrawPen;
  color: string;
  size: number;
  points: { x: number; y: number }[];
};

let draft: StoryDrawStroke[] | null = null;

export function setStoryDrawDraft(strokes: StoryDrawStroke[]): void {
  draft = strokes.map((stroke) => ({
    ...stroke,
    points: stroke.points.map((point) => ({ x: point.x, y: point.y })),
  }));
}

export function peekStoryDrawDraft(): StoryDrawStroke[] | null {
  return draft;
}

export function clearStoryDrawDraft(): void {
  draft = null;
}
