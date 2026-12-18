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
const text: TextLayer = { ...base, id: 'caption', type: 'text', text: 'Hello', fontFamily: 'System',
  fontSize: 32, color: '#fff', alignment: 'center', keyframes: frames };
const evaluated = evaluateAnimatedLayers([text], 500)[0];
assert.equal(evaluated.x, 0.5);
assert.equal(evaluated.keyframes?.length, 2);
console.log('media SDK keyframe tests passed');
