import {
  addPhotoLayer,
  createDefaultTransform,
  moveLayerBy,
  normalizeDegrees,
  removePhotoLayer,
  reorderPhotoLayer,
  rotateLayerBy,
  scaleLayerBy,
  updatePhotoLayer,
  type TextLayer,
} from './layers';

const layer = (id: string, x = 0.5): TextLayer => ({
  id, type: 'text', text: id, fontFamily: 'sans-serif', fontSize: 32,
  color: '#FFFFFF', alignment: 'center', ...createDefaultTransform(), x,
});

describe('photo layer operations', () => {
  it('adds, updates and removes a layer immutably', () => {
    const initial = addPhotoLayer([], layer('one'));
    const updated = updatePhotoLayer(initial, 'one', { text: 'Updated' });
    expect(initial[0].text).toBe('one');
    expect(updated[0].text).toBe('Updated');
    expect(removePhotoLayer(updated, 'one')).toEqual([]);
  });

  it('reorders layers without losing entries', () => {
    const result = reorderPhotoLayer([layer('a'), layer('b'), layer('c')], 'a', 2);
    expect(result.map(item => item.id)).toEqual(['b', 'c', 'a']);
  });

  it('moves in normalized coordinates and clamps to the canvas', () => {
    const moved = moveLayerBy(createDefaultTransform(), 100, -50, 200, 100);
    expect(moved.x).toBe(1);
    expect(moved.y).toBe(0);
  });

  it('scales and rotates safely', () => {
    expect(scaleLayerBy(createDefaultTransform(), 2).scale).toBe(2);
    expect(scaleLayerBy(createDefaultTransform(), 0).scale).toBe(0.08);
    expect(rotateLayerBy(createDefaultTransform(), -90).rotation).toBe(270);
    expect(normalizeDegrees(810)).toBe(90);
  });
});
