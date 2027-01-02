import assert from 'node:assert/strict';
import test from 'node:test';
import { createStoryV2State, storyV2Reducer } from '../lib/storyV2Machine.ts';

const queue = [
  { owner: 'alice', story: { id: 'a1' }, seen: false },
  { owner: 'alice', story: { id: 'a2' }, seen: false },
  { owner: 'bob', story: { id: 'b1' }, seen: false },
];

function ready() {
  let state = storyV2Reducer(createStoryV2State(), {
    type: 'load-queue', queue, index: 0, origin: 'feed',
  });
  state = storyV2Reducer(state, {
    type: 'media-ready', generation: state.generation, durationMs: 5000,
  });
  return state;
}

test('loads a valid queue into a fresh media generation', () => {
  const state = ready();
  assert.equal(state.activeIndex, 0);
  assert.equal(state.playback, 'playing');
  assert.equal(state.durationMs, 5000);
  assert.equal(state.generation, 1);
});

test('rejects stale media callbacks after navigation', () => {
  const before = ready();
  const after = storyV2Reducer(before, { type: 'navigate', index: 1 });
  const stale = storyV2Reducer(after, {
    type: 'media-ended', generation: before.generation,
  });
  assert.equal(stale, after);
  assert.equal(stale.activeIndex, 1);
  assert.equal(stale.playback, 'loading');
});

test('pause reasons compose; resuming one reason does not resume playback early', () => {
  let state = ready();
  state = storyV2Reducer(state, { type: 'pause', reason: 'hold' });
  state = storyV2Reducer(state, { type: 'pause', reason: 'reply' });
  assert.equal(state.playback, 'paused');
  state = storyV2Reducer(state, { type: 'resume', reason: 'hold' });
  assert.equal(state.playback, 'paused');
  state = storyV2Reducer(state, { type: 'resume', reason: 'reply' });
  assert.equal(state.playback, 'playing');
});

test('progress is monotonic and clamped to the active media duration', () => {
  let state = ready();
  state = storyV2Reducer(state, { type: 'progress', generation: state.generation, positionMs: 3200 });
  state = storyV2Reducer(state, { type: 'progress', generation: state.generation, positionMs: 900 });
  state = storyV2Reducer(state, { type: 'progress', generation: state.generation, positionMs: 9000 });
  assert.equal(state.progressMs, 5000);
});

test('late progress callbacks cannot move the bar while paused', () => {
  let state = ready();
  state = storyV2Reducer(state, { type: 'pause', reason: 'app-background' });
  const paused = storyV2Reducer(state, { type: 'progress', generation: state.generation, positionMs: 3000 });
  assert.equal(paused.progressMs, 0);
});

test('media failure never implicitly closes or advances the viewer', () => {
  let state = ready();
  state = storyV2Reducer(state, { type: 'media-failed', generation: state.generation });
  assert.equal(state.playback, 'failed');
  assert.equal(state.activeIndex, 0);
  assert.equal(state.queue.length, 3);
});

test('first and last queue boundaries are validated without implicit navigation', () => {
  const state = ready();
  assert.equal(storyV2Reducer(state, { type: 'navigate', index: -1 }), state);
  assert.equal(storyV2Reducer(state, { type: 'navigate', index: 3 }), state);
  assert.equal(storyV2Reducer(state, { type: 'navigate', index: 0 }), state);
});

test('invalid queue produces an empty idle viewer', () => {
  const state = storyV2Reducer(createStoryV2State(), {
    type: 'load-queue', queue: [], index: 0, origin: 'deep-link',
  });
  assert.equal(state.activeIndex, -1);
  assert.equal(state.playback, 'idle');
  assert.equal(state.origin, 'deep-link');
});
