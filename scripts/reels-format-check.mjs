#!/usr/bin/env node
/**
 * Reels format checker: does a video file fit the Reels format?
 *
 *   node scripts/reels-format-check.mjs clip.mp4 [another.mov ...]
 *
 * Rules:
 *   - aspect ratio from 1.91:1 (wide) up to 9:16 (tall)
 *   - at least 30 frames per second
 *   - at least 720 pixels on the shorter side
 *
 * The file is only read: nothing is uploaded and nothing is changed. There is
 * no dependency and no ffprobe: an MP4 or MOV file (what a phone records) keeps
 * its size, its frame rate and its rotation in its own boxes, so a small box
 * reader gets them. Other containers, WebM for example, are reported as
 * unsupported instead of guessed at.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The format a reel must have. */
export const REEL_LIMITS = {
  /** Width / height of the tallest frame: 9:16. */
  ratioMin: 9 / 16,
  /** Width / height of the widest frame: 1.91:1. */
  ratioMax: 1.91,
  /** Pixels on the shorter side. */
  minShortSide: 720,
  minFps: 30,
  /** 29.97 fps is a 30 fps camera, so it is not rejected. */
  fpsTolerance: 0.1,
};

/** Boxes that hold other boxes; the reader walks into them. */
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'moof', 'traf', 'mvex']);

/** Splits one byte range into boxes. A bad length stops the walk. */
function readBoxes(buffer, start, end) {
  const boxes = [];
  let offset = start;
  while (offset + 8 <= end) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end) break;
      size = Number(buffer.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header || offset + size > end) break;
    boxes.push({ type, start: offset, body: offset + header, end: offset + size });
    offset += size;
  }
  return boxes;
}

function children(buffer, box) {
  if (!CONTAINERS.has(box.type)) return [];
  return readBoxes(buffer, box.body, box.end);
}

/** Depth-first search for the first box of a type under `box`. */
function find(buffer, box, type) {
  for (const child of children(buffer, box)) {
    if (child.type === type) return child;
    const deeper = find(buffer, child, type);
    if (deeper) return deeper;
  }
  return null;
}

/**
 * Track header: the frame size and the rotation, which MP4 stores as a matrix.
 * A phone clip is often 1920x1080 with a 90 degree rotation, and the reel
 * player shows it 1080x1920, so the size is swapped the same way.
 */
function readTrackHeader(buffer, tkhd) {
  if (!tkhd) return null;
  const version = buffer.readUInt8(tkhd.start + 8);
  // Version 0 keeps 32-bit times, version 1 keeps 64-bit times: 12 bytes more.
  const widthOffset = tkhd.start + (version === 1 ? 96 : 84);
  const heightOffset = widthOffset + 4;
  const matrixOffset = tkhd.start + (version === 1 ? 60 : 48);
  if (heightOffset + 4 > tkhd.end) return null;

  let width = Math.round(buffer.readUInt32BE(widthOffset) / 65536);
  let height = Math.round(buffer.readUInt32BE(heightOffset) / 65536);
  if (width <= 0 || height <= 0) return null;

  const a = buffer.readInt32BE(matrixOffset) / 65536;
  const b = buffer.readInt32BE(matrixOffset + 4) / 65536;
  const d = buffer.readInt32BE(matrixOffset + 16) / 65536;
  const rotated = Math.abs(a) < 0.01 && Math.abs(d) < 0.01 && Math.abs(Math.abs(b) - 1) < 0.01;
  if (rotated) [width, height] = [height, width];

  return { width, height };
}

