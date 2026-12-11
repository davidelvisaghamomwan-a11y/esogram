/**
 * Media service: picking, validating and uploading post media.
 *
 * One pipeline for every post: pick (expo-image-picker) -> validate ->
 * `uploadMedia` -> `createPost`. The upload target is the Worker's
 * `POST /api/uploads`, which puts the bytes in R2 and returns the object key;
 * see docs/api-contract.md.
 *
 * Without `EXPO_PUBLIC_API_URL` there is no R2 bucket to talk to, so
 * `uploadMedia` keeps the file the OS handed us, on this device, and marks the
 * result `mocked: true`. The screens show that state instead of pretending the
 * upload reached a server.
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { API_BASE_URL as API_BASE, isApiConfigured as isUploadApiConfigured } from './config';
import { loadSession } from './session';
import { apiRequest } from './api';

export { isUploadApiConfigured };

export type MediaKind = 'image' | 'video';

/** A picked file, before it is uploaded. */
export type PickedMedia = {
  uri: string;
  kind: MediaKind;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  /** Bytes, when the platform reports them. */
  fileSize: number | null;
  /** Milliseconds, video only. */
  durationMs: number | null;
};

export type UploadResult = {
  /** R2 object key, or a `local/...` key while running without the API. */
  key: string;
  /** URL the UI can render right away. */
  url: string;
  /** True when the bytes never left the device. */
  mocked: boolean;
};

export type MediaIssue = 'tooLarge' | 'tooLong' | 'unsupportedType';

/** Upload rules, shared by the picker and the Worker's own validation. */
export const UPLOAD_LIMITS = {
  imageBytes: 8 * 1024 * 1024,
  videoBytes: 60 * 1024 * 1024,
  videoMs: 60_000,
  imageTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  videoTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
} as const;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

function inferMimeType(kind: MediaKind, fileName: string, reported: string | null): string {
  if (reported && reported.includes('/')) return reported;
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return kind === 'video' ? 'video/mp4' : 'image/jpeg';
}

function toPickedMedia(asset: ImagePicker.ImagePickerAsset, kind: MediaKind): PickedMedia {
  const fileName =
    asset.fileName ?? `${kind}-${Date.now()}.${EXTENSIONS[inferMimeType(kind, '', asset.mimeType ?? null)] ?? 'bin'}`;
  return {
    uri: asset.uri,
    kind,
    fileName,
    mimeType: inferMimeType(kind, fileName, asset.mimeType ?? null),
    width: asset.width ?? 0,
    height: asset.height ?? 0,
    fileSize: typeof asset.fileSize === 'number' ? asset.fileSize : null,
    durationMs: typeof asset.duration === 'number' ? asset.duration : null,
  };
}

/** Checks type, byte size and video length. `null` means the file is fine. */
export function validateMedia(media: PickedMedia): MediaIssue | null {
  const allowed: readonly string[] =
    media.kind === 'video' ? UPLOAD_LIMITS.videoTypes : UPLOAD_LIMITS.imageTypes;
  if (!allowed.includes(media.mimeType)) return 'unsupportedType';

  const maxBytes =
    media.kind === 'video' ? UPLOAD_LIMITS.videoBytes : UPLOAD_LIMITS.imageBytes;
  if (media.fileSize !== null && media.fileSize > maxBytes) return 'tooLarge';

  if (media.kind === 'video' && media.durationMs !== null && media.durationMs > UPLOAD_LIMITS.videoMs) {
    return 'tooLong';
  }
  return null;
}

async function ensureLibraryPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  const current = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted) return true;
  const asked = await ImagePicker.requestMediaLibraryPermissionsAsync();
  return asked.granted;
}

/**
 * Opens the system picker. Resolves `null` when the user cancels or declines
 * the permission prompt — cancellation is not an error.
 */
export async function pickMedia(kind: MediaKind): Promise<PickedMedia | null> {
  const allowed = await ensureLibraryPermission();
  if (!allowed) return null;

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: kind === 'video' ? ['videos'] : ['images'],
    allowsMultipleSelection: false,
    quality: 0.9,
  });
  if (result.canceled || !result.assets?.length) return null;
  return toPickedMedia(result.assets[0], kind);
}

/** Camera capture for photos; returns `null` when unavailable or declined. */
export async function capturePhoto(): Promise<PickedMedia | null> {
  if (Platform.OS === 'web') return null;
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;
  const result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
  if (result.canceled || !result.assets?.length) return null;
  return toPickedMedia(result.assets[0], 'image');
}

