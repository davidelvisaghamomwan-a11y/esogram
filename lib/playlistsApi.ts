import { apiRequest, isApiConfigured } from '@/lib/api';
import { feedPostFromRow, type FeedPost, type PostRow } from '@/lib/feed';

export type Playlist = {
  id: string;
  name: string;
  description: string;
  is_private: boolean;
  item_count: number;
  cover_url: string;
  has_post?: boolean;
  created_at: string;
  updated_at: string;
};

export type PlaylistDetail = {
  playlist: Playlist;
  items: FeedPost[];
};

export async function fetchPlaylists(postId?: string): Promise<Playlist[]> {
  if (!isApiConfigured) return [];
  const query = postId ? `?post_id=${encodeURIComponent(postId)}` : '';
  const result = await apiRequest<{ playlists: Playlist[] }>(`/api/playlists${query}`);
  return result.playlists ?? [];
}

export async function fetchPlaylist(id: string): Promise<PlaylistDetail> {
  if (!isApiConfigured) throw new Error('The playlists server is not configured.');
  const result = await apiRequest<{ playlist: Playlist; items: PostRow[] }>(`/api/playlists/${encodeURIComponent(id)}`);
  return {
    playlist: result.playlist,
    items: (Array.isArray(result.items) ? result.items : []).map(feedPostFromRow),
  };
}

export async function createPlaylist(input: {
  name: string;
  description?: string;
  is_private?: boolean;
}): Promise<Playlist> {
  if (!isApiConfigured) throw new Error('The playlists server is not configured.');
  const result = await apiRequest<{ playlist: Playlist }>('/api/playlists', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return result.playlist;
}

export async function updatePlaylist(
  id: string,
  patch: { name?: string; description?: string; is_private?: boolean }
): Promise<Playlist> {
  if (!isApiConfigured) throw new Error('The playlists server is not configured.');
  const result = await apiRequest<{ playlist: Playlist }>(`/api/playlists/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return result.playlist;
}

export async function deletePlaylist(id: string): Promise<void> {
  if (!isApiConfigured) return;
  await apiRequest(`/api/playlists/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function addPlaylistItem(playlistId: string, postId: string): Promise<void> {
  if (!isApiConfigured) throw new Error('The playlists server is not configured.');
  await apiRequest(`/api/playlists/${encodeURIComponent(playlistId)}/items`, {
    method: 'POST',
    body: JSON.stringify({ post_id: postId }),
  });
}

export async function removePlaylistItem(playlistId: string, postId: string): Promise<void> {
  if (!isApiConfigured) throw new Error('The playlists server is not configured.');
  await apiRequest(
    `/api/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(postId)}`,
    { method: 'DELETE' }
  );
}
