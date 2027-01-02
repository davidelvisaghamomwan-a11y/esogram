import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const timeline = readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');

test('mobile transport row uses time, play, undo, redo, and expand only', () => {
  assert.match(timeline, /styles\.play/);
  assert.match(timeline, /styles\.transportActions/);
  assert.doesNotMatch(timeline, /play-skip-back/);
  assert.doesNotMatch(timeline, /transportSeek/);
  assert.doesNotMatch(timeline, /transportStacked/);
  assert.match(timeline, /narrowTransport/);
  assert.match(timeline, /marginLeft: -TOUCH_TARGET \/ 2/);
  assert.match(timeline, /maxWidth: '50%'/);
});