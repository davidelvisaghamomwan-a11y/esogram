/**
 * Smart Media Engine — the decisions, with no device calls.
 *
 * A pure module: give it what the picker reported and the chosen quality, and
 * it says what to do. The device code in `optimize.ts` only carries the plan
 * out, and `scripts/media-plan.test.ts` checks the rules without a phone.
 *
 * Facts about the output, so nobody over-claims:
 *   - WebP at quality 90 and H.264 at the bitrates below are LOSSY. They look
 *     close to the source; they are never a pixel-for-pixel copy.
 *   - "Original Quality" is the only lossless path: the file is uploaded as it
 *     is, byte for byte, with no re-encode.
 */

export type QualityChoice = 'data_saver' | 'recommended' | 'original';

export type MediaInfo = {
  kind: 'image' | 'video';
  mimeType: string;
  width: number;
  height: number;
  /** Bytes, when the platform reports them. */
  bytes: number | null;
  /** Milliseconds, video only. */
  durationMs: number | null;
  /** Frames per second, video only. */
  frameRate?: number | null;
};

export type QualityPreset = {
  id: QualityChoice;
  /** Longest side of a stored photo, in pixels. */
  imageMaxDimension: number;
  /** WebP quality, 0–100. */
  imageQuality: number;
  /** Feed preview size (the picture the feed card draws). */
  previewDimension: number;
  /** Grid thumbnail size. */
  thumbnailDimension: number;
  /** A PNG at or under this size becomes lossless WebP: exact pixels, no blur. */
  losslessPngBytes: number;
  /** A WebP at or under this size and this size of screen is left alone. */
  skipImageBytes: number;
  /** Longest side of a stored video. 2160 keeps 4K. */
  videoMaxDimension: number;
  /** Bits per pixel per frame, the stand-in for a CRF near 19. */
  videoBitsPerPixel: number;
  /** Floor and ceiling for the video bitrate. */
  videoMinBitrate: number;
  videoMaxBitrate: number;
  /** A video at or under this many bytes and inside the frame limit is kept. */
  skipVideoBytes: number;
};

/** The default. Quality 90, 2560 px photos, 4K kept, about CRF 19. */
export const RECOMMENDED: QualityPreset = {
  id: 'recommended',
  imageMaxDimension: 2560,
  imageQuality: 90,
  previewDimension: 1080,
  thumbnailDimension: 320,
  losslessPngBytes: 2 * 1024 * 1024,
  skipImageBytes: 1.5 * 1024 * 1024,
  videoMaxDimension: 2160,
  // 0.12 bit per pixel per frame is close to H.264 CRF 19 at this size.
  videoBitsPerPixel: 0.12,
  videoMinBitrate: 2_000_000,
  videoMaxBitrate: 24_000_000,
  skipVideoBytes: 12 * 1024 * 1024,
};

/** Smaller files for slow networks: 1600 px photos, 1440 px video. */
export const DATA_SAVER: QualityPreset = {
  id: 'data_saver',
  imageMaxDimension: 1600,
  imageQuality: 80,
  previewDimension: 720,
  thumbnailDimension: 320,
  losslessPngBytes: 512 * 1024,
  skipImageBytes: 700 * 1024,
  videoMaxDimension: 1440,
  videoBitsPerPixel: 0.06,
  videoMinBitrate: 1_200_000,
  videoMaxBitrate: 8_000_000,
  skipVideoBytes: 6 * 1024 * 1024,
};

/** Never re-encoded. The numbers below are only used for the small variants. */
export const ORIGINAL: QualityPreset = {
  ...RECOMMENDED,
  id: 'original',
  imageQuality: 100,
  skipImageBytes: Number.MAX_SAFE_INTEGER,
  skipVideoBytes: Number.MAX_SAFE_INTEGER,
};

export const QUALITY_PRESETS: Record<QualityChoice, QualityPreset> = {
  data_saver: DATA_SAVER,
  recommended: RECOMMENDED,
  original: ORIGINAL,
};

export const DEFAULT_QUALITY: QualityChoice = 'recommended';

export const QUALITY_LABELS: Record<QualityChoice, { title: string; body: string }> = {
  data_saver: { title: 'Data Saver', body: 'Smaller files for slow networks.' },
  recommended: { title: 'Recommended Quality', body: 'Great quality, much smaller files.' },
  original: { title: 'Original Quality', body: 'Uploads the file as it is, with no compression.' },
};

