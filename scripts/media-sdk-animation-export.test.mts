import assert from 'node:assert/strict';
import { buildAnimationFrameSamples } from '../modules/esogram-media-sdk/src/animation-export.ts';
import { evaluateAnimatedLayers } from '../modules/esogram-media-sdk/src/keyframes.ts';
import { mapOutputTimeToSourceTime, mapSourceTimeToOutputTime } from '../modules/esogram-media-sdk/src/video-timeline.ts';
import { createDefaultTransform, type TextLayer, type StickerLayer } from '../modules/esogram-media-sdk/src/layers.ts';

const samples = buildAnimationFrameSamples(1000, 10);
assert.equal(samples.length, 10);
assert.equal(samples[0].startMs, 0);
assert.equal(samples[9].endMs, 1000);
assert.throws(() => buildAnimationFrameSamples(0), /positive/);

const base = createDefaultTransform();
const text: TextLayer = { ...base, id: 'caption', type: 'text', text: 'Esogram', fontFamily: 'System',
  fontSize: 40, color: '#fff', alignment: 'center',
  keyframes: [
    { id: 'start', timeMs: 0, x: 0.2, y: 0.3, scale: 1, rotation: 0, opacity: 1 },
    { id: 'end', timeMs: 1000, x: 0.8, y: 0.7, scale: 2, rotation: 90, opacity: 0.25, easing: 'ease-in-out' },
  ] };
const sticker: StickerLayer = { ...base, id: 'sticker', type: 'sticker', source: 'giphy',
  uri: 'file:///sticker.png', isAnimated: false, width: 240, height: 240,
  keyframes: [{ id: 'a', timeMs: 0, x: 0.5 }, { id: 'b', timeMs: 1000, x: 0.6 }] };
const halfway = evaluateAnimatedLayers([text, sticker], 500);
assert.equal(halfway[0].x, 0.5);
assert.equal(halfway[0].y, 0.5);
assert.equal(halfway[0].scale, 1.5);
assert.equal(halfway[0].opacity, 0.625);
assert.equal(halfway[1].x, 0.55);
assert.equal(halfway[0].keyframes?.length, 2);
const segments = [{ startMs: 1000, endMs: 5000, speed: 2 }, { startMs: 8000, endMs: 10000, speed: 1 }];
assert.equal(mapSourceTimeToOutputTime(segments, 3000), 1000);
assert.equal(mapSourceTimeToOutputTime(segments, 9000), 3000);
assert.equal(mapOutputTimeToSourceTime(segments, 1000), 3000);
assert.equal(mapOutputTimeToSourceTime(segments, 3000), 9000);
assert.equal(mapOutputTimeToSourceTime(segments, 2000), 8000, 'an exact cut boundary seeks to the next retained clip');
assert.equal(mapOutputTimeToSourceTime(segments, 4000), 10000, 'the final output boundary remains inclusive');
console.log('media SDK animation export tests passed');
