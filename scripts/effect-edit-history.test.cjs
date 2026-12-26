const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('src/screens/TikTokStyleEditor/effectEditHistory.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', js)(mod, mod.exports);
const { createEffectHistory, effectHistoryReducer: reduce } = mod.exports;
const initial = { choice: 'normal', strength: 100, range: { start: 0, end: 4 } };

test('a range drag undoes and redoes as one edit', () => {
  let h = createEffectHistory(initial);
  h = reduce(h, { type: 'select', choice: 'sparkle', range: { start: 0, end: 4 } });
  h = reduce(h, { type: 'begin' });
  for (const start of [0.4, 0.8, 1.2]) h = reduce(h, { type: 'range', range: { start, end: 4 } });
  h = reduce(h, { type: 'end' });
  assert.equal(h.past.length, 2);
  h = reduce(h, { type: 'undo' });
  assert.deepEqual(h.present, { choice: 'sparkle', strength: 100, range: { start: 0, end: 4 } });
  h = reduce(h, { type: 'undo' });
  assert.deepEqual(h.present, initial);
  h = reduce(h, { type: 'redo' });
  h = reduce(h, { type: 'redo' });
  assert.equal(h.present.range.start, 1.2);
});

test('delete is reversible, and editing after undo removes the redo branch', () => {
  let h = createEffectHistory(initial);
  h = reduce(h, { type: 'select', choice: 'glow', range: initial.range });
  h = reduce(h, { type: 'select', choice: 'normal', range: initial.range });
  assert.equal(h.present.choice, 'normal');
  h = reduce(h, { type: 'undo' });
  assert.equal(h.present.choice, 'glow');
  h = reduce(h, { type: 'strength', strength: 40 });
  assert.equal(h.future.length, 0);
  assert.equal(reduce(h, { type: 'redo' }), h);
  h = reduce(h, { type: 'undo' });
  assert.equal(h.present.strength, 100);
});

test('a canceled or no-op drag preserves redo and history is bounded', () => {
  let h = createEffectHistory(initial);
  h = reduce(h, { type: 'strength', strength: 50 });
  h = reduce(h, { type: 'undo' });
  h = reduce(h, { type: 'begin' });
  h = reduce(h, { type: 'strength', strength: 80 });
  h = reduce(h, { type: 'strength', strength: 100 });
  h = reduce(h, { type: 'end' });
  assert.equal(h.future.length, 1);
  h = reduce(h, { type: 'redo' });
  assert.equal(h.present.strength, 50);
  for (let i = 0; i < 70; i++) h = reduce(h, { type: 'strength', strength: i });
  assert.equal(h.past.length, 50);
});