/** Time scale and duration of one track, in that track's own units. */
function readMediaHeader(buffer, mdhd) {
  if (!mdhd) return null;
  const version = buffer.readUInt8(mdhd.start + 8);
  const timescaleOffset = mdhd.start + 12 + (version === 1 ? 16 : 8);
  if (timescaleOffset + 4 > mdhd.end) return null;
  const timescale = buffer.readUInt32BE(timescaleOffset);
  const duration =
    version === 1
      ? timescaleOffset + 12 <= mdhd.end
        ? Number(buffer.readBigUInt64BE(timescaleOffset + 4))
        : 0
      : timescaleOffset + 8 <= mdhd.end
        ? buffer.readUInt32BE(timescaleOffset + 4)
        : 0;
  if (!timescale) return null;
  return { timescale, duration };
}

/** Sum of the sample counts in `stts`: the number of frames in the track. */
function countSamples(buffer, stts) {
  if (!stts || stts.body + 8 > stts.end) return 0;
  const entries = buffer.readUInt32BE(stts.body + 4);
  let samples = 0;
  for (let index = 0; index < entries; index += 1) {
    const entry = stts.body + 8 + index * 8;
    if (entry + 8 > stts.end) break;
    samples += buffer.readUInt32BE(entry);
  }
  return samples;
}

function readMvhdDuration(buffer, moov) {
  const mvhd = find(buffer, moov, 'mvhd');
  const header = readMediaHeader(buffer, mvhd);
  if (!header || !header.duration) return null;
  return (header.duration / header.timescale) * 1000;
}

/**
 * Reads a whole MP4/MOV file.
 *
 * Returns `{ container: 'mp4', width, height, fps, durationMs }` or throws when
 * the file is not an ISO base media file. `fps` and `durationMs` are null when
 * the header does not state them (a fragmented file, for example).
 */
export function readVideoInfo(buffer) {
  const top = readBoxes(buffer, 0, buffer.length);
  const moov = top.find((box) => box.type === 'moov');
  if (!top.some((box) => box.type === 'ftyp') || !moov) {
    throw new Error('not an MP4 or MOV file');
  }

  const durationMs = readMvhdDuration(buffer, moov);
  let video = null;
  for (const trak of children(buffer, moov).filter((box) => box.type === 'trak')) {
    const hdlr = find(buffer, trak, 'hdlr');
    // hdlr: version and flags, a pre_defined word, then the handler type.
    const handler =
      hdlr && hdlr.body + 12 <= hdlr.end
        ? buffer.toString('latin1', hdlr.body + 8, hdlr.body + 12)
        : '';
    if (handler !== 'vide') continue;
    const size = readTrackHeader(buffer, find(buffer, trak, 'tkhd'));
    if (!size) continue;
    const time = readMediaHeader(buffer, find(buffer, trak, 'mdhd'));
    const samples = countSamples(buffer, find(buffer, trak, 'stts'));
    const seconds = time && time.duration ? time.duration / time.timescale : 0;
    const fps = seconds > 0 && samples > 0 ? samples / seconds : null;
    video = { ...size, fps, trackMs: seconds > 0 ? seconds * 1000 : null };
    break;
  }
  if (!video) throw new Error('no video track in the file');

  return {
    container: 'mp4',
    width: video.width,
    height: video.height,
    fps: video.fps,
    durationMs: durationMs ?? video.trackMs,
  };
}

/** Width / height as a short string: 0.5625 is 9:16, 1.778 is 16:9. */
function ratioLabel(ratio) {
  return `${Number(ratio.toFixed(3))}:1`;
}

/**
 * Applies the Reels rules to a size and a frame rate.
 *
 * The result is `pass`, `fail`, or `undetermined` when the file does not state
 * its frame rate: an unknown value is never called a pass.
 */
