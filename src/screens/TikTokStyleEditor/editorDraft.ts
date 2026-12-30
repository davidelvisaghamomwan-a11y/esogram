import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import type { PostAudience } from '@/lib/api';
import type { Location } from '@/lib/mockLocations';
import type { VideoSize, VideoTransform } from '@/lib/media/editorTimeline';
import type { VideoAdjustments } from '@/lib/media/videoAdjustments';
import type { TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import type { TransitionId } from '@/lib/effects/transitions';
import type { AutoCutPlan } from '@/lib/media/autoCut';
import type { PhotoBeatDraft } from '@/lib/media/photoMusic';
import type { PhotoRetouch } from '@/lib/media/photoRetouch';
import type { EditorClip, FilterName, StickerOverlay, TextOverlay, VideoOverlay } from '@/src/types/create';
import type { CaptionItem, CaptionStyleSettings, DrawStroke, MusicChoice } from './editorData';
import type { PostPrivacySettings } from '@/lib/postPrivacy';

import type { PostDetails } from './postDraftState';

type PhotoRatio = 'original' | 'freeform' | '1:1' | '3:4' | '4:5' | '9:16' | '16:9';
export type DraftAutoMusic = {
  evaluated: boolean;
  userHasSelectedAudio: boolean;
  userDismissedAutoAudio: boolean;
  autoTrackId?: string;
};

export type SharedEditorDraft = {
  draftId?: string;
  updatedAt?: number;
  trayExpanded?: boolean;
  magicLook?: import('./magicStyles').MagicLook;
  clips: EditorClip[];
  /** Missing from drafts created before video overlays were introduced. */
  videoOverlays?: VideoOverlay[];
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  currentClip: number;
  speed: number;
  storyMode: boolean;
  /** Retain Post mode if photo slides are removed from a mixed carousel. */
  postMode?: boolean;
  audience: PostAudience;
  privacy?: Partial<PostPrivacySettings>;
  caption: string;
  postDetails?: PostDetails;
  publishKey?: string;
  postLocation?: Location | null;
  music: MusicChoice | null;
  autoMusic?: DraftAutoMusic;
  musicMuted: boolean;
  musicDetent?: 'peek' | 'expanded';
  musicScrollOffset?: number;
  playhead?: number;
  musicLevel: number;
  videoVolume: number;
  videoSize: VideoSize;
  videoTransform: VideoTransform;
  photoRatios: Record<string, PhotoRatio>;
  photoTransforms: Record<string, VideoTransform>;
  slideFilters: Record<string, { name: FilterName; intensity: number; online?: { id: string; name: string; lutText: string; licence: string; attribution: string } }>;
  /** Photo-only retouch amounts by clip id; missing from older drafts. */
  retouches?: Record<string, PhotoRetouch>;
  /** Photo-only manual Adjust values by clip id; missing from older drafts. */
  photoAdjustments?: Record<string, Partial<VideoAdjustments>>;
  effectId: string;
  effectStrength?: number;
  transition: TransitionId;
  strokes: DrawStroke[];
  captions: CaptionItem[];
  captionLanguage?: string;
  captionStyle?: CaptionStyleSettings;
  adjustments?: Partial<VideoAdjustments>;
  soundCues?: TimelineSoundCue[];
  voiceover?: { uri: string; seconds: number; start?: number; sourceStart?: number; volume: number; keepsOriginal: boolean };
  cover?: { kind: 'frame' | 'picture'; uri: string; text: string; color: string; crop?: { scale: number; x: number; y: number }; aspect?: number };
  autoCutPlan?: AutoCutPlan | null;
  photoBeat?: PhotoBeatDraft | null;
  rotationDeg?: 0 | 90 | 180 | 270;
  duckingEnabled?: boolean;
  /** Added music fade in and fade out, in seconds. Missing from older drafts. */
  musicFadeIn?: number;
  musicFadeOut?: number;
  coverTimeMs?: number;
};

/** Small JSON state only; inline bitmaps make Android state bundles and drafts huge. */
export const SHARED_DRAFT_MAX_CHARS = 512_000;

function legacyKey(owner: string) {
  return `esogram.shared-editor-draft.v1.${encodeURIComponent(owner)}`;
}

function inlineBitmap(uri: string | undefined): boolean {
  return typeof uri === 'string' && /^data:image\//i.test(uri);
}

/** Reject inline pictures and oversized payloads before writing the draft. */
export function assertSmallDraftPayload(payload: string, mediaUris: (string | undefined)[]): void {
  if (mediaUris.some(inlineBitmap)) {
    throw new Error('Draft media must be a file, not an inline bitmap.');
  }
  if (payload.length > SHARED_DRAFT_MAX_CHARS) {
    throw new Error('Draft state is too large to save safely.');
  }
}

// Recovery is separate from explicit drafts and scoped to the authenticated account.
const checkpointKey = (uid: string) => `esogram.editor-checkpoint.v1.${encodeURIComponent(uid)}`;
let checkpointWrites = Promise.resolve();
export function writeEditorCheckpoint(uid: string, draft: SharedEditorDraft | null) {
  const storageKey = checkpointKey(uid);
  checkpointWrites = checkpointWrites.then(async () => {
    if (!draft) return AsyncStorage.removeItem(storageKey);
    const value = JSON.stringify(draft);
    assertSmallDraftPayload(value, [...draft.clips.flatMap((clip) => [clip.uri, clip.backgroundImageUri, clip.backgroundVideoUri].filter((uri): uri is string => Boolean(uri))), ...(draft.videoOverlays ?? []).map((layer) => layer.uri), draft.cover?.uri]);
    await AsyncStorage.setItem(storageKey, value);
  }).catch(() => {});
  return checkpointWrites;
}

export async function readEditorCheckpoint(uid: string): Promise<SharedEditorDraft | null> {
  await checkpointWrites;
  try {
    const draft = JSON.parse(await AsyncStorage.getItem(checkpointKey(uid)) ?? 'null') as SharedEditorDraft | null;
    return draft?.clips.length ? draft : null;
  } catch {
    return null;
  }
}

const prefix = (owner: string) => `esogram.projects.v2.${encodeURIComponent(owner).replace(/\./g, "%2E")}.`;
const storageKey = (owner: string, id: string) => prefix(owner) + id;
const web = Platform.OS === 'web';
const cacheName = 'esogram-project-files-v2';
const missing = 'Draft media is missing. Restore the file or delete this draft.';
const listeners = new Set<() => void>();
export function subscribeDrafts(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const changed = () => listeners.forEach((notify) => notify());

export type Project = SharedEditorDraft & { draftId: string; updatedAt: number; folder?: string };
function folderFor(id: string) {
  if (web) return `${window.location.origin}/esogram-projects/${id}${id ? "/" : ""}`;
  if (!FileSystem.documentDirectory) throw new Error('Private storage is unavailable.');
  return `${FileSystem.documentDirectory}projects/${id}${id ? "/" : ""}`;
}

async function removeFolder(folder?: string) {
  if (!folder) return;
  const root = folderFor('');
  if (!folder.startsWith(root) || !/^[a-f0-9-]{36}\/$/i.test(folder.slice(root.length))) return;
  if (!web) return FileSystem.deleteAsync(folder, { idempotent: true });
  const cache = await caches.open(cacheName);
  for (const request of await cache.keys()) if (request.url.startsWith(folder)) await cache.delete(request);
}

async function readProject(key: string): Promise<Project | null> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value?.clips) && value.clips.length ? value : null;
  } catch { return null; }
}

