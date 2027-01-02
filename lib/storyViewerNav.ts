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

type Entry = { owner: string; seen?: boolean };

function validIndex(queue: readonly Entry[], index: number): boolean {
  return index >= 0 && index < queue.length && queue[index] != null;
}

/** First queue index of the person that holds `index`. */
export function ownerStart(queue: readonly Entry[], index: number): number {
  if (!validIndex(queue, index)) return Math.max(0, Math.min(index, queue.length - 1));
  let start = index;
  while (start > 0 && queue[start - 1]?.owner === queue[index].owner) start -= 1;
  return start;
}

/** Last queue index of the person that holds `index`. */
export function ownerEnd(queue: readonly Entry[], index: number): number {
  if (!validIndex(queue, index)) return Math.max(0, Math.min(index, queue.length - 1));
  let end = index;
  while (end + 1 < queue.length && queue[end + 1]?.owner === queue[index].owner) end += 1;
  return end;
}

/**
 * The next person's first unseen slide, or their first slide when all were
 * seen. The queue keeps one person's slides together.
 */
function firstUnseenOfOwner(queue: readonly Entry[], start: number): number {
  if (!validIndex(queue, start)) return start;
  const end = ownerEnd(queue, start);
  for (let at = start; at <= end; at += 1) {
    if (!queue[at]?.seen) return at;
  }
  return start;
}

/**
 * Tap right, or the end of a slide: the next slide. When the next slide
 * belongs to another person, open at that person's first unseen story.
 */
export function tapNext(queue: readonly Entry[], index: number): ViewerMove {
  if (index < 0 || index + 1 >= queue.length || !validIndex(queue, index)) return { kind: 'close' };
  const next = index + 1;
  if (!validIndex(queue, next) || queue[next].owner !== queue[index].owner) {
    return { kind: 'slide', index: firstUnseenOfOwner(queue, next) };
  }
  return { kind: 'slide', index: next };
}

/**
 * Tap left: the previous slide. Crossing back to the previous person opens the
 * slide that was on screen when the viewer last left them, or their last slide.
 * The first slide of the first person restarts.
 */
export function tapPrevious(queue: readonly Entry[], index: number, resumeIndex?: number): ViewerMove {
  if (index < 0 || !validIndex(queue, index)) return { kind: 'close' };
  if (index === 0) return { kind: 'restart' };
  const previous = index - 1;
  if (queue[previous]?.owner === queue[index]?.owner) return { kind: 'slide', index: previous };
  return { kind: 'slide', index: resumeSlide(queue, previous, resumeIndex) };
}

/** A remembered slide stays inside that person's run. Otherwise use `fallback`. */
function resumeSlide(queue: readonly Entry[], fallback: number, resumeIndex?: number): number {
  if (resumeIndex == null || !validIndex(queue, resumeIndex)) return fallback;
  if (queue[resumeIndex]?.owner !== queue[fallback]?.owner) return fallback;
  return resumeIndex;
}

/** Swipe left: the first slide of the next person, or close after the last person. */
export function swipeNextUser(queue: readonly Entry[], index: number): ViewerMove {
  if (index < 0 || !validIndex(queue, index)) return { kind: 'close' };
  const end = ownerEnd(queue, index);
  if (end + 1 >= queue.length) return { kind: 'close' };
  return { kind: 'slide', index: end + 1 };
}

/**
 * Swipe right: the previous person, on the slide that was showing when the
 * viewer left them. With no remembered slide, open their last slide.
 * The first person restarts the current slide.
 */
export function swipePreviousUser(queue: readonly Entry[], index: number, resumeIndex?: number): ViewerMove {
  if (index < 0 || !validIndex(queue, index)) return { kind: 'close' };
  const start = ownerStart(queue, index);
  if (start === 0) return { kind: 'restart' };
  const previousEnd = start - 1;
  return { kind: 'slide', index: resumeSlide(queue, previousEnd, resumeIndex) };
}
