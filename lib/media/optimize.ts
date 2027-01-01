/**
 * Smart Media Engine — the device work.
 *
 * `plan.ts` decides; this file carries the plan out. Photos go through
 * expo-image-manipulator (WebP quality 90, longest side 2560, alpha kept).
 * Videos go through react-native-compressor, which encodes H.264 + AAC MP4
 * with the source frame rate and keeps the audio track, so audio stays in sync.
 *
 * What this engine does not do, so nothing here over-claims:
 *   - expo-image-manipulator's WebP encoder is lossy only. A small PNG is left
 *     exactly as it is instead, which is the lossless path.
 *   - The video encoder takes a bitrate, not a CRF number and not a fast-start
 *     flag; `plan.ts` picks the bitrate that sits near CRF 19 at that size.
 *
 * Original Quality skips both encoders and uploads the picked file untouched.
 * Other qualities compress a large video toward TARGET_VIDEO_BYTES.
 */
import { Platform } from 'react-native';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { createPosterFrame, type PickedMedia } from '@/lib/uploads';
import {
  QUALITY_PRESETS,
  fitWithin,
  planImage,
  planVideo,
  sizeReport,
  type ImagePlan,
  type MediaInfo,
  type QualityChoice,
  type VideoPlan,
} from './plan';

export * from './plan';

export type OptimizePhase = 'reading' | 'compressing' | 'thumbnails' | 'done';

export type OptimizeProgress = (phase: OptimizePhase, fraction: number) => void;

/**
 * The media metadata that goes to D1 with the post. Every field is what the
 * device actually measured, not what the engine hoped for.
 */
export type MediaMetadata = {
  quality: QualityChoice;
  kind: 'image' | 'video';
  /** 'webp' | 'jpeg' | 'png' | 'mp4' | 'original'. */
  format: string;
  compression: 'none' | 'lossy' | 'lossless';
  original_mime_type: string;
  optimized_mime_type: string;
  original_bytes: number | null;
  optimized_bytes: number | null;
  original_width: number;
  original_height: number;
  optimized_width: number;
  optimized_height: number;
  duration_ms: number | null;
  frame_rate: number | null;
};

export type OptimizedMedia = {
  /** The file to upload. The input itself when nothing was re-encoded. */
  media: PickedMedia;
  /** 320 px grid thumbnail. */
  thumbnail: PickedMedia | null;
  /** Feed preview, 720–1080 px. */
  preview: PickedMedia | null;
  /** Still frame used before a video plays. */
  poster: PickedMedia | null;
  metadata: MediaMetadata;
  /** What happened, in words the upload screen can show. */
  report: {
    quality: QualityChoice;
    compressed: boolean;
    /** True when a video could not be converted and the original would have gone up. */
    fallback?: boolean;
    reason: string;
    savedBytes: number | null;
    savedPercent: number | null;
    /** Something the user should know, e.g. a fallback. */
    warning: string | null;
  };
};

export type OptimizeOptions = {
  onProgress?: OptimizeProgress;
  /** Stops a video encode between segments. */
  signal?: AbortSignal;
};

let cancellationId: string | null = null;

/** Stops the video encode that is running, if there is one. */
export function cancelOptimization(): void {
  const id = cancellationId;
  cancellationId = null;
  if (!id) return;
  try {
    // Loaded lazily so a device without the native module still compiles.
    const module = require('react-native-compressor') as typeof import('react-native-compressor');
    module.Video.cancelCompression(id);
  } catch {
    // Nothing to cancel on this platform.
  }
}

export function mediaInfo(media: PickedMedia, frameRate: number | null = null): MediaInfo {
  return {
    kind: media.kind,
    mimeType: media.mimeType,
    width: media.width,
    height: media.height,
    bytes: media.fileSize,
    durationMs: media.durationMs,
    frameRate,
  };
}

function replaceExtension(fileName: string, extension: string): string {
  return /\.[^.]+$/.test(fileName)
    ? fileName.replace(/\.[^.]+$/, `.${extension}`)
    : `${fileName}.${extension}`;
}

/** The byte size of a local file, when the platform can report it. */
async function localFileSize(uri: string): Promise<number | null> {
  try {
    const fileSystem = await import('expo-file-system');
    const FileClass = (fileSystem as { File?: new (uri: string) => { size: number | null } }).File;
    if (FileClass) {
      const size = new FileClass(uri).size;
      if (typeof size === 'number' && size > 0) return size;
    }
    const legacy = fileSystem as unknown as {
      getInfoAsync?: (uri: string) => Promise<{ exists: boolean; size?: number }>;
    };
    if (legacy.getInfoAsync) {
      const info = await legacy.getInfoAsync(uri);
      if (info.exists && typeof info.size === 'number') return info.size;
    }
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      return blob.size;
    }
  } catch {
    // The platform kept the size to itself; the caller shows "unknown".
  }
  return null;
}

