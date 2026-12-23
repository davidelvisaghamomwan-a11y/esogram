import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorRailLayout } from '../src/screens/TikTokStyleEditor/editorRailLayout.ts';

test('rail stays below the header and above safe-area dock for phones and foldables', () => {
  for (const [height, top, bottom, footer] of [
    [640, 24, 24, 185], [844, 47, 34, 195], [915, 24, 0, 172],
    [1024, 24, 24, 195], [390, 0, 20, 172], [500, 24, 24, 0],
  ]) {
    const rail = editorRailLayout(height, top, bottom, footer);
    const dock = footer || 150 + bottom;
    assert.equal(rail.top, top + 64);
    assert.ok(rail.top + rail.height <= height - dock);
    assert.equal(rail.scrollEnabled, height - rail.top - dock < 318);
    assert.ok(rail.height <= 318 && rail.height >= 0);
  }
});

test('rail never produces negative height on an extremely short viewport', () => {
  const rail = editorRailLayout(200, 30, 24, 180);
  assert.equal(rail.height, 0);
  assert.equal(rail.scrollEnabled, true);
});
