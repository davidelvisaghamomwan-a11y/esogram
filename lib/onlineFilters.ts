/**
 * PhotDev Online Filter Catalogue client.
 *
 * The app never calls PhotDev directly and never holds a Cloudflare secret.
 * The Worker caches the catalogue in D1, validates PhotDev answers, and bakes
 * approved LUTs into R2. Devices cache downloaded .cube files locally so a
 * filter that was used once keeps working offline.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { API_BASE_URL, isApiConfigured } from './config';
import { apiRequest } from './api';
import { parseCubeLut, cubePreviewLook, type ParsedCube } from '@/src/utils/lut';
import type { LookParams } from '@/src/utils/filters';

export type OnlineFilterLicence = {
  name: string;
  redistribution: 'approved' | 'review_required';
  commercialUse: string;
  attribution: string;
  sourceUrl?: string;
  attributionRequired?: boolean;
};

export type OnlineFilter = {
  id: string;
  name: string;
  maker: string;
  medium: string;
  category: string;
  source: string;
  sourceUrl?: string;
  previewUrl: string | null;
  variants: number;
  lutUrl: string;
  licence: OnlineFilterLicence;
};

export type OnlineFilterPage = {
  filters: OnlineFilter[];
  total: number;
  page: number;
  limit: number;
  categories: string[];
  sources?: string[];
  makers: string[];
  offline?: boolean;
};

export type CachedLut = { text: string; parsed: ParsedCube; cached: boolean };
export type OnlineLook = {
  look: LookParams;
  tint: { color: string; opacity: number } | null;
  matrix: number[];
  swatch: string[];
};

const CATALOGUE_KEY = 'esogram.onlineFilters.catalogue.v2';
const LUT_PREFIX = 'esogram.onlineFilters.lut.v2:';
const MAX_LUT_BYTES = 14 * 1024 * 1024;
const memoryLuts = new Map<string, CachedLut>();
const memoryCatalogue = new Map<string, OnlineFilter>();

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

function normalizeFilter(raw: unknown): OnlineFilter | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!id || !name) return null;
  const licenceRaw = (value.licence ?? {}) as Record<string, unknown>;
  const licenceName = typeof licenceRaw.name === 'string' ? licenceRaw.name : 'PhotDev API terms';
  const redistribution = licenceRaw.redistribution === 'approved' ? 'approved' : 'review_required';
  return {
    id,
    name,
    maker: typeof value.maker === 'string' ? value.maker : '',
    medium: typeof value.medium === 'string' ? value.medium : '',
    category: typeof value.category === 'string' ? value.category : 'Other',
    source: typeof value.source === 'string' && value.source ? value.source : 'photdev',
    sourceUrl: typeof value.sourceUrl === 'string' ? value.sourceUrl : undefined,
    previewUrl: typeof value.previewUrl === 'string' && value.previewUrl ? value.previewUrl : null,
    variants: typeof value.variants === 'number' && Number.isFinite(value.variants) ? value.variants : 1,
    lutUrl: typeof value.lutUrl === 'string' && value.lutUrl
      ? value.lutUrl
      : `/api/online-filters/${encodeURIComponent(id)}/lut`,
    licence: {
      name: licenceName,
      redistribution,
      commercialUse: typeof licenceRaw.commercialUse === 'string' ? licenceRaw.commercialUse : 'Check before commercial use',
      attribution: typeof licenceRaw.attribution === 'string' ? licenceRaw.attribution : 'PhotDev',
      sourceUrl: typeof licenceRaw.sourceUrl === 'string' ? licenceRaw.sourceUrl : undefined,
      attributionRequired: Boolean(licenceRaw.attributionRequired),
    },
  };
}

async function cacheCatalogue(filters: OnlineFilter[]) {
  for (const filter of filters) memoryCatalogue.set(filter.id, filter);
  const merged = Array.from(memoryCatalogue.values());
  try {
    await AsyncStorage.setItem(CATALOGUE_KEY, JSON.stringify(merged));
  } catch {
    // Memory cache still serves this session when device storage is full.
  }
}

async function readCachedCatalogue(): Promise<OnlineFilter[]> {
  if (memoryCatalogue.size) return Array.from(memoryCatalogue.values());
  try {
    const raw = await AsyncStorage.getItem(CATALOGUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const filters = parsed.map(normalizeFilter).filter((item): item is OnlineFilter => Boolean(item));
    for (const filter of filters) memoryCatalogue.set(filter.id, filter);
    return filters;
  } catch {
    return [];
  }
}

function filterCached(all: OnlineFilter[], search: string, category: string, page: number, limit: number): OnlineFilterPage {
  const needle = search.trim().toLowerCase();
  const filtered = all.filter((item) => {
    if (category && item.category !== category) return false;
    if (!needle) return true;
    return `${item.name} ${item.maker} ${item.medium} ${item.category}`.toLowerCase().includes(needle);
  });
  const start = (page - 1) * limit;
  return {
    filters: filtered.slice(start, start + limit),
    total: filtered.length,
    page,
    limit,
    categories: Array.from(new Set(all.map((item) => item.category))).sort(),
    makers: Array.from(new Set(all.map((item) => item.maker).filter(Boolean))).sort(),
    offline: true,
  };
}

/** Catalogue page from the Worker; falls back to the last cached catalogue offline. */
export async function fetchOnlineFilters(input: { search?: string; category?: string; page?: number; limit?: number; source?: string } = {}): Promise<OnlineFilterPage> {
  const search = (input.search ?? '').trim().slice(0, 80);
  const category = (input.category ?? '').trim().slice(0, 60);
  const source = (input.source ?? '').trim().slice(0, 40);
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const limit = Math.max(1, Math.min(48, Math.floor(input.limit ?? 24)));
  if (isApiConfigured) {
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (search) query.set('search', search);
      if (category) query.set('category', category);
      if (source) query.set('source', source);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        const response = await fetch(`${API_BASE_URL}/api/online-filters?${query.toString()}`, { signal: controller.signal });
        if (response.ok) {
          const body = await response.json() as Record<string, unknown>;
          const filters = Array.isArray(body.filters)
            ? body.filters.map(normalizeFilter).filter((item): item is OnlineFilter => Boolean(item))
            : [];
          if (filters.length || Number(body.total) === 0) {
            await cacheCatalogue(filters);
            return {
              filters,
              total: Number.isFinite(Number(body.total)) ? Number(body.total) : filters.length,
              page: Number.isFinite(Number(body.page)) ? Number(body.page) : page,
              limit: Number.isFinite(Number(body.limit)) ? Number(body.limit) : limit,
              categories: Array.isArray(body.categories) ? body.categories.map(String) : [],
              sources: Array.isArray(body.sources) ? body.sources.map(String) : [],
              makers: Array.isArray(body.makers) ? body.makers.map(String) : [],
            };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Offline or a Worker outage: use the device catalogue below.
    }
  }
  const cached = await readCachedCatalogue();
  if (cached.length) return filterCached(cached, search, category, page, limit);
  throw new Error('Online filters are not available right now. Check your connection and try again.');
}

async function nativeLutPath(id: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return null;
    const dir = `${fs.documentDirectory}online-filters`;
    await fs.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    return `${dir}/${id.replace(/[^a-zA-Z0-9_-]/g, '_')}.cube`;
  } catch {
    return null;
  }
}

