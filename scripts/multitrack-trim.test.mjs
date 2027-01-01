import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const editor = readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');

test('timeline trim maps output-time drags through the full source clip', () => {
  const mapEdge = editor.slice(editor.indexOf('function sourceAtTrimEdge'), editor.indexOf('export function MultiTrackEditor'));
  assert.match(mapEdge, /const fullClip = \{ \.\.\.clip, start: 0, end: clip\.sourceDuration \}/,
    'the source range can be extended back toward either end');
  assert.match(mapEdge, /timelineAtSource\(\[fullClip\], 0, sourceAtEdge, speed\)/);
  assert.match(mapEdge, /sourceForClipTime\(fullClip, output, speed\)/,
    'speed curves and clip speed map timeline movement to the correct source frame');
});

test('timeline leading and trailing handles follow playback order for reversed clips', () => {
  const left = editor.slice(editor.indexOf('const leftTrimPan'), editor.indexOf('const rightTrimPan'));
  const right = editor.slice(editor.indexOf('const rightTrimPan'), editor.indexOf('const clipKey'));
  assert.match(left, /sourceAtTrimEdge\(origin\.clip, origin\.speed, 'left',/);
  assert.match(left, /origin\.clip\.reverse \? origin\.start : boundary, origin\.clip\.reverse \? boundary : origin\.end/);
  assert.match(right, /sourceAtTrimEdge\(origin\.clip, origin\.speed, 'right',/);
  assert.match(right, /origin\.clip\.reverse \? boundary : origin\.start, origin\.clip\.reverse \? origin\.end : boundary/);
});

test('freeze-frame clips do not show nonfunctional source-trim handles', () => {
  assert.match(editor, /activeClip\?\.type === 'video' && !isFreezeFrameClip\(activeClip\)/);
  assert.match(editor, /trimHandle === 'left' && styles\.trimHandleActive/);
  assert.match(editor, /trimHandle === 'right' && styles\.trimHandleActive/);
});
