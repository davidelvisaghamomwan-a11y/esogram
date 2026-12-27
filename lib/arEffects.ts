/**
 * Esogram AR Effects Library client.
 *
 * The Worker serves the approved catalogue and the Jeeliz FaceFilter engine
 * from D1/R2. Previews are thumbnails; the engine script, light expression
 * model and effect manifest are downloaded only when an effect is selected,
 * then cached in app-private storage for offline use. Favourites are stored
 * per Firebase account on the Worker and require a signed-in request.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { API_BASE_URL, isApiConfigured } from './config';
import { apiRequest } from './api';
import { auth } from './firebase';

export const AR_EFFECT_CATEGORY_NAMES = [
  'Trending',
  'New Effects',
  'Face Masks',
  'Animal Effects',
  'Beauty Effects',
  'Funny Faces',
  '3D Characters',
  'Neon Effects',
  'Magic Effects',
  'Fire and Smoke',
  'Hearts and Particles',
  'Background Effects',
  'Animated Effects',
  'Interactive Effects',
] as const;

export type ArEffectLicence = {
  name: string;
  redistribution?: string;
  commercialUse: string;
  attribution: string;
  sourceUrl?: string;
  attributionRequired?: boolean;
};

export type ArEffect = {
  id: string;
  name: string;
  description: string;
  category: string;
  kind: string;
  style: string;
  palette: string[];
  tags: string[];
  isNew: boolean;
  trendingRank: number;
  sortOrder: number;
  version: number;
  engine: string;
  engineVersion: string;
  interactive: boolean;
  thumbnailUrl: string | null;
  downloadUrl: string;
  favourited: boolean;
  licence: ArEffectLicence;
};

export type ArEffectCategory = { name: string; count: number };

export type ArEffectPage = {
  effects: ArEffect[];
  total: number;
  page: number;
  limit: number;
  category: string | null;
  categories: string[];
  offline?: boolean;
};

export type ArEffectManifest = {
  id: string;
  name: string;
  category: string;
  kind: string;
  style: string;
  palette: string[];
  interactive?: boolean;
  version: number;
  engine?: { name?: string; version?: string; network?: string };
  render?: { kind?: string; style?: string; palette?: string[]; maxFaces?: number; targetFps?: number };
  performance?: { resolution?: string; maxFaces?: number; preferFrontCamera?: boolean };
  licence?: ArEffectLicence;
};

export type ArEffectDownloadResponse = {
  effect: ArEffect;
  manifest: ArEffectManifest;
  engine: { name: string; version: string; scriptUrl: string; networkUrl: string; licenceUrl?: string };
  licence?: ArEffectLicence;
};

export type ArEffectPackage = {
  effect: ArEffect;
  manifest: ArEffectManifest;
  engineScript: string;
  engineNetwork: string;
  cached: boolean;
};

type CachedArEffect = {
  effect: ArEffect;
  manifest: ArEffectManifest;
  cachedAt: number;
  bytes: number;
};

const CATALOGUE_KEY = 'esogram.arEffects.catalogue.v1';
const FAVOURITES_KEY = 'esogram.arEffects.favourites.v1';
const DOWNLOAD_INDEX_KEY = 'esogram.arEffects.downloads.v1';
const ENGINE_SCRIPT_WEB_KEY = 'esogram.arEffects.engine.script.v1';
const ENGINE_NETWORK_WEB_KEY = 'esogram.arEffects.engine.network.v1';
const MAX_ENGINE_SCRIPT_BYTES = 600 * 1024;
const MAX_ENGINE_NETWORK_BYTES = 2 * 1024 * 1024;

const memoryEffects = new Map<string, ArEffect>();
const memoryFavourites = new Set<string>();
let memoryFavouritesUid: string | null = null;
const memoryDownloads = new Map<string, CachedArEffect>();
const pendingDownloads = new Map<string, Promise<ArEffectPackage>>();
let memoryEngine: { script: string; network: string } | null = null;
let engineWritePromise: Promise<void> | null = null;


function absoluteApiUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function normalizeLicence(raw: unknown): ArEffectLicence {
  const value = (raw ?? {}) as Record<string, unknown>;
  return {
    name: typeof value.name === 'string' && value.name ? value.name : 'Esogram original procedural effect',
    redistribution: typeof value.redistribution === 'string' ? value.redistribution : undefined,
    commercialUse: typeof value.commercialUse === 'string' && value.commercialUse
      ? value.commercialUse
      : 'Allowed inside Esogram; no third-party model or texture is included.',
    attribution: typeof value.attribution === 'string' && value.attribution ? value.attribution : 'Esogram',
    sourceUrl: typeof value.sourceUrl === 'string' ? value.sourceUrl : undefined,
    attributionRequired: Boolean(value.attributionRequired),
  };
}

function normalizeEffect(raw: unknown): ArEffect | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!id || !name) return null;
  const palette = stringArray(value.palette);
  return {
    id,
    name,
    description: typeof value.description === 'string' ? value.description : '',
    category: typeof value.category === 'string' && value.category ? value.category : 'Trending',
    kind: typeof value.kind === 'string' && value.kind ? value.kind : 'hearts',
    style: typeof value.style === 'string' && value.style ? value.style : 'pulse',
    palette: palette.length ? palette : ['#ff2d95', '#00e5ff', '#ffffff'],
    tags: stringArray(value.tags),
    isNew: Boolean(value.isNew),
    trendingRank: Number.isFinite(Number(value.trendingRank)) ? Number(value.trendingRank) : 0,
    sortOrder: Number.isFinite(Number(value.sortOrder)) ? Number(value.sortOrder) : 0,
    version: Number.isFinite(Number(value.version)) ? Number(value.version) : 1,
    engine: typeof value.engine === 'string' ? value.engine : 'jeeliz-facefilter',
    engineVersion: typeof value.engineVersion === 'string' ? value.engineVersion : '3.4.3',
    interactive: Boolean(value.interactive),
    thumbnailUrl: absoluteApiUrl(typeof value.thumbnailUrl === 'string' ? value.thumbnailUrl : `/api/effects/${encodeURIComponent(id)}/thumbnail`),
    downloadUrl: typeof value.downloadUrl === 'string' ? value.downloadUrl : `/api/effects/${encodeURIComponent(id)}/download`,
    favourited: Boolean(value.favourited),
    licence: normalizeLicence(value.licence),
  };
}

function normalizeManifest(raw: unknown, fallback: ArEffect): ArEffectManifest {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const render = (value.render && typeof value.render === 'object' ? value.render : {}) as Record<string, unknown>;
  return {
    id: typeof value.id === 'string' ? value.id : fallback.id,
    name: typeof value.name === 'string' ? value.name : fallback.name,
    category: typeof value.category === 'string' ? value.category : fallback.category,
    kind: typeof value.kind === 'string' ? value.kind : fallback.kind,
    style: typeof value.style === 'string' ? value.style : fallback.style,
    palette: stringArray(value.palette).length ? stringArray(value.palette) : fallback.palette,
    interactive: Boolean(value.interactive ?? fallback.interactive),
    version: Number.isFinite(Number(value.version)) ? Number(value.version) : fallback.version,
    engine: value.engine && typeof value.engine === 'object' ? value.engine as ArEffectManifest['engine'] : undefined,
    render: {
      kind: typeof render.kind === 'string' ? render.kind : undefined,
      style: typeof render.style === 'string' ? render.style : undefined,
      palette: stringArray(render.palette).length ? stringArray(render.palette) : undefined,
      maxFaces: Number.isFinite(Number(render.maxFaces)) ? Number(render.maxFaces) : 1,
      targetFps: Number.isFinite(Number(render.targetFps)) ? Number(render.targetFps) : 30,
    },
    performance: value.performance && typeof value.performance === 'object' ? value.performance as ArEffectManifest['performance'] : undefined,
    licence: normalizeLicence(value.licence ?? fallback.licence),
  };
}

async function cacheCatalogue(effects: ArEffect[]) {
  for (const effect of effects) memoryEffects.set(effect.id, effect);
  try {
    await AsyncStorage.setItem(CATALOGUE_KEY, JSON.stringify(Array.from(memoryEffects.values())));
  } catch {
    // Memory cache still serves this session when device storage is full.
  }
}

async function readCachedCatalogue(): Promise<ArEffect[]> {
  if (memoryEffects.size) return Array.from(memoryEffects.values());
  try {
    const raw = await AsyncStorage.getItem(CATALOGUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const effects = parsed.map(normalizeEffect).filter((item): item is ArEffect => Boolean(item));
    for (const effect of effects) memoryEffects.set(effect.id, effect);
    return effects;
  } catch {
    return [];
  }
}

function filterCached(all: ArEffect[], category: string, search: string, page: number, limit: number): ArEffectPage {
  const needle = search.trim().toLowerCase();
  const filtered = all.filter((effect) => {
    if (category && effect.category !== category) return false;
    if (!needle) return true;
    return `${effect.name} ${effect.description} ${effect.category} ${effect.tags.join(' ')}`.toLowerCase().includes(needle);
  });
  const start = (page - 1) * limit;
  return {
    effects: filtered.slice(start, start + limit),
    total: filtered.length,
    page,
    limit,
    category: category || null,
    categories: [...AR_EFFECT_CATEGORY_NAMES],
    offline: true,
  };
}

function favouritesCacheKey(): string {
  return `${FAVOURITES_KEY}:${auth?.currentUser?.uid ?? 'signed-out'}`;
}

async function readFavouritesCache(): Promise<Set<string>> {
  const uid = auth?.currentUser?.uid ?? 'signed-out';
  if (memoryFavouritesUid !== uid) {
    memoryFavourites.clear();
    memoryFavouritesUid = uid;
  }
  if (memoryFavourites.size) return new Set(memoryFavourites);
  try {
    const raw = await AsyncStorage.getItem(favouritesCacheKey());
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) for (const id of parsed) if (typeof id === 'string') memoryFavourites.add(id);
  } catch { /* ignore */ }
  return new Set(memoryFavourites);
}

