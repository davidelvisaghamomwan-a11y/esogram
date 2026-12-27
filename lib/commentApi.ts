/**
 * Comment API calls.
 *
 * Every post and reel comment, including AI character comments, lives in the
 * Worker comments table. These calls use the same `/api/...` helper as the rest
 * of the app; failures are returned to the caller so a sheet can show an error
 * instead of an empty "No comments yet" state.
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { Comment } from '@/lib/mockComments';

export type CommentApiRow = {
  id: string;
  post_id?: string;
  user_id?: string;
  author_id?: string;
  userId?: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  is_ai?: number | boolean | null;
  body?: string;
  text?: string;
  parent_id?: string | null;
  created_at: string;
  like_count?: number | null;
  liked_by_me?: boolean | number | null;
  pinned?: boolean | number | null;
  moderation_status?: 'visible' | 'hidden' | 'pending' | 'blocked' | 'removed' | string;
  hidden?: boolean;
  held?: boolean;
};

export type CommentPage = {
  rows: CommentApiRow[];
  nextCursor: string | null;
};

export type CommentResult =
  | { ok: true; row?: CommentApiRow | null; hidden?: boolean; held?: boolean; moderationStatus?: string }
  | { ok: false; offline: boolean; message: string; code?: string; status?: number };

type FailureResult = { ok: false; offline: boolean; message: string; code?: string; status?: number };

function failure(error: unknown): FailureResult {
  if (error instanceof ApiError) {
    return {
      ok: false,
      offline: error.status === 404 || error.status === 405,
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
      status: error.status,
    };
  }
  return { ok: false, offline: true, message: 'No connection' };
}

async function send(path: string, init?: RequestInit): Promise<CommentResult> {
  try {
    await apiRequest(path, init);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export type CommentResource = 'posts' | 'reels';

/** GET /api/posts/:id/comments or /api/reels/:id/comments. Throws on failure. */
export async function fetchThreadComments(
  resource: CommentResource,
  postId: string,
  expectedComments = false
): Promise<CommentApiRow[]> {
  const read = async (kind: CommentResource) => {
    const data = await apiRequest<CommentApiRow[]>(
      `/api/${kind}/${encodeURIComponent(postId)}/comments`
    );
    if (!Array.isArray(data)) throw new Error('Invalid comment thread response');
    return data;
  };
  if (resource === 'posts') return read('posts');

  // Both routes authorize the same post. Older Workers can have the post
  // thread without the corresponding Reels alias.
  try {
    const rows = await read('reels');
    if (rows.length || !expectedComments) return rows;
  } catch (error) {
    if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 405)) throw error;
  }
  return read('posts');
}

/** GET /api/posts/:id/comments — the post comment thread. */
export function fetchComments(postId: string): Promise<CommentApiRow[]> {
  return fetchThreadComments('posts', postId);
}

/** One page of comments, oldest first, with the pinned comment first. */
export async function fetchCommentPage(
  resource: CommentResource,
  postId: string,
  cursor?: string | null,
  limit = 30
): Promise<CommentPage> {
  const query = `?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
  const read = async (kind: CommentResource): Promise<CommentPage> => {
    const data = await apiRequest<CommentApiRow[] | { comments?: CommentApiRow[]; next_cursor?: string | null }>(
      `/api/${kind}/${encodeURIComponent(postId)}/comments${query}`
    );
    if (Array.isArray(data)) return { rows: data, nextCursor: null };
    const rows = Array.isArray(data?.comments) ? data.comments : [];
    const nextCursor = typeof data?.next_cursor === 'string' && data.next_cursor ? data.next_cursor : null;
    return { rows, nextCursor };
  };
  if (resource === 'posts') return read('posts');
  try {
    const page = await read('reels');
    if (page.rows.length || !page.nextCursor) return page;
  } catch (error) {
    if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 405)) throw error;
  }
  return read('posts');
}

/** Convert one Worker comment row into the single comment shape the UI uses. */
export function commentFromApiRow(row: CommentApiRow, postId: string): Comment | null {
  if (!row || typeof row !== 'object') return null;
  const id = typeof row.id === 'string' ? row.id : '';
  const username = typeof row.username === 'string' ? row.username.trim() : '';
  const text = typeof row.body === 'string' ? row.body : typeof row.text === 'string' ? row.text : '';
  if (!id || !username || !text) return null;
  const userId = row.user_id ?? row.author_id ?? row.userId;
  return {
    id,
    postId: typeof row.post_id === 'string' && row.post_id ? row.post_id : postId,
    parentId: typeof row.parent_id === 'string' && row.parent_id ? row.parent_id : null,
    username,
    ...(userId ? { userId: String(userId) } : {}),
    text,
    isVerified: Boolean(Number(row.is_verified ?? 0)),
    ...(typeof row.display_name === 'string' && row.display_name ? { displayName: row.display_name } : {}),
    ...(typeof row.avatar_url === 'string' && row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    isAi: Boolean(Number(row.is_ai ?? 0)),
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    likedBy: [],
    likeCount: Number(row.like_count ?? 0),
    serverSynced: true,
    pinned: Boolean(Number(row.pinned ?? 0)),
    hidden: false,
    reported: false,
  };
}

/** POST /api/posts/:id/comments with an optional parent_id to thread a reply. */
export async function postComment(
  postId: string,
  text: string,
  parentId?: string | null,
  resource: CommentResource = 'posts'
): Promise<CommentResult> {
  try {
    const row = await apiRequest<CommentApiRow>(
      `/api/${resource}/${encodeURIComponent(postId)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({
          body: text,
          ...(parentId ? { parent_id: parentId } : {}),
        }),
      }
    );
    const status = row?.moderation_status;
    return {
      ok: true,
      row,
      moderationStatus: status,
      hidden: row?.hidden === true || status === 'hidden',
      held: row?.held === true || status === 'pending',
    };
  } catch (error) {
    return failure(error);
  }
}

