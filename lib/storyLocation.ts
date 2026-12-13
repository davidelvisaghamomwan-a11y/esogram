import type { StorySticker } from '@/lib/storyData';

/** Keep older free-text locations on their existing route. */
export function storyLocationPath(sticker: Extract<StorySticker, { type: 'location' }>): string {
  const id = encodeURIComponent(sticker.locationId);
  return sticker.style ? `/explore/story-place/${id}` : `/explore/location/${id}`;
}
