/**
 * Media picker deep links.
 *
 * Every route below is a real file route, so a cold start and a warm link open
 * the same screen:
 *
 *   instaclone://create/story/picker   app/create/story/picker.tsx
 *   instaclone://create/reel/picker    app/create/reel/picker.tsx
 *   instaclone://create/post/picker    app/create/post/picker.tsx
 *   instaclone://create/camera         app/create/camera.tsx
 *   instaclone://create/albums         app/create/albums.tsx
 *   instaclone://create/preview/:id    app/create/preview/[mediaId].tsx
 *
 * `app/_layout.tsx` hands `Linking.getInitialURL()` and every `url` event to
 * `parseDeepLink`, then pushes the returned path. This file adds the picker
 * names on top: builders for Share / test links and the editor target after a
 * pick.
 */
import { parseDeepLink, INSTAGRAM_DOMAIN, APP_SCHEME } from '@/utils/deepLink';
import type { PickerKind } from '@/lib/mediaPickerData';

export type PickerScreen = 'picker' | 'camera' | 'albums' | 'preview';

export const PICKER_PATHS = {
  picker: (kind: PickerKind) => `/create/${kind}/picker`,
  camera: '/create/camera',
  albums: '/create/albums',
  preview: (mediaId: string) => `/create/preview/${encodeURIComponent(mediaId)}`,
} as const;

/** instaclone://create/story/picker — used by the in-app "+" and by tests. */
export function buildPickerLink(screen: PickerScreen, kind: PickerKind = 'story', mediaId?: string): string {
  if (screen === 'camera') return `${APP_SCHEME}create/camera`;
  if (screen === 'albums') return `${APP_SCHEME}create/albums`;
  if (screen === 'preview') return `${APP_SCHEME}create/preview/${encodeURIComponent(mediaId ?? '')}`;
  return `${APP_SCHEME}create/${kind}/picker`;
}

/** https://instaclone.app/create/story/picker — the shareable form. */
export function buildPickerWebLink(screen: PickerScreen, kind: PickerKind = 'story', mediaId?: string): string {
  if (screen === 'camera') return `${INSTAGRAM_DOMAIN}/create/camera`;
  if (screen === 'albums') return `${INSTAGRAM_DOMAIN}/create/albums`;
  if (screen === 'preview') {
    return `${INSTAGRAM_DOMAIN}/create/preview/${encodeURIComponent(mediaId ?? '')}`;
  }
  return `${INSTAGRAM_DOMAIN}${PICKER_PATHS.picker(kind)}`;
}

export type ParsedPickerLink = {
  screen: PickerScreen;
  kind?: PickerKind;
  mediaId?: string;
  path: string;
  params: Record<string, string>;
};

/**
 * Reads any picker link, in-app or https.
 *
 * Returns null when the link is not a picker route, so the caller can keep the
 * generic `parseDeepLink` result.
 */
export function parsePickerLink(url: string | null | undefined): ParsedPickerLink | null {
  const parsed = parseDeepLink(url);
  if (!parsed) return null;

  const parts = parsed.path.split('?')[0].split('/').filter(Boolean);

  if (parts[0] !== 'create') return null;

  if (parts[1] === 'camera') {
    return { screen: 'camera', path: '/create/camera', params: parsed.params };
  }

  if (parts[1] === 'albums') {
    return { screen: 'albums', path: '/create/albums', params: parsed.params };
  }

  if (parts[1] === 'preview' && parts[2]) {
    return {
      screen: 'preview',
      mediaId: parts[2],
      path: `/create/preview/${parts[2]}`,
      params: { ...parsed.params, mediaId: parts[2] },
    };
  }

  if ((parts[1] === 'story' || parts[1] === 'reel' || parts[1] === 'post') && parts[2] === 'picker') {
    const kind = parts[1] as PickerKind;
    return {
      screen: 'picker',
      kind,
      path: `/create/${kind}/picker`,
      params: { ...parsed.params, kind },
    };
  }

  return null;
}

/**
 * Where a finished pick goes next.
 *
 * Story  -> the story editor, with the media in the query.
 * Reel   -> the reel editor (caption step), with createStore holding the clips.
 * Post   -> the post editor, with createStore holding the carousel.
 *
 * `mediaId` is always attached, so the editor can open the same preview later.
 */
export function editorHrefFor(
  kind: PickerKind,
  mediaId: string,
  extra?: Record<string, string | number | undefined>
): string {
  const query: Record<string, string | undefined> = {
    mediaId,
    ...Object.fromEntries(
      Object.entries(extra ?? {}).map(([key, value]) => [key, value === undefined ? undefined : String(value)])
    ),
  };

  const base = kind === 'story' ? '/story/editor' : kind === 'reel' ? '/create/caption' : '/create/edit';
  if (kind === 'reel') query.kind = 'reel';

  const search = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(value as string)}`)
    .join('&');

  return search ? `${base}?${search}` : base;
}

/** The editor target for the current mode, ready for `router.push`. */
export function nextRouteFor(kind: PickerKind, mediaId: string, source: 'story' | 'reel' | 'post' = 'story'): string {
  return editorHrefFor(kind, mediaId, { source });
}

/** The album screen returns to the picker it came from. */
export function pickerPathForKind(kind: PickerKind): string {
  return PICKER_PATHS.picker(kind);
}
