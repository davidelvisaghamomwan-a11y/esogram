/**
 * Muted posts — /settings/muted/posts
 *
 * Deep link: instaclone://settings/muted/posts
 *
 * Only accounts with `mutePosts` are listed. Their posts leave the feed, but
 * their profile grid still shows them.
 */
import { MutedSubList } from '@/components/settings/MutedSubList';

export default function MutedPostsScreen() {
  return (
    <MutedSubList
      kind="posts"
      title="Muted posts"
      info="Their posts do not appear in your feed. You can still see them on their profile."
    />
  );
}
