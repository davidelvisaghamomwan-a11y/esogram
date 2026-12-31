/**
 * Checks for the Smart Media Engine decision rules.
 *
 * Runs on Node alone (Node 22.6+ strips the types):
 *   node scripts/media-plan.test.ts
 *
 * It covers the rules, not the encoders: an encoder needs a phone. The plan
 * decides the size, the format and the bitrate; these tests prove those
 * numbers and that large videos are compressed toward the 10 MB target.
 */
import assert from 'node:assert/strict';
import {
  DATA_SAVER,
  TARGET_VIDEO_BYTES,
  ORIGINAL,
  QUALITY_PRESETS,
  RECOMMENDED,
  fitWithin,
  planImage,
  planVideo,
  sizeReport,
  videoBitrate,
  videoBitrateForSize,
  type MediaInfo,
} from '../lib/media/plan.ts';

let checks = 0;
function ok(condition: unknown, message: string) {
  assert.ok(condition, message);
  checks += 1;
}
function equal<T>(actual: T, expected: T, message: string) {
  assert.deepEqual(actual, expected, message);
  checks += 1;
}

const photo = (over: Partial<MediaInfo> = {}): MediaInfo => ({
  kind: 'image',
  mimeType: 'image/jpeg',
  width: 4032,
  height: 3024,
  bytes: 5 * 1024 * 1024,
  durationMs: null,
  ...over,
});

const video = (over: Partial<MediaInfo> = {}): MediaInfo => ({
  kind: 'video',
  mimeType: 'video/quicktime',
  width: 1920,
  height: 1080,
  bytes: 40 * 1024 * 1024,
  durationMs: 20_000,
  frameRate: 30,
  ...over,
});

/* ------------------------------- presets -------------------------------- */

equal(RECOMMENDED.imageQuality, 90, 'the default WebP quality is 90');
equal(RECOMMENDED.imageMaxDimension, 2560, 'the default longest side is 2560');
equal(QUALITY_PRESETS.recommended, RECOMMENDED, 'recommended is the default preset');
ok(DATA_SAVER.imageMaxDimension < RECOMMENDED.imageMaxDimension, 'Data Saver is smaller');
equal(ORIGINAL.imageQuality, 100, 'Original Quality asks for no loss');

/* --------------------------------- fit ---------------------------------- */

equal(fitWithin(4032, 3024, 2560), { width: 2560, height: 1920 }, '4:3 fits 2560 without a stretch');
equal(fitWithin(3024, 4032, 2560), { width: 1920, height: 2560 }, 'portrait 3:4 fits 2560');
equal(fitWithin(1200, 900, 2560), { width: 1200, height: 900 }, 'a small picture is not resized');
equal(fitWithin(1000, 4000, 2560), { width: 640, height: 2560 }, 'a tall strip keeps its shape');

/* -------------------------------- images -------------------------------- */

const bigJpeg = planImage(photo(), 'recommended');
equal(bigJpeg.action, 'encode', 'a 12 MP JPEG is encoded');
equal([bigJpeg.width, bigJpeg.height], [2560, 1920], 'the JPEG is resized to 2560');
equal([bigJpeg.format, bigJpeg.quality], ['webp', 90], 'the JPEG becomes WebP at 90');
ok(bigJpeg.reason.length > 10, 'the plan explains itself');

const png = planImage(
  photo({ mimeType: 'image/png', width: 1200, height: 900, bytes: 900 * 1024 }),
  'recommended'
);
ok(png.lossless, 'a small PNG is kept, so no pixel is lost');
equal(png.action, 'keep', 'the lossless path never re-encodes');
equal(png.format, 'png', 'the PNG keeps its alpha channel');

const hugePng = planImage(photo({ mimeType: 'image/png', bytes: 9 * 1024 * 1024 }), 'recommended');
ok(!hugePng.lossless, 'a huge PNG uses lossy WebP, so the file gets smaller');

const optimisedWebp = planImage(
  photo({ mimeType: 'image/webp', width: 1080, height: 1080, bytes: 400 * 1024 }),
  'recommended'
);
equal(optimisedWebp.action, 'keep', 'an optimised WebP is not compressed twice');

const bigWebp = planImage(
  photo({ mimeType: 'image/webp', width: 6000, height: 4000, bytes: 3 * 1024 * 1024 }),
  'recommended'
);
equal(bigWebp.action, 'encode', 'a WebP that is still too big is re-encoded');
equal(bigWebp.width, 2560, 'and resized');

const gif = planImage(photo({ mimeType: 'image/gif', bytes: 2 * 1024 * 1024 }), 'recommended');
equal(gif.action, 'keep', 'an animated GIF is kept as it is');

