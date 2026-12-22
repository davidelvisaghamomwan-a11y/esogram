import AsyncStorage from '@react-native-async-storage/async-storage';
import { copyDraftMedia } from '@/lib/media/copyDraftMedia';
import type { PostAudience } from '@/lib/api';
import type { Location } from '@/lib/mockLocations';
import type { VideoSize, VideoTransform } from '@/lib/media/editorTimeline';
import type { EditorClip, FilterName, StickerOverlay, TextOverlay } from '@/src/types/create';
import type { CaptionItem, DrawStroke, MusicChoice } from './editorData';
import type { PostPrivacySettings } from '@/lib/postPrivacy';

type PhotoRatio = 'original' | 'freeform' | '1:1' | '3:4' | '4:5' | '9:16';
export type SharedEditorDraft = {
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
  publishKey?: string;
  postLocation?: Location | null;
  music: MusicChoice | null;
  musicMuted: boolean;
  musicLevel: number;
  videoVolume: number;
  videoSize: VideoSize;
  videoTransform: VideoTransform;
  photoRatios: Record<string, PhotoRatio>;
  photoTransforms: Record<string, VideoTransform>;
  slideFilters: Record<string, { name: FilterName; intensity: number }>;
  effectId: string;
  transition: 'none' | 'fade' | 'flash';
  strokes: DrawStroke[];
  captions: CaptionItem[];
  voiceover?: { uri: string; seconds: number; volume: number; keepsOriginal: boolean };
  cover?: { kind: 'frame' | 'picture'; uri: string; text: string; color: string };
};

function key(owner: string) {
  return `esogram.shared-editor-draft.v1.${encodeURIComponent(owner)}`;
}

/** Keep source files in app storage; cache URIs can disappear after a restart. */
export async function saveSharedEditorDraft(owner: string, draft: SharedEditorDraft) {
  if (!owner || !draft.clips.length) throw new Error('Sign in and choose media before saving a draft.');
  const clips = await Promise.all(draft.clips.map(async (clip) => ({ ...clip, uri: await copyDraftMedia(clip.uri, clip.type) })));
  const voiceover = draft.voiceover && { ...draft.voiceover, uri: await copyDraftMedia(draft.voiceover.uri, 'video') };
  const cover = draft.cover && { ...draft.cover, uri: await copyDraftMedia(draft.cover.uri, 'photo') };
  await AsyncStorage.setItem(key(owner), JSON.stringify({ ...draft, clips, voiceover, cover }));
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
