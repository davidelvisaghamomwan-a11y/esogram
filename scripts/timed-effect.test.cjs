const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(file, imports = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => imports[id] ?? require(id), module, module.exports);
  return module.exports;
}
const { clipEffect, clipEffectAt, effectTimelineWindows } = load('lib/media/timedEffect.ts', {
  './effectStrength': load('lib/media/effectStrength.ts'),
  './playbackSpeed': load('lib/media/playbackSpeed.ts'),
  './clipCurveTiming': { clipCurveClock: () => null },
});
const clip = (id, start, end, extra = {}) => ({ id, uri: id, type: 'video', sourceDuration: 20, start, end, ...extra });
const fallback = { id: 'sparkle', strength: 50 };

test('old clips inherit full effect and explicit clear prevents inheritance', () => {
  assert.deepEqual(clipEffect(clip('a', 2, 8), fallback), { ...fallback, start: 2, end: 8 });
  assert.equal(clipEffect(clip('a', 2, 8, { effect: null }), fallback), null);
  assert.equal(clipEffect(clip('a', 2, 8, { effect: { ...fallback, start: 9, end: 10 } }), fallback), null);
});

test('source-time effects follow trim, splits, speed and reordering', () => {
  const e = { id: 'glow', strength: 30, start: 3, end: 7 };
  const left = clip('left', 2, 5, { effect: e, initialSpeed: 2 });
  const right = clip('right', 5, 9, { effect: e });
  assert.equal(clipEffectAt(left, fallback, 3).id, 'glow');
  assert.equal(clipEffectAt(left, fallback, 5), null);
  assert.deepEqual(effectTimelineWindows([left, right], 1, fallback), [
    { id: 'glow', strength: 30, start: 0.5, end: 1.5 },
    { id: 'glow', strength: 30, start: 1.5, end: 3.5 },
  ]);
  assert.deepEqual(effectTimelineWindows([right, left], 1, fallback), [
    { id: 'glow', strength: 30, start: 0, end: 2 },
    { id: 'glow', strength: 30, start: 4.5, end: 5.5 },
  ]);
});

test('legacy, explicit clear and mixed-speed windows map correctly to output', () => {
  const first = clip('first', 0, 4, { initialSpeed: 2 });
  const second = clip('second', 5, 9, { effect: null });
  const third = clip('third', 10, 14, { effect: { id: 'neon', strength: 70, start: 11, end: 13 } });
  assert.deepEqual(effectTimelineWindows([first, second, third], 1, fallback), [
    { id: 'sparkle', strength: 50, start: 0, end: 2 },
    { id: 'neon', strength: 70, start: 7, end: 9 },
  ]);
});
