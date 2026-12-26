/**
 * Launch cleanup for transient UI, route and draft state.
 *
 * Legacy route snapshots and transient picks are always cleared. A recent
 * background screen snapshot may reopen only after session verification, and
 * an app version/build change clears that snapshot too. Auth session tokens
 * and user preferences (language, theme, account settings) stay untouched.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

export const APP_BUILD_STORAGE_KEY = 'esogram.launch.build.v1';
/** Legacy route/feed/crop/picker/postDraft/editor snapshot. Never restored. */
export const LEGACY_RESUME_STATE_KEY = 'esogram.resume.state.v1';
/** Legacy media picker snapshot. Never restored. */
export const LEGACY_MEDIA_PICKER_KEY = 'esogram.media-picker.v1';
export const CREATE_DRAFTS_KEY = 'instaclone.create.drafts.v1';
export const EDITOR_DRAFTS_KEY = 'esogram.editor.drafts.v1';
export const DM_DRAFTS_KEY = 'esogram.dm.drafts.v1';
export const STORY_STORE_KEY = 'instaclone.stories.v1';
export const SHARED_EDITOR_DRAFT_PREFIX = 'esogram.shared-editor-draft.v1.';
/** Background screen snapshot restored after a process kill on the same build. */
export const BACKGROUND_RESUME_KEY = 'esogram.background.resume.v1';

const ALWAYS_CLEAR_KEYS = [LEGACY_RESUME_STATE_KEY, LEGACY_MEDIA_PICKER_KEY];
const VERSION_CLEAR_KEYS = [
  BACKGROUND_RESUME_KEY,
  LEGACY_RESUME_STATE_KEY,
  LEGACY_MEDIA_PICKER_KEY,
  CREATE_DRAFTS_KEY,
  EDITOR_DRAFTS_KEY,
  DM_DRAFTS_KEY,
];

export type LaunchStorage = Pick<
  typeof AsyncStorage,
  'getItem' | 'setItem' | 'removeItem' | 'getAllKeys'
>;

export function currentAppVersion(): string {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const build =
    Constants.nativeBuildVersion ??
    String(Constants.expoConfig?.android?.versionCode ?? Constants.expoConfig?.ios?.buildNumber ?? '');
  return build ? `${version} (${build})` : version;
}

/** Draft keys that are dropped when the installed build changes. */
export function isTransientDraftKey(key: string): boolean {
  return VERSION_CLEAR_KEYS.includes(key) || key.startsWith(SHARED_EDITOR_DRAFT_PREFIX);
}

async function clearStoryDrafts(storage: LaunchStorage): Promise<void> {
  try {
    const raw = await storage.getItem(STORY_STORE_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    const record = parsed as Record<string, unknown>;
    if (!Array.isArray(record.drafts) || record.drafts.length === 0) return;
    record.drafts = [];
    await storage.setItem(STORY_STORE_KEY, JSON.stringify(record));
  } catch {
    // A corrupt story blob is left for the story store to handle.
  }
}

export async function cleanupTransientStateForLaunch(options?: {
  storage?: LaunchStorage;
  version?: string;
}): Promise<{ versionChanged: boolean }> {
  const storage = options?.storage ?? AsyncStorage;
  const version = options?.version ?? currentAppVersion();
  let previous: string | null = null;
  try {
    previous = await storage.getItem(APP_BUILD_STORAGE_KEY);
  } catch {
    previous = null;
  }
  const versionChanged = previous !== version;
  try {
    const keys = await storage.getAllKeys();
    const toRemove = new Set<string>();
    for (const key of keys) {
      if (ALWAYS_CLEAR_KEYS.includes(key)) toRemove.add(key);
      else if (versionChanged && isTransientDraftKey(key)) toRemove.add(key);
    }
    if (versionChanged) {
      for (const key of VERSION_CLEAR_KEYS) if (keys.includes(key)) toRemove.add(key);
      await clearStoryDrafts(storage);
    }
    await Promise.all([...toRemove].map((key) => storage.removeItem(key).catch(() => {})));
  } catch {
    // Cleanup must never block launch.
  }
  if (previous !== version) {
    try {
      await storage.setItem(APP_BUILD_STORAGE_KEY, version);
    } catch {
      // Retry next launch if storage is unavailable.
    }
  }
  return { versionChanged };
}

let cleanupPromise: Promise<{ versionChanged: boolean }> | null = null;

/** One cleanup pass per JS start. Stores await it before loading drafts. */
export function ensureLaunchCleanup(): Promise<{ versionChanged: boolean }> {
  if (!cleanupPromise) {
    cleanupPromise = cleanupTransientStateForLaunch().catch(() => ({ versionChanged: false }));
  }
  return cleanupPromise;
}

/** Test hook: forget the memoized cleanup pass. */
export function resetLaunchCleanupForTests(): void {
  cleanupPromise = null;
}
