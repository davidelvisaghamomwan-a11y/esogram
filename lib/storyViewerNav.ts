/**
 * Story viewer moves over the grouped queue. The queue keeps each person's
 * slides in one run (oldest first), so a slide move stays inside a person and
 * a person move jumps to the first slide of the neighbouring person.
 */
export type ViewerMove =
  | { kind: 'slide'; index: number }
  /** Replay the current slide from its start. */
  | { kind: 'restart' }
  /** Leave the viewer. */
  | { kind: 'close' };

type Entry = { owner: string };

/** First queue index of the person that holds `index`. */
export function ownerStart(queue: readonly Entry[], index: number): number {
  let start = index;
  while (start > 0 && queue[start - 1].owner === queue[index].owner) start -= 1;
  return start;
}

/** Last queue index of the person that holds `index`. */
export function ownerEnd(queue: readonly Entry[], index: number): number {
  let end = index;
  while (end + 1 < queue.length && queue[end + 1].owner === queue[index].owner) end += 1;
  return end;
}

/** Tap right, or the end of a slide: the next slide, crossing to the next person. */
export function tapNext(queue: readonly Entry[], index: number): ViewerMove {
  if (index < 0 || index + 1 >= queue.length) return { kind: 'close' };
  return { kind: 'slide', index: index + 1 };
}

/** Tap left: the previous slide, crossing to the previous person's last slide. First slide restarts. */
export function tapPrevious(queue: readonly Entry[], index: number): ViewerMove {
  if (index < 0) return { kind: 'close' };
  if (index === 0) return { kind: 'restart' };
  return { kind: 'slide', index: index - 1 };
}

/** Swipe left: the first slide of the next person, or close after the last person. */
export function swipeNextUser(queue: readonly Entry[], index: number): ViewerMove {
  if (index < 0) return { kind: 'close' };
  const end = ownerEnd(queue, index);
  if (end + 1 >= queue.length) return { kind: 'close' };
  return { kind: 'slide', index: end + 1 };
}

/** Swipe right: the first slide of the previous person; for the first person, the slide restarts. */
export function swipePreviousUser(queue: readonly Entry[], index: number): ViewerMove {
  if (index < 0) return { kind: 'close' };
  const start = ownerStart(queue, index);
  if (start === 0) return { kind: 'restart' };
  return { kind: 'slide', index: ownerStart(queue, start - 1) };
}
