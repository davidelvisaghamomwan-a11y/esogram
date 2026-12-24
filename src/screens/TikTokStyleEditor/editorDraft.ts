import AsyncStorage from '@react-native-async-storage/async-storage';
import { copyDraftMedia } from '@/lib/media/copyDraftMedia';
import type { PostAudience } from '@/lib/api';
import type { Location } from '@/lib/mockLocations';
import type { VideoSize, VideoTransform } from '@/lib/media/editorTimeline';
import type { VideoAdjustments } from '@/lib/media/videoAdjustments';
import type { TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import type { AutoCutPlan } from '@/lib/media/autoCut';
import type { EditorClip, FilterName, StickerOverlay, TextOverlay } from '@/src/types/create';
import type { CaptionItem, DrawStroke, MusicChoice } from './editorData';
import type { PostPrivacySettings } from '@/lib/postPrivacy';

import type { PostDetails } from './postDraftState';

type PhotoRatio = 'original' | 'freeform' | '1:1' | '3:4' | '4:5' | '9:16';
export type DraftAutoMusic = {
  evaluated: boolean;
  userHasSelectedAudio: boolean;
  userDismissedAutoAudio: boolean;
  autoTrackId?: string;
};

export type SharedEditorDraft = {
  magicLook?: import('./magicStyles').MagicLook;
  clips: EditorClip[];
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
  slideFilters: Record<string, { name: FilterName; intensity: number }>;
  effectId: string;
  transition: 'none' | 'fade' | 'flash' | 'zoom';
  strokes: DrawStroke[];
  captions: CaptionItem[];
  adjustments?: Partial<VideoAdjustments>;
  soundCues?: TimelineSoundCue[];
  voiceover?: { uri: string; seconds: number; start?: number; sourceStart?: number; volume: number; keepsOriginal: boolean };
  cover?: { kind: 'frame' | 'picture'; uri: string; text: string; color: string };
  autoCutPlan?: AutoCutPlan | null;
  rotationDeg?: 0 | 90 | 180 | 270;
  duckingEnabled?: boolean;
  coverTimeMs?: number;
};

/** Small JSON state only; inline bitmaps make Android state bundles and drafts huge. */
export const SHARED_DRAFT_MAX_CHARS = 512_000;

function key(owner: string) {
  return `esogram.shared-editor-draft.v1.${encodeURIComponent(owner)}`;
}

function inlineBitmap(uri: string | undefined): boolean {
  return typeof uri === 'string' && /^data:image\//i.test(uri);
}

/** Reject inline pictures and oversized payloads before writing the draft. */
export function assertSmallDraftPayload(payload: string, mediaUris: Array<string | undefined>): void {
  if (mediaUris.some(inlineBitmap)) {
    throw new Error('Draft media must be a file, not an inline bitmap.');
  }
  if (payload.length > SHARED_DRAFT_MAX_CHARS) {
    throw new Error('Draft state is too large to save safely.');
  }
}

/** Keep source files in app storage; cache URIs can disappear after a restart. */
export async function saveSharedEditorDraft(owner: string, draft: SharedEditorDraft) {
  if (!owner || !draft.clips.length) throw new Error('Sign in and choose media before saving a draft.');
  const clips = await Promise.all(draft.clips.map(async (clip) => ({ ...clip, uri: await copyDraftMedia(clip.uri, clip.type) })));
  const voiceover = draft.voiceover && { ...draft.voiceover, uri: await copyDraftMedia(draft.voiceover.uri, 'video') };
  const cover = draft.cover && { ...draft.cover, uri: await copyDraftMedia(draft.cover.uri, 'photo') };
  const payload = JSON.stringify({ ...draft, clips, voiceover, cover });
  assertSmallDraftPayload(payload, [...clips.map((clip) => clip.uri), voiceover?.uri, cover?.uri]);
  await AsyncStorage.setItem(key(owner), payload);
}

export async function loadSharedEditorDraft(owner: string): Promise<SharedEditorDraft | null> {
  if (!owner) return null;
  try {
    const raw = await AsyncStorage.getItem(key(owner));
    if (!raw) return null;
    const draft = JSON.parse(raw) as SharedEditorDraft;
    return Array.isArray(draft.clips) && draft.clips.length > 0 ? draft : null;
  } catch {
    return null;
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
    assertSmallDraftPayload(value, [...draft.clips.map((clip) => clip.uri), draft.cover?.uri]);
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
