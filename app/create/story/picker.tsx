/**
 * Story media picker — /create/story/picker
 * Deep links: instaclone://create/story/picker
 *             https://instaclone.app/create/story/picker
 *
 * 9:16 preview, 4-column grid, black UI. Next opens /story/editor with the
 * media; Your Story / Close Friends publish straight to the ring.
 */
import { MediaPickerScreen } from '@/components/media-picker/MediaPickerScreen';

export default function StoryPickerRoute() {
  return <MediaPickerScreen kind="story" />;
}
