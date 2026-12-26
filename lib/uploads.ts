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
import { apiRequest, getTwoFactorDeviceToken } from './api';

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
  // HEIC is the iPhone camera format. The Smart Media Engine converts it to
  // WebP before upload; a device that cannot is allowed to send it as it is.
  imageTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'],
  videoTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
} as const;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

export function inferMimeType(kind: MediaKind, fileName: string, reported?: string | null): string {
  if (reported && reported.includes('/')) return reported;
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'heic') return 'image/heic';
  if (ext === 'heif') return 'image/heif';
  return kind === 'video' ? 'video/mp4' : 'image/jpeg';
}

export function toPickedMedia(asset: ImagePicker.ImagePickerAsset, kind: MediaKind): PickedMedia {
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
    // Expo's browser implementation reads HTMLVideoElement.duration (seconds).
    // Native image picker assets report milliseconds.
    durationMs: kind === 'video' && typeof asset.duration === 'number' && Number.isFinite(asset.duration) && asset.duration > 0
      ? Math.round(asset.duration * (Platform.OS === 'web' ? 1000 : 1))
      : null,
  };
}

/** Checks type, byte size and video length. `null` means the file is fine. */
export function validateMedia(media: PickedMedia, options: { allowLongVideo?: boolean } = {}): MediaIssue | null {
  const allowed: readonly string[] =
    media.kind === 'video' ? UPLOAD_LIMITS.videoTypes : UPLOAD_LIMITS.imageTypes;
  if (!allowed.includes(media.mimeType)) return 'unsupportedType';

  const maxBytes =
    media.kind === 'video' ? UPLOAD_LIMITS.videoBytes : UPLOAD_LIMITS.imageBytes;
  if (media.fileSize !== null && media.fileSize > maxBytes) return 'tooLarge';

  if (!options.allowLongVideo && media.kind === 'video' && media.durationMs !== null && media.durationMs > UPLOAD_LIMITS.videoMs) {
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
 * the feed can show a poster before the video loads. Falls back to `null` when
 * the platform cannot decode the file; the caller then uses the video itself.
 */
export function posterFrameTimeMs(durationMs?: number | null): number {
  return Math.round(Math.min(1000, Math.max(500, (Number(durationMs) || 1000) / 4)));
}

export async function createPosterFrame(media: PickedMedia): Promise<PickedMedia | null> {
  if (media.kind !== 'video') return null;
  if (Platform.OS === 'web') return createWebPoster(media);
  try {
    const frame = await VideoThumbnails.getThumbnailAsync(media.uri, {
      time: posterFrameTimeMs(media.durationMs),
      quality: 0.7,
    });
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
  try {
    const video = document.createElement('video');
    video.src = media.uri;
    video.muted = true;
    video.playsInline = true;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('cannot read video'));
    });
    const targetSeconds = posterFrameTimeMs(media.durationMs) / 1000;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetSeconds + 0.1;
    video.currentTime = Math.min(targetSeconds, Math.max(0, duration - 0.05));
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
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
  }
}

/** Progress and cancellation for a big upload. */
export type UploadOptions = {
  /** Called with 0–1 as the bytes leave the device. */
  onProgress?: (fraction: number) => void;
  /** Aborting stops the request; the error message is `cancelled`. */
  signal?: AbortSignal;
};

/**
 * Sends the file to R2 through the Worker and returns its key.
 *
 * While no Worker is configured the file never leaves the device: the result
 * keeps the local URI and is flagged `mocked` so the UI can say so.
 */
export async function uploadMedia(
  media: PickedMedia,
  options: UploadOptions = {}
): Promise<UploadResult> {
  return uploadMediaAs(media, 'post', options);
}

/**
 * Sends a story photo or video to R2. The Worker stores story objects under
 * `story/<user id>/`, which `POST /api/stories` checks before publishing.
 */
export async function uploadStoryMedia(
  media: PickedMedia,
  options: UploadOptions = {}
): Promise<UploadResult> {
  return uploadMediaAs(media, 'story', options);
}

/**
 * AI Character Studio media (compressed main file, thumbnail, preview, poster
 * and smaller video) goes to the `ai-character/` or private `ai-scheduled/`
 * R2 namespace. The Worker limits these kinds to studio staff.
 */
export async function uploadAiMedia(
  media: PickedMedia,
  kind: 'ai-character' | 'ai-scheduled',
  options: UploadOptions = {}
): Promise<UploadResult> {
  return uploadMediaAs(media, kind, options);
}

/**
 * POSTs one file with XMLHttpRequest rather than fetch, because only XHR
 * reports how much of a 40 MB video has left the device. Abort works the same
 * way, so a cancelled upload stops at once.
 */
/** Holds background work for the length of a network upload. */
async function startUploadKeepAlive(): Promise<() => void> {
  if (Platform.OS === 'web') return () => {};
  try {
    const mod = await import('./backgroundWork');
    return mod.startBackgroundWork('upload', 'Uploading to Esogram', 'Your upload keeps going while you use other apps.');
  } catch {
    return () => {};
  }
}

/**
 * Native upload through expo-file-system. On iOS this uses a background
 * URLSession (`FileSystemSessionType.BACKGROUND`) so the transfer continues
 * while the app is not active. Returns null when the legacy module or a
 * file:// URI is not available, so the XHR path can run instead.
 */
