/**
 * Durable, tiny resume state for long background pauses and process death.
 *
 * Only strings, numbers, booleans and small JSON objects belong here. Pictures,
 * videos, base64 data URLs and large blobs are rejected so Android's saved
 * instance state and AsyncStorage never carry a bitmap or a huge draft.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const RESUME_STATE_KEY = 'esogram.resume.state.v1';
export const RESUME_STATE_VERSION = 1;
/** Far below Android's binder/instance-state limit; no media belongs here. */
export const RESUME_STATE_MAX_CHARS = 192_000;

export type ResumeFeedState = {
  offset?: number;
  postId?: string | null;
};

export type ResumeRouteState = {
  path: string;
  at?: number;
};

export type ResumeCropState = {
  uri: string;
  shape?: string;
  zoom?: number;
  offsetX?: number;
  offsetY?: number;
};

export type ResumeState = {
  version: number;
  updatedAt: number;
  feed?: ResumeFeedState;
  route?: ResumeRouteState;
  crop?: ResumeCropState;
  picker?: Record<string, unknown>;
  postDraft?: Record<string, unknown>;
  dmDraft?: { threadId: string; text: string };
  editor?: { owner?: string; at?: number };
};

const emptyState = (): ResumeState => ({
  version: RESUME_STATE_VERSION,
  updatedAt: 0,
});

let state: ResumeState = emptyState();
let loaded = false;
// Sections deliberately changed after hydration; they win over an older disk copy.
const explicitKeys = new Set<keyof ResumeState>();
let loading: Promise<ResumeState> | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let writeTail: Promise<void> = Promise.resolve();

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Reject inline media and oversized payloads before they reach disk. */
export function isResumeValueSafe(value: unknown): boolean {
  let serialized: string;
  try {
    serialized = JSON.stringify(value ?? null);
  } catch {
    return false;
  }
  if (typeof serialized !== 'string') return false;
  if (serialized.length > RESUME_STATE_MAX_CHARS) return false;
  if (/data:(?:image|video|audio|application)\//i.test(serialized)) return false;
  if (/(?:base64,)[A-Za-z0-9+/=]{200,}/.test(serialized)) return false;
  return true;
}

/** Validate data read from disk so one corrupt section cannot crash startup. */
export function normalizeResumeState(raw: unknown): ResumeState {
  if (!isPlainRecord(raw) || !isResumeValueSafe(raw)) return emptyState();
  const next = emptyState();
  next.updatedAt = typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
  if (isPlainRecord(raw.feed)) {
    const offset = Number(raw.feed.offset);
    next.feed = {
      offset: Number.isFinite(offset) && offset > 0 ? offset : 0,
      postId: typeof raw.feed.postId === 'string' ? raw.feed.postId : null,
    };
  }
  if (isPlainRecord(raw.route) && typeof raw.route.path === 'string' && raw.route.path.startsWith('/')) {
    next.route = {
      path: raw.route.path.slice(0, 500),
      at: typeof raw.route.at === 'number' ? raw.route.at : undefined,
    };
  }
  if (isPlainRecord(raw.crop) && typeof raw.crop.uri === 'string' && raw.crop.uri && !/^data:/i.test(raw.crop.uri)) {
    next.crop = {
      uri: raw.crop.uri,
      shape: typeof raw.crop.shape === 'string' ? raw.crop.shape : undefined,
      zoom: Number.isFinite(Number(raw.crop.zoom)) ? Number(raw.crop.zoom) : undefined,
      offsetX: Number.isFinite(Number(raw.crop.offsetX)) ? Number(raw.crop.offsetX) : undefined,
      offsetY: Number.isFinite(Number(raw.crop.offsetY)) ? Number(raw.crop.offsetY) : undefined,
    };
  }
  if (isPlainRecord(raw.picker)) next.picker = raw.picker;
  if (isPlainRecord(raw.postDraft)) next.postDraft = raw.postDraft;
  if (isPlainRecord(raw.dmDraft) && typeof raw.dmDraft.threadId === 'string' && typeof raw.dmDraft.text === 'string') {
    next.dmDraft = { threadId: raw.dmDraft.threadId, text: raw.dmDraft.text.slice(0, 20_000) };
  }
  if (isPlainRecord(raw.editor)) next.editor = raw.editor as ResumeState['editor'];
  return next;
}

async function writeNow(): Promise<void> {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  const payload = JSON.stringify({ ...state, version: RESUME_STATE_VERSION });
  if (!isResumeValueSafe(payload)) return;
  const write = writeTail.then(() => AsyncStorage.setItem(RESUME_STATE_KEY, payload));
  writeTail = write.catch(() => {});
  await write.catch(() => {});
}

function scheduleWrite() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    void writeNow();
  }, 180);
}