/**
 * Size target for a compressed video, like Instagram's upload limit: most
 * clips land under this size. It is not a hard cap; a long clip keeps a
 * watchable bitrate and may finish a little above the target.
 */
export const TARGET_VIDEO_BYTES = 10 * 1024 * 1024;

/** Audio bitrate kept while a video is compressed. */
const VIDEO_AUDIO_BITRATE = 128_000;

/** The lowest video bitrate the size target will ask for. */
const VIDEO_SIZE_MIN_BITRATE = 800_000;

export const QUALITY_ORDER: QualityChoice[] = ['data_saver', 'recommended', 'original'];

/** A stored photo: webp (alpha kept), jpeg (no alpha), png (kept as it is). */
export type ImagePlan = {
  action: 'keep' | 'encode';
  width: number;
  height: number;
  format: 'webp' | 'jpeg' | 'png';
  /** 0–100, ignored when `lossless` is true. */
  quality: number;
  lossless: boolean;
  /** Why this plan was chosen, for the upload screen and the logs. */
  reason: string;
};

export type VideoPlan = {
  action: 'keep' | 'reencode';
  /** Longest side to keep; `null` keeps the source size. */
  maxDimension: number | null;
  /** Target video bitrate in bits per second, or null when not re-encoding. */
  bitrate: number | null;
  reason: string;
};

/**
 * The size inside a square limit. Never upscales: a small picture keeps its
 * own pixels.
 */
