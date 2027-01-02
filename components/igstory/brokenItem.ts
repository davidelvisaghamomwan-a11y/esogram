/**
 * What the viewer does when a photo or video fails to load.
 *
 * Main's old viewer closed itself back to Home when the failed slide was the
 * last one, because the skip had nowhere to go. The rule here avoids that:
 *  - A failed item that is not the last one of this person skips to the next.
 *  - A failed last item stays on a "Story unavailable" card. The viewer never
 *    closes by itself, so the person closes it (swipe down, back, or a tap).
 */
export type BrokenItemAction = 'skip' | 'stay';

export function brokenItemAction(index: number, count: number): BrokenItemAction {
  return index < count - 1 ? 'skip' : 'stay';
}
