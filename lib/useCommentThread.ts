/**
 * Canonical comment thread for one post or reel.
 *
 * The Worker comments table is the one source of truth. The sheet, the post
 * detail and the replies screen all read through this hook, which:
 *   - loads GET /api/posts/:id/comments (AI and human comments together),
 *   - pages the sheet (`paged: true`) and loads more near the bottom,
 *   - hydrates profile rows so avatars and usernames render at once,
 *   - keeps replies under their top-level parent and lifts orphaned replies,
 *   - merges the rows into commentStore so likes and pins are shared and
 *     survive reopen, restart and other devices,
 *   - writes the same list back to the feed store so preview and count match.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FeedComment } from '@/lib/feed';
import type { Comment } from '@/lib/mockComments';
import {
  commentFromApiRow,
  fetchCommentPage,
  fetchThreadComments,
  type CommentApiRow,
  type CommentResource,
} from '@/lib/commentApi';
import { ensureReelProfile } from '@/lib/reelPeople';
import { useCommentStore } from '@/store/commentStore';
import { useFeedStore } from '@/store/feedStore';
import { useReelsStore } from '@/store/reelsStore';
import { useProfileStore } from '@/store/profileStore';

export function feedCommentToComment(comment: FeedComment, postId: string): Comment {
  return {
    id: comment.id,
    postId,
    parentId: comment.parentId ?? null,
    username: comment.username,
    ...(comment.userId ? { userId: comment.userId } : {}),
    text: comment.text,
    isVerified: comment.isVerified,
    ...(comment.displayName ? { displayName: comment.displayName } : {}),
    ...(comment.avatarUrl ? { avatarUrl: comment.avatarUrl } : {}),
    createdAt: comment.createdAt,
    likedBy: [],
    pinned: false,
    hidden: false,
    reported: false,
  };
}

type Options = {
  enabled?: boolean;
  resource?: CommentResource;
  expectedComments?: boolean;
  /** Comments already returned with the feed post; used until the fetch lands. */
  fallbackComments?: FeedComment[];
  /** Load the thread in pages and fetch more near the bottom of the sheet. */
  paged?: boolean;
};