const heic = planImage(photo({ mimeType: 'image/heic' }), 'recommended');
equal(heic.action, 'encode', 'a HEIC photo is converted');
equal(heic.format, 'webp', 'a HEIC photo becomes WebP');

const originalPhoto = planImage(photo({ mimeType: 'image/png' }), 'original');
equal(originalPhoto.action, 'keep', 'Original Quality never re-encodes a photo');

const saverPhoto = planImage(photo(), 'data_saver');
equal(saverPhoto.width, 1600, 'Data Saver caps a photo at 1600');
equal(saverPhoto.quality, 80, 'Data Saver uses quality 80');

/* -------------------------------- videos -------------------------------- */

const mov = planVideo(video(), 'recommended');
equal(mov.action, 'reencode', 'a MOV is re-encoded to MP4');
equal(mov.maxDimension, 1920, 'a 1080p video keeps 1080p');
ok((mov.bitrate ?? 0) >= RECOMMENDED.videoMinBitrate, 'the bitrate has a floor');

const smallMp4 = planVideo(
  video({ mimeType: 'video/mp4', width: 1280, height: 720, bytes: 3 * 1024 * 1024 }),
  'recommended'
);
equal(smallMp4.action, 'keep', 'a small suitable MP4 is not re-encoded');

const uhd = planVideo(video({ mimeType: 'video/mp4', width: 3840, height: 2160, bytes: 120 * 1024 * 1024 }), 'recommended');
equal(uhd.action, 'reencode', 'a 4K video is re-encoded');
equal(uhd.maxDimension, 2160, '4K stays 4K at Recommended Quality');

const vertical = planVideo(video({ width: 1080, height: 1920 }), 'recommended');
equal(vertical.maxDimension, 1920, 'a portrait video keeps its long side');

const originalVideo = planVideo(video(), 'original');
equal(originalVideo.action, 'keep', 'Original Quality never re-encodes a video');
equal(originalVideo.bitrate, null, 'no bitrate is set for an original upload');

const raw47 = planVideo(video({ mimeType: 'video/mp4', width: 720, height: 1280, bytes: 47 * 1024 * 1024, durationMs: 20_000 }), 'recommended');
equal(raw47.action, 'reencode', 'a raw 47 MB MP4 is compressed before upload');
ok((raw47.bitrate ?? Infinity) <= (videoBitrateForSize(20_000) ?? 0), 'a 20 second clip aims for the 10 MB target');
const raw47Long = planVideo(video({ mimeType: 'video/mp4', width: 720, height: 1280, bytes: 47 * 1024 * 1024, durationMs: 103_000 }), 'recommended');
equal(raw47Long.action, 'reencode', 'a long raw clip is compressed too');
ok((raw47Long.bitrate ?? 0) >= 800_000, 'a long clip keeps a watchable bitrate above the target may allow');
equal(TARGET_VIDEO_BYTES, 10 * 1024 * 1024, 'the compression target is 10 MB');
ok((videoBitrateForSize(60_000) ?? 0) * 60 / 8 < TARGET_VIDEO_BYTES, 'a one minute clip fits the target');
ok((videoBitrateForSize(15_000) ?? 0) > (videoBitrateForSize(60_000) ?? 0), 'a shorter clip may use a higher bitrate');

const saverVideo = planVideo(video({ width: 3840, height: 2160, bytes: 100 * 1024 * 1024 }), 'data_saver');
equal(saverVideo.maxDimension, 1440, 'Data Saver caps a video at 1440');
ok((saverVideo.bitrate ?? 0) < (videoBitrate(3840, 2160, 30, 'recommended')), 'Data Saver asks for less');

/* ------------------------------- bitrates ------------------------------- */

const bitrate1080 = videoBitrate(1920, 1080, 30, 'recommended');
const bitrate4k = videoBitrate(3840, 2160, 60, 'recommended');
ok(bitrate4k > bitrate1080, '4K at 60 fps needs more than 1080p at 30');
ok(bitrate4k <= RECOMMENDED.videoMaxBitrate, 'the ceiling holds');
equal(videoBitrate(320, 240, 24, 'recommended'), RECOMMENDED.videoMinBitrate, 'a tiny clip gets the floor');

/* -------------------------------- savings ------------------------------- */

const report = sizeReport(5 * 1024 * 1024, 1024 * 1024);
equal(report.savedBytes, 4 * 1024 * 1024, 'the saved bytes are exact');
equal(report.savedPercent, 80, 'the saved share is rounded to a percent');
equal(sizeReport(null, 100), { savedBytes: null, savedPercent: null }, 'an unknown source has no claim');
equal(sizeReport(1000, 1200), { savedBytes: -200, savedPercent: -20 }, 'a bigger output is reported as a loss');

console.log(`media-plan: ${checks} checks passed`);
