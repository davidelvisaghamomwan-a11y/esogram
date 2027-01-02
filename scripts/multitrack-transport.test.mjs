import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  TIMELINE_TRANSPORT_STEP_SECONDS,
  timelineTransportSeek,
  transportFitsInline,
  transportInlineNavSize,
} from '../src/screens/TikTokStyleEditor/multiTrackLayout.ts';

const timeline = readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');

test('timeline transport seek jumps to start and end and steps by one frame', () => {
  assert.equal(timelineTransportSeek(2, 10, 'start'), 0);
  assert.equal(timelineTransportSeek(2, 10, 'end'), 10);
  assert.equal(
    timelineTransportSeek(1, 10, 'stepForward'),
    1 + TIMELINE_TRANSPORT_STEP_SECONDS,
  );
  assert.equal(
    timelineTransportSeek(0.01, 10, 'stepBack'),
    Math.max(0, 0.01 - TIMELINE_TRANSPORT_STEP_SECONDS),
  );
  assert.equal(timelineTransportSeek(10, 10, 'stepForward'), 10);
});

test('transport layout stacks on phone widths and inlines only when everything fits', () => {
  assert.equal(transportFitsInline(390), false);
  assert.equal(transportFitsInline(472), true);
  assert.equal(transportInlineNavSize(500), 48);
  assert.match(timeline, /transportFitsInline\(transportContentWidth\)/);
  assert.match(timeline, /transportStacked/);
  assert.doesNotMatch(timeline, /transportCenter.*position:\s*'absolute'/);
});

test('transport controls call seek through the shared transport helper', () => {
  assert.match(timeline, /const transportSeek = useCallback\(/);
  assert.match(timeline, /transportSeek\('start'\)/);
  assert.match(timeline, /transportSeek\('stepBack'\)/);
  assert.match(timeline, /transportSeek\('stepForward'\)/);
  assert.match(timeline, /transportSeek\('end'\)/);
  assert.match(timeline, /timelineTransportSeek\(playheadRef\.current, totalRef\.current, action\)/);
  assert.match(timeline, /play-skip-back-outline/);
  assert.match(timeline, /play-skip-forward-outline/);
});