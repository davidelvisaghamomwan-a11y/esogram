/**
 * Comment API calls.
 *
 * Endpoints from the brief. The Worker may not have them yet, so every call
 * tolerates a 404/405 and the store keeps the change on the device.
 *
 *   GET    /posts/:id/comments
 *   POST   /posts/:id/comments
 *   POST   /comments/:id/like
 *   DELETE /comments/:id
 *   POST   /comments/:id/reply
 *   POST   /comments/:id/report
 *   POST   /posts/:id/comments/off
 */
import { ApiError, apiRequest } from '@/lib/api';

export type CommentResult = { ok: true } | { ok: false; offline: boolean; message: string };

async function send(path: string, init?: RequestInit): Promise<CommentResult> {
  try {
    await apiRequest(path, init);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) {
      const offline = error.status === 404 || error.status === 405;
      return { ok: false, offline, message: error.message };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

/** GET /posts/:id/comments — a cold start can ask for the thread first. */
export async function fetchComments(postId: string): Promise<Record<string, unknown>[]> {
  try {
    const data = await apiRequest<Record<string, unknown>[]>(
      `/posts/${encodeURIComponent(postId)}/comments`
    );
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function postComment(postId: string, text: string): Promise<CommentResult> {
  return send(`/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function postReply(commentId: string, text: string): Promise<CommentResult> {
  return send(`/comments/${encodeURIComponent(commentId)}/reply`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function likeCommentRequest(commentId: string, liked: boolean): Promise<CommentResult> {
  return send(`/comments/${encodeURIComponent(commentId)}/like`, {
    method: 'POST',
    body: JSON.stringify({ liked }),
  });
}

export function deleteCommentRequest(commentId: string): Promise<CommentResult> {
  return send(`/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
}

export function reportCommentRequest(commentId: string, reason: string): Promise<CommentResult> {
  return send(`/comments/${encodeURIComponent(commentId)}/report`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

/** POST /posts/:id/comments/off — Turn Off Commenting. */
export function setCommentingOff(postId: string, off: boolean): Promise<CommentResult> {
  return send(`/posts/${encodeURIComponent(postId)}/comments/off`, {
    method: 'POST',
    body: JSON.stringify({ off }),
  });
}
