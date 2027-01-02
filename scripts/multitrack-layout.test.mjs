import assert from 'node:assert/strict';
import test from 'node:test';
import {
  previewSize,
  timeAtOffset,
  timelineDefaultPixelsPerSecond,
  timelineDefaultSeconds,
} from '../src/screens/TikTokStyleEditor/multiTrackLayout.ts';

test('scroll offset maps to the output timeline at each zoom and clamps at both ends', () => {
  for (const pixelsPerSecond of [16, 40, timelineDefaultPixelsPerSecond(12, 320), 140]) {
    assert.equal(timeAtOffset(4.25 * pixelsPerSecond, pixelsPerSecond, 12), 4.25);
    assert.equal(timeAtOffset(-1, pixelsPerSecond, 12), 0);
    assert.equal(timeAtOffset(100 * pixelsPerSecond, pixelsPerSecond, 12), 12);
  }
  assert.equal(timeAtOffset(NaN, 40, 12), 0);
});

test('default zoom shows a six-second window for a short clip longer than the window', () => {
  assert.equal(timelineDefaultSeconds(4), 4);
  assert.equal(timelineDefaultSeconds(12.9), 6);
  assert.equal(timelineDefaultSeconds(45), 30);
  assert.equal(timelineDefaultPixelsPerSecond(12, 360), 360 / 6);
  assert.equal(timelineDefaultPixelsPerSecond(12.9, 720), 720 / 6);
  assert.equal(timeAtOffset(3 * timelineDefaultPixelsPerSecond(12, 360), timelineDefaultPixelsPerSecond(12, 360), 12), 3);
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
