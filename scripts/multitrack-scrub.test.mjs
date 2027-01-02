import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { timeAtOffset, timelineScrubTime } from '../src/screens/TikTokStyleEditor/multiTrackLayout.ts';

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

test('the centre playhead stays fixed and the strip scrolls the time under it', () => {
  assert.equal(timeAtOffset(0, 40, 12), 0);
  assert.equal(timeAtOffset(4 * 40, 40, 12), 4);
  assert.match(timeline, /paddingLeft: centerPad/, 'time 0 can sit under the centre playhead');
  assert.match(timeline, /const centerPad = Math\.max\(1, width \/ 2 - TRACK_HEADER_W\)/,
    'the playhead sits on the screen centre, not the centre of the strip beside the mute button');
  assert.match(timeline, /left: centerPad - 1/, 'the playhead stays fixed while the strip scrolls');
  assert.match(timeline, /playheadCap/, 'the playhead shows a ruler cap like the phone studio reference');
  assert.match(timeline, /const trimLeftX = clipStartX - TRIM_HANDLE_W \/ 2/,
    'trim handles are centred on the clip edges');
  assert.match(timeline, /left: x - 20/, 'ruler labels are centred on their ticks');
  assert.match(timeline, /left: clipStartX \+ TRIM_HANDLE_W \/ 2 \+ 6/,
    'the clip duration pill stays on the selected clip');
  assert.match(timeline, /if \(!isDragging\.current && Math\.abs\(x - expected\) < 1\.5\) return;/,
    'playback scrolling stays aligned and does not seek');
  assert.match(timeline, /onSeekRef\.current\(time, true\)/,
    'scrolling the strip seeks the frame under the playhead without restarting playback');
  assert.match(timeline, /onPointerMove:/,
    'dragging the strip on web scrubs the time under the fixed playhead');
  assert.match(timeline, /const target = Math\.max\(0, playhead \* ppsRef\.current\)/,
    'playback scrolls the strip so the current time stays under the centre playhead');
  assert.match(timeline, /accessibilityLabel=\{`Text clip \$\{item\.text\}`\}/,
    'text overlays appear as timeline clips');
  assert.match(timeline, /const addPinned = centerPad \+ timelineWidth - scrollX >= trackWidth - 8/,
    'the add button stays visible until the end of the clip scrolls into view');
});

test('opening the timeline starts undo history for a new video edit', () => {
  const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /if \(multiTrackOpen\) setTimelineHistoryStarted\(true\)/);
  assert.match(editor, /onTextEdit=\{\(id, mode, delta\) =>/);
});


test('only the deliberate long press reorders the clip', () => {
  assert.match(timeline, /const reorderGesture|activateAfterLongPress\(300\)/);
  assert.match(timeline, /activateAfterLongPress\(300\)/);
});
