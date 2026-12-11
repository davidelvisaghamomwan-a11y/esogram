/**
 * GIPHY client.
 *
 * The app talks to GIPHY in two ways:
 *   - directly (`EXPO_PUBLIC_GIPHY_API_KEY` set) for trending, search,
 *     categories and one gif, so a scroll costs the Worker nothing;
 *   - through the Worker (`/api/giphy/*`) when the client has no key. The
 *     Worker holds `GIPHY_API_KEY`, caches every answer in D1 for ten minutes
 *     and serves favorites and recents for the signed-in account.
 *
 * Every screen uses `GiphyGif`, never the raw GIPHY JSON.
 */
import { API_BASE_URL, isApiConfigured } from './config';
import { apiRequest } from './api';

const GIPHY_BASE = 'https://api.giphy.com/v1';
const CLIENT_KEY = process.env.EXPO_PUBLIC_GIPHY_API_KEY ?? '';

export type GiphyRating = 'g' | 'pg' | 'pg-13' | 'r';

export type GiphyImage = { url: string; width?: string; height?: string; mp4?: string };

export type GiphyGif = {
  id: string;
  title: string;
  username: string;
  rating: GiphyRating;
  images: {
    fixed_width: GiphyImage;
    original: GiphyImage;
    preview_gif: GiphyImage;
    downsized: GiphyImage;
  };
  isSticker: boolean;
  isFavorite: boolean;
  isRecent: boolean;
};

type RawImage = { url?: string; width?: string; height?: string; mp4?: string };
type RawGif = {
  id?: string;
  title?: string;
  username?: string;
  rating?: string;
  images?: Record<string, RawImage | undefined>;
};

type GiphyList = { data?: RawGif[]; pagination?: { total_count?: number; count?: number; offset?: number } };

function image(raw: RawImage | undefined): GiphyImage {
  return { url: raw?.url ?? '', width: raw?.width, height: raw?.height, mp4: raw?.mp4 };
}

/** One raw GIPHY item to the shape the app stores. */
export function normalizeGiphy(raw: RawGif, isSticker = false): GiphyGif {
  const images = raw.images ?? {};
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? 'GIF'),
    username: String(raw.username ?? ''),
    rating: (['g', 'pg', 'pg-13', 'r'].includes(String(raw.rating)) ? raw.rating : 'g') as GiphyRating,
    images: {
      fixed_width: image(images.fixed_width),
      original: image(images.original),
      preview_gif: image(images.preview_gif ?? images.fixed_width),
      downsized: image(images.downsized ?? images.original),
    },
    isSticker,
    isFavorite: false,
    isRecent: false,
  };
}

export function isGiphyConfigured(): boolean {
  return Boolean(CLIENT_KEY) || isApiConfigured;
}

/** True when the client can call GIPHY without the Worker. */
export function hasGiphyKey(): boolean {
  return Boolean(CLIENT_KEY);
}

/** The best loop for `expo-image`: the animated GIF, or the still. */
export function gifPreview(gif: GiphyGif): string {
  return gif.images.fixed_width.url || gif.images.preview_gif.url || gif.images.original.url;
}

/** The MP4 for `expo-video`; empty when GIPHY sent only a GIF. */
export function gifVideo(gif: GiphyGif): string {
  return gif.images.fixed_width.mp4 || gif.images.original.mp4 || '';
}

export function gifUrl(gif: GiphyGif): string {
  return gif.images.downsized.url || gif.images.original.url || gif.images.fixed_width.url;
}

type ListParams = { limit?: number; offset?: number; rating?: GiphyRating; q?: string };

async function direct(path: string, params: Record<string, string | number>): Promise<GiphyList> {
  const query = new URLSearchParams({ api_key: CLIENT_KEY, rating: 'pg-13', lang: 'en', ...Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])) });
  const response = await fetch(`${GIPHY_BASE}${path}?${query.toString()}`);
  if (!response.ok) throw new Error(`GIPHY ${response.status}`);
  return (await response.json()) as GiphyList;
}

async function proxy<T>(path: string): Promise<T | null> {
  if (!isApiConfigured) return null;
  try {
    return await apiRequest<T>(path);
  } catch {
    return null;
  }
}

async function list(
  giphyPath: string | null,
  proxyPath: string,
  isSticker: boolean
): Promise<GiphyGif[]> {
  if (giphyPath && CLIENT_KEY) {
    try {
      const data = await direct(giphyPath, { limit: 24, offset: 0, rating: 'pg-13' });
      if (data.data?.length) return data.data.map((raw) => normalizeGiphy(raw, isSticker));
    } catch {
      // Fall through to the cached Worker route.
    }
  }
  const data = await proxy<{ gifs?: GiphyGif[] }>(proxyPath);
  return (data?.gifs ?? []).map((gif) => ({ ...gif, isSticker }));
}

