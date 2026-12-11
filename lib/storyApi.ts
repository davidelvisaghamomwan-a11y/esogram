/**
 * Story API calls.
 *
 * The Worker has no story routes yet. Every call tolerates 404/405 so the
 * device state stands; the screens work offline and say so where it matters.
 * Endpoints are listed in docs/api-contract.md → "Stories".
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { Story } from '@/lib/storyData';

async function send(path: string, init?: RequestInit): Promise<boolean> {
  try {
    await apiRequest(path, init);
    return true;
  } catch (error) {
    // Offline and "route not live" both keep the local state.
    if (error instanceof ApiError) return false;
    return false;
  }
}

/** GET /api/stories — every live story, grouped by username. */
export async function fetchStories(): Promise<Record<string, Story[]> | null> {
  try {
    return await apiRequest<Record<string, Story[]>>('/api/stories');
  } catch {
    return null;
  }
}

/** GET /api/stories/:username */
export async function fetchUserStories(username: string): Promise<Story[] | null> {
  try {
    return await apiRequest<Story[]>(`/api/stories/${encodeURIComponent(username)}`);
  } catch {
    return null;
  }
}

/** The body of POST /api/stories: the canvas, not just the file. */
export type StoryPayload = {
  media_type: 'IMAGE' | 'VIDEO' | 'TEXT' | 'BOOMERANG';
  media_key?: string;
  poster_key?: string;
  duration?: number;
  filter_id?: string | null;
  filter_intensity?: number;
  music?: unknown;
  background_color?: string;
  audience?: 'EVERYONE' | 'CLOSE_FRIENDS' | 'HIDE';
  stickers?: unknown[];
  text_layers?: unknown[];
  link_url?: string | null;
  caption?: string | null;
};

/** POST /api/stories — answers the stored story, or null when it failed. */
export async function createStory(payload: StoryPayload): Promise<{ id: string } | null> {
  try {
    return await apiRequest<{ id: string }>('/api/stories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, 60000);
  } catch {
    return null;
  }
}

/** DELETE /api/stories/:id */
export function deleteStoryRemote(id: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** POST /api/stories/:id/seen */
export function markStorySeen(id: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/seen`, { method: 'POST' });
}

/** GET /api/stories/:id/viewers */
export async function fetchViewers(id: string): Promise<string[] | null> {
  try {
    const rows = await apiRequest<{ username: string; at: string }[]>(
      `/api/stories/${encodeURIComponent(id)}/viewers`
    );
    return (rows ?? []).map((row) => row.username);
  } catch {
    return null;
  }
}

/** POST /api/stories/:id/like — the ❤️ button. */
export function likeStoryRemote(id: string, liked: boolean): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/like`, {
    method: 'POST',
    body: JSON.stringify({ liked }),
  });
}

/** POST /api/stories/:id/reply — a reply becomes a DM. */
export function replyToStory(id: string, text: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

/** POST /api/stories/:id/poll — `{ stickerId, optionId }` */
export function votePoll(id: string, stickerId: string, optionId: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/poll/vote`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, optionId }),
  });
}

/** POST /api/stories/:id/quiz — `{ stickerId, optionId }` */
export function answerQuiz(id: string, stickerId: string, optionId: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/quiz`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, optionId }),
  });
}

/** POST /api/stories/:id/question — a typed answer to a question sticker. */
export function answerQuestion(id: string, stickerId: string, text: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/question`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, text }),
  });
}

/** POST /api/stories/:id/slider — `{ stickerId, value }` */
export function slideEmoji(id: string, stickerId: string, value: number): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/slider`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, value }),
  });
}