export async function listProjects(owner: string, username: string) {
  if (!owner) return [];
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix(owner)));
  const items = (await Promise.all(keys.map(readProject))).filter((item): item is Project => !!item);
  const legacy = username && await readProject(legacyKey(username));
  if (legacy) items.push({ ...legacy, draftId: 'legacy', updatedAt: 0 });
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

async function mapFiles(draft: SharedEditorDraft, convert: (uri: string, ext: string) => Promise<string>) {
  const clips = await Promise.all(draft.clips.map(async (clip) => ({
    ...clip, uri: await convert(clip.uri, clip.type === 'video' ? 'mp4' : 'jpg'),
    ...(clip.backgroundImageUri ? { backgroundImageUri: await convert(clip.backgroundImageUri, 'jpg') } : {}),
    ...(clip.backgroundVideoUri ? { backgroundVideoUri: await convert(clip.backgroundVideoUri, 'mp4') } : {}),
  })));
  const videoOverlays = await Promise.all((draft.videoOverlays ?? []).map(async (layer) => ({
    ...layer, uri: await convert(layer.uri, 'mp4'),
  })));
  const voiceover = draft.voiceover && { ...draft.voiceover, uri: await convert(draft.voiceover.uri, 'm4a') };
  const cover = draft.cover && { ...draft.cover, uri: await convert(draft.cover.uri, 'jpg') };
  return { ...draft, clips, ...(draft.videoOverlays ? { videoOverlays } : {}), voiceover, cover };
}

