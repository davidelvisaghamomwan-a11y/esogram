import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mixedSlideSpan, localSlideLayers } from '../lib/media/mixedPost.ts';

const slides = [
  { id: 'p', type: 'photo', start: 0, end: 3 },
  { id: 'v', type: 'video', start: 2, end: 10 },
  { id: 'p2', type: 'photo', start: 0, end: 3 },
];
test('mixed slides retain order and output time after video trim and speed', () => {
  assert.deepEqual(slides.map((_, index) => mixedSlideSpan(slides, index, 2)), [
    { start: 0, end: 1.5 }, { start: 1.5, end: 5.5 }, { start: 5.5, end: 7 },
  ]);
  assert.throws(() => mixedSlideSpan(slides, 3, 1));
});
test('only intersecting overlays are clipped and rebased for their video', () => {
  const layers = [{id:'before',start:0,end:1},{id:'cross',start:1,end:2.5},
    {id:'inside',start:2,end:3},{id:'after',start:6,end:7}];
  assert.deepEqual(localSlideLayers(layers, { start:1.5, end:5.5 }), [
    {id:'cross',start:0,end:1},{id:'inside',start:0.5,end:1.5},
  ]);
  assert.equal(layers[1].start, 1);
});
test('each imported video keeps its own speed', () => {
  const imported = [slides[0], { ...slides[1], initialSpeed: 0.5 }, slides[2]];
  assert.deepEqual(mixedSlideSpan(imported, 1, 2), { start: 1.5, end: 9.5 });
  assert.deepEqual(mixedSlideSpan(imported, 2, 2), { start: 9.5, end: 11 });
});
test('a video speed edit changes only its own slide span', () => {
  const edited = [slides[0], { ...slides[1], initialSpeed: 0.5, editSpeed: 2 }, slides[2]];
  assert.deepEqual(mixedSlideSpan(edited, 1, 1), { start: 3, end: 11 });
  assert.deepEqual(mixedSlideSpan(edited, 2, 1), { start: 11, end: 14 });
});
