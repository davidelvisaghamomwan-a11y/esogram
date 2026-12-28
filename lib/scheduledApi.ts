import { apiRequest, isApiConfigured } from '@/lib/api';

export type ScheduledPost = {
  id: string;
  caption: string;
  media_type: 'image' | 'video';
  post_kind: string;
  scheduled_at: string;
  created_at: string;
  preview_url: string;
};

export async function fetchScheduledPosts(): Promise<ScheduledPost[]> {
  if (!isApiConfigured) return [];
  const result = await apiRequest<{ items: ScheduledPost[] }>('/api/scheduled-posts');
  return result.items ?? [];
}

export async function rescheduleScheduledPost(id: string, scheduledAt: string): Promise<void> {
  if (!isApiConfigured) throw new Error('The schedule server is not configured.');
  await apiRequest(`/api/scheduled-posts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ scheduled_at: scheduledAt }),
  });
}

export async function cancelScheduledPost(id: string): Promise<void> {
  if (!isApiConfigured) throw new Error('The schedule server is not configured.');
  await apiRequest(`/api/scheduled-posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
