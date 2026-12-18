import assert from 'node:assert/strict';
import { evaluateAnimatedLayers, evaluateLayerTransform, normalizeLayerKeyframes } from '../modules/esogram-media-sdk/src/keyframes.ts';
import { createDefaultTransform, type TextLayer } from '../modules/esogram-media-sdk/src/layers.ts';

const base = createDefaultTransform();
const frames = normalizeLayerKeyframes([
  { id: 'b', timeMs: 1000, x: 1, y: 0.5, scale: 2, rotation: 350, opacity: 0 },
  { id: 'a', timeMs: 0, x: 0, y: 0.5, scale: 1, rotation: 10, opacity: 1 },
]);
assert.deepEqual(frames.map(f => f.timeMs), [0, 1000]);
assert.equal(evaluateLayerTransform(base, frames, 500).x, 0.5);
assert.equal(evaluateLayerTransform(base, frames, 500).scale, 1.5);
assert.equal(evaluateLayerTransform(base, frames, 500).opacity, 0.5);
assert.equal(Math.abs(evaluateLayerTransform(base, frames, 500).rotation), 0);
assert.equal(evaluateLayerTransform(base, frames, -100).x, 0);
assert.equal(evaluateLayerTransform(base, frames, 2000).x, 1);
assert.throws(() => normalizeLayerKeyframes([{ id: 'bad', timeMs: -1 }]), /negative/);
assert.throws(() => normalizeLayerKeyframes([{ id: 'bad-easing', timeMs: 0, easing: 'bounce' as never }]), /easing/);
const duplicateTimeFrames = normalizeLayerKeyframes([
  { id: 'earlier', timeMs: 250, x: 0.25 },
  { id: 'later', timeMs: 250, x: 0.75 },
]);
assert.equal(duplicateTimeFrames.length, 1);
assert.equal(duplicateTimeFrames[0].id, 'later', 'the last keyframe at a timestamp wins deterministically');
const eased = normalizeLayerKeyframes([
  { id: 'ease-start', timeMs: 0, x: 0, easing: 'ease-in' },
  { id: 'ease-end', timeMs: 1000, x: 1 },
]);
assert.equal(evaluateLayerTransform(base, eased, 500).x, 0.25, 'ease-in uses quadratic interpolation');
const wrappedRotation = normalizeLayerKeyframes([
  { id: 'rotate-start', timeMs: 0, rotation: 350 },
  { id: 'rotate-end', timeMs: 1000, rotation: 10 },
]);
assert.equal(evaluateLayerTransform(base, wrappedRotation, 500).rotation, 360, 'rotation follows the shortest angular path');
const text: TextLayer = { ...base, id: 'caption', type: 'text', text: 'Hello', fontFamily: 'System',
  fontSize: 32, color: '#fff', alignment: 'center', keyframes: frames };
const evaluated = evaluateAnimatedLayers([text], 500)[0];
assert.equal(evaluated.x, 0.5);
assert.equal(evaluated.keyframes?.length, 2);
console.log('media SDK keyframe tests passed');
