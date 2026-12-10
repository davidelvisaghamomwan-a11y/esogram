/**
 * Muted stories — /settings/muted/stories
 *
 * Deep link: instaclone://settings/muted/stories
 *
 * Only accounts with `muteStory` are listed. Unmuting here brings their ring
 * back to the Stories row; their profile story is always reachable.
 */
import { MutedSubList } from '@/components/settings/MutedSubList';

export default function MutedStoriesScreen() {
  return (
    <MutedSubList
      kind="stories"
      title="Muted stories"
      info="Their stories do not appear in your Stories row. You can still open a story from their profile."
    />
  );
}
