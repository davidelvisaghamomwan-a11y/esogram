/**
 * Sticker packs from the Worker.
 *
 *   GET    /api/stickers/packs            every pack, with `installed`
 *   GET    /api/stickers/installed        the packs I added
 *   GET    /api/stickers/packs/:id        one pack and its stickers
 *   GET    /api/stickers/search?q=        search every sticker
 *   POST   /api/stickers/packs            a custom pack
 *   POST   /api/stickers/packs/:id/install
 *   DELETE /api/stickers/packs/:id/install
 *
 * The app draws a sticker as its glyph, so a pack is data only: no art file
 * and no upload. A missing route leaves the bundled packs in charge.
 */
import { ApiError, apiRequest } from '@/lib/api';

export type RemoteSticker = {
  id: string;
  name: string;
  glyph: string;
  packId: string;
  packName?: string;
  category: string;
  keywords: string[];
};

export type RemoteStickerPack = {
  id: string;
  name: string;
  creator: string;
  cover: string;
  count: number;
  installed: boolean;
};

async function quiet<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError) return null;
    return null;
  }
}

export function fetchStickerPacks() {
  return quiet(() => apiRequest<{ packs: RemoteStickerPack[] }>('/api/stickers/packs'));
}

export function fetchInstalledStickerPacks() {
  return quiet(() => apiRequest<{ packs: RemoteStickerPack[] }>('/api/stickers/installed'));
}

export function fetchStickerPack(packId: string) {
  return quiet(() =>
    apiRequest<{ pack: RemoteStickerPack; stickers: RemoteSticker[] }>(
      `/api/stickers/packs/${encodeURIComponent(packId)}`
    )
  );
}

export function searchStickers(query: string) {
  return quiet(() =>
    apiRequest<{ stickers: RemoteSticker[] }>(
      `/api/stickers/search?q=${encodeURIComponent(query.trim())}`
    )
  );
}

export function installStickerPack(packId: string) {
  return quiet(() =>
    apiRequest<{ installed: boolean }>(
      `/api/stickers/packs/${encodeURIComponent(packId)}/install`,
      { method: 'POST' }
    )
  );
}

export function uninstallStickerPack(packId: string) {
  return quiet(() =>
    apiRequest<{ installed: boolean }>(
      `/api/stickers/packs/${encodeURIComponent(packId)}/install`,
      { method: 'DELETE' }
    )
  );
}

/** A pack that you build yourself; the glyphs are the stickers. */
export function createStickerPack(input: {
  name: string;
  cover?: string;
  stickers: { glyph: string; name?: string; category?: string; keywords?: string[] }[];
}) {
  return quiet(() =>
    apiRequest<{ pack: RemoteStickerPack }>('/api/stickers/packs', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  );
}
