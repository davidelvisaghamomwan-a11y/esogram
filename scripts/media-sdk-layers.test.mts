import assert from 'node:assert/strict';
import {
  addPhotoLayer, createDefaultTransform, moveLayerBy, normalizeDegrees,
  removePhotoLayer, reorderPhotoLayer, rotateLayerBy, scaleLayerBy, updatePhotoLayer,
  type TextLayer,
} from '../modules/esogram-media-sdk/src/layers.ts';

let checks = 0;
const equal = (actual: unknown, expected: unknown, message: string) => {
  assert.deepEqual(actual, expected, message);
  checks += 1;
};
const ok = (value: unknown, message: string) => {
  assert.ok(value, message);
  checks += 1;
};
const layer = (id: string, x = 0.5): TextLayer => ({
  id, type: 'text', text: id, fontFamily: 'sans-serif', fontSize: 32,
  color: '#FFFFFF', alignment: 'center', ...createDefaultTransform(), x,
});

const initial = addPhotoLayer([], layer('one'));
const updated = updatePhotoLayer(initial, 'one', { text: 'Updated' });
equal(initial[0].text, 'one', 'updates do not mutate the source array');
equal(updated[0].text, 'Updated', 'updates change the selected layer');
equal(removePhotoLayer(updated, 'one'), [], 'remove deletes the requested layer');

const ordered = reorderPhotoLayer([layer('a'), layer('b'), layer('c')], 'a', 2);
equal(ordered.map(item => item.id), ['b', 'c', 'a'], 'reorder preserves layer order');
const moved = moveLayerBy(createDefaultTransform(), 100, -50, 200, 100);
equal([moved.x, moved.y], [1, 0], 'drag positions are normalized and clamped');
equal(scaleLayerBy(createDefaultTransform(), 2).scale, 2, 'pinch scale is applied');
equal(scaleLayerBy(createDefaultTransform(), 0).scale, 0.08, 'scale has a safe minimum');
equal(rotateLayerBy(createDefaultTransform(), -90).rotation, 270, 'rotation wraps into positive degrees');
equal(normalizeDegrees(810), 90, 'degree normalization handles multiple turns');
ok(true, 'creative layer helpers loaded');
console.log(`Esogram Media SDK layer checks passed: ${checks}`);
