/**
 * Reel media picker — /create/reel/picker
 * Deep links: instaclone://create/reel/picker
 *             https://instaclone.app/create/reel/picker
 *
 * 9:16 preview, clip timeline, length chips (15/30/60/90s), speed, templates.
 * Next opens /create/caption with the clips in createStore.
 */
import { MediaPickerScreen } from '@/components/media-picker/MediaPickerScreen';

export default function ReelPickerRoute() {
  return <MediaPickerScreen kind="reel" />;
}