/**
 * Grabs one still frame from a picked video and returns it as image media, so
 * the feed can show a poster before the video loads. Returns `null` when
 * the platform cannot decode the file.
 */
export async function createPosterFrame(media: PickedMedia): Promise<PickedMedia | null> {
  if (media.kind !== 'video') return null;
  if (Platform.OS === 'web') return createWebPoster(media);
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = await Promise.race([
      VideoThumbnails.getThumbnailAsync(media.uri, {
        time: 0,
        quality: 0.7,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Video preview timed out')), 15000);
      }),
    ]).finally(() => clearTimeout(timer));
    return {
      uri: frame.uri,
      kind: 'image',
      fileName: `${media.fileName.replace(/\.[^.]+$/, '')}-poster.jpg`,
      mimeType: 'image/jpeg',
      width: frame.width ?? 0,
      height: frame.height ?? 0,
      fileSize: null,
      durationMs: null,
    };
  } catch {
    return null;
  }
}

/**
 * The browser has no thumbnail API, so the frame is drawn from a hidden video
 * element onto a canvas and kept as a JPEG data URL.
 */
async function createWebPoster(media: PickedMedia): Promise<PickedMedia | null> {
  const video = document.createElement('video');
  try {
    video.muted = true;
    video.playsInline = true;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => finish(false), 15000);
      const finish = (loaded: boolean) => {
        clearTimeout(timer);
        video.onloadeddata = null;
        video.onerror = null;
        if (loaded) resolve();
        else reject(new Error('cannot read video'));
      };
      video.onloadeddata = () => finish(true);
      video.onerror = () => finish(false);
      video.src = media.uri;
      video.load();
    });
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 720;
    canvas.height = video.videoHeight || 720;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return {
      uri: canvas.toDataURL('image/jpeg', 0.7),
      kind: 'image',
      fileName: `${media.fileName.replace(/\.[^.]+$/, '')}-poster.jpg`,
      mimeType: 'image/jpeg',
      width: canvas.width,
      height: canvas.height,
      fileSize: null,
      durationMs: null,
    };
  } catch {
    return null;
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

/**
 * Sends the file to R2 through the Worker and returns its key.
 *
 * While no Worker is configured the file never leaves the device: the result
 * keeps the local URI and is flagged `mocked` so the UI can say so.
 */
export async function uploadMedia(media: PickedMedia): Promise<UploadResult> {
  return uploadMediaAs(media, 'post');
}

/**
 * Sends a story photo or video to R2. The Worker stores story objects under
 * `story/<user id>/`, which `POST /api/stories` checks before publishing.
 */
export async function uploadStoryMedia(media: PickedMedia): Promise<UploadResult> {
  return uploadMediaAs(media, 'story');
}

async function uploadMediaAs(media: PickedMedia, kind: 'post' | 'story'): Promise<UploadResult> {
  if (!isUploadApiConfigured) {
    return { key: `local/${media.fileName}`, url: media.uri, mocked: true };
  }

  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(media.uri)).blob();
    form.append('file', blob, media.fileName);
  } else {
    // React Native's FormData takes a file descriptor object here.
    form.append('file', {
      uri: media.uri,
      name: media.fileName,
      type: media.mimeType,
    } as unknown as Blob);
  }
  form.append('kind', kind);

  const data = await apiRequest<{ key: string; url?: string }>(
    '/api/uploads',
    { method: 'POST', body: form },
    90000
  );
  return {
    key: data.key,
    url: data.url ?? `${API_BASE}/media/${data.key.replace(/^\/+/, '')}`,
    mocked: false,
  };
}

/**
 * Sends a new profile photo to the Worker (`POST /api/me/avatar`), which stores
 * it in R2 and updates `avatar_key` on the signed-in user.
 */
export async function uploadAvatar(media: PickedMedia): Promise<UploadResult> {
  if (!isUploadApiConfigured) {
    return { key: `local/${media.fileName}`, url: media.uri, mocked: true };
  }

  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(media.uri)).blob();
    form.append('file', blob, media.fileName);
  } else {
    form.append('file', {
      uri: media.uri,
      name: media.fileName,
      type: media.mimeType,
    } as unknown as Blob);
  }

  const token = await loadSession();
  const response = await fetch(`${API_BASE}/api/me/avatar`, {
    method: 'POST',
    body: form,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    throw new Error(`avatar upload failed with ${response.status}`);
  }
  const data = (await response.json()) as { avatar_key: string; avatar_url?: string };
  return {
    key: data.avatar_key,
    url: data.avatar_url ?? `${API_BASE}/media/${data.avatar_key.replace(/^\/+/, '')}`,
    mocked: false,
  };
}