export function postReply(
  postId: string,
  parentId: string,
  text: string,
  resource: CommentResource = 'posts'
): Promise<CommentResult> {
  return postComment(postId, text, parentId, resource);
}

export type CommentLikeResult =
  | { ok: true; liked: boolean; likeCount: number }
  | { ok: false; offline: boolean; message: string };

/** POST /api/comments/:id/like — one row per user; repeats are idempotent. */
export async function likeCommentRequest(commentId: string, liked: boolean): Promise<CommentLikeResult> {
  try {
    const data = await apiRequest<{ liked?: boolean; like_count?: number }>(
      `/api/comments/${encodeURIComponent(commentId)}/like`,
      { method: 'POST', body: JSON.stringify({ liked }) }
    );
    return {
      ok: true,
      liked: Boolean(data?.liked ?? liked),
      likeCount: Math.max(0, Number(data?.like_count ?? 0) || 0),
    };
  } catch (error) {
    return failure(error);
  }
}

/** POST or DELETE /api/comments/:id/pin — the post owner pins one comment. */
export function pinCommentRequest(commentId: string, pinned: boolean): Promise<CommentResult> {
  return send(`/api/comments/${encodeURIComponent(commentId)}/pin`, {
    method: pinned ? 'POST' : 'DELETE',
  });
}

export function deleteCommentRequest(commentId: string, reason?: string, note?: string): Promise<CommentResult> {
  return send(`/api/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
    ...(reason ? { body: JSON.stringify({ reason, ...(note ? { note } : {}) }) } : {}),
  });
}

export function reportCommentRequest(commentId: string, reason: string): Promise<CommentResult> {
  return send(`/api/comments/${encodeURIComponent(commentId)}/report`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

/** POST /api/posts/:id/comments/off — Turn Off Commenting. */
export function setCommentingOff(postId: string, off: boolean): Promise<CommentResult> {
  return send(`/api/posts/${encodeURIComponent(postId)}/comments/off`, {
    method: 'POST',
    body: JSON.stringify({ off }),
  });
}

/** PATCH /api/posts/:id/comment-filters — creator-controlled comment filters. */
export async function savePostCommentFilters(
  postId: string,
  patch: { hideOffensive?: boolean; filterReported?: boolean; allowFrom?: 'everyone' | 'followers' | 'nobody' }
): Promise<CommentResult> {
  try {
    await apiRequest(`/api/posts/${encodeURIComponent(postId)}/comment-filters`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export type HiddenCommentRow = {
  id: string;
  post_id: string;
  user_id?: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  body: string;
  text?: string;
  parent_id?: string | null;
  created_at: string;
  status: 'hidden' | 'pending' | 'blocked' | string;
  reason: string;
  can_restore: boolean;
};

/** GET /api/posts/:id/comments/hidden — post owner or staff only. */
export async function fetchHiddenComments(
  postId: string,
  resource: CommentResource = 'posts'
): Promise<HiddenCommentRow[]> {
  const read = async (kind: CommentResource) => {
    const data = await apiRequest<{ comments?: HiddenCommentRow[] }>(
      `/api/${kind}/${encodeURIComponent(postId)}/comments/hidden`
    );
    return Array.isArray(data?.comments) ? data.comments : [];
  };
  if (resource === 'posts') return read('posts');
  try {
    return await read('reels');
  } catch (error) {
    if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 405)) throw error;
    return read('posts');
  }
}

/** POST /api/comments/:id/restore — post owner (filter-hidden) or moderator. */
export function restoreCommentRequest(commentId: string): Promise<CommentResult> {
  return send(`/api/comments/${encodeURIComponent(commentId)}/restore`, { method: 'POST' });
}

export type CommentRestrictionStatus = {
  restricted: boolean;
  restriction: { id: string; reason: string; expires_at: string | null; created_at: string } | null;
  appeal: { id: string; status: string; reason: string; created_at: string; reviewed_at?: string | null; review_note?: string | null } | null;
};

export function fetchCommentRestriction(): Promise<CommentRestrictionStatus> {
  return apiRequest<CommentRestrictionStatus>('/api/account/comment-restriction');
}

export async function submitCommentRestrictionAppeal(reason: string): Promise<{ appeal: { id: string; status: string; created_at: string } }> {
  return apiRequest('/api/account/comment-appeals', {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}
