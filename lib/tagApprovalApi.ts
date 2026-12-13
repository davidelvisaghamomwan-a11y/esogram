import { apiRequest } from '@/lib/api';
import type { TagApprovalItem, TagDecision } from '@/types/TagApproval';
import type { TagSettings } from '@/types/TagSettings';

export function loadTagSettings(): Promise<TagSettings> {
  return apiRequest<TagSettings>('/api/tag-settings', undefined, 20000, false, true);
}

export async function saveTagSettings(settings: TagSettings): Promise<void> {
  await apiRequest('/api/tag-settings', { method: 'PUT', body: JSON.stringify(settings) }, 20000, false, true);
}

export async function checkTagEligibility(username: string): Promise<void> {
  await apiRequest(`/api/tags/eligibility/${encodeURIComponent(username)}`, undefined, 20000, false, true);
}

export async function loadPendingTags(postId?: string): Promise<TagApprovalItem[]> {
  const query = postId ? `?postId=${encodeURIComponent(postId)}` : '';
  const data = await apiRequest<{ items: TagApprovalItem[] }>(`/api/tags/pending${query}`, undefined, 20000, false, true);
  return data.items;
}

export async function decideTags(tagIds: string[], status: TagDecision): Promise<void> {
  await apiRequest('/api/tags/decisions', { method: 'POST', body: JSON.stringify({ tagIds, status }) }, 20000, false, true);
}