export function fitWithin(
  width: number,
  height: number,
  maxDimension: number
): { width: number; height: number } {
  if (!width || !height || maxDimension <= 0) return { width, height };
  const longest = Math.max(width, height);
  if (longest <= maxDimension) return { width, height };
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** True when the file is a still picture the engine can decode and re-encode. */
export function isStillImage(mimeType: string): boolean {
  return ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(
    mimeType.toLowerCase()
  );
}

/**
 * The image plan.
 *
 * Order matters: Original Quality wins; an animated GIF is never touched;
 * an already-small WebP is left alone; then the resize and the format.
 */
export function planImage(info: MediaInfo, choice: QualityChoice): ImagePlan {
  const preset = QUALITY_PRESETS[choice];
  const width = info.width;
  const height = info.height;
  const mime = info.mimeType.toLowerCase();
  const format: 'webp' | 'jpeg' = 'webp';

  if (choice === 'original') {
    return {
      action: 'keep',
      width,
      height,
      format,
      quality: 100,
      lossless: false,
      reason: 'Original Quality: the file is uploaded without a re-encode.',
    };
  }

  if (mime === 'image/gif') {
    return {
      action: 'keep',
      width,
      height,
      format,
      quality: 100,
      lossless: true,
      reason: 'An animated GIF is uploaded as it is, so the animation stays.',
    };
  }

  if (!isStillImage(mime)) {
    return {
      action: 'keep',
      width,
      height,
      format,
      quality: 100,
      lossless: false,
      reason: 'This picture format is uploaded as it is.',
    };
  }

  const insideLimit =
    Math.max(width, height) <= preset.imageMaxDimension && Math.max(width, height) > 0;
  const alreadyWebp = mime === 'image/webp';
  const small = info.bytes !== null && info.bytes <= preset.skipImageBytes;
  if (alreadyWebp && insideLimit && small) {
    return {
      action: 'keep',
      width,
      height,
      format,
      quality: preset.imageQuality,
      lossless: false,
      reason: 'Already an optimised WebP inside the size limit, so it is not compressed twice.',
    };
  }

  /*
   * A small PNG is left exactly as it is. That is the lossless path this
   * encoder can truly promise: every pixel and its transparency stay the same.
   * The WebP encoder in expo-image-manipulator only makes lossy WebP, so the
   * engine never labels its output lossless.
   */
  if (mime === 'image/png' && insideLimit && info.bytes !== null && info.bytes <= preset.losslessPngBytes) {
    return {
      action: 'keep',
      width,
      height,
      format: 'png',
      quality: 100,
      lossless: true,
      reason: 'A small PNG is uploaded as it is: every pixel and its transparency stay exact.',
    };
  }

  const target = fitWithin(width, height, preset.imageMaxDimension);
  return {
    action: 'encode',
    width: target.width,
    height: target.height,
    format,
    quality: preset.imageQuality,
    lossless: false,
    reason: `Photo to WebP at quality ${preset.imageQuality}, longest side ${preset.imageMaxDimension}.`,
  };
}

/**
 * The bitrate a target size needs. The pixel count, the frame rate and the
 * preset decide it; the result stays inside the preset's floor and ceiling so
 * a tiny clip is not starved and a 4K clip is not wasted.
 */
export function videoBitrate(
  width: number,
  height: number,
  frameRate: number | null | undefined,
  choice: QualityChoice
): number {
  const preset = QUALITY_PRESETS[choice];
  const fps = frameRate && frameRate > 0 ? frameRate : 30;
  const pixels = Math.max(1, width) * Math.max(1, height);
  const wanted = Math.round(pixels * fps * preset.videoBitsPerPixel);
  return Math.min(preset.videoMaxBitrate, Math.max(preset.videoMinBitrate, wanted));
}

/**
 * The video bitrate that brings a clip toward TARGET_VIDEO_BYTES, with a
 * quality floor so a long clip stays watchable.
 *
 * The length decides the budget; 6% is held back for the MP4 container and
 * 128 kbps is kept for the audio track. Returns null when the length is not
 * known, so the caller keeps its quality bitrate.
 */
export function videoBitrateForSize(durationMs: number | null | undefined): number | null {
  if (!durationMs || durationMs <= 0) return null;
  const seconds = durationMs / 1000;
  const budgetBits = TARGET_VIDEO_BYTES * 8 * 0.94;
  const videoBits = budgetBits - VIDEO_AUDIO_BITRATE * seconds;
  if (videoBits <= 0) return VIDEO_SIZE_MIN_BITRATE;
  return Math.max(VIDEO_SIZE_MIN_BITRATE, Math.floor(videoBits / seconds));
}

/**
 * The video plan.
 *
 * A suitable MP4 inside the preset's size and frame limit is kept as it is:
 * a re-encode of an already small file only loses quality. Everything else
 * is encoded to H.264 + AAC MP4 with the source frame rate (the encoder keeps
 * it) and a steady bitrate. That bitrate is lowered toward TARGET_VIDEO_BYTES
 * where the clip length allows it, so a raw phone video is compressed before
 * it reaches R2. Original Quality keeps the file untouched, as chosen.
 */
export function planVideo(info: MediaInfo, choice: QualityChoice): VideoPlan {
  const preset = QUALITY_PRESETS[choice];

  if (choice === 'original') {
    return {
      action: 'keep',
      maxDimension: null,
      bitrate: null,
      reason: 'Original Quality: the video is uploaded without a re-encode.',
    };
  }

  const mime = info.mimeType.toLowerCase();
  const insideFrame = Math.max(info.width, info.height) <= preset.videoMaxDimension;
  const small = info.bytes !== null && info.bytes <= preset.skipVideoBytes;
  if (mime === 'video/mp4' && insideFrame && small) {
    return {
      action: 'keep',
      maxDimension: null,
      bitrate: null,
      reason: 'Already an MP4 inside the size and frame limit, so it is not encoded again.',
    };
  }

  const longest = Math.max(info.width, info.height);
  const target = longest > preset.videoMaxDimension ? preset.videoMaxDimension : longest;
  const wanted = videoBitrate(info.width, info.height, info.frameRate, choice);
  const sizeCap = videoBitrateForSize(info.durationMs);
  const bitrate = sizeCap !== null ? Math.min(wanted, sizeCap) : wanted;
  return {
    action: 'reencode',
    maxDimension: target,
    bitrate,
    reason: bitrate < wanted
      ? `H.264 MP4 at ${target}px, compressed toward 10 MB, the source frame rate and audio sync kept.`
      : target < longest
        ? `H.264 MP4 at ${target}px, the source frame rate and audio sync kept.`
        : 'H.264 MP4 at the source size, the source frame rate and audio sync kept.',
  };
}

/** The bytes saved, and the share of the original they represent. */
export function sizeReport(
  originalBytes: number | null,
  optimizedBytes: number | null
): { savedBytes: number | null; savedPercent: number | null } {
  if (
    originalBytes === null ||
    optimizedBytes === null ||
    originalBytes <= 0 ||
    optimizedBytes < 0
  ) {
    return { savedBytes: null, savedPercent: null };
  }
  const savedBytes = originalBytes - optimizedBytes;
  return {
    savedBytes,
    savedPercent: Math.round((savedBytes / originalBytes) * 100),
  };
}
