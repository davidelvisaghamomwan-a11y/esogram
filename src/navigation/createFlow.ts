/**
 * Bridge between the Create flow screens (typed with React Navigation props)
 * and the app's expo-router routes under `app/create-flow/`.
 *
 * The same screens run in two places:
 *   - App.tsx, with the native stack navigator;
 *   - the main Esogram app, as expo-router routes.
 *
 * Editor params carry picked media (objects), which do not survive URL
 * serialising, so they wait here in memory until the editor route reads them.
 */
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { supportsMotionBlur, supportsSpeedCurve, supportsVoiceFilter, supportsVoicePitch } from '@esogram/audio-mixer';
import { router, type Href } from 'expo-router';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { assertNoUnsupportedSpeedCurves } from '@/lib/media/curveAvailability';
import { assertNoUnsupportedVoiceEffects } from '@/lib/media/voiceEffectAvailability';
import { assertNoUnsupportedMotionBlur } from '@/lib/media/motionBlurAvailability';
import type { PickerAsset } from '@/lib/mediaPickerData';
import type { SharedEditorDraft } from '@/src/screens/TikTokStyleEditor/editorDraft';
import type { EditorTemplateChoice } from '@/src/screens/TikTokStyleEditor/templateApi';
import type { RootStackParamList } from './types';
import type { CreateMode, CreateType, MediaAsset } from '../types/create';

export type StoryAudience = 'EVERYONE' | 'CLOSE_FRIENDS';

export type EditorHandoff = {
  assets?: MediaAsset[];
  draft?: SharedEditorDraft;
  type?: CreateType;
  speed?: number;
  /** True when the Create picker opened in Story mode. */
  storyMode?: boolean;
  /** Story audience chosen before opening the editor. */
  audience?: StoryAudience;
  /** The sound chosen on an audio page, attached to the new post. */
  audio?: CreateAudioPreset | null;
};

/** The sound an audio page sends into the Create picker and editor. */
export type CreateAudioPreset = {
  /** The exact audio_id every post using this sound carries. */
  id: string;
  title: string;
  artist: string;
  isOriginal?: boolean;
  /** Direct stream URL for original audio; catalogue songs stream by id. */
  streamUrl?: string;
  /** Full source-track duration, in seconds. */
  trackDuration?: number;
  /** Selected source offset and clip length, in seconds. */
  trimStart?: number;
  trimDuration?: number;
  template?: EditorTemplateChoice;
};

let editorHandoff: EditorHandoff = {};
let createAudioPreset: CreateAudioPreset | null = null;

/** The sound waiting for the Create picker/editor, if any. */
export function getCreateAudioPreset(): CreateAudioPreset | null {
  return createAudioPreset;
}

export function clearCreateAudioPreset(): void {
  createAudioPreset = null;
}

/** Reads the pending editor params without clearing them (safe for a repeated render). */
export function peekEditorHandoff(): EditorHandoff {
  return editorHandoff;
}

/** Clears the pending editor params when the editor route unmounts. */
export function clearEditorHandoff(): void {
  editorHandoff = {};
  createAudioPreset = null;
}

const CREATE_MODES: CreateMode[] = ['reel', 'post', 'story', 'live', 'edits-pro'];

export function parseCreateMode(value: string | undefined): CreateMode {
  return CREATE_MODES.includes(value as CreateMode) ? (value as CreateMode) : 'reel';
}

export function galleryPath(mode: CreateMode = 'post'): string {
  return `/create-flow/gallery?mode=${mode}`;
}

export function cameraPath(mode: CreateMode = 'post'): string {
  return `/create-flow/camera?mode=${mode}`;
}

/**
 * The one Create action: the centre + in the bottom bar, the + on Profile and
 * `/create` open the camera first, like TikTok. The Story plus opens the same
 * camera in Story mode. A capture goes straight to the editor; the camera has
 * a gallery button for existing media.
 */
export function openCreateCamera(mode: CreateMode = 'post'): void {
  if (!guardRestrictedAction('post')) return;
  createAudioPreset = null;
  router.push(cameraPath(mode) as Href);
}

/**
 * "Use audio": opens the Create gallery with this exact sound preselected.
 * The preset travels through the picker into the editor, where the post is
 * published with the same audio_id.
 */
export function openCreateWithAudio(audio: CreateAudioPreset): void {
  if (!guardRestrictedAction('post')) return;
  createAudioPreset = { ...audio };
  router.push(galleryPath(audio.template?.structure.slots[0]?.kind === 'photo' ? 'post' : 'reel') as Href);
}

/**
 * Opens the new Create flow editor in Story mode with the chosen media.
 * Every Story entry (Home story plus, camera Next, gallery picker, filters,
 * drafts and reel reshare) uses this handoff and the same editor UI.
 */
export function openCreateStoryFlow(
  assets: MediaAsset[],
  options: { audience?: StoryAudience; replace?: boolean } = {}
): void {
  if (!assets.length) return;
  createAudioPreset = null;
  editorHandoff = {
    assets,
    type: assets[0].type === 'photo' ? 'post' : 'reel',
    storyMode: true,
    audience: options.audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE',
    audio: null,
  };
  if (options.replace) router.replace('/create-flow/editor' as Href);
  else router.push('/create-flow/editor' as Href);
}

