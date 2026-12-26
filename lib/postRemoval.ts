/**
 * A post can be deleted from the feed, from the profile grid or from the post
 * screen. Each screen keeps its own copy of the row, so one delete must clear
 * all of them at once. Otherwise the post stays on the profile until a reload.
 *
 * The Worker is the source of truth. Pending deletions are hidden temporarily;
 * permanent local removal happens only after the Worker confirms deletion.
 */
import type { MediaSource } from '@/lib/feed';
import { deletePost } from '@/lib/api';
import { useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';

/** What the archive needs to draw the row: the id, a picture and the caption. */
export type ArchiveTarget = {
  id: string;
  caption?: string;
  username?: string;
  image?: MediaSource;
  media?: { url: MediaSource }[];
};

/** The picture of a post as a plain URI, for the archive grid. */
function pictureOf(post: ArchiveTarget): string {
  const candidates: (MediaSource | undefined)[] = [post.image, post.media?.[0]?.url];
  for (const item of candidates) {
    if (typeof item === 'string' && item) return item;
    if (item && typeof item === 'object' && 'uri' in item && item.uri) return item.uri;
  }
  return '';
}

/**
 * Archive keeps a post: it leaves the profile and the feed, and waits in the
 * account's Archive until the user restores or deletes it there.
 *
 * Pass the post itself when the screen has it. A post that came from the
 * Worker is not in the device store, so its picture and caption must travel
 * with the call; an id alone would remove it and leave the archive empty.
 */
export function archivePostEverywhere(post: ArchiveTarget | string): void {
  const target = typeof post === 'string' ? null : post;
  const postId = typeof post === 'string' ? post : post.id;
  // The feed and the viewer drop the post at once.
  useFeedStore.getState().removePost(postId);
  useProfileStore.getState().archivePost(
    postId,
    target
      ? { image: pictureOf(target), caption: target.caption, username: target.username }
      : undefined
  );
}

export function removePostEverywhere(postId: string): void {
  useFeedStore.getState().removePost(postId);
  useProfileStore.setState((state) => ({
    posts: state.posts.filter((post) => post.id !== postId),
    savedPostIds: state.savedPostIds.filter((id) => id !== postId),
    archivePosts: state.archivePosts.filter((post) => post.id !== postId),
  }));
}

/** Hide immediately, then commit the removal or reveal it again on failure. */
export async function deletePostOptimistically(
  postId: string,
  removePost: (postId: string) => Promise<unknown> = deletePost
): Promise<boolean> {
  if (useFeedStore.getState().pendingDeleteIds.includes(postId)) return false;
  useFeedStore.setState((state) => ({ pendingDeleteIds: [...state.pendingDeleteIds, postId] }));
  try {
    await removePost(postId);
    removePostEverywhere(postId);
    return true;
  } catch {
    return false;
  } finally {
    useFeedStore.setState((state) => ({ pendingDeleteIds: state.pendingDeleteIds.filter((id) => id !== postId) }));
  }
}

export function deleteModeratedPostOptimistically(postId: string, reason: string, note?: string): Promise<boolean> {
  return deletePostOptimistically(postId, (id) => deletePost(id, reason, note));
}

/**
 * A restored post is live again: the "not interested" mark that kept it out of
 * the feed is cleared, so the next feed load shows it.
 */
export function restorePostEverywhere(postId: string): void {
  useFeedStore.getState().unhide(postId);
  useProfileStore.getState().restoreArchivePost(postId);
}
