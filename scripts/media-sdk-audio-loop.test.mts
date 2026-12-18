import assert from 'node:assert/strict';
import { expandLoopingAudioTracks } from '../modules/esogram-media-sdk/src/video-timeline.ts';

const source = { id: 'voiceover', uri: 'file:///voice.m4a', startAtMs: 500,
  sourceStartMs: 1000, sourceEndMs: 2000, volume: 0.8, loop: true };
const expanded = expandLoopingAudioTracks([source], 2800);
assert.deepEqual(expanded.map(track => track.startAtMs), [500, 1500, 2500]);
assert.deepEqual(expanded.map(track => track.id), ['voiceover', 'voiceover-loop-2', 'voiceover-loop-3']);
assert.ok(expanded.every(track => track.loop === false));
assert.deepEqual(expandLoopingAudioTracks([{ ...source, loop: false }], 2800), [{ ...source }]);
assert.deepEqual(expandLoopingAudioTracks([{ ...source, startAtMs: 3000 }], 2800), []);
assert.throws(() => expandLoopingAudioTracks([{ ...source, sourceEndMs: 1000 }], 2800), /valid/);
assert.throws(() => expandLoopingAudioTracks([source], 0), /greater than zero/);
console.log('media SDK audio loop tests passed');
