/**
 * Effects API client.
 *
 * Uses the app's Worker origin (`API_BASE_URL`) and the existing Firebase ID
 * token helper (`loadSession`). Never hardcode URLs, tokens or secrets.
 */
import { API_BASE_URL, MEDIA_CDN_URL } from '@/lib/config';
import { loadSession } from '@/lib/session';

export interface EffectItem {
  id: string;
  slug: string;
  name: string;
  creator_handle: string;
  category: string;
  engine_type: string;
  thumbnail_url: string;
  asset_url?: string;
  params_json?: string;
  uses_count: number;
  is_saved?: boolean;
}

export interface EffectPostPreview {
  id: string;
  thumbnail_url: string;
  media_url?: string;
  caption?: string;
}

export interface EffectDetail {
  effect: EffectItem;
  posts: EffectPostPreview[];
  nextOffset: number | null;
}

export interface FetchEffectsOptions {
  category?: string;
  q?: string;
  savedOnly?: boolean;
  token?: string;
}

type EffectRow = Record<string, unknown>;
type PostRow = Record<string, unknown>;

function mediaUrl(value: unknown): string {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!key) return '';
  if (/^https?:\/\//i.test(key)) return key;
  if (key.startsWith('/')) return `${API_BASE_URL}${key}`;
  return `${MEDIA_CDN_URL || API_BASE_URL}/media/${key.replace(/^\/+/, '')}`;
}

function normalizeEffect(row: EffectRow): EffectItem {
  const params = row.params_json;
  return {
    id: String(row.id ?? ''),
    slug: String(row.slug ?? row.id ?? ''),
    name: String(row.name ?? ''),
    creator_handle: String(row.creator_handle ?? ''),
    category: String(row.category ?? 'trending'),
    engine_type: String(row.engine_type ?? 'lut'),
    thumbnail_url: mediaUrl(row.thumbnail_url),
    asset_url: row.asset_url ? mediaUrl(row.asset_url) : undefined,
    params_json:
      params === null || params === undefined
        ? undefined
        : typeof params === 'string'
          ? params
          : JSON.stringify(params),
    uses_count: Number(row.uses_count ?? 0) || 0,
    is_saved: Boolean(row.is_saved),
  };
}

function normalizePost(row: PostRow): EffectPostPreview {
  const rawThumb = row.thumbnail_url ?? row.thumb_key ?? row.poster_key ?? row.preview_key ?? row.image_key;
  const rawMedia = row.media_url ?? row.image_key ?? row.preview_key ?? row.poster_key;
  return {
    id: String(row.id ?? ''),
    thumbnail_url: mediaUrl(rawThumb) || mediaUrl(rawMedia),
    media_url: mediaUrl(rawMedia) || undefined,
    caption: typeof row.caption === 'string' ? row.caption : undefined,
  };
}

async function authToken(token?: string): Promise<string | null> {
  const provided = typeof token === 'string' ? token.trim() : '';
  if (provided) return provided;
  return await loadSession().catch(() => null);
}

async function requestJson<T>(url: string, init: RequestInit): Promise<T> {
  if (!API_BASE_URL) throw new Error('The Esogram API is not configured.');
  const response = await fetch(url, init);
  if (!response.ok) {
    let message = `Effects request failed (${response.status})`;
    try {
      const data = (await response.json()) as { error?: { message?: string } };
      if (data?.error?.message) message = data.error.message;
    } catch {
      // Keep the generic message when the error body is not JSON.
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

/** GET /api/effects — active effects, with search, category and saved filter. */
export async function fetchEffects(options: FetchEffectsOptions = {}): Promise<EffectItem[]> {
  const params = new URLSearchParams();
  if (options.category) params.set('category', options.category);
  if (options.q) params.set('q', options.q);
  if (options.savedOnly === true) params.set('savedOnly', '1');
  else if (options.savedOnly === false) params.set('savedOnly', '0');
  const query = params.toString();
  const url = `${API_BASE_URL}/api/effects${query ? `?${query}` : ''}`;
  const token = await authToken(options.token);
  const data = await requestJson<{ items?: EffectRow[] }>(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  return Array.isArray(data.items) ? data.items.map(normalizeEffect) : [];
}

/** GET /api/effects/:id — active effect by id or slug, with one page of posts. */
export async function fetchEffectDetail(id: string, offset = 0, token?: string): Promise<EffectDetail> {
  const safeOffset = Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
  const url = `${API_BASE_URL}/api/effects/${encodeURIComponent(id)}?offset=${safeOffset}`;
  const auth = await authToken(token);
  const data = await requestJson<{ effect?: EffectRow; posts?: PostRow[]; nextOffset?: number | null }>(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
    },
  });
  if (!data.effect) throw new Error('Effect not found.');
  return {
    effect: normalizeEffect(data.effect),
    posts: Array.isArray(data.posts) ? data.posts.map(normalizePost) : [],
    nextOffset: typeof data.nextOffset === 'number' ? data.nextOffset : null,
  };
}

/** POST /api/effects/:id/save — add or remove this effect from saved effects. */
export async function toggleEffectSave(id: string, token: string): Promise<{ saved: boolean }> {
  const auth = await authToken(token);
  if (!auth) throw new Error('Sign in to save effects.');
  const data = await requestJson<{ saved?: boolean }>(
    `${API_BASE_URL}/api/effects/${encodeURIComponent(id)}/save`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth}`,
      },
      body: '{}',
    },
  );
  return { saved: Boolean(data.saved) };
}

/** Short count like `7.9M videos`, `3.4K videos`, or `12 videos`. */
export function formatUses(count: number): string {
  const value = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const compact = (divisor: number) => (value / divisor).toFixed(1).replace(/\.0$/, '');
  if (value >= 1_000_000) return `${compact(1_000_000)}M videos`;
  if (value >= 1_000) {
    if (value >= 999_950) return `${compact(1_000_000)}M videos`;
    return `${compact(1_000)}K videos`;
  }
  return `${value} ${value === 1 ? 'video' : 'videos'}`;
}