function requireCompressor(): typeof import('react-native-compressor') | null {
  try {
    return require('react-native-compressor') as typeof import('react-native-compressor');
  } catch {
    return null;
  }
}

/** Re-encodes one still picture and returns the new file. */
async function encodeImage(
  media: PickedMedia,
  plan: ImagePlan
): Promise<PickedMedia> {
  const resize =
    plan.width !== media.width || plan.height !== media.height
      ? [{ resize: { width: plan.width, height: plan.height } }]
      : [];
  const result = await manipulateAsync(media.uri, resize, {
    compress: plan.quality / 100,
    format: plan.format === 'webp' ? SaveFormat.WEBP : SaveFormat.JPEG,
  });
  const extension = plan.format === 'webp' ? 'webp' : 'jpg';
  return {
    uri: result.uri,
    kind: 'image',
    fileName: replaceExtension(media.fileName, extension),
    mimeType: plan.format === 'webp' ? 'image/webp' : 'image/jpeg',
    width: result.width,
    height: result.height,
    fileSize: await localFileSize(result.uri),
    durationMs: null,
  };
}

/** A small JPEG copy of a still picture, for the grid or the feed preview. */
async function makeVariant(
  media: PickedMedia,
  longestSide: number,
  quality: number,
  suffix: string
): Promise<PickedMedia | null> {
  const longest = Math.max(media.width, media.height);
  if (!longest) return null;
  if (longest <= longestSide) return null;
  try {
    const result = await manipulateAsync(
      media.uri,
      [{ resize: { width: longestSide, height: Math.max(1, Math.round((media.height / media.width) * longestSide)) } }],
      { compress: quality, format: SaveFormat.JPEG }
    );
    return {
      uri: result.uri,
      kind: 'image',
      fileName: replaceExtension(`${media.fileName.replace(/\.[^.]+$/, '')}-${suffix}`, 'jpg'),
      mimeType: 'image/jpeg',
      width: result.width,
      height: result.height,
      fileSize: await localFileSize(result.uri),
      durationMs: null,
    };
  } catch {
    return null;
  }
}

async function optimizeImage(
  media: PickedMedia,
  choice: QualityChoice,
  options: OptimizeOptions
): Promise<OptimizedMedia> {
  const preset = QUALITY_PRESETS[choice];
  const plan = planImage(mediaInfo(media), choice);
  options.onProgress?.('compressing', 0.1);

  let uploaded = media;
  let warning: string | null = null;
  if (plan.action === 'encode') {
    try {
      uploaded = await encodeImage(media, plan);
    } catch (error) {
      // A HEIC the platform cannot decode, a corrupt file, an out-of-memory
      // rejection: keep the original rather than fail the post.
      warning = `This photo could not be re-encoded (${describeError(error)}). The original was uploaded instead.`;
      uploaded = media;
    }
  }
  options.onProgress?.('thumbnails', 0.5);

  const preview = uploaded.kind === 'image' ? await makeVariant(uploaded, preset.previewDimension, 0.85, 'preview') : null;
  const thumbnail =
    uploaded.kind === 'image' ? await makeVariant(uploaded, preset.thumbnailDimension, 0.75, 'thumb') : null;
  options.onProgress?.('done', 1);

  const compressed = uploaded.uri !== media.uri;
  const sizes = sizeReport(media.fileSize, uploaded.fileSize);
  return {
    media: uploaded,
    thumbnail,
    preview,
    poster: null,
    metadata: metadataOf(media, uploaded, {
      choice,
      plan,
      frameRate: null,
      compression: compressed ? 'lossy' : plan.lossless ? 'lossless' : 'none',
    }),
    report: {
      quality: choice,
      compressed,
      reason: warning ?? plan.reason,
      savedBytes: sizes.savedBytes,
      savedPercent: sizes.savedPercent,
      warning,
    },
  };
}