function mapThreadRows(rows: CommentApiRow[], postId: string): Comment[] {
  const me = useProfileStore.getState().me;
  const loaded: Comment[] = [];
  for (const row of rows) {
    const mapped = commentFromApiRow(row, postId);
    if (!mapped) continue;
    mapped.likeCount = Number(row.like_count ?? 0);
    mapped.pinned = Boolean(Number(row.pinned ?? 0));
    if (row.liked_by_me && me) mapped.likedBy = [me];
    loaded.push(mapped);
    ensureReelProfile({
      username: mapped.username,
      userId: mapped.userId,
      displayName: mapped.displayName,
      avatarUrl: mapped.avatarUrl,
      isVerified: mapped.isVerified,
    });
  }
  // Replies point at a top-level comment. If a parent is missing, the
  // reply stays visible at the top instead of disappearing from the sheet.
  const byId = new Map(loaded.map((comment) => [comment.id, comment]));
  for (const item of loaded) {
    let parentId = item.parentId;
    const seen = new Set<string>();
    while (parentId && byId.get(parentId)?.parentId && !seen.has(parentId)) {
      seen.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
    item.parentId = parentId && parentId !== item.id && byId.has(parentId) ? parentId : null;
  }
  return loaded;
}

export function useCommentThread(postId: string, options: Options = {}) {
  const {
    enabled = true,
    resource = 'posts',
    expectedComments = false,
    fallbackComments = [],
    paged = false,
  } = options;
  const localAll = useCommentStore((state) => state.comments);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [loadedPostId, setLoadedPostId] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    if (!enabled || !postId) return;
    let active = true;
    setLoading(true);
    setError(false);
    setNextCursor(null);
    const run = async () => {
      try {
        if (paged) {
          const page = await fetchCommentPage(resource, postId, null);
          if (!active) return;
          const loaded = mapThreadRows(page.rows, postId);
          useCommentStore.getState().mergeServerComments(postId, loaded, 'replace');
          setNextCursor(page.nextCursor);
        } else {
          const rows = await fetchThreadComments(resource, postId, expectedComments);
          if (!active) return;
          const loaded = mapThreadRows(rows, postId);
          useCommentStore.getState().mergeServerComments(postId, loaded, 'replace');
          setNextCursor(null);
        }
        setLoadedPostId(postId);
      } catch {
        if (!active) return;
        setError(true);
        setLoadedPostId(postId);
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [enabled, expectedComments, paged, postId, reloadTick, resource]);

  const loadMore = async () => {
    if (!enabled || !paged || !nextCursor || loadingMoreRef.current || loading) return;
    const cursor = nextCursor;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchCommentPage(resource, postId, cursor);
      const loaded = mapThreadRows(page.rows, postId);
      // mergeServerComments dedupes by id and keeps the pinned row on top.
      useCommentStore.getState().mergeServerComments(postId, loaded, 'append');
      setNextCursor(page.nextCursor);
    } catch {
      // Keep the cursor so the next scroll to the bottom tries again.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const fallback = useMemo(() => {
    if (!enabled || !postId || !Array.isArray(fallbackComments)) return [];
    return fallbackComments
      .filter((comment) => comment && typeof comment.id === 'string' && typeof comment.username === 'string')
      .map((comment) => feedCommentToComment(comment, postId));
  }, [enabled, postId, fallbackComments]);

  const storeForPost = useMemo(
    () => localAll.filter((comment) => comment.postId === postId),
    [localAll, postId]
  );

  const comments = useMemo(() => {
    const hasLoaded = loadedPostId === postId && !error;
    const synced = storeForPost.some((comment) => comment.serverSynced);
    if (!hasLoaded || !synced) {
      const base = fallback;
      const ids = new Set(base.map((comment) => comment.id));
      const signatures = new Set(base.map((comment) => `${comment.username}|${comment.text}`));
      const extra = storeForPost.filter(
        (comment) =>
          !comment.serverSynced &&
          !ids.has(comment.id) &&
          !signatures.has(`${comment.username}|${comment.text}`)
      );
      return [...base, ...extra];
    }
    return storeForPost;
  }, [error, fallback, loadedPostId, postId, storeForPost]);

  const total = comments.filter((comment) => !comment.hidden && comment.postId === postId).length;

  // Keep the feed preview and its count on the same rows the sheet shows.
  useEffect(() => {
    if (!enabled || !postId || loading || error || loadedPostId !== postId) return;
    const list: FeedComment[] = comments
      .filter((comment) => comment.postId === postId && !comment.hidden)
      .slice()
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((comment) => ({
        id: comment.id,
        userId: comment.userId ?? comment.username,
        username: comment.username,
        text: comment.text,
        createdAt: comment.createdAt,
        isVerified: comment.isVerified,
        parentId: comment.parentId,
        ...(comment.displayName ? { displayName: comment.displayName } : {}),
        ...(comment.avatarUrl ? { avatarUrl: comment.avatarUrl } : {}),
      }));
    if (resource === 'reels') {
      if (expectedComments && list.length === 0) return;
      // The reel's comment counter and sheet must show the same canonical rows.
      useReelsStore.setState((state) => {
        const existing = state.comments[postId];
        const same =
          existing &&
          existing.length === list.length &&
          existing.every((comment, index) =>
            comment.id === list[index].id && comment.text === list[index].text
          );
        const nextComments = list.map((comment) => ({
          id: comment.id,
          username: comment.username,
          text: comment.text,
          createdAt: comment.createdAt,
          isVerified: comment.isVerified,
          parentId: comment.parentId,
          ...(comment.displayName ? { displayName: comment.displayName } : {}),
          ...(comment.avatarUrl ? { avatarUrl: comment.avatarUrl } : {}),
          likes: 0,
        }));
        const reelSame = state.reels.every(
          (reel) => reel.id !== postId || reel.comments === list.length
        );
        if (same && reelSame) return state;
        return {
          comments: { ...state.comments, [postId]: nextComments },
          reels: state.reels.map((reel) =>
            reel.id === postId ? { ...reel, comments: list.length } : reel
          ),
        };
      });
    } else {
      useFeedStore.getState().setPostComments(postId, list);
    }
  }, [enabled, error, expectedComments, postId, loading, loadedPostId, comments, resource]);

  return {
    comments,
    loading,
    loadingMore,
    error,
    loaded: loadedPostId === postId,
    total,
    hasMore: Boolean(nextCursor),
    loadMore,
    reload: () => setReloadTick((tick) => tick + 1),
  };
}
