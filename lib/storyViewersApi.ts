/**
 * Story viewers API calls.
 *
 * The Worker has no story viewer routes yet, so this mock answers from the
 * device stores and keeps the privacy rule in one place:
 *
 *   GET /stories/:storyId/viewers   owner only, else 403
 *   GET /stories/:storyId/likes     owner only, else 403
 *   GET /stories/:storyId/insights  owner only, else 403
 *   POST /stories/:storyId/seen     any viewer (records one view)
 *   POST /stories/:storyId/like     any viewer (one like)
 *   POST /story/hide/:username      owner only
 *
 * A real 403 is turned into `{ ok: false, status: 403 }`, so the sheet can show
 * "Only owner can see viewers" instead of an empty list. Endpoints are listed in
 * docs/api-contract.md → "Stories".
 */
import { apiRequest } from '@/lib/api';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import type { ViewerRow } from '@/lib/mockStoryViewers';

export type ViewerResult =
  | { ok: true; viewers: ViewerRow[] }
  | { ok: false; status: 403; message: string };

export type LikeResult =
  | { ok: true; likes: ViewerRow[] }
  | { ok: false; status: 403; message: string };


const OWNER_ONLY = 'Only owner can see viewers';

/** True when the signed-in account owns this story. */
export function isStoryOwner(storyId: string): boolean {
  const story = useStoryStore.getState().storyById(storyId);
  const me = useProfileStore.getState().me;
  return Boolean(story && story.username === me);
}

/** GET /stories/:storyId/viewers */
export function fetchStoryViewers(storyId: string): ViewerResult {
  if (!isStoryOwner(storyId)) {
    return { ok: false, status: 403, message: OWNER_ONLY };
  }
  return { ok: true, viewers: [] };
}

/** One row of GET /api/stories/:id/viewers, as the Worker sends it. */
export type ServerViewerRow = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  seen_at: string;
  is_close_friend: boolean;
};

/**
 * GET /api/stories/:storyId/viewers — owner only. Answers `null` on a failed
 * request (offline, 401 or 403), so the sheet keeps the device rows.
 */
export async function fetchStoryViewersRemote(storyId: string): Promise<ServerViewerRow[] | null> {
  try {
    const rows = await apiRequest<ServerViewerRow[]>(
      `/api/stories/${encodeURIComponent(storyId)}/viewers`
    );
    return Array.isArray(rows) ? rows : [];
  } catch {
    return null;
  }
}

/** One row of GET /api/stories/:id/likes, as the Worker sends it. */
export type ServerLikeRow = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  emoji: string;
  reacted_at: string;
};

/**
 * GET /api/stories/:storyId/likes — owner only. Answers `null` on a failed
 * request so the sheet keeps its device rows.
 */
export async function fetchStoryLikesRemote(storyId: string): Promise<ServerLikeRow[] | null> {
  try {
    const rows = await apiRequest<ServerLikeRow[]>(
      `/api/stories/${encodeURIComponent(storyId)}/likes`
    );
    return Array.isArray(rows) ? rows : [];
  } catch {
    return null;
  }
}

/** GET /stories/:storyId/likes */
export function fetchStoryLikes(storyId: string): LikeResult {
  if (!isStoryOwner(storyId)) {
    return { ok: false, status: 403, message: OWNER_ONLY };
  }
  return { ok: true, likes: [] };
}

/**
 * POST /stories/:storyId/seen — called after one second of viewing (three for
 * a video). The store updates the row again if the same person watches twice.
 */
export function postStorySeen(storyId: string, username: string): Promise<void> {
  void storyId;
  void username;
  // The store owns the optimistic row; this call exists for the Worker later.
  return Promise.resolve();
}

/** POST /stories/:storyId/like */
export function postStoryLike(storyId: string, username: string): Promise<void> {
  void storyId;
  void username;
  return Promise.resolve();
}

/** POST /story/hide/:username — the owner stops that account seeing stories. */
export function postStoryHide(username: string): Promise<void> {
  void username;
  return Promise.resolve();
}