async function writeFavouritesCache(ids: Set<string>) {
  const uid = auth?.currentUser?.uid ?? 'signed-out';
  memoryFavouritesUid = uid;
  memoryFavourites.clear();
  for (const id of ids) memoryFavourites.add(id);
  for (const effect of memoryEffects.values()) effect.favourited = ids.has(effect.id);
  try {
    await AsyncStorage.setItem(favouritesCacheKey(), JSON.stringify(Array.from(ids)));
  } catch { /* cache best effort */ }
}

async function readDownloadIndex(): Promise<Map<string, CachedArEffect>> {
  if (memoryDownloads.size) return new Map(memoryDownloads);
  try {
    const raw = await AsyncStorage.getItem(DOWNLOAD_INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        const item = entry as Partial<CachedArEffect>;
        const effect = normalizeEffect(item.effect);
        const manifest = effect ? normalizeManifest(item.manifest, effect) : null;
        if (effect && manifest) memoryDownloads.set(effect.id, {
          effect,
          manifest,
          cachedAt: Number(item.cachedAt) || Date.now(),
          bytes: Number(item.bytes) || 0,
        });
      }
    }
  } catch { /* ignore */ }
  return new Map(memoryDownloads);
}

async function writeDownloadIndex(index: Map<string, CachedArEffect>) {
  memoryDownloads.clear();
  for (const [id, entry] of index) memoryDownloads.set(id, entry);
  try {
    await AsyncStorage.setItem(DOWNLOAD_INDEX_KEY, JSON.stringify(Array.from(index.values())));
  } catch {
    // Memory still serves the package until the app closes.
  }
}

