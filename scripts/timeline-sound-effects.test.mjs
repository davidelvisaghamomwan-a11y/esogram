import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_SOUND_CUES, normalizeSoundCues, renderSoundEffects } from '../lib/media/timelineSoundEffects.ts';

const cue = { id: 'pop', soundId: 'pop', startMs: 1000, gain: 0.7 };
const frameAt = (ms) => Math.floor(ms * 44.1);
const body = (track) => new Int16Array(track.bytes.buffer, 44);
const header = (track) => new DataView(track.bytes.buffer);

test('exports a standard PCM track with one second of silence before the cue', () => {
  const track = renderSoundEffects([cue], 2000);
  assert.equal(track.durationMs, 1160);
  assert.equal(header(track).getUint32(24, true), 44100);
  assert.equal(header(track).getUint32(40, true), body(track).length * 2);
  assert.ok(body(track).subarray(0, frameAt(1000)).every((sample) => sample === 0));
  assert.ok(body(track).subarray(frameAt(1000)).some((sample) => sample !== 0));
});

test('slide cuts retain the surviving part of the effect, including its phase', () => {
  const full = renderSoundEffects([cue], 2000);
  const slide = renderSoundEffects([cue], 80, 1040);
  assert.equal(slide.durationMs, 80);
  assert.deepEqual(body(slide), body(full).slice(frameAt(1040), frameAt(1120)));
  assert.equal(renderSoundEffects([cue], 300, 2000), null);
});

test('invalid cues are ignored, overlap is clipped, and output is bounded', () => {
  const invalid = [{ ...cue, soundId: 'constructor' }, { ...cue, gain: NaN }, { ...cue, startMs: -20 }];
  assert.deepEqual(normalizeSoundCues(invalid), []);
  const many = Array.from({ length: 40 }, (_, index) => ({ ...cue, id: String(index), gain: 5 }));
  assert.equal(normalizeSoundCues(many).length, MAX_SOUND_CUES);
  assert.equal(normalizeSoundCues(many)[0].gain, 1);
  const track = renderSoundEffects(many, 1050);
  assert.equal(track.durationMs, 1050);
  assert.ok(body(track).includes(32767) || body(track).includes(-32768));
});

test('a slide without cues can still bake camera gain without changing its duration', () => {
  assert.equal(renderSoundEffects([cue], 500, 2000), null);
  const track = renderSoundEffects([cue], 500, 2000, true);
  assert.equal(track.durationMs, 80);
  assert.ok(body(track).every((sample) => sample === 0));
});