async function optimizeVideo(
  media: PickedMedia,
  choice: QualityChoice,
  options: OptimizeOptions
): Promise<OptimizedMedia> {
  const preset = QUALITY_PRESETS[choice];
  let frameRate: number | null = null;
  let warning: string | null = null;
  let fallback = false;
  let uploaded = media;
  const plan: VideoPlan = planVideo(mediaInfo(media, frameRate), choice);

  if (plan.action === 'reencode') {
    const compressor = requireCompressor();
    if (!compressor) {
      fallback = true;
      warning =
        'On-device video compression is not in this build, so the video was uploaded as it is. Build a new binary (EAS) to turn it on.';
    } else if (options.signal?.aborted) {
      throw new Error('cancelled');
    } else {
      try {
        const uri = await compressor.Video.compress(
          media.uri,
          {
            compressionMethod: 'manual',
            maxSize: plan.maxDimension ?? undefined,
            bitrate: plan.bitrate ?? undefined,
            minimumFileSizeForCompress: 0,
            // Strip the GPS tag and the creation date from the copy we upload.
            preserveMetadata: false,
            getCancellationId: (id) => {
              cancellationId = id;
            },
          },
          (progress) => options.onProgress?.('compressing', progress)
        );
        cancellationId = null;
        if (uri && uri !== media.uri) {
          uploaded = {
            uri,
            kind: 'video',
            fileName: replaceExtension(media.fileName, 'mp4'),
            mimeType: 'video/mp4',
            width: media.width,
            height: media.height,
            fileSize: await localFileSize(uri),
            durationMs: media.durationMs,
          };
        } else {
          warning = 'The video was already suitable, so it was uploaded as it is.';
        }
      } catch (error) {
        cancellationId = null;
        if (options.signal?.aborted) throw new Error('cancelled');
        fallback = true;
        warning = `This video could not be compressed (${describeError(error)}). The original was uploaded instead.`;
      }
    }
  }

  options.onProgress?.('thumbnails', 0.6);
  const posterFrame = await createPosterFrame(uploaded);
  const preview = posterFrame
    ? await makeVariant(posterFrame, preset.previewDimension, 0.85, 'preview')
    : null;
  const thumbnail = posterFrame
    ? await makeVariant(posterFrame, preset.thumbnailDimension, 0.75, 'thumb')
    : null;
  options.onProgress?.('done', 1);

  const compressed = uploaded.uri !== media.uri;
  const sizes = sizeReport(media.fileSize, uploaded.fileSize);
  return {
    media: uploaded,
    thumbnail,
    preview,
    poster: posterFrame,
    metadata: metadataOf(media, uploaded, {
      choice,
      plan,
      frameRate,
      compression: compressed ? 'lossy' : 'none',
    }),
    report: {
      quality: choice,
      compressed,
      reason: warning ?? plan.reason,
      savedBytes: sizes.savedBytes,
      savedPercent: sizes.savedPercent,
      warning,
      fallback,
    },
  };
}

function metadataOf(
  original: PickedMedia,
  optimized: PickedMedia,
  options: {
    choice: QualityChoice;
    plan: ImagePlan | VideoPlan;
    frameRate: number | null;
    compression: MediaMetadata['compression'];
  }
): MediaMetadata {
  const isVideo = original.kind === 'video';
  return {
    quality: options.choice,
    kind: original.kind,
    format: isVideo
      ? optimized.mimeType === 'video/mp4' && optimized !== original
        ? 'h264-mp4'
        : 'original'
      : optimized.mimeType === 'image/webp'
        ? 'webp'
        : optimized.mimeType === 'image/png'
          ? 'png'
          : optimized === original
            ? 'original'
            : 'jpeg',
    compression: options.compression,
    original_mime_type: original.mimeType,
    optimized_mime_type: optimized.mimeType,
    original_bytes: original.fileSize,
    optimized_bytes: optimized.fileSize,
    original_width: original.width,
    original_height: original.height,
    optimized_width: optimized.width,
    optimized_height: optimized.height,
    duration_ms: original.durationMs,
    frame_rate: options.frameRate,
  };
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/ENOSPC|no space|disk full/i.test(message)) {
    return 'the device is out of storage space';
  }
  if (/memory|OOM/i.test(message)) {
    return 'the file is too large for this device to process';
  }
  return message.length > 120 ? `${message.slice(0, 120)}…` : message;
}

/**
 * Optimises one picked file for the chosen quality.
 *
 * Never throws for a compression problem: when an encoder refuses, the original
 * file is returned with a `warning` the screen shows. It throws only when the
 * caller cancels.
 */
