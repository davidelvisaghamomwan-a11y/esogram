/**
 * Story drawing — /story/draw (new Story flow, MAIN).
 *
 * Opened from the Draw tool in the Story Editor. The old inline drawing bar in
 * the Editor is replaced by the new StoryDraw screen: empty user photo
 * placeholder, finger drawing on top, Marker / Neon / Eraser pens, exact color
 * circles, size slider, Undo / Clear / Done.
 */
import StoryDraw from '@/src/screens/StoryDraw';

export default function StoryDrawRoute() {
  return <StoryDraw />;
}