export async function draftMediaUri(uri: string) {
  if (!uri) throw new Error(missing);
  if (web && uri.startsWith(folderFor(''))) {
    const response = await (await caches.open(cacheName)).match(uri);
    if (!response) throw new Error(missing);
    return URL.createObjectURL(await response.blob());
  }
  if (!web && uri.startsWith('file:') && !(await FileSystem.getInfoAsync(uri)).exists) throw new Error(missing);
  return uri;
}

const draftUrls = new WeakMap<SharedEditorDraft, string[]>();
export function releaseDraftMedia(draft?: SharedEditorDraft) {
  if (!draft) return;
  draftUrls.get(draft)?.forEach(url => URL.revokeObjectURL(url));
  draftUrls.delete(draft);
}

export async function loadSharedEditorDraft(project: Project) {
  const files = new Map<string, Promise<string>>();
  const urls: string[] = [];
  const resolve = async (uri: string) => {
    const result = await draftMediaUri(uri);
    if (web && result !== uri) urls.push(result);
    return result;
  };
  const draft = await mapFiles(project, uri => {
    if (!files.has(uri)) files.set(uri, resolve(uri));
    return files.get(uri)!;
  }).catch(async error => {
    await Promise.allSettled(files.values());
    urls.forEach(url => URL.revokeObjectURL(url));
    throw error;
  });
  if (urls.length) draftUrls.set(draft, urls);
  return draft;
}

// Write a new generation first. A failed copy must leave the last save usable.
export async function saveSharedEditorDraft(owner: string, draft: SharedEditorDraft, username: string) {
  if (!owner || !draft.clips.length) throw new Error('Sign in and choose media before saving a draft.');
  const id = draft.draftId && draft.draftId !== 'legacy' ? draft.draftId : randomUUID();
  const key = storageKey(owner, id);
  const previous = await readProject(key);
  const folder = folderFor(randomUUID());
  const copies = new Map<string, Promise<string>>();
  const copy = async (uri: string, fallback: string) => {
    if (!web && /^https?:\/\//i.test(uri)) return uri;
    const ext = uri.split('?')[0].match(/\.(mp4|mov|webm|jpg|jpeg|png|gif|heic|heif|webp|m4a|wav|mp3|aac|ogg|opus|flac)$/i)?.[1] ?? fallback;
    const target = folder + randomUUID() + '.' + ext;
    if (web) {
      const cache = await caches.open(cacheName);
      const response = uri.startsWith(folderFor('')) ? await cache.match(uri) : await fetch(uri);
      if (!response?.ok) throw new Error(missing);
      await cache.put(target, response);
    } else {
      await FileSystem.copyAsync({ from: uri, to: target });
    }
    return target;
  };
  try {
    if (!web) await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    const stored = await mapFiles(draft, (uri, ext) => {
      if (!copies.has(uri)) copies.set(uri, copy(uri, ext));
      return copies.get(uri)!;
    });
    const payload = JSON.stringify({ ...stored, draftId: id, folder, updatedAt: Date.now() });
    assertSmallDraftPayload(payload, [...stored.clips.flatMap(c => [c.uri, c.backgroundImageUri, c.backgroundVideoUri].filter((uri): uri is string => Boolean(uri))), ...(stored.videoOverlays ?? []).map(layer => layer.uri), stored.cover?.uri, stored.voiceover?.uri]);
    await AsyncStorage.setItem(key, payload);
  } catch (error) {
    await Promise.allSettled(copies.values());
    await removeFolder(folder).catch(() => {});
    throw error;
  }
  if (draft.draftId === 'legacy') await AsyncStorage.removeItem(legacyKey(username));
  changed();
  await removeFolder(previous?.folder).catch(() => {});
}

export async function deleteProject(owner: string, username: string, id: string) {
  const key = id === 'legacy' ? legacyKey(username) : storageKey(owner, id);
  const project = await readProject(key);
  await AsyncStorage.removeItem(key);
  changed();
  await removeFolder(project?.folder).catch(() => {});
}
