/**
 * Tag API calls. A 404/405 means this Worker has no tag route yet, so the local
 * store stays the source of truth and nothing retries in a loop.
 *
 *   POST   /posts/:id/tags
 *   DELETE /posts/:id/tags/:tagId
 *   GET    /posts/:id/tags
 *   GET    /profile/:username/tagged
 *   POST   /tags/:id/approve
 *   POST   /tags/:id/remove-me
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { Tag } from '@/lib/mockTags';

export type TagResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; message: string };

async function send<T = undefined>(path: string, init?: RequestInit): Promise<TagResult<T>> {
  try {
    return { ok: true, data: await apiRequest<T>(path, init) };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, offline: error.status === 404 || error.status === 405, message: error.message };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

export function postTag(postId: string, tag: Omit<Tag, 'id'>): Promise<TagResult> {
  return send(`/api/posts/${encodeURIComponent(postId)}/tags`, {
    method: 'POST',
    body: JSON.stringify({
      username: tag.username,
      user_id: tag.userId,
      x: tag.x,
      y: tag.y,
    }),
  });
}

export function deleteTag(postId: string, tagId: string): Promise<TagResult> {
  return send(`/api/posts/${encodeURIComponent(postId)}/tags/${encodeURIComponent(tagId)}`, {
    method: 'DELETE',
  });
}

export function fetchPostTags(postId: string): Promise<TagResult<Tag[]>> {
  return send<Tag[]>(`/api/posts/${encodeURIComponent(postId)}/tags`);
}

export function fetchTaggedPosts(username: string): Promise<TagResult<unknown[]>> {
  return send(`/api/profile/${encodeURIComponent(username)}/tagged`);
}

export function approveTag(tagId: string): Promise<TagResult> {
  return send(`/api/tags/${encodeURIComponent(tagId)}/approve`, { method: 'POST' });
}

export function removeMeFromTag(tagId: string): Promise<TagResult> {
  return send(`/api/tags/${encodeURIComponent(tagId)}/remove-me`, { method: 'POST' });
}
