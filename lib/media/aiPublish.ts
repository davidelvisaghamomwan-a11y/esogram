/**
 * Fast AI character upload pipeline.
 *
 * Photos become WebP and videos become H.264 MP4 before any byte is uploaded.
 * Every video also gets a poster, a 320 px thumbnail, a preview and a smaller
 * H.264 copy. Files go to the CDN-backed R2 namespace with progress, then the
 * post is saved with the keys. The composer does not wait for this: the
 * durable queue (store/aiUploadStore + lib/aiUploadQueue) runs it in the
 * background.
 */
import {
  DEFAULT_QUALITY,
  makeLowQualityVideo,
  optimizeMedia,
  type MediaMetadata,
  type OptimizedMedia,
} from '@/lib/media';
import { uploadAiMedia, type PickedMedia } from '@/lib/uploads';
import { aiCharacters } from '@/lib/aiCharactersApi';

export type AiUploadProgress = (fraction: number, label: string) => void;

export type AiUploadOptions = {
  signal?: AbortSignal;
  onProgress?: AiUploadProgress;
};

export type PreparedAiMediaKeys = {
  mediaKeys?: string[];
  videoKey?: string;
  posterKey?: string;
  thumbKey?: string;
  previewKey?: string;
  lowKey?: string;
  thumbKeys?: string[];
  previewKeys?: string[];
  mediaMetadata?: object | null;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

function optimizeLabel(phase: string): number {
  if (phase === 'compressing') return 0.7;
  if (phase === 'thumbnails') return 0.9;
  if (phase === 'done') return 1;
  return 0;
}

async function runOptimize(
  media: PickedMedia,
  options: AiUploadOptions,
  rangeStart: number,
  rangeEnd: number,
  label: string
): Promise<OptimizedMedia> {
  return optimizeMedia(media, DEFAULT_QUALITY, {
    signal: options.signal,
    onProgress: (phase, fraction) => {
      const span = rangeEnd - rangeStart;
      if (phase === 'compressing') options.onProgress?.(clamp01(rangeStart + clamp01(fraction) * 0.7 * span), label);
      else if (phase === 'thumbnails') options.onProgress?.(clamp01(rangeStart + (0.7 + clamp01(fraction) * 0.2) * span), label);
      else if (phase === 'done') options.onProgress?.(clamp01(rangeStart + span), label);
      else if (optimizeLabel(phase) === 0) options.onProgress?.(clamp01(rangeStart), label);
    },
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new Error('cancelled');
}

/**
 * Compresses an avatar photo to WebP before the character is created. The
 * avatar request itself stays a normal multipart call; it is small.
 */
export async function optimizedAvatarMedia(photo: PickedMedia, options: AiUploadOptions = {}): Promise<PickedMedia> {
  const optimized = await runOptimize(photo, options, 0, 1, 'Compressing photo');
  return optimized.media;
}

/**
 * Prepares, uploads and publishes one AI character post.
 * Throws `Error('cancelled')` when the signal aborts.
 */
export async function uploadPreparedAiPost(
  input: {
    characterId: string;
    body: string;
    soundtrack?: { audioId: string; audioName: string; audioArtist: string };
    scheduledAt?: string | null;
    photos?: PickedMedia[];
    video?: PickedMedia | null;
  } & AiUploadOptions
): Promise<{ id: string; scheduled_at?: string }> {
  const photos = input.photos ?? [];
  const video = input.video ?? null;
  if (!photos.length && !video) throw new Error('Choose a photo or a video first.');
  if (photos.length && video) throw new Error('Choose photos or one video, not both.');
  const kind = input.scheduledAt ? 'ai-scheduled' : 'ai-character';
  const report = (fraction: number, label: string) => input.onProgress?.(clamp01(fraction), label);
  const checkAbort = () => throwIfAborted(input.signal);

  const prepared: PreparedAiMediaKeys = {};
  let mediaMetadata: MediaMetadata | null = null;
  // 0-94%: device work and file uploads. 94-100%: save the post row.
  const uploadSpan = 0.94;

  if (photos.length) {
    const perPhoto = uploadSpan / photos.length;
    const mediaKeys: string[] = [];
    const thumbKeys: string[] = [];
    const previewKeys: string[] = [];
    for (let index = 0; index < photos.length; index += 1) {
      checkAbort();
      const base = index * perPhoto;
      const step = (fraction: number, label: string) => report(base + perPhoto * clamp01(fraction), label);

      step(0, 'Compressing photo');
      const optimized = await runOptimize(photos[index], {
        signal: input.signal,
        onProgress: (fraction, label) => step(fraction, label),
      }, 0, 0.3, 'Compressing photo');
      checkAbort();
      if (!mediaMetadata) mediaMetadata = optimized.metadata;

      step(0.3, 'Uploading photo');
      const main = await uploadAiMedia(optimized.media, kind, {
        signal: input.signal,
        onProgress: (fraction) => step(0.3 + fraction * 0.4, 'Uploading photo'),
      });
      mediaKeys.push(main.key);

      let thumb = '';
      if (optimized.thumbnail) {
        step(0.7, 'Uploading thumbnail');
        thumb = (await uploadAiMedia(optimized.thumbnail, kind, { signal: input.signal })).key;
      }
      let preview = '';
      if (optimized.preview) {
        step(0.82, 'Uploading preview');
        preview = (await uploadAiMedia(optimized.preview, kind, { signal: input.signal })).key;
      }
      thumbKeys.push(thumb);
      previewKeys.push(preview);
      step(0.94, 'Photo ready');
    }
    prepared.mediaKeys = mediaKeys;
    prepared.thumbKeys = thumbKeys;
    prepared.previewKeys = previewKeys;
    // The first photo's keys double as the cover variants.
    prepared.thumbKey = thumbKeys.find(Boolean) || undefined;
    prepared.previewKey = previewKeys.find(Boolean) || undefined;
  } else if (video) {
    const step = (fraction: number, label: string) => report(uploadSpan * clamp01(fraction), label);
    step(0, 'Compressing video');
    const optimized = await runOptimize(video, {
      signal: input.signal,
      onProgress: (fraction, label) => step(fraction, label),
    }, 0, 0.3, 'Compressing video');
    // Fail closed: never publish the unconverted original when conversion failed.
    if (optimized.report.fallback) {
      throw new Error('This video could not be converted to a playable format. Please try again.');
    }
    checkAbort();
    mediaMetadata = optimized.metadata;

    // A second, smaller H.264 copy for slow networks and Data Saver.
    step(0.3, 'Making smaller video');
    let low: PickedMedia | null = null;
    try {
      low = await makeLowQualityVideo(video, {
        signal: input.signal,
        onProgress: (_phase, fraction) => step(0.3 + clamp01(fraction) * 0.1, 'Making smaller video'),
      });
    } catch (error) {
      if (input.signal?.aborted || (error instanceof Error && error.message === 'cancelled')) throw new Error('cancelled');
      low = null;
    }
    checkAbort();

    step(0.4, 'Uploading video');
    const main = await uploadAiMedia(optimized.media, kind, {
      signal: input.signal,
      onProgress: (fraction) => step(0.4 + fraction * 0.36, 'Uploading video'),
    });
    prepared.videoKey = main.key;
    prepared.mediaKeys = [main.key];

    if (optimized.thumbnail) {
      step(0.76, 'Uploading thumbnail');
      prepared.thumbKey = (await uploadAiMedia(optimized.thumbnail, kind, { signal: input.signal })).key;
    }
    if (optimized.poster) {
      step(0.82, 'Uploading video poster');
      prepared.posterKey = (await uploadAiMedia(optimized.poster, kind, { signal: input.signal })).key;
    }
    if (optimized.preview) {
      step(0.88, 'Uploading preview');
      prepared.previewKey = (await uploadAiMedia(optimized.preview, kind, { signal: input.signal })).key;
    }
    if (!prepared.thumbKey && prepared.posterKey) prepared.thumbKey = prepared.posterKey;
    if (!prepared.previewKey && prepared.posterKey) prepared.previewKey = prepared.posterKey;
    if (low) {
      step(0.92, 'Uploading smaller video');
      prepared.lowKey = (await uploadAiMedia(low, kind, { signal: input.signal })).key;
      mediaMetadata = {
        ...optimized.metadata,
        low: {
          format: 'h264-mp4',
          bytes: low.fileSize,
          width: low.width,
          height: low.height,
        },
      } as MediaMetadata;
    }
    step(0.96, 'Video ready');
  }

  checkAbort();
  report(0.95, input.scheduledAt ? 'Saving scheduled post' : 'Saving post');
  const result = await aiCharacters.publishPrepared({
    characterId: input.characterId,
    body: input.body ?? '',
    soundtrack: input.soundtrack,
    scheduledAt: input.scheduledAt ?? undefined,
    mediaKeys: prepared.mediaKeys,
    videoKey: prepared.videoKey,
    posterKey: prepared.posterKey,
    thumbKey: prepared.thumbKey,
    previewKey: prepared.previewKey,
    lowKey: prepared.lowKey,
    thumbKeys: photos.length ? prepared.thumbKeys : undefined,
    previewKeys: photos.length ? prepared.previewKeys : undefined,
    mediaMetadata: prepared.mediaMetadata ?? mediaMetadata,
  });
  report(1, input.scheduledAt ? 'Post scheduled' : 'Post published');
  return result;
}