async function readCachedLut(id: string): Promise<CachedLut | null> {
  const memory = memoryLuts.get(id);
  if (memory) return { ...memory, cached: true };
  let text = '';
  try {
    const path = await nativeLutPath(id);
    if (path) {
      const fs = await import('expo-file-system/legacy');
      const info = await fs.getInfoAsync(path);
      if (info.exists) text = await fs.readAsStringAsync(path);
    } else {
      text = (await AsyncStorage.getItem(`${LUT_PREFIX}${id}`)) ?? '';
    }
  } catch {
    text = '';
  }
  if (!text) return null;
  const parsed = parseCubeLut(text);
  if (!parsed) return null;
  const value = { text, parsed, cached: true };
  memoryLuts.set(id, value);
  return value;
}

async function writeCachedLut(id: string, value: CachedLut) {
  memoryLuts.set(id, value);
  try {
    const path = await nativeLutPath(id);
    if (path) {
      const fs = await import('expo-file-system/legacy');
      await fs.writeAsStringAsync(path, value.text);
    } else if (Platform.OS === 'web') {
      await AsyncStorage.setItem(`${LUT_PREFIX}${id}`, value.text);
    }
  } catch {
    // A full or read-only cache must not stop the filter from working this session.
  }
}

/** Download one .cube file only when the user selects it, then cache it on device. */
export async function downloadOnlineFilterLut(filter: Pick<OnlineFilter, 'id' | 'lutUrl'>): Promise<CachedLut> {
  const cached = await readCachedLut(filter.id);
  if (cached) return cached;
  if (!isApiConfigured) throw new Error('The filter server is not configured.');
  const url = `${API_BASE_URL}/api/online-filters/${encodeURIComponent(filter.id)}/lut`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { accept: 'text/plain' } });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      throw new Error(body?.error?.message || `Filter download failed (${response.status}).`);
    }
    const text = await response.text();
    if (!text || text.length > MAX_LUT_BYTES) throw new Error('The filter file is empty or too large.');
    const parsed = parseCubeLut(text);
    if (!parsed) throw new Error('The filter file is not a valid .cube LUT.');
    const value = { text, parsed, cached: false };
    await writeCachedLut(filter.id, value);
    return value;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('The filter download took too long. Try again.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Read a previously downloaded LUT without network access. */
export async function getCachedOnlineFilterLut(id: string): Promise<CachedLut | null> {
  return readCachedLut(id);
}

export async function listCachedOnlineFilterIds(): Promise<string[]> {
  const ids = new Set(memoryLuts.keys());
  try {
    const keys = await AsyncStorage.getAllKeys();
    for (const key of keys) if (key.startsWith(LUT_PREFIX)) ids.add(key.slice(LUT_PREFIX.length));
  } catch { /* Native files remain in memory for this session. */ }
  return Array.from(ids);
}

/* -------------------------------------------------------------------------- */
/* .cube sampling and the existing editor look / matrix pipelines             */
/* -------------------------------------------------------------------------- */

function sampleCube(parsed: ParsedCube, r: number, g: number, b: number): [number, number, number] {
  const { size, rows } = parsed;
  const max = size - 1;
  const ir = Math.round(clamp(r, 0, 1) * max);
  const ig = Math.round(clamp(g, 0, 1) * max);
  const ib = Math.round(clamp(b, 0, 1) * max);
  return rows[Math.min(rows.length - 1, ir + ig * size + ib * size * size)] ?? [r, g, b];
}

function hex(value: number): string {
  return Math.round(clamp(value, 0, 1) * 255).toString(16).padStart(2, '0');
}

/** Fit a 3x4 affine RGB matrix, then blend it with identity for 0-100% strength. */
export function cubeToColorMatrix(parsed: ParsedCube, intensity: number): number[] {
  const k = clamp(intensity, 0, 100) / 100;
  const identity = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
  if (k <= 0) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const { size, rows } = parsed;
  const max = size - 1;
  // Normal equations for each output channel: solve (X^T X) c = X^T y.
  const ata = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  const aty = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
  const stride = Math.max(1, Math.floor(rows.length / 4096));
  let samples = 0;
  for (let index = 0; index < rows.length; index += stride) {
    const b = Math.floor(index / (size * size));
    const g = Math.floor((index / size) % size);
    const r = index % size;
    const x = [r / max, g / max, b / max, 1];
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) ata[row][col] += x[row] * x[col];
      for (let channel = 0; channel < 3; channel += 1) aty[channel][row] += x[row] * rows[index][channel];
    }
    samples += 1;
  }
  if (!samples) return identity.flatMap((row, r) => row.map((value, c) => c === r ? 1 : 0)).concat([0, 0, 0, 1]);
  // Small ridge term keeps flat or grayscale LUTs solvable.
  for (let i = 0; i < 4; i += 1) ata[i][i] += 1e-6;
  const solve = (rhs: number[]) => {
    const matrix = ata.map((row, i) => [...row, rhs[i]]);
    for (let col = 0; col < 4; col += 1) {
      let pivot = col;
      for (let row = col + 1; row < 4; row += 1) if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) pivot = row;
      [matrix[col], matrix[pivot]] = [matrix[pivot], matrix[col]];
      const divisor = matrix[col][col] || 1e-9;
      for (let j = col; j <= 4; j += 1) matrix[col][j] /= divisor;
      for (let row = 0; row < 4; row += 1) {
        if (row === col) continue;
        const factor = matrix[row][col];
        for (let j = col; j <= 4; j += 1) matrix[row][j] -= factor * matrix[col][j];
      }
    }
    return matrix.map((row) => row[4]);
  };
  const coeffs = [0, 1, 2].map((channel) => solve(aty[channel]).map((value, i) => {
    const blended = identity[channel][i] * (1 - k) + value * k;
    return Number.isFinite(blended) ? clamp(blended, -4, 4) : identity[channel][i];
  }));
  // Media3 column-major RGBA matrix.
  return [
    coeffs[0][0], coeffs[1][0], coeffs[2][0], 0,
    coeffs[0][1], coeffs[1][1], coeffs[2][1], 0,
    coeffs[0][2], coeffs[1][2], coeffs[2][2], 0,
    coeffs[0][3], coeffs[1][3], coeffs[2][3], 1,
  ];
}

