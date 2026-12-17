/**
 * Post media picker — /create/post/picker
 * Deep links: esogram://create/post/picker
 *             https://esogram.app/create/post/picker
 *
 * Opens the New Post design: white Instagram-style photo picker with a big
 * square preview, 1:1 / full / 4:5 expand toggle, Recents folder menu, real
 * device photos in a 3-column month gallery and the right-side POST / VIDEO /
 * REEL / STORY / LIVE pill. Next passes the selected photo to the Crop page.
 */
import PostPicker from '@/src/screens/PostPicker';

export default function PostPickerRoute() {
  return <PostPicker />;
}
