import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { timelineScrubTime } from '../src/screens/TikTokStyleEditor/multiTrackLayout.ts';

const timeline = readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');

test('horizontal filmstrip drag scrubs earlier and later under the playhead', () => {
  assert.equal(timelineScrubTime(2, 65, 65, 8), 1);
  assert.equal(timelineScrubTime(2, -130, 65, 8), 4);
});

test('filmstrip scrubbing clamps to the timeline and handles invalid inputs', () => {
  assert.equal(timelineScrubTime(2, 1000, 65, 8), 0);
  assert.equal(timelineScrubTime(7, -1000, 65, 8), 8);
  assert.equal(timelineScrubTime(3, 20, 0, 8), 0);
});

test('short horizontal drags scrub; only the deliberate long press reorders the clip', () => {
  assert.match(timeline, /const scrubGesture = useMemo\(\(\) => Gesture\.Pan\(\)\s*\.activeOffsetX\(\[-5, 5\]\)/);
  assert.match(timeline, /const reorderGesture = useMemo\(\(\) => Gesture\.Pan\(\)\s*\.activateAfterLongPress\(300\)/);
  assert.match(timeline, /Gesture\.Race\(scrubGesture, reorderGesture\)/);
  assert.match(timeline, /style=\{\{ width: Math\.max\(timelineWidth, 80\) \+ ADD_SLOT_WIDTH, transform: \[\{ translateX: scrubOffsetX \}\] \}\}/,
    'filmstrip content moves beneath the playhead during a scrub');
  assert.match(timeline, /scrubbing\s*\?\s*scrubOrigin\.current\.screenX/,
    'the playhead stays at its starting screen position for the whole drag');
  assert.match(timeline, /onSeekRef\.current\(time, true\)/, 'individual scrub updates do not restart playback');
});