/** A live-preview look for the existing CSS/RN filter pipeline plus a tint layer. */
export function cubeToOnlineLook(parsed: ParsedCube, intensity: number): OnlineLook {
  const k = clamp(intensity, 0, 100) / 100;
  const black = sampleCube(parsed, 0, 0, 0);
  const white = sampleCube(parsed, 1, 1, 1);
  const avg = (color: [number, number, number]) => (color[0] + color[1] + color[2]) / 3;
  const contrast = clamp(avg(white) - avg(black), 0.25, 2.4);
  const brightness = clamp(((avg(white) + avg(black)) / 2) * 2, 0.25, 2.4);
  const chroma = (color: [number, number, number]) => Math.max(...color) - Math.min(...color);
  const sat = (chroma(sampleCube(parsed, 1, 0, 0)) + chroma(sampleCube(parsed, 0, 1, 0)) + chroma(sampleCube(parsed, 0, 0, 1))) / 3;
  const saturation = clamp(sat, 0, 2.4);
  const preview = cubePreviewLook(parsed);
  return {
    look: {
      brightness: 1 + (brightness - 1) * k,
      contrast: 1 + (contrast - 1) * k,
      saturation: 1 + (saturation - 1) * k,
      warmth: 0,
      fade: 0,
    },
    tint: k > 0 ? { color: preview.tint, opacity: preview.opacity * k } : null,
    matrix: cubeToColorMatrix(parsed, intensity),
    swatch: [
      `#${sampleCube(parsed, 0.12, 0.12, 0.12).map(hex).join('')}`,
      `#${sampleCube(parsed, 0.5, 0.5, 0.5).map(hex).join('')}`,
      `#${sampleCube(parsed, 0.88, 0.88, 0.88).map(hex).join('')}`,
    ],
  };
}

