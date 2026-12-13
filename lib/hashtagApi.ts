import { apiRequest } from '@/lib/api';
import type { PostRow } from '@/lib/feed';
import type { FollowedHashtag } from '@/types/FollowedHashtag';

export type HashtagFeed = { tag: string; count: number; followers: number; following: boolean; muted: boolean; posts: PostRow[] };
export function loadHashtag(name: string, sort: 'top' | 'recent') {
  return apiRequest<HashtagFeed>(`/api/hashtags/${encodeURIComponent(name)}?sort=${sort}`);
}
export function loadFollowedHashtags() {
  return apiRequest<{ items: FollowedHashtag[] }>('/api/hashtags/followed', undefined, 20000, false, true);
}
export async function setHashtagFollow(name: string, following: boolean) {
  await apiRequest(`/api/hashtags/${encodeURIComponent(name)}/follow`, { method: following ? 'POST' : 'DELETE' }, 20000, false, true);
}
export async function setHashtagMuted(name: string, muted: boolean) {
  await apiRequest(`/api/hashtags/${encodeURIComponent(name)}/mute`, { method: muted ? 'POST' : 'DELETE' }, 20000, false, true);
}