/** Open picked Post photos in the same editor as Stories and Reels. */
export function openCreatePostEditor(assets: MediaAsset[], options: { replace?: boolean } = {}): boolean {
  if (!assets.length || !guardRestrictedAction('post')) return false;
  editorHandoff = {
    assets, type: assets.some((asset) => asset.type === 'photo') ? 'post' : 'reel',
    storyMode: false, audience: 'EVERYONE', audio: createAudioPreset,
  };
  if (options.replace) router.replace('/create-flow/editor' as Href);
  else router.push('/create-flow/editor' as Href);
  return true;
}

/** Send a shot accepted in the picker camera to the shared editor. */
export function openPickerCaptureEditor(
  capture: PickerAsset,
  options: { storyMode: boolean; replace?: boolean },
): boolean {
  if (!capture.uri || !guardRestrictedAction('post')) return false;
  const asset: MediaAsset = {
    id: capture.id,
    uri: capture.uri,
    type: capture.type === 'video' ? 'video' : 'photo',
    width: capture.width,
    height: capture.height,
    duration: capture.type === 'video' ? capture.duration ?? 0 : 0,
    filename: capture.fileName,
    creationTime: capture.creationTime,
    thumbnail: capture.thumbnail,
    initialFilter: capture.initialFilter as MediaAsset['initialFilter'],
    initialFilterIntensity: capture.initialFilterIntensity,
    initialOnlineFilter: capture.initialOnlineFilter,
    initialEffectId: capture.initialEffectId,
    initialEffectStrength: capture.initialEffectStrength,
  };
  routeTo('Editor', { assets: [asset], storyMode: options.storyMode }, options.replace === true);
  return true;
}

/** Build the editor handoff from a saved draft without navigating. */
export function handoffFromSharedDraft(draft: SharedEditorDraft): EditorHandoff {
  assertNoUnsupportedSpeedCurves(draft.clips, supportsSpeedCurve());
  assertNoUnsupportedVoiceEffects(draft.clips, { pitch: supportsVoicePitch(), filter: supportsVoiceFilter() });
  assertNoUnsupportedMotionBlur(draft.clips, supportsMotionBlur());
  return {
    draft,
    assets: draft.clips.map((clip) => ({
      id: clip.id, uri: clip.uri, type: clip.type, duration: clip.sourceDuration,
      width: clip.width ?? 0, height: clip.height ?? 0, trim: { start: clip.start, end: clip.end },
    })),
    storyMode: draft.storyMode,
    type: draft.postMode ? 'post' : undefined,
    speed: draft.speed,
    audience: draft.audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE',
  };
}

/** A saved shared-editor project resumes on the same route as new media. */
export function resumeSharedEditorDraft(draft: SharedEditorDraft, options: { replace?: boolean } = {}): boolean {
  if (!guardRestrictedAction('post')) return false;
  editorHandoff = handoffFromSharedDraft(draft);
  if (options.replace) router.replace('/create-flow/editor' as Href);
  else router.push('/create-flow/editor' as Href);
  return true;
}

function toRecord(params: unknown): Record<string, unknown> {
  return params && typeof params === 'object' ? (params as Record<string, unknown>) : {};
}

function routeTo(name: string, params: unknown, replace: boolean): void {
  const record = toRecord(params);
  if (name === 'Camera') {
    const mode = typeof record.mode === 'string' ? parseCreateMode(record.mode) : undefined;
    const path = cameraPath(mode);
    if (replace) router.replace(path as Href);
    else router.push(path as Href);
    return;
  }
  if (name === 'Editor') {
    const assets = Array.isArray(record.assets) ? (record.assets as MediaAsset[]) : [];
    const storyMode = record.storyMode === true || record.type === 'story';
    const recordAudio = record.audio && typeof record.audio === 'object'
      ? (record.audio as CreateAudioPreset)
      : null;
    editorHandoff = {
      assets,
      type: assets.some((asset) => asset.type === 'photo') ? 'post' : 'reel',
      speed: typeof record.speed === 'number' ? record.speed : undefined,
      storyMode,
      audience: record.audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE',
      audio: record.audio === null ? null : recordAudio ?? createAudioPreset,
    };
    if (replace) router.replace('/create-flow/editor' as Href);
    else router.push('/create-flow/editor' as Href);
    return;
  }
  if (name === 'Main') {
    router.replace('/home' as Href);
  }
}

/** A React Navigation shaped navigation object that drives expo-router. */
export function createRouterNavigation<
  Route extends keyof RootStackParamList = keyof RootStackParamList,
>(): NativeStackNavigationProp<RootStackParamList, Route> {
  const navigation = {
    navigate: (name: string, params?: unknown) => routeTo(name, params, false),
    push: (name: string, params?: unknown) => routeTo(name, params, false),
    replace: (name: string, params?: unknown) => routeTo(name, params, true),
    goBack: () => {
      if (router.canGoBack()) router.back();
      else router.replace('/home' as Href);
    },
    canGoBack: () => router.canGoBack(),
  };
  return navigation as unknown as NativeStackNavigationProp<RootStackParamList, Route>;
}
