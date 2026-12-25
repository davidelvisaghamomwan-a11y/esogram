import { API_BASE_URL, HIDDEN_POST_IDS } from './config';
import { getAuthHeaders, saveStoredSession } from './firebaseAuth';
import type {
  EsogramAudioDetail,
  EsogramComment,
  EsogramPost,
  EsogramProfile,
  EsogramProfilePostItem,
  EsogramReel,
  EsogramSearchResult,
  EsogramStory,
  EsogramUserSummary,
  StoryGroup,
} from './types';

export class WebApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'WebApiError';
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
    signal?: AbortSignal;
    requireAuth?: boolean;
  } = {},
  retried = false
): Promise<T> {
  const authHeaders = await getAuthHeaders(retried);
  if (options.requireAuth && !authHeaders.Authorization) {
    throw new WebApiError('Please sign in to continue.', 401, 'session_required');
  }
  const url = `${API_BASE_URL}${path}`;
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders,
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: options.signal,
  });

  if (res.status === 401 && !retried && authHeaders.Authorization) {
    return apiRequest<T>(path, options, true);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const body = (await res.json()) as { error?: { message?: string; code?: string } };
      if (body?.error?.message) message = body.error.message;
      if (body?.error?.code) code = body.error.code;
    } catch {
      // ignore non-JSON body
    }
    if (code === 'session_revoked' || (options.requireAuth && res.status === 401)) {
      saveStoredSession(null);
    }
    throw new WebApiError(message, res.status, code);
  }

  if (res.status === 204) return {} as T;
  return res.json() as Promise<T>;
}

function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return apiRequest<T>(path, { method: 'GET', signal });
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  if (url.startsWith('/')) return `${API_BASE_URL}${url}`;
  return `${API_BASE_URL}/media/${url.replace(/^\/+/, '')}`;
}

export function normalizeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

export function normalizeUserSummary(u: EsogramUserSummary): EsogramUserSummary {
  return {
    ...u,
    avatar_url: u.avatar_url || u.avatarUrl || null,
    is_verified: u.is_verified ?? u.isVerified ?? false,
    is_private: u.is_private ?? u.isPrivate ?? false,
    display_name: u.display_name || u.name || null,
  };
}

export function getPostThumbCandidates(post: EsogramPost): string[] {
  const raw = [
    post.thumb_url,
    post.poster_url,
    post.preview_url,
    post.low_url,
    post.image_url,
    ...(Array.isArray(post.carousel)
      ? post.carousel.flatMap((s) => [s.thumb_url, s.poster_url, s.preview_url, s.image_url])
      : []),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const resolved = resolveMediaUrl(item);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      out.push(resolved);
    }
  }
  return out;
}

export function isTruthyFlag(val: number | boolean | null | undefined): boolean {
  return val === true || val === 1;
}

export function isVideoMedia(mediaType?: string | null, url?: string | null): boolean {
  if (mediaType && mediaType.toLowerCase().includes('video')) return true;
  if (url && /\.(mp4|mov|webm|m3u8)(\?|$)/i.test(url)) return true;
  return false;
}

export function resolvePosterUrl(url: string | null | undefined): string {
  const resolved = resolveMediaUrl(url);
  if (!resolved || isVideoMedia(null, resolved)) return '';
  return resolved;
}

export function buildShareUrl(postId: string, isReel = false): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://esogram.com';
  const params = new URLSearchParams({ post: postId });
  if (isReel) params.set('reel', '1');
  return `${origin}/?${params.toString()}`;
}

export function getAudioStreamUrl(audioId: string): string {
  return `${API_BASE_URL}/api/music/tracks/${encodeURIComponent(audioId)}/stream`;
}