export function checkReelFormat(info) {
  const checks = [];
  const problems = [];
  const width = Math.round(Number(info.width) || 0);
  const height = Math.round(Number(info.height) || 0);
  if (!width || !height) {
    return {
      status: 'undetermined',
      checks,
      problems: ['the file does not state its frame size'],
    };
  }

  const ratio = width / height;
  const ratioPass = ratio >= REEL_LIMITS.ratioMin - 0.0001 && ratio <= REEL_LIMITS.ratioMax + 0.0001;
  checks.push({
    check: 'aspect ratio',
    value: ratioLabel(ratio),
    pass: ratioPass,
    limit: `${ratioLabel(REEL_LIMITS.ratioMin)} to ${ratioLabel(REEL_LIMITS.ratioMax)}`,
  });
  if (!ratioPass) {
    problems.push(
      ratio > REEL_LIMITS.ratioMax
        ? `too wide: ${ratioLabel(ratio)} is over ${ratioLabel(REEL_LIMITS.ratioMax)}`
        : `too tall: ${ratioLabel(ratio)} is under ${ratioLabel(REEL_LIMITS.ratioMin)}`
    );
  }

  const fps = typeof info.fps === 'number' && info.fps > 0 ? info.fps : null;
  const fpsPass = fps !== null && fps >= REEL_LIMITS.minFps - REEL_LIMITS.fpsTolerance;
  checks.push({
    check: 'frame rate',
    value: fps === null ? 'unknown' : `${Number(fps.toFixed(2))} fps`,
    pass: fpsPass,
    limit: `at least ${REEL_LIMITS.minFps} fps`,
  });
  if (fps === null) {
    problems.push('the file does not state its frame rate');
  } else if (!fpsPass) {
    problems.push(`${Number(fps.toFixed(2))} fps is under ${REEL_LIMITS.minFps} fps`);
  }

  const shortSide = Math.min(width, height);
  const sizePass = shortSide >= REEL_LIMITS.minShortSide;
  checks.push({
    check: 'pixels',
    value: `${width} x ${height}`,
    pass: sizePass,
    limit: `shorter side at least ${REEL_LIMITS.minShortSide}`,
  });
  if (!sizePass) problems.push(`the shorter side is ${shortSide}, under ${REEL_LIMITS.minShortSide}`);

  // A missing frame rate leaves the format unconfirmed, not rejected.
  const failed = checks.filter((item) => !item.pass);
  const status = failed.length === 0 ? 'pass' : fps === null && failed.length === 1 ? 'undetermined' : 'fail';
  return { status, checks, problems };
}

/** Reads one path, then checks it. Throws when the file cannot be read. */
export function checkFile(path) {
  const info = readVideoInfo(readFileSync(path));
  return { info, ...checkReelFormat(info) };
}

const LABELS = { pass: 'PASS', fail: 'FAIL', undetermined: 'UNKNOWN' };

function formatResult(path, result) {
  const lines = [`${path}`];
  const seconds = result.info.durationMs ? `${(result.info.durationMs / 1000).toFixed(2)}s` : 'length unknown';
  lines.push(`  ${result.info.width} x ${result.info.height}, ${seconds}`);
  for (const item of result.checks) {
    lines.push(`  ${item.check.padEnd(13)} ${item.value.padEnd(12)} ${item.pass ? 'ok  ' : 'fail'} ${item.limit}`);
  }
  for (const problem of result.problems) lines.push(`  -> ${problem}`);
  lines.push(`  result: ${LABELS[result.status] ?? result.status}`);
  return lines.join('\n');
}

function main(argv) {
  if (argv.length === 0) {
    console.error('usage: node scripts/reels-format-check.mjs <video.mp4> [more videos]');
    console.error('rules: aspect ratio 1.91:1 to 9:16, at least 30 fps, shorter side at least 720 px');
    return 2;
  }
  let code = 0;
  for (const path of argv) {
    try {
      const result = checkFile(path);
      console.log(formatResult(path, result));
      if (result.status === 'fail') code = Math.max(code, 1);
      if (result.status === 'undetermined') code = Math.max(code, 2);
    } catch (error) {
      console.error(`${path}\n  -> cannot read: ${error instanceof Error ? error.message : String(error)}\n  result: ERROR`);
      code = Math.max(code, 2);
    }
    console.log('');
  }
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
