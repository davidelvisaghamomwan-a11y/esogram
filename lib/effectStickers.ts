/**
 * GIPHY sticker lookup for effect icons.
 *
 * One sticker URL per effect name is cached in memory and saved on the device.
 * The existing GIPHY client uses the Worker cache when the app has no direct
 * key. A missing key, an offline device or an empty answer is not an error:
 * the caller keeps its distinct local icon fallback.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { gifPreview, isGiphyConfigured, searchGifs } from './giphy';

const STORAGE_KEY = 'esogram.effect-stickers.v1';

const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();

/** Words that return no sticker on their own use a clear related phrase. */
const QUERY_ALIASES: Record<string, string> = {
  'neon visor': 'futuristic visor',
};

let hydration: Promise<void> | null = null;
let saveQueue: Promise<void> = Promise.resolve();

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function persist() {
  const data: Record<string, string> = {};
  for (const [key, value] of cache) {
    if (value) data[key] = value;
  }
  const payload = JSON.stringify(data);
  saveQueue = saveQueue
    .catch(() => {})
    .then(() => AsyncStorage.setItem(STORAGE_KEY, payload))
    .catch(() => {});
}

/** Loads the saved URLs once; a broken blob starts with an empty cache. */
export function hydrateEffectStickers(): Promise<void> {
  if (hydration) return hydration;
  hydration = AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object') return;
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof value === 'string' && value && !cache.has(key)) cache.set(key, value);
      }
    })
    .catch(() => {});
  return hydration;
}

export function cachedEffectSticker(name: string | undefined | null): string | null {
  if (!name) return null;
  return cache.get(normalize(name)) ?? null;
}

export function getEffectStickerUrl(name: string | undefined | null): Promise<string | null> {
  const key = normalize(String(name ?? ''));
  if (!key) return Promise.resolve(null);
  const existing = pending.get(key);
  if (existing) return existing;

  const request = (async () => {
    await hydrateEffectStickers();
    if (cache.has(key)) return cache.get(key) ?? null;
    if (!isGiphyConfigured()) {
      cache.set(key, null);
      return null;
    }
    try {
      const stickers = await searchGifs(QUERY_ALIASES[key] ?? key, true, 1);
      const url = stickers[0] ? gifPreview(stickers[0]) : null;
      cache.set(key, url || null);
      if (url) persist();
      return url || null;
    } catch {
      cache.set(key, null);
      return null;
    }
  })().finally(() => {
    pending.delete(key);
  });

  pending.set(key, request);
  return request;
}

/** Test helper: clears the session sticker cache. */
export function resetEffectStickerCacheForTests() {
  cache.clear();
  pending.clear();
  hydration = null;
  saveQueue = Promise.resolve();
}

if (typeof window !== 'undefined') {
  void hydrateEffectStickers();
}
