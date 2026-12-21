import { apiRequest } from '@/lib/api';
import type { StoryFeedRow } from '@/lib/storyApi';

export type HighlightSummary = {
  id: string;
  title: string;
  cover_url: string | null;
  story_ids: string[];
};

export type HighlightDetail = Pick<HighlightSummary, 'id' | 'title'> & { stories: StoryFeedRow[] };

const path = (key: string) => `/api/highlights/${encodeURIComponent(key)}`;

export async function listHighlights(username: string) {
  return (await apiRequest<{ highlights: HighlightSummary[] }>(path(username))).highlights;
}

export function fetchHighlight(username: string, id: string) {
  return apiRequest<HighlightDetail>(`${path(username)}/${encodeURIComponent(id)}`);
}

export async function fetchStoryArchive(includeActive = false) {
  return (await apiRequest<{ stories: StoryFeedRow[] }>(
    `/api/me/story-archive${includeActive ? '?include_active=1' : ''}`
  )).stories;
}

export function createHighlight(title: string, storyIds: string[], coverStoryId?: string) {
  return apiRequest<{ id: string }>('/api/highlights', {
    method: 'POST', body: JSON.stringify({ title, storyIds, coverStoryId }),
  });
}

export function updateHighlight(id: string, title: string, storyIds: string[], coverStoryId?: string) {
  return apiRequest(path(id), { method: 'PATCH', body: JSON.stringify({ title, storyIds, coverStoryId }) });
}

export function deleteHighlight(id: string) {
  return apiRequest(path(id), { method: 'DELETE' });
}

/** Permanently delete one owned archived story and its stored files. */
export async function deleteArchivedStory(id: string) {
  const result = await apiRequest<{ deleted?: boolean; id?: string }>(
    `/api/stories/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  if (!result?.deleted) throw new Error('Delete failed');
  return result;
}

/** Permanently delete every archived story owned by the signed-in account. */
export async function deleteAllArchivedStories() {
  const result = await apiRequest<{ deleted?: number; ids?: string[] }>('/api/me/story-archive', {
    method: 'DELETE',
  });
  if (!Array.isArray(result?.ids)) throw new Error('Delete failed');
  return result;
}

/** Store a generated poster for an existing archived video story. */
export function setStoryPoster(id: string, posterKey: string) {
  return apiRequest<{ ok: boolean; poster_key: string; thumbnail_url: string }>(
    `/api/stories/${encodeURIComponent(id)}/poster`,
    { method: 'POST', body: JSON.stringify({ poster_key: posterKey }) }
  );
}