async function nativeArDirectory(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return null;
    const dir = `${fs.documentDirectory}ar-effects/engine`;
    await fs.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    return dir;
  } catch {
    return null;
  }
}

async function writeEngineFiles(script: string, network: string) {
  memoryEngine = { script, network };
  if (Platform.OS === 'web') {
    try {
      await AsyncStorage.multiSet([[ENGINE_SCRIPT_WEB_KEY, script], [ENGINE_NETWORK_WEB_KEY, network]]);
    } catch { /* memory cache remains */ }
    return;
  }
  if (engineWritePromise) return engineWritePromise;
  engineWritePromise = (async () => {
    try {
      const fs = await import('expo-file-system/legacy');
      const dir = await nativeArDirectory();
      if (!dir) return;
      await fs.writeAsStringAsync(`${dir}/jeelizFaceFilter.js`, script);
      await fs.writeAsStringAsync(`${dir}/NN_4EXPR_1.json`, network);
    } catch {
      // The in-memory engine still works for this session.
    } finally {
      engineWritePromise = null;
    }
  })();
  return engineWritePromise;
}

async function readEngineFiles(): Promise<{ script: string; network: string } | null> {
  if (memoryEngine) return memoryEngine;
  if (Platform.OS === 'web') {
    try {
      const entries = await AsyncStorage.multiGet([ENGINE_SCRIPT_WEB_KEY, ENGINE_NETWORK_WEB_KEY]);
      const script = entries[0]?.[1] ?? '';
      const network = entries[1]?.[1] ?? '';
      if (script && network) {
        memoryEngine = { script, network };
        return memoryEngine;
      }
    } catch { /* ignore */ }
    return null;
  }
  try {
    const fs = await import('expo-file-system/legacy');
    const dir = await nativeArDirectory();
    if (!dir) return null;
    const script = await fs.readAsStringAsync(`${dir}/jeelizFaceFilter.js`);
    const network = await fs.readAsStringAsync(`${dir}/NN_4EXPR_1.json`);
    if (script && network) {
      memoryEngine = { script, network };
      return memoryEngine;
    }
  } catch { /* not downloaded yet */ }
  return null;
}

