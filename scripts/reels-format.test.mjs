/**
 * Checks for the Reels format checker.
 *
 *   node scripts/reels-format.test.mjs
 *
 * The size, the frame rate and the rotation are written into a small MP4 in
 * memory, so the box reader is tested without a camera or a fixture file.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REEL_LIMITS, checkReelFormat, readVideoInfo } from './reels-format-check.mjs';

let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks += 1;
}
function equal(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  checks += 1;
}

/* ------------------------------ a tiny MP4 ------------------------------- */

const box = (type, ...payloads) => {
  const body = Buffer.concat(payloads.filter(Boolean));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const u32 = (value) => {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value >>> 0, 0);
  return buffer;
};

/**
 * A track header with a known size and matrix. Offsets follow ISO/IEC 14496-12:
 * width at 84 and height at 88 (version 0), matrix at 48.
 */
function tkhd(width, height, rotation = 0) {
  const buffer = Buffer.alloc(92);
  buffer.writeUInt32BE(92, 0);
  buffer.write('tkhd', 4, 'latin1');
  const matrix = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
  if (rotation === 90) matrix.splice(0, 5, 0, 0x10000, 0, -0x10000, 0);
  if (rotation === 270) matrix.splice(0, 5, 0, -0x10000, 0, 0x10000, 0);
  matrix.forEach((value, index) => buffer.writeInt32BE(value, 48 + index * 4));
  buffer.writeUInt32BE(width * 65536, 84);
  buffer.writeUInt32BE(height * 65536, 88);
  return buffer;
}

function mdhd(timescale, duration) {
  const buffer = Buffer.alloc(32);
  buffer.writeUInt32BE(32, 0);
  buffer.write('mdhd', 4, 'latin1');
  buffer.writeUInt32BE(timescale, 20);
  buffer.writeUInt32BE(duration, 24);
  return buffer;
}

function hdlr(handler) {
  const buffer = Buffer.alloc(33);
  buffer.writeUInt32BE(33, 0);
  buffer.write('hdlr', 4, 'latin1');
  buffer.write(handler, 16, 'latin1');
  return buffer;
}

function mp4({ width, height, timescale = 30_000, duration = 30_000, frames = 30, rotation = 0 }) {
  const stts = box('stts', Buffer.from([0, 0, 0, 0]), u32(1), u32(frames), u32(Math.round(duration / frames)));
  const trak = box(
    'trak',
    tkhd(width, height, rotation),
    box('mdia', mdhd(timescale, duration), hdlr('vide'), box('minf', box('stbl', stts)))
  );
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(100, 0);
  mvhd.write('mvhd', 4, 'latin1');
  mvhd.writeUInt32BE(1000, 20);
  mvhd.writeUInt32BE(5000, 24);
  return Buffer.concat([box('ftyp', Buffer.from('isom\0\0\0\0isom', 'latin1')), box('moov', mvhd, trak)]);
}

/* -------------------------------- reading -------------------------------- */

const vertical = readVideoInfo(mp4({ width: 1080, height: 1920 }));
equal([vertical.width, vertical.height], [1080, 1920], 'a vertical frame keeps its size');
equal(vertical.fps, 30, '30 frames over one second is 30 fps');
equal(vertical.durationMs, 5000, 'the file length comes from mvhd');

const rotated = readVideoInfo(mp4({ width: 1920, height: 1080, rotation: 90 }));
equal([rotated.width, rotated.height], [1080, 1920], 'a 90 degree rotation swaps the frame size');
const quarter = readVideoInfo(mp4({ width: 1920, height: 1080, rotation: 270 }));
equal([quarter.width, quarter.height], [1080, 1920], 'a 270 degree rotation swaps the frame size too');

const sixty = readVideoInfo(mp4({ width: 1080, height: 1920, frames: 60 }));
equal(sixty.fps, 60, '60 frames over one second is 60 fps');

assert.throws(() => readVideoInfo(Buffer.from('not a video at all, just text')), /not an MP4 or MOV file/);
checks += 1;

/* ---------------------------- a real file -------------------------------- */

const sample = readVideoInfo(readFileSync('assets/videos/sample-flower.mp4'));
ok(sample.width > 0 && sample.height > 0, 'the bundled sample states its size');
ok(sample.fps === null || sample.fps > 0, 'the bundled sample states a frame rate or none');

/* --------------------------------- rules --------------------------------- */

const pass = checkReelFormat({ width: 1080, height: 1920, fps: 30 });
equal(pass.status, 'pass', '1080x1920 at 30 fps is a valid reel');
equal(pass.problems, [], 'a valid reel reports no problem');

equal(checkReelFormat({ width: 720, height: 1280, fps: 30 }).status, 'pass', '720 px on the shorter side is enough');
equal(checkReelFormat({ width: 608, height: 1080, fps: 30 }).status, 'fail', 'a shorter side under 720 px fails');
equal(checkReelFormat({ width: 1080, height: 1920, fps: 24 }).status, 'fail', '24 fps fails');
equal(checkReelFormat({ width: 1080, height: 1920, fps: 29.97 }).status, 'pass', '29.97 fps counts as 30 fps');
equal(checkReelFormat({ width: 1080, height: 1920, fps: 15 }).status, 'fail', '15 fps fails');
equal(checkReelFormat({ width: 1910, height: 1000, fps: 30 }).status, 'pass', '1.91:1 is the widest pass');
equal(checkReelFormat({ width: 2000, height: 1000, fps: 30 }).status, 'fail', 'wider than 1.91:1 fails');
equal(checkReelFormat({ width: 1000, height: 1770, fps: 30 }).status, 'pass', 'a little inside 9:16 is still a reel');
equal(checkReelFormat({ width: 1000, height: 1780, fps: 30 }).status, 'fail', 'a hair taller than 9:16 fails');
equal(checkReelFormat({ width: 500, height: 1000, fps: 30 }).status, 'fail', 'taller than 9:16 fails');
equal(checkReelFormat({ width: 1080, height: 1080, fps: 30 }).status, 'pass', 'a square reel is inside the range');
equal(checkReelFormat({ width: 1080, height: 1920, fps: null }).status, 'undetermined', 'a missing frame rate is not a pass');
equal(checkReelFormat({ width: 0, height: 0, fps: 30 }).status, 'undetermined', 'a missing size is not a pass');

const wide = checkReelFormat({ width: 2000, height: 1000, fps: 30 });
ok(wide.problems.some((problem) => /too wide/.test(problem)), 'a too wide file says so');
const small = checkReelFormat({ width: 640, height: 640, fps: 60 });
ok(small.problems.some((problem) => /shorter side/.test(problem)), 'a too small file says why');

equal(REEL_LIMITS.minShortSide, 720, 'the pixel rule is 720');
equal(REEL_LIMITS.minFps, 30, 'the frame rate rule is 30');

console.log(`reels-format: ${checks} checks passed`);
