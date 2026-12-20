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
};

export type CommentResult =
  | { ok: true; row?: CommentApiRow | null }
  | { ok: false; offline: boolean; message: string };

function failure(error: unknown): CommentResult {
  if (error instanceof ApiError) {
    return {
      ok: false,
      offline: error.status === 404 || error.status === 405,
      message: error.message,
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
    pinned: false,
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
    return { ok: true, row };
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

export function likeCommentRequest(commentId: string, liked: boolean): Promise<CommentResult> {
  return send(`/api/comments/${encodeURIComponent(commentId)}/like`, {
    method: 'POST',
    body: JSON.stringify({ liked }),
  });
}

export function deleteCommentRequest(commentId: string): Promise<CommentResult> {
  return send(`/api/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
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