async function clearEngineFiles() {
  memoryEngine = null;
  if (Platform.OS === 'web') {
    await AsyncStorage.multiRemove([ENGINE_SCRIPT_WEB_KEY, ENGINE_NETWORK_WEB_KEY]).catch(() => {});
    return;
  }
  try {
    const fs = await import('expo-file-system/legacy');
    const dir = await nativeArDirectory();
    if (!dir) return;
    await fs.deleteAsync(`${dir}/jeelizFaceFilter.js`, { idempotent: true }).catch(() => {});
    await fs.deleteAsync(`${dir}/NN_4EXPR_1.json`, { idempotent: true }).catch(() => {});
  } catch { /* ignore */ }
}

/** Fetch one catalogue page; offline falls back to the last cached catalogue. */
export async function fetchArEffects(input: { category?: string; search?: string; page?: number; limit?: number } = {}): Promise<ArEffectPage> {
  const category = (input.category ?? '').trim().slice(0, 60);
  const search = (input.search ?? '').trim().slice(0, 80);
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const limit = Math.max(1, Math.min(60, Math.floor(input.limit ?? 24)));
  if (isApiConfigured) {
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (category) query.set('category', category);
      if (search) query.set('search', search);
      const body = await apiRequest<Record<string, unknown>>(`/api/effects?${query.toString()}`, {}, 12_000);
      const effects = Array.isArray(body.effects)
        ? body.effects.map(normalizeEffect).filter((item): item is ArEffect => Boolean(item))
        : [];
      if (effects.length || Number(body.total) === 0) {
        await cacheCatalogue(effects);
        return {
          effects,
          total: Number.isFinite(Number(body.total)) ? Number(body.total) : effects.length,
          page: Number.isFinite(Number(body.page)) ? Number(body.page) : page,
          limit: Number.isFinite(Number(body.limit)) ? Number(body.limit) : limit,
          category: typeof body.category === 'string' ? body.category : category || null,
          categories: Array.isArray(body.categories) ? body.categories.map(String) : [...AR_EFFECT_CATEGORY_NAMES],
        };
      }
    } catch {
      // Offline or Worker unavailable: use the device catalogue below.
    }
  }
  const cached = await readCachedCatalogue();
  if (cached.length) return filterCached(cached, category, search, page, limit);
  return {
    effects: [],
    total: 0,
    page,
    limit,
    category: category || null,
    categories: [...AR_EFFECT_CATEGORY_NAMES],
    offline: true,
  };
}

