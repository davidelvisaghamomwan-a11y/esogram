/**
 * Post media picker — /create/post/picker
 * Deep links: instaclone://create/post/picker
 *             https://instaclone.app/create/post/picker
 *
 * White UI, 1:1 preview with 4:5 / original toggle, 3-column grid, carousel
 * counter. Next opens /create/edit with the selection in createStore.
 */
import { MediaPickerScreen } from '@/components/media-picker/MediaPickerScreen';

export default function PostPickerRoute() {
  return <MediaPickerScreen kind="post" />;
}