/** Preview gradient from shadows, midtones and highlights of a downloaded LUT. */
export function cubeSwatch(parsed: ParsedCube): string[] {
  return cubeToOnlineLook(parsed, 100).swatch;
}

/** Absolute or relative URL for a cached preview image. */
export function onlineFilterPreviewUri(filter: Pick<OnlineFilter, 'previewUrl'>): string | null {
  if (!filter.previewUrl) return null;
  return /^https?:\/\//i.test(filter.previewUrl) ? filter.previewUrl : `${API_BASE_URL}${filter.previewUrl}`;
}

/* -------------------------------------------------------------------------- */
/* Cached thumbnail looks                                                     */
/* -------------------------------------------------------------------------- */

const THUMB_LOOK_PREFIX = 'esogram.onlineFilters.thumbLook.v1:';
const memoryLooks = new Map<string, OnlineLook>();
const pendingLooks = new Map<string, Promise<OnlineLook | null>>();
const THUMB_LOOK_CONCURRENCY = 3;
const thumbQueue: (() => void)[] = [];
let activeThumbLoads = 0;

function normalizeStoredLook(raw: unknown): OnlineLook | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<OnlineLook>;
  if (!value.look || !Array.isArray(value.matrix) || !Array.isArray(value.swatch)) return null;
  return value as OnlineLook;
}