export async function fetchArEffectCategories(): Promise<ArEffectCategory[]> {
  if (isApiConfigured) {
    try {
      const body = await apiRequest<{ categories?: unknown }>('/api/effects/categories', {}, 10_000);
      if (Array.isArray(body.categories)) {
        const rows = body.categories
          .map((item) => {
            const value = item as { name?: unknown; count?: unknown };
            return typeof value.name === 'string' ? { name: value.name, count: Number(value.count) || 0 } : null;
          })
          .filter((item): item is ArEffectCategory => Boolean(item));
        if (rows.length) return rows;
      }
    } catch { /* fall through to static category list */ }
  }
  const cached = await readCachedCatalogue();
  return AR_EFFECT_CATEGORY_NAMES.map((name) => ({ name, count: cached.filter((effect) => effect.category === name).length }));
}

export async function fetchArEffectDetail(id: string): Promise<{ effect: ArEffect; manifest: ArEffectManifest }> {
  const body = await apiRequest<{ effect: unknown; manifest?: unknown }>(`/api/effects/${encodeURIComponent(id)}`, {}, 12_000);
  const effect = normalizeEffect(body.effect);
  if (!effect) throw new Error('That AR effect is not available.');
  return { effect, manifest: normalizeManifest(body.manifest, effect) };
}

export async function fetchArFavourites(): Promise<ArEffect[]> {
  const user = auth?.currentUser;
  if (!user) {
    memoryFavouritesUid = 'signed-out';
    memoryFavourites.clear();
    return [];
  }
  try {
    const body = await apiRequest<{ effects?: unknown }>('/api/effects/favorites', {}, 12_000);
    const effects = Array.isArray(body.effects)
      ? body.effects.map(normalizeEffect).filter((item): item is ArEffect => Boolean(item))
      : [];
    await writeFavouritesCache(new Set(effects.map((effect) => effect.id)));
    return effects;
  } catch {
    const ids = await readFavouritesCache();
    const catalogue = await readCachedCatalogue();
    return catalogue.filter((effect) => ids.has(effect.id)).map((effect) => ({ ...effect, favourited: true }));
  }
}

export async function getFavouriteArEffectIds(): Promise<string[]> {
  const user = auth?.currentUser;
  if (!user) return [];
  const cached = await readFavouritesCache();
  if (cached.size) return Array.from(cached);
  const effects = await fetchArFavourites();
  return effects.map((effect) => effect.id);
}

/** Persist one favourite for the signed-in user. The Worker enforces ownership. */
export async function setArEffectFavourite(effectId: string, favourite: boolean): Promise<void> {
  if (!auth?.currentUser) throw new Error('Sign in to save favourite effects.');
  await apiRequest(`/api/effects/${encodeURIComponent(effectId)}/favourite`, {
    method: favourite ? 'POST' : 'DELETE',
  }, 15_000, false, true);
  const ids = await readFavouritesCache();
  if (favourite) ids.add(effectId);
  else ids.delete(effectId);
  await writeFavouritesCache(ids);
  const effect = memoryEffects.get(effectId);
  if (effect) effect.favourited = favourite;
}

