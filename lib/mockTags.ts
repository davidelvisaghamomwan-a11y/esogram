/**
 * Tag model, demo values and pure helpers.
 *
 * A tag point is stored as a share of the photo (0–1), never a pixel. That is
 * what makes a chip land on the same face on an iPhone SE, a Pro Max and an
 * iPad. x=0.5, y=0.5 is the centre of the photo.
 */
export type Tag = {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string;
  /** 0–1 of the photo width. */
  x: number;
  /** 0–1 of the photo height. */
  y: number;
};

/** Tags waiting for the tagged person to approve or remove. */
export type TagRequest = Tag & {
  postId: string;
  status: 'pending' | 'approved';
};

export const TAG_COPY = {
  instruction: 'Tap photo to tag people',
  empty: 'No one is tagged in this post.',
  search: 'Search people',
  done: 'Done',
  pending: "This tag is waiting for the person to approve it.",
  notify: 'They will get a tag notification when the post is shared.',
};

/** Keep a point inside the photo, with room for the chip. */
export function clampTagPoint(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.min(0.92, Math.max(0.08, x)),
    y: Math.min(0.92, Math.max(0.08, y)),
  };
}

/** The chip's left/top in pixels for a given photo box. */
export function tagPixel(tag: Pick<Tag, 'x' | 'y'>, width: number, height: number) {
  return { left: tag.x * width, top: tag.y * height };
}

/**
 * The screen-space point from a tap. Native gives locationX/Y; a web event
 * still gives usable numbers. A missing size returns the centre.
 */
export function tagPointFromTap(
  location: { x: number; y: number },
  size: { width: number; height: number }
): { x: number; y: number } {
  if (!size.width || !size.height) return { x: 0.5, y: 0.5 };
  return clampTagPoint(location.x / size.width, location.y / size.height);
}

/** Demo tags for a post, used by tests and the empty-state preview. */
export const DEMO_TAGS: Record<string, Tag[]> = {};