async function postFileNative(
  url: string,
  uri: string,
  fileName: string,
  mimeType: string,
  fields: Record<string, string>,
  token: string | null,
  options: UploadOptions
): Promise<{ status: number; body: string } | null> {
  if (Platform.OS === 'web' || !/^file:\/\//i.test(uri)) return null;
  let fs: typeof import('expo-file-system/legacy');
  let task: {
    uploadAsync: () => Promise<{ status: number; body?: string } | null | undefined>;
    cancelAsync: () => Promise<void>;
  };
  try {
    fs = await import('expo-file-system/legacy');
    if (typeof fs.createUploadTask !== 'function') return null;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const deviceToken = getTwoFactorDeviceToken();
    if (deviceToken) headers['x-2fa-device'] = deviceToken;
    task = fs.createUploadTask(
      url,
      uri,
      {
        httpMethod: 'POST',
        uploadType: fs.FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType,
        parameters: fields,
        headers,
        sessionType: fs.FileSystemSessionType.BACKGROUND,
      },
      (progress) => {
        if (progress.totalBytesExpectedToSend > 0) {
          options.onProgress?.(Math.min(1, progress.totalBytesSent / progress.totalBytesExpectedToSend));
        }
      }
    );
  } catch {
    return null;
  }
  if (options.signal?.aborted) {
    void task.cancelAsync().catch(() => {});
    throw new Error('cancelled');
  }
  const abort = () => { void task.cancelAsync().catch(() => {}); };
  options.signal?.addEventListener('abort', abort);
  try {
    const result = await task.uploadAsync();
    if (options.signal?.aborted) throw new Error('cancelled');
    if (!result) throw new Error('network error');
    return { status: result.status, body: result.body ?? '' };
  } catch (error) {
    if (options.signal?.aborted) throw new Error('cancelled');
    throw error;
  } finally {
    options.signal?.removeEventListener('abort', abort);
  }
}

async function postFile(
  url: string,
  form: FormData,
  token: string | null,
  options: UploadOptions
): Promise<{ status: number; body: string }> {
  if (options.signal?.aborted) throw new Error('cancelled');
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
    const deviceToken = getTwoFactorDeviceToken();
    if (deviceToken) request.setRequestHeader('x-2fa-device', deviceToken);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress?.(Math.min(1, event.loaded / event.total));
      }
    };
    const abort = () => request.abort();
    const cleanup = () => options.signal?.removeEventListener('abort', abort);
    request.onload = () => {
      cleanup();
      resolve({ status: request.status, body: request.responseText });
    };
    request.onerror = () => {
      cleanup();
      reject(new Error('network error'));
    };
    request.ontimeout = () => {
      cleanup();
      reject(new Error('the upload timed out'));
    };
    request.onabort = () => {
      cleanup();
      reject(new Error('cancelled'));
    };
    options.signal?.addEventListener('abort', abort);
    request.send(form);
  });
}

async function uploadMediaAs(
  media: PickedMedia,
  kind: 'post' | 'story' | 'ai-character' | 'ai-scheduled',
  options: UploadOptions = {}
): Promise<UploadResult> {
  if (!isUploadApiConfigured) {
    return { key: `local/${media.fileName}`, url: media.uri, mocked: true };
  }
  const release = await startUploadKeepAlive();
  try {
    return await uploadMediaWithForm(media, kind, options);
  } finally {
    release();
  }
}

async function uploadMediaWithForm(
  media: PickedMedia,
  kind: 'post' | 'story' | 'ai-character' | 'ai-scheduled',
  options: UploadOptions = {}
): Promise<UploadResult> {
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

  const token = await loadSession();
  const native = await postFileNative(
    `${API_BASE}/api/uploads`,
    media.uri,
    media.fileName,
    media.mimeType,
    { kind },
    token,
    options
  );
  const response = native ?? await postFile(`${API_BASE}/api/uploads`, form, token, options);
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`upload failed with ${response.status}`);
  }
  const data = JSON.parse(response.body) as { key: string; url?: string };
  return {
    key: data.key,
    url: data.url ?? `${API_BASE}/media/${data.key.replace(/^\/+/, '')}`,
    mocked: false,
  };
}

/**
 * Uploads a direct-message attachment to the private message/ R2 namespace.
 * Audio is accepted only for message attachments by the Worker.
 */
export async function uploadMessageFile(
  uri: string,
  fileName: string,
  mimeType: string,
  options: UploadOptions = {}
): Promise<UploadResult> {
  if (!isUploadApiConfigured) throw new Error('Messaging uploads require the Esogram API');
  const release = await startUploadKeepAlive();
  try {
    return await uploadMessageFileWithForm(uri, fileName, mimeType, options);
  } finally {
    release();
  }
}

async function uploadMessageFileWithForm(
  uri: string,
  fileName: string,
  mimeType: string,
  options: UploadOptions = {}
): Promise<UploadResult> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    form.append('file', blob, fileName);
  } else {
    form.append('file', { uri, name: fileName, type: mimeType } as unknown as Blob);
  }
  form.append('kind', 'message');
  const token = await loadSession();
  const native = await postFileNative(
    `${API_BASE}/api/uploads`,
    uri,
    fileName,
    mimeType,
    { kind: 'message' },
    token,
    options
  );
  const response = native ?? await postFile(`${API_BASE}/api/uploads`, form, token, options);
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`message attachment upload failed with ${response.status}`);
  }
  const data = JSON.parse(response.body) as { key: string; url?: string };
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

  const release = await startUploadKeepAlive();
  try {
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

    const data = await apiRequest<{ avatar_key: string; avatar_url?: string }>('/api/me/avatar', {
      method: 'POST',
      body: form,
    }, 60000);
    return {
      key: data.avatar_key,
      url: data.avatar_url ?? `${API_BASE}/media/${data.avatar_key.replace(/^\/+/, '')}`,
      mocked: false,
    };
  } finally {
    release();
  }
}
