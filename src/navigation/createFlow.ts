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
import { router, type Href } from 'expo-router';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { goToPostCrop } from './PostFlow';
import type { RootStackParamList } from './types';
import type { CreateMode, CreateType, MediaAsset } from '../types/create';

export type StoryAudience = 'EVERYONE' | 'CLOSE_FRIENDS';

export type EditorHandoff = {
  assets?: MediaAsset[];
  type?: CreateType;
  speed?: number;
  /** True when the Create picker opened in Story mode. */
  storyMode?: boolean;
  /** Story audience chosen before opening the editor. */
  audience?: StoryAudience;
};

let editorHandoff: EditorHandoff = {};

/** Reads the pending editor params without clearing them (safe for a repeated render). */
export function peekEditorHandoff(): EditorHandoff {
  return editorHandoff;
}

/** Clears the pending editor params when the editor route unmounts. */
export function clearEditorHandoff(): void {
  editorHandoff = {};
}

const CREATE_MODES: CreateMode[] = ['reel', 'post', 'story', 'live', 'edits-pro'];

export function parseCreateMode(value: string | undefined): CreateMode {
  return CREATE_MODES.includes(value as CreateMode) ? (value as CreateMode) : 'reel';
}

export function galleryPath(mode: CreateMode = 'reel'): string {
  return `/create-flow/gallery?mode=${mode}`;
}

export function cameraPath(mode: CreateMode = 'reel'): string {
  return `/create-flow/camera?mode=${mode}`;
}

/**
 * The one Create action: the centre + in the bottom bar, the + in the Home
 * header and `/create` all open the same camera page. The Story plus opens the
 * same camera page and editor in Story mode.
 */
export function openCreateCamera(mode: CreateMode = 'post'): void {
  if (!guardRestrictedAction('post')) return;
  router.push(cameraPath(mode) as Href);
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
  editorHandoff = {
    assets,
    type: assets[0].type === 'photo' ? 'post' : 'reel',
    storyMode: true,
    audience: options.audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE',
  };
  if (options.replace) router.replace('/create-flow/editor' as Href);
  else router.push('/create-flow/editor' as Href);
}

function toRecord(params: unknown): Record<string, unknown> {
  return params && typeof params === 'object' ? (params as Record<string, unknown>) : {};
}

function routeTo(name: string, params: unknown, replace: boolean): void {
  const record = toRecord(params);
  if (name === 'GalleryPicker' || name === 'Camera') {
    const mode = typeof record.mode === 'string' ? parseCreateMode(record.mode) : undefined;
    const path = name === 'GalleryPicker' ? galleryPath(mode) : cameraPath(mode);
    if (replace) router.replace(path as Href);
    else router.push(path as Href);
    return;
  }
  if (name === 'Editor') {
    const assets = Array.isArray(record.assets) ? (record.assets as MediaAsset[]) : [];
    const videos = assets.filter((asset) => asset.type === 'video');
    const storyMode = record.storyMode === true || record.type === 'story';
    // `direct` opens the editor with photos too (the camera and Story canvas
    // flows), instead of sending them to the separate crop page.
    const direct = record.direct === true || storyMode;
    if (assets.length && !videos.length && !direct) {
      const photos = assets.map(({ uri, width, height, filename, creationTime }) => ({
        uri, width, height, filename, createdAt: creationTime ?? Date.now(),
      }));
      goToPostCrop(photos[0], photos, replace);
      return;
    }
    editorHandoff = {
      assets: direct ? assets : videos.length ? videos : undefined,
      type: direct && record.type === 'post' ? 'post' : 'reel',
      speed: typeof record.speed === 'number' ? record.speed : undefined,
      storyMode,
      audience: record.audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE',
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
