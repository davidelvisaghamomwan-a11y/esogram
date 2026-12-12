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

export function createHighlight(title: string, storyIds: string[]) {
  return apiRequest<{ id: string }>('/api/highlights', {
    method: 'POST', body: JSON.stringify({ title, storyIds }),
  });
}

export function renameHighlight(id: string, title: string) {
  return apiRequest(path(id), { method: 'PATCH', body: JSON.stringify({ title }) });
}

export function deleteHighlight(id: string) {
  return apiRequest(path(id), { method: 'DELETE' });
}