export async function optimizeMedia(
  media: PickedMedia,
  choice: QualityChoice,
  options: OptimizeOptions = {}
): Promise<OptimizedMedia> {
  options.onProgress?.('reading', 0);
  if (options.signal?.aborted) throw new Error('cancelled');
  const result =
    media.kind === 'video'
      ? await optimizeVideo(media, choice, options)
      : await optimizeImage(media, choice, options);
  if (options.signal?.aborted) throw new Error('cancelled');
  return result;
}

/**
 * Second, smaller H.264 copy (Data Saver preset) kept beside the main video.
 * Returns null when the source is already small enough or no encoder exists.
 */
export async function makeLowQualityVideo(
  media: PickedMedia,
  options: OptimizeOptions = {}
): Promise<PickedMedia | null> {
  if (media.kind !== 'video') return null;
  const plan = planVideo(mediaInfo(media), 'data_saver');
  if (plan.action !== 'reencode') return null;
  const compressor = requireCompressor();
  if (!compressor) return null;
  if (options.signal?.aborted) throw new Error('cancelled');
  try {
    const uri = await compressor.Video.compress(
      media.uri,
      {
        compressionMethod: 'manual',
        maxSize: plan.maxDimension ?? undefined,
        bitrate: plan.bitrate ?? undefined,
        minimumFileSizeForCompress: 0,
        preserveMetadata: false,
        getCancellationId: (id) => {
          cancellationId = id;
        },
      },
      (progress) => options.onProgress?.('compressing', progress)
    );
    cancellationId = null;
    if (!uri || uri === media.uri) return null;
    if (options.signal?.aborted) throw new Error('cancelled');
    const longest = Math.max(media.width, media.height) || 1;
    const scale = plan.maxDimension && longest > plan.maxDimension ? plan.maxDimension / longest : 1;
    return {
      uri,
      kind: 'video',
      fileName: replaceExtension(media.fileName.replace(/\.[^.]+$/, ''), 'low.mp4'),
      mimeType: 'video/mp4',
      width: Math.max(1, Math.round(media.width * scale)),
      height: Math.max(1, Math.round(media.height * scale)),
      fileSize: await localFileSize(uri),
      durationMs: media.durationMs,
    };
  } catch (error) {
    cancellationId = null;
    if (options.signal?.aborted) throw new Error('cancelled');
    return null;
  }
}

/**
 * One vertical reel quality (360p or 720p). The native encoder creates H.264 +
 * AAC MP4 with the source frame rate; on Android react-native-compressor moves
 * the moov atom in front of mdat (faststart) for every output. The longest side
 * is set for 9:16 reels: 640 for 360p, 1280 for 720p.
 */
export async function makeReelVariantVideo(
  media: PickedMedia,
  quality: 360 | 720,
  options: OptimizeOptions = {}
): Promise<PickedMedia | null> {
  if (media.kind !== 'video') return null;
  const compressor = requireCompressor();
  if (!compressor) return null;
  if (options.signal?.aborted) throw new Error('cancelled');
  const maxDimension = quality === 360 ? 640 : 1280;
  const bitrate = quality === 360 ? 500_000 : 2_400_000;
  try {
    const uri = await compressor.Video.compress(
      media.uri,
      {
        compressionMethod: 'manual',
        maxSize: maxDimension,
        bitrate,
        minimumFileSizeForCompress: 0,
        preserveMetadata: false,
        getCancellationId: (id) => {
          cancellationId = id;
        },
      },
      (progress) => options.onProgress?.('compressing', progress)
    );
    cancellationId = null;
    if (!uri || uri === media.uri) throw new Error('The video encoder did not create a new file.');
    if (options.signal?.aborted) throw new Error('cancelled');
    const target = fitWithin(media.width, media.height, maxDimension);
    return {
      uri,
      kind: 'video',
      fileName: replaceExtension(media.fileName.replace(/\.[^.]+$/, ''), `${quality}p.mp4`),
      mimeType: 'video/mp4',
      width: target.width,
      height: target.height,
      fileSize: await localFileSize(uri),
      durationMs: media.durationMs,
    };
  } catch (error) {
    cancellationId = null;
    if (options.signal?.aborted) throw new Error('cancelled');
    throw error;
  }
}

/** The three-line summary the upload screen shows under the preview. */
export function describeBytes(bytes: number | null): string {
  if (bytes === null) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function describeSavings(savedBytes: number | null, savedPercent: number | null): string {
  if (savedBytes === null || savedPercent === null) return 'Size change unknown';
  if (savedBytes <= 0) return `No size gain (${describeBytes(Math.abs(savedBytes))} larger)`;
  return `${savedPercent}% smaller, ${describeBytes(savedBytes)} saved`;
}
