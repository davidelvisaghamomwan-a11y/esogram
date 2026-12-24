import test from 'node:test';
import assert from 'node:assert/strict';
import { musicDuckingWindow, musicGainAt } from '../lib/media/musicDucking.ts';
import { renderSoundEffects } from '../lib/media/timelineSoundEffects.ts';

test('ducking is limited to the audible voiceover interval', () => {
  const voice = { startMs: 900, durationMs: 1400, volume: 0.8 };
  const window = musicDuckingWindow(true, voice);
  assert.deepEqual(window, { startMs: 900, endMs: 2300, gain: 0.3 });
  assert.deepEqual([899, 900, 1300, 2299, 2300].map((ms) => musicGainAt(ms, window)), [1, .3, .3, .3, 1]);
  assert.equal(musicDuckingWindow(false, voice), undefined);
  assert.equal(musicDuckingWindow(true, { ...voice, volume: 0 }), undefined);
});

test('trimmed SFX keeps its timing and respects zero gain', () => {
  const cue = { id: 'trim', soundId: 'chime', startMs: 700, durationMs: 120, gain: 1 };
  const trimmed = renderSoundEffects([cue], 2000);
  const silent = renderSoundEffects([{ ...cue, gain: 0 }], 2000);
  assert.equal(trimmed.durationMs, 820);
  assert.equal(silent.durationMs, 820);
  assert.ok(trimmed.bytes.slice(44).some(Boolean));
  assert.ok(silent.bytes.slice(44).every((byte) => byte === 0));
});