export function formatCount(count: number | null | undefined): string {
  const n = Number(count ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, '')}K`;
  return String(Math.floor(n));
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '';
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const diffWk = Math.floor(diffDay / 7);
  if (diffWk < 52) return `${diffWk}w`;
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function groupStoriesByUser(stories: EsogramStory[]): StoryGroup[] {
  const map = new Map<string, StoryGroup>();
  for (const story of stories) {
    if (!story?.username) continue;
    const key = story.user_id || story.username;
    const existing = map.get(key);
    if (existing) {
      existing.items.push(story);
    } else {
      map.set(key, {
        userId: story.user_id,
        username: story.username,
        avatarUrl: resolveMediaUrl(story.avatar_url),
        isVerified: isTruthyFlag(story.is_verified),
        items: [story],
      });
    }
  }
  return Array.from(map.values());
}

export async function fetchHomeFeed(
  limit = 10,
  cursor?: string | null,
  signal?: AbortSignal
): Promise<{ posts: EsogramPost[]; stories: EsogramStory[]; nextCursor: string | null }> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  const data = await apiGet<{
    posts?: EsogramPost[];
    stories?: EsogramStory[];
    next_cursor?: string | null;
  }>(`/api/home?${qs.toString()}`, signal);
  return {
    posts: Array.isArray(data.posts) ? data.posts.filter((p) => !HIDDEN_POST_IDS.has(p.id)) : [],
    stories: Array.isArray(data.stories) ? data.stories : [],
    nextCursor: data.next_cursor ?? null,
  };
}

export async function fetchStories(signal?: AbortSignal): Promise<EsogramStory[]> {
  const data = await apiGet<EsogramStory[]>('/api/stories', signal);
  return Array.isArray(data) ? data : [];
}

export async function fetchExplorePosts(signal?: AbortSignal): Promise<EsogramPost[]> {
  const data = await apiGet<{ posts?: EsogramPost[] }>('/api/discover/explore', signal);
  return Array.isArray(data.posts) ? data.posts.filter((p) => !HIDDEN_POST_IDS.has(p.id)) : [];
}

export async function fetchHashtagPosts(tag: string, signal?: AbortSignal): Promise<EsogramPost[]> {
  const clean = tag.replace(/^#/, '').trim();
  if (!clean) return [];
  const data = await apiGet<{ posts?: EsogramPost[]; items?: EsogramPost[] }>(
    `/api/hashtags/${encodeURIComponent(clean)}`,
    signal
  );
  if (Array.isArray(data.posts)) return data.posts.filter((p) => !HIDDEN_POST_IDS.has(p.id));
  if (Array.isArray(data.items)) return data.items.filter((p) => !HIDDEN_POST_IDS.has(p.id));
  return [];
}

export async function fetchReels(
  page = 1,
  limit = 10,
  signal?: AbortSignal
): Promise<{ reels: EsogramReel[]; nextCursor: number | null }> {
  const qs = new URLSearchParams({ limit: String(limit), page: String(page) });
  const data = await apiGet<{
    reels?: EsogramReel[];
    next_cursor?: number | null;
  }>(`/api/reels?${qs.toString()}`, signal);
  const rawCursor = (data as { next_cursor?: number | string | null }).next_cursor;
  const parsedCursor =
    typeof rawCursor === 'number'
      ? rawCursor
      : typeof rawCursor === 'string' && rawCursor.trim()
        ? Number(rawCursor)
        : NaN;
  return {
    reels: Array.isArray(data.reels) ? data.reels.filter((r) => !HIDDEN_POST_IDS.has(r.id)) : [],
    nextCursor: Number.isFinite(parsedCursor) && parsedCursor > 0 ? parsedCursor : null,
  };
}

export async function fetchSearch(query: string, signal?: AbortSignal): Promise<EsogramSearchResult> {
  const q = query.trim();
  if (!q) return { users: [], hashtags: [], posts: [] };
  const data = await apiGet<{
    users?: EsogramUserSummary[];
    hashtags?: string[];
    posts?: EsogramPost[];
  }>(`/api/search?q=${encodeURIComponent(q)}`, signal);
  return {
    users: Array.isArray(data.users) ? data.users.map(normalizeUserSummary) : [],
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
    posts: Array.isArray(data.posts) ? data.posts.filter((p) => !HIDDEN_POST_IDS.has(p.id)) : [],
  };
}

export async function fetchSuggestions(
  signal?: AbortSignal
): Promise<{ users: EsogramUserSummary[]; hashtags: string[] }> {
  const data = await apiGet<{ users?: EsogramUserSummary[]; hashtags?: string[] }>(
    '/api/search/suggestions',
    signal
  );
  return {
    users: Array.isArray(data.users) ? data.users.map(normalizeUserSummary) : [],
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
  };
}

export async function fetchSuggestedCreators(signal?: AbortSignal): Promise<EsogramUserSummary[]> {
  const data = await apiGet<{ users?: EsogramUserSummary[] }>('/api/suggested', signal);
  return Array.isArray(data.users) ? data.users.map(normalizeUserSummary) : [];
}

export async function fetchUserProfile(username: string, signal?: AbortSignal): Promise<EsogramProfile> {
  const data = await apiGet<{ user: EsogramProfile }>(
    `/api/users/${encodeURIComponent(username)}`,
    signal
  );
  return data.user;
}

export async function fetchUserPosts(
  username: string,
  cursor?: string | null,
  signal?: AbortSignal
): Promise<{ items: EsogramProfilePostItem[]; nextCursor: string | null }> {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  const data = await apiGet<{ items?: EsogramProfilePostItem[]; nextCursor?: string | null }>(
    `/api/users/${encodeURIComponent(username)}/posts${qs}`,
    signal
  );
  return {
    items: Array.isArray(data.items) ? data.items.filter((i) => !HIDDEN_POST_IDS.has(i.id)) : [],
    nextCursor: data.nextCursor ?? null,
  };
}

export async function fetchTaggedPosts(username: string, signal?: AbortSignal): Promise<EsogramPost[]> {
  const data = await apiGet<EsogramPost[] | { posts?: EsogramPost[] }>(
    `/api/profile/${encodeURIComponent(username)}/tagged`,
    signal
  );
  const list = Array.isArray(data) ? data : Array.isArray(data.posts) ? data.posts : [];
  return list.filter((p) => !HIDDEN_POST_IDS.has(p.id));
}

export async function fetchSavedPosts(signal?: AbortSignal): Promise<EsogramPost[]> {
  const data = await apiRequest<{ posts?: EsogramPost[] }>('/api/saved?limit=100', {
    method: 'GET',
    signal,
    requireAuth: true,
  });
  return Array.isArray(data.posts) ? data.posts.filter((p) => !HIDDEN_POST_IDS.has(p.id)) : [];
}

export async function fetchFollowList(
  username: string,
  kind: 'followers' | 'following',
  signal?: AbortSignal
): Promise<{ users: EsogramUserSummary[]; total: number }> {
  const data = await apiGet<{ users?: EsogramUserSummary[]; total?: number }>(
    `/api/users/${encodeURIComponent(username)}/${kind}`,
    signal
  );
  const users = Array.isArray(data.users) ? data.users.map(normalizeUserSummary) : [];
  return { users, total: typeof data.total === 'number' ? data.total : users.length };
}

export async function fetchPostDetail(postId: string, signal?: AbortSignal): Promise<EsogramPost> {
  if (HIDDEN_POST_IDS.has(postId)) {
    throw new Error('This post has been removed.');
  }
  const data = await apiGet<{ post: EsogramPost }>(`/api/posts/${encodeURIComponent(postId)}`, signal);
  return data.post;
}

export async function fetchComments(
  id: string,
  isReel = false,
  signal?: AbortSignal
): Promise<EsogramComment[]> {
  const read = async (resource: 'posts' | 'reels') => {
    const data = await apiGet<EsogramComment[] | { comments?: EsogramComment[] }>(
      `/api/${resource}/${encodeURIComponent(id)}/comments`,
      signal
    );
    if (Array.isArray(data)) return data;
    return Array.isArray(data.comments) ? data.comments : [];
  };
  if (!isReel) return read('posts');
  try {
    return await read('reels');
  } catch (err) {
    if (err instanceof WebApiError && (err.status === 404 || err.status === 405)) {
      return read('posts');
    }
    throw err;
  }
}

export async function fetchAudioDetail(
  audioId: string,
  signal?: AbortSignal
): Promise<{ audio: EsogramAudioDetail | null; reels: EsogramReel[] }> {
  const [detailRes, reelsRes] = await Promise.all([
    apiGet<EsogramAudioDetail | { audio?: EsogramAudioDetail }>(
      `/api/audio/${encodeURIComponent(audioId)}`,
      signal
    ).catch(() => null),
    apiGet<{ reels?: EsogramReel[] }>(
      `/api/audio/${encodeURIComponent(audioId)}/reels`,
      signal
    ).catch(() => ({ reels: [] })),
  ]);
  const audio =
    detailRes && 'audio' in detailRes && detailRes.audio
      ? detailRes.audio
      : (detailRes as EsogramAudioDetail | null);
  return {
    audio: audio && audio.id ? audio : null,
    reels: Array.isArray(reelsRes?.reels)
      ? reelsRes.reels.filter((r) => !HIDDEN_POST_IDS.has(r.id))
      : [],
  };
}

/* -------------------------------------------------------------------------- */
/* Authenticated mutations                                                    */
/* -------------------------------------------------------------------------- */

export async function setPostLiked(postId: string, liked: boolean): Promise<void> {
  await apiRequest(`/api/posts/${encodeURIComponent(postId)}/like`, {
    method: 'POST',
    body: { liked },
    requireAuth: true,
  });
}

export async function setPostSaved(postId: string, saved: boolean): Promise<void> {
  await apiRequest(`/api/posts/${encodeURIComponent(postId)}/save`, {
    method: 'POST',
    body: { saved },
    requireAuth: true,
  });
}

export async function setUserFollowing(userId: string, following: boolean): Promise<void> {
  await apiRequest(`/api/users/${encodeURIComponent(userId)}/follow`, {
    method: 'POST',
    body: { following },
    requireAuth: true,
  });
}

export async function createComment(
  postId: string,
  body: string,
  isReel = false,
  parentId?: string | null
): Promise<EsogramComment> {
  const resource = isReel ? 'reels' : 'posts';
  try {
    return await apiRequest<EsogramComment>(
      `/api/${resource}/${encodeURIComponent(postId)}/comments`,
      {
        method: 'POST',
        body: {
          body: body.trim(),
          ...(parentId ? { parent_id: parentId } : {}),
        },
        requireAuth: true,
      }
    );
  } catch (err) {
    if (isReel && err instanceof WebApiError && (err.status === 404 || err.status === 405)) {
      return apiRequest<EsogramComment>(
        `/api/posts/${encodeURIComponent(postId)}/comments`,
        {
          method: 'POST',
          body: {
            body: body.trim(),
            ...(parentId ? { parent_id: parentId } : {}),
          },
          requireAuth: true,
        }
      );
    }
    throw err;
  }
}

export async function likeComment(commentId: string, liked: boolean): Promise<void> {
  await apiRequest(`/api/comments/${encodeURIComponent(commentId)}/like`, {
    method: 'POST',
    body: { liked },
    requireAuth: true,
  });
}

export async function deleteComment(commentId: string): Promise<void> {
  await apiRequest(`/api/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