async function cacheOnlineFilterLook(id: string, look: OnlineLook) {
  memoryLooks.set(id, look);
  try {
    await AsyncStorage.setItem(`${THUMB_LOOK_PREFIX}${id}`, JSON.stringify(look));
  } catch {
    // Memory cache still serves this session when device storage is full.
  }
}

/** Read one generated LUT look without touching the network or recomputing the LUT. */
export async function getCachedOnlineFilterLook(id: string): Promise<OnlineLook | null> {
  const memory = memoryLooks.get(id);
  if (memory) return memory;
  try {
    const raw = await AsyncStorage.getItem(`${THUMB_LOOK_PREFIX}${id}`);
    const parsed = raw ? normalizeStoredLook(JSON.parse(raw)) : null;
    if (parsed) memoryLooks.set(id, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function runThumbLoad<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeThumbLoads += 1;
      task().then(resolve, reject).finally(() => {
        activeThumbLoads -= 1;
        const next = thumbQueue.shift();
        if (next) next();
      });
    };
    if (activeThumbLoads < THUMB_LOOK_CONCURRENCY) start();
    else thumbQueue.push(start);
  });
}

/** Compute one thumbnail look lazily from its LUT, then cache it for offline scrolling. */
export async function loadOnlineFilterLook(filter: Pick<OnlineFilter, 'id' | 'lutUrl'>): Promise<OnlineLook | null> {
  const cached = await getCachedOnlineFilterLook(filter.id);
  if (cached) return cached;
  const pending = pendingLooks.get(filter.id);
  if (pending) return pending;
  const task = runThumbLoad(async () => {
    const already = await getCachedOnlineFilterLook(filter.id);
    if (already) return already;
    const lut = (await getCachedOnlineFilterLut(filter.id)) ?? (await downloadOnlineFilterLut(filter));
    if (!lut) return null;
    const look = cubeToOnlineLook(lut.parsed, 100);
    await cacheOnlineFilterLook(filter.id, look);
    return look;
  }).finally(() => { pendingLooks.delete(filter.id); });
  pendingLooks.set(filter.id, task);
  return task;
}

function normalizeFilterList(raw: unknown): OnlineFilter[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeFilter).filter((item): item is OnlineFilter => Boolean(item));
}

/** Favourites follow the signed-in account; offline or signed out returns an empty list. */
export async function fetchOnlineFilterFavorites(): Promise<OnlineFilter[]> {
  if (!isApiConfigured) return [];
  try {
    const data = await apiRequest<{ filters?: unknown }>('/api/online-filters/favorites');
    return normalizeFilterList(data?.filters);
  } catch {
    return [];
  }
}

export async function addOnlineFilterFavorite(filterId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest('/api/online-filters/favorite', { method: 'POST', body: JSON.stringify({ filterId }) });
    return true;
  } catch {
    return false;
  }
}

export async function removeOnlineFilterFavorite(filterId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest(`/api/online-filters/favorite/${encodeURIComponent(filterId)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

export async function fetchOnlineFilterRecent(): Promise<OnlineFilter[]> {
  if (!isApiConfigured) return [];
  try {
    const data = await apiRequest<{ filters?: unknown }>('/api/online-filters/recent');
    return normalizeFilterList(data?.filters);
  } catch {
    return [];
  }
}

export async function addOnlineFilterRecent(filterId: string): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest('/api/online-filters/recent', { method: 'POST', body: JSON.stringify({ filterId }) });
    return true;
  } catch {
    return false;
  }
}

/** True when the file is a supported 3D .cube LUT (used by tests and callers). */
export function isValidOnlineLutText(text: string): boolean {
  if (!text || text.length > MAX_LUT_BYTES) return false;
  const parsed = parseCubeLut(text);
  return Boolean(parsed && parsed.size >= 17 && parsed.size <= 65);
}
