const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('lib/media/pauseForSplit.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleExports = {};
new Function('exports', js)(moduleExports);
const { pauseForSplit } = moduleExports;

test('reads the frame returned by the paused player', async () => {
  assert.equal(await pauseForSplit(async () => ({ isLoaded: true, positionMillis: 1446 }), () => true), 1.446);
});

test('does not use a frame after the clip or seek changes', async () => {
  let resolve;
  let current = true;
  const result = pauseForSplit(() => new Promise((finish) => { resolve = finish; }), () => current);
  current = false;
  resolve({ isLoaded: true, positionMillis: 1446 });
  assert.equal(await result, null);
});

test('unloaded, invalid, failed or stalled players cannot trigger a cut', async () => {
  assert.equal(await pauseForSplit(async () => ({ isLoaded: false }), () => true), null);
  assert.equal(await pauseForSplit(async () => ({ isLoaded: true, positionMillis: NaN }), () => true), null);
  assert.equal(await pauseForSplit(async () => { throw Error('pause failed'); }, () => true), null);
  assert.equal(await pauseForSplit(() => new Promise(() => {}), () => true, 15), null);
});