/**
 * Best-effort ranking telemetry sent to the Worker when signed in.
 * Matches `POST /api/ranking/signal` from docs/api-contract.md.
 */
export function sendRankingSignal(payload: {
  postId: string;
  creatorId?: string | null;
  signal: string;
  value?: number;
  durationS?: number;
  completionRate?: number;
  rewatchCount?: number;
  skipped?: boolean;
}): void {
  void apiRequest('/api/ranking/signal', {
    method: 'POST',
    body: {
      post_id: payload.postId,
      postId: payload.postId,
      ...(payload.creatorId ? { creator_id: payload.creatorId, creatorId: payload.creatorId } : {}),
      signal: payload.signal,
      ...(typeof payload.value === 'number' ? { value: payload.value } : {}),
      ...(typeof payload.durationS === 'number' ? { duration_s: payload.durationS } : {}),
      ...(typeof payload.completionRate === 'number'
        ? { completion_rate: payload.completionRate }
        : {}),
      ...(typeof payload.rewatchCount === 'number' ? { rewatch_count: payload.rewatchCount } : {}),
      ...(typeof payload.skipped === 'boolean' ? { skipped: payload.skipped } : {}),
    },
    requireAuth: true,
  }).catch(() => {
    // Ranking signals are strictly best-effort and must never interrupt playback.
  });
}
