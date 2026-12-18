/**
 * GIPHY adapter for Esogram's existing GIPHY integration.
 *
 * The SDK deliberately does not contain a GIPHY API key. The host app must
 * provide a search function backed by its authenticated Worker proxy or its
 * existing approved GIPHY integration.
 */
export type GiphySticker = {
  id: string;
  title: string;
  previewUrl: string;
  originalUrl: string;
  width: number;
  height: number;
  isAnimated: true;
};

export type GiphySearchPage = {
  stickers: GiphySticker[];
  nextOffset: number | null;
};

export type GiphySearch = (
  query: string,
  options?: { limit?: number; offset?: number },
) => Promise<GiphySearchPage>;

type GiphyImage = {
  url?: string;
  width?: string;
  height?: string;
};

type GiphyItem = {
  id?: string;
  title?: string;
  images?: {
    fixed_width_small?: GiphyImage;
    fixed_width?: GiphyImage;
    downsized_medium?: GiphyImage;
    original?: GiphyImage;
  };
};

type GiphyResponse = {
  data?: GiphyItem[];
  pagination?: { total_count?: number; count?: number; offset?: number };
};

/** Normalize a standard GIPHY /v1/stickers/search response. */
export function normalizeGiphyResponse(payload: GiphyResponse): GiphySearchPage {
  const stickers = (payload.data ?? []).flatMap(item => {
    const images = item.images;
    const preview = images?.fixed_width_small ?? images?.fixed_width ?? images?.downsized_medium;
    const original = images?.original ?? images?.downsized_medium;
    if (!item.id || !preview?.url || !original?.url) return [];
    return [{
      id: item.id,
      title: item.title ?? 'GIPHY sticker',
      previewUrl: preview.url,
      originalUrl: original.url,
      width: positiveNumber(original.width, 512),
      height: positiveNumber(original.height, 512),
      isAnimated: true as const,
    }];
  });

  const pagination = payload.pagination;
  const count = pagination?.count ?? stickers.length;
  const offset = pagination?.offset ?? 0;
  const total = pagination?.total_count ?? 0;
  return {
    stickers,
    nextOffset: count > 0 && offset + count < total ? offset + count : null,
  };
}

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
