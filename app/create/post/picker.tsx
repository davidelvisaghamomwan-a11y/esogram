/**
 * Post media picker — /create/post/picker
 * Deep links: esogram://create/post/picker
 *             https://esogram.app/create/post/picker
 *
 * Opens the NEW Post design: black Instagram-style photo picker with TODAY /
 * YESTERDAY / ... date groups (newest first), gray placeholders and the
 * Recents / Favorites / Screenshots / Videos menu. Next passes only the one
 * selected photo to the Crop page. This replaces the old white picker.
 */
import PostPicker from '@/src/screens/PostPicker';

export default function PostPickerRoute() {
  return <PostPicker />;
}