/** Load the saved section once. Safe to call from multiple screens. */
export function hydrateResumeState(): Promise<ResumeState> {
  if (loaded) return Promise.resolve(state);
  if (loading) return loading;
  loading = (async () => {
    try {
      const raw = await AsyncStorage.getItem(RESUME_STATE_KEY);
      if (raw && raw.length <= RESUME_STATE_MAX_CHARS) {
        const parsed: unknown = JSON.parse(raw);
        const stored = normalizeResumeState(parsed);
        // Disk state wins over pre-hydration screen defaults (crop, route, feed).
        // Only sections deliberately saved after hydration override the disk.
        const merged: ResumeState = { ...stored };
        for (const key of explicitKeys) {
          (merged as Record<string, unknown>)[key] = state[key];
        }
        state = { ...merged, version: RESUME_STATE_VERSION, updatedAt: Math.max(stored.updatedAt, state.updatedAt) };
        explicitKeys.clear();
      }
    } catch {
      // Unreadable state starts empty; never block resume.
    } finally {
      loaded = true;
      loading = null;
    }
    return state;
  })();
  return loading;
}

/** In-memory snapshot after hydrate (or the last saved section before hydrate). */
export function getResumeState(): ResumeState {
  return state;
}

export function getResumeSection<K extends keyof ResumeState>(key: K): ResumeState[K] {
  return state[key];
}

export function saveResumeSection<K extends keyof ResumeState>(key: K, value: ResumeState[K]): boolean {
  if (!isResumeValueSafe(value)) return false;
  if (loaded) explicitKeys.add(key);
  state = { ...state, [key]: value, version: RESUME_STATE_VERSION, updatedAt: Date.now() };
  scheduleWrite();
  return true;
}

export function clearResumeSection(key: keyof ResumeState): void {
  if (key === 'version' || key === 'updatedAt') return;
  const next = { ...state };
  delete next[key];
  state = { ...next, updatedAt: Date.now() };
  scheduleWrite();
}

/** Write immediately when the app goes to the background or before a kill. */
export function flushResumeState(): Promise<void> {
  return writeNow();
}

export function shouldUseLongResume(backgroundMs: number | null | undefined): boolean {
  return typeof backgroundMs === 'number' && Number.isFinite(backgroundMs) && backgroundMs >= 60_000;
}

export function resumeBackgroundBucket(backgroundMs: number | null | undefined): string {
  if (typeof backgroundMs !== 'number' || !Number.isFinite(backgroundMs) || backgroundMs < 0) return 'unknown';
  if (backgroundMs < 5_000) return '<5s';
  if (backgroundMs <= 30_000) return '5-30s';
  if (backgroundMs <= 60_000) return '30-60s';
  if (backgroundMs < 5 * 60_000) return '1-5min';
  if (backgroundMs < 15 * 60_000) return '5-15min';
  return '15min+';
}

/** Test hook: reset the in-memory cache without touching AsyncStorage. */
export function resetResumeStateForTests() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
  state = emptyState();
  loaded = false;
  loading = null;
  explicitKeys.clear();
}
