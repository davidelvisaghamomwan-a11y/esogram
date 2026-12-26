const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('lib/media/speedScale.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleObject = { exports: {} };
new Function('exports', 'module', js)(moduleObject.exports, moduleObject);
const { speedAtPosition, speedPosition } = moduleObject.exports;

test('the five labeled speeds occupy equal intervals and round-trip through the scale', () => {
  for (const [position, speed] of [[0, 0.1], [0.25, 1], [0.5, 2], [0.75, 5], [1, 10]]) {
    assert.equal(speedAtPosition(position), speed);
    assert.equal(speedPosition(speed), position);
  }
  for (const speed of [0.5, 1.5, 3.5, 7.5]) assert.equal(speedAtPosition(speedPosition(speed)), speed);
  assert.equal(speedAtPosition(-1), 0.1);
  assert.equal(speedAtPosition(2), 10);
});
