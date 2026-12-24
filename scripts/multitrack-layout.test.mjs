import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TIMELINE_PIXELS_PER_SECOND, previewSize, timeAtOffset } from '../src/screens/TikTokStyleEditor/multiTrackLayout.ts';

test('scroll offset maps to the output timeline at each zoom and clamps at both ends', () => {
  for (const pixelsPerSecond of [16, 40, DEFAULT_TIMELINE_PIXELS_PER_SECOND, 140]) {
    assert.equal(timeAtOffset(4.25 * pixelsPerSecond, pixelsPerSecond, 12), 4.25);
    assert.equal(timeAtOffset(-1, pixelsPerSecond, 12), 0);
    assert.equal(timeAtOffset(100 * pixelsPerSecond, pixelsPerSecond, 12), 12);
  }
  assert.equal(timeAtOffset(NaN, 40, 12), 0);
});

test('default timeline movement increases by 30% while mapping to the same playback time', () => {
  const previous = 40;
  assert.equal(DEFAULT_TIMELINE_PIXELS_PER_SECOND, previous * 1.3);
  const displayedOffset = 4 * DEFAULT_TIMELINE_PIXELS_PER_SECOND;
  assert.equal(timeAtOffset(displayedOffset, DEFAULT_TIMELINE_PIXELS_PER_SECOND, 12), 4);
});

test('portrait preview fits while leaving room for controls, tracks and safe area', () => {
  for (const [width, height, top, bottom] of [[360, 640, 24, 24], [390, 844, 47, 34], [640, 360, 0, 12], [800, 1000, 24, 24]]) {
    for (const expanded of [false, true]) {
      const result = previewSize(width, height, top, bottom, expanded);
      assert.ok(result.height >= 0 && result.width <= width - 24);
      if (result.height) assert.ok(Math.abs(result.width / result.height - 9 / 16) < 0.001);
      assert.ok(result.height + top + Math.max(bottom, 12) + (height < 450 ? 278 : 310) <= height || result.height === 0);
    }
  }
});