/** Fetch a small text asset from the Worker/R2 with a timeout. */
async function fetchTextAsset(path: string, maxBytes: number): Promise<string> {
  const url = absoluteApiUrl(path);
  if (!url) throw new Error('The effect server is not configured.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { accept: '*/*' } });
    if (!response.ok) {
      const details = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      throw new Error(details?.error?.message || `Effect asset download failed (${response.status}).`);
    }
    const text = await response.text();
    if (!text || text.length > maxBytes) throw new Error('The effect asset is empty or too large.');
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('The effect download took too long. Try again.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Download one effect and its shared tracker files on first use. */
export async function downloadArEffect(effect: Pick<ArEffect, 'id' | 'name'>): Promise<ArEffectPackage> {
  const cached = await loadArEffectPackage(effect.id);
  if (cached) return cached;
  const pending = pendingDownloads.get(effect.id);
  if (pending) return pending;
  if (!isApiConfigured) throw new Error('The effects server is not configured.');
  const task = (async (): Promise<ArEffectPackage> => {
    const response = await apiRequest<ArEffectDownloadResponse>(
      `/api/effects/${encodeURIComponent(effect.id)}/download?platform=${encodeURIComponent(Platform.OS)}`,
      {}, 20_000,
    );
    const downloadedEffect = normalizeEffect(response.effect);
    if (!downloadedEffect) throw new Error('The effect details were incomplete.');
    const manifest = normalizeManifest(response.manifest, downloadedEffect);
    let engine = await readEngineFiles();
    if (!engine) {
      const [script, network] = await Promise.all([
        fetchTextAsset(response.engine?.scriptUrl ?? '/api/effects/engine/jeelizFaceFilter.js', MAX_ENGINE_SCRIPT_BYTES),
        fetchTextAsset(response.engine?.networkUrl ?? '/api/effects/engine/NN_4EXPR_1.json', MAX_ENGINE_NETWORK_BYTES),
      ]);
      try {
        JSON.parse(network);
      } catch {
        throw new Error('The face tracking model is not valid.');
      }
      if (!script.includes('JEELIZFACEFILTER')) throw new Error('The face tracking script is not valid.');
      await writeEngineFiles(script, network);
      engine = { script, network };
    }
    const index = await readDownloadIndex();
    const entry: CachedArEffect = {
      effect: { ...downloadedEffect, favourited: downloadedEffect.favourited || memoryFavourites.has(downloadedEffect.id) },
      manifest,
      cachedAt: Date.now(),
      bytes: engine.script.length + engine.network.length + JSON.stringify(manifest).length,
    };
    index.set(downloadedEffect.id, entry);
    await writeDownloadIndex(index);
    memoryEffects.set(downloadedEffect.id, entry.effect);
    return {
      effect: entry.effect,
      manifest,
      engineScript: engine.script,
      engineNetwork: engine.network,
      cached: false,
    };
  })();
  pendingDownloads.set(effect.id, task);
  try {
    return await task;
  } finally {
    pendingDownloads.delete(effect.id);
  }
}

/** Read a downloaded effect without any network request. */
export async function loadArEffectPackage(id: string): Promise<ArEffectPackage | null> {
  const index = await readDownloadIndex();
  const entry = index.get(id);
  if (!entry) return null;
  const engine = await readEngineFiles();
  if (!engine) return null;
  return {
    effect: entry.effect,
    manifest: entry.manifest,
    engineScript: engine.script,
    engineNetwork: engine.network,
    cached: true,
  };
}

export async function isArEffectDownloaded(id: string): Promise<boolean> {
  const index = await readDownloadIndex();
  return index.has(id);
}

export async function listDownloadedArEffects(): Promise<ArEffect[]> {
  const index = await readDownloadIndex();
  return Array.from(index.values())
    .sort((a, b) => b.cachedAt - a.cachedAt)
    .map((entry) => ({ ...entry.effect, favourited: memoryFavourites.has(entry.effect.id) || entry.effect.favourited }));
}

/** Remove an offline effect and the shared tracker files when none remain. */
export async function removeDownloadedArEffect(id: string): Promise<void> {
  const index = await readDownloadIndex();
  if (!index.delete(id)) return;
  await writeDownloadIndex(index);
  if (index.size === 0) await clearEngineFiles();
}

/** Test helper: drop in-memory state so storage can be re-read. */
export function resetArEffectsMemoryForTests() {
  memoryEffects.clear();
  memoryFavourites.clear();
  memoryFavouritesUid = null;
  memoryDownloads.clear();
  memoryEngine = null;
  engineWritePromise = null;
  pendingDownloads.clear();
}