export function trending(limit = 24): Promise<GiphyGif[]> {
  return list('/gifs/trending', `/api/giphy/trending?limit=${limit}`, false);
}

export function trendingStickers(limit = 24): Promise<GiphyGif[]> {
  return list('/stickers/trending', `/api/giphy/trending?type=stickers&limit=${limit}`, true);
}

export async function searchGifs(query: string, isSticker = false, limit = 24): Promise<GiphyGif[]> {
  const term = query.trim();
  if (!term) return isSticker ? trendingStickers(limit) : trending(limit);
  const encoded = encodeURIComponent(term);
  const giphyPath = isSticker ? '/stickers/search' : '/gifs/search';
  if (CLIENT_KEY) {
    try {
      const data = await direct(giphyPath, {
        q: term,
        limit,
        offset: 0,
        rating: 'pg-13',
      });
      return (data.data ?? []).map((raw) => normalizeGiphy(raw, isSticker));
    } catch {
      // Fall through to the cached Worker route.
    }
  }
  const data = await proxy<{ gifs?: GiphyGif[] }>(
    `/api/giphy/search?q=${encoded}&type=${isSticker ? 'stickers' : 'gifs'}`
  );
  return (data?.gifs ?? []).map((gif) => ({ ...gif, isSticker }));
}

export type GiphyCategory = { name: string; slug: string; gif?: GiphyGif };

export async function categories(): Promise<GiphyCategory[]> {
  const data = await proxy<{ categories?: GiphyCategory[] }>('/api/giphy/categories');
  return data?.categories ?? [];
}

export function searchCategoriesGifs(slug: string): Promise<GiphyGif[]> {
  return searchGifs(slug.replace(/-/g, ' '));
}

export async function getGifById(id: string): Promise<GiphyGif | null> {
  const clean = id.trim();
  if (!clean) return null;
  if (CLIENT_KEY) {
    try {
      const response = await fetch(
        `${GIPHY_BASE}/gifs/${encodeURIComponent(clean)}?api_key=${CLIENT_KEY}`
      );
      if (response.ok) {
        const data = (await response.json()) as { data?: RawGif };
        if (data.data?.id) return normalizeGiphy(data.data);
      }
    } catch {
      // Fall through to the Worker.
    }
  }
  const data = await proxy<{ gif?: GiphyGif }>(`/api/giphy/gif/${encodeURIComponent(clean)}`);
  return data?.gif ?? null;
}

/* Favorites and recents — always on the Worker, so they follow the account. */

export async function fetchFavorites(): Promise<GiphyGif[]> {
  const data = await proxy<{ favorites?: GiphyGif[] }>('/api/giphy/favorites');
  return (data?.favorites ?? []).map((gif) => ({ ...gif, isFavorite: true }));
}

export async function addFavorite(gif: GiphyGif): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest('/api/giphy/favorite', {
      method: 'POST',
      body: JSON.stringify({ gif: toRow(gif) }),
    });
    return true;
  } catch {
    return false;
  }
}

export async function removeFavorite(gifId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest(`/api/giphy/favorite/${encodeURIComponent(gifId)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

export async function fetchRecent(): Promise<GiphyGif[]> {
  const data = await proxy<{ recent?: GiphyGif[] }>('/api/giphy/recent');
  return (data?.recent ?? []).map((gif) => ({ ...gif, isRecent: true }));
}

export async function addRecent(gif: GiphyGif): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest('/api/giphy/recent', {
      method: 'POST',
      body: JSON.stringify({ gif: toRow(gif) }),
    });
    return true;
  } catch {
    return false;
  }
}

/** The row the Worker stores (gifId, urls, title, sticker flag). */
export function toRow(gif: GiphyGif) {
  return {
    gifId: gif.id,
    gifUrl: gifPreview(gif),
    gifMp4: gifVideo(gif) || null,
    previewUrl: gif.images.preview_gif.url || null,
    title: gif.title,
    isSticker: gif.isSticker,
  };
}

/** The URL a live comment, story or reel carries for a GIF. */
export function gifLink(gif: GiphyGif): string {
  return gifPreview(gif);
}

/** True when text is a GIPHY media URL, so the live chat draws it as a GIF. */
export function isGifUrl(text: string): boolean {
  return /^https:\/\/media\d*\.giphy\.com\//.test(text.trim());
}

export { API_BASE_URL };
