/**
 * A post can be deleted from the feed, from the profile grid or from the post
 * screen. Each screen keeps its own copy of the row, so one delete must clear
 * all of them at once. Otherwise the post stays on the profile until a reload.
 *
 * The Worker is the source of truth: call `deletePost(id)` first, then this.
 */
import { useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';

/**
 * Archive keeps a post: it leaves the profile and the feed, and waits in the
 * account's Archive until the user restores or deletes it there.
 */
export function archivePostEverywhere(postId: string): void {
  useFeedStore.getState().removePost(postId);
  useProfileStore.getState().archivePost(postId);
}

export function removePostEverywhere(postId: string): void {
  useFeedStore.getState().removePost(postId);
  useProfileStore.setState((state) => ({
    posts: state.posts.filter((post) => post.id !== postId),
    savedPostIds: state.savedPostIds.filter((id) => id !== postId),
  }));
}
