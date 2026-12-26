const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
function load(file) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  new Function('exports', 'module', js)(module.exports, module);
  return module.exports;
}
const { defaultSpeedCurve, addSpeedCurvePoint, removeSpeedCurvePoint, updateSpeedCurveRate, curveRateAtY, curveYAtRate, curveSourceAtX } = load('lib/media/speedCurveEditing.ts');
const { compileSpeedCurve } = load('lib/media/speedCurve.ts');

test('inserting a point preserves the curve and does not mutate the original', () => {
  const before = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
  const after = addSpeedCurvePoint(before, 0.3);
  assert.deepEqual(after.map((p) => p.source), [0, 0.3, 0.5, 1]);
  assert.equal(before.length, 3);
  const a = compileSpeedCurve(before, 10, 0, 10), b = compileSpeedCurve(after, 10, 0, 10);
  assert.ok(Math.abs(a.duration - b.duration) < 1e-10);
  for (let i = 0; i <= 100; i += 1) assert.ok(Math.abs(a.rateAt(i / 10) - b.rateAt(i / 10)) < 1e-10);
});

test('point controls protect endpoints, duplicates and invalid rates', () => {
  const points = defaultSpeedCurve();
  for (const x of [0, 1, 0.25, 0.250001, NaN]) assert.equal(addSpeedCurvePoint(points, x), null);
  assert.equal(removeSpeedCurvePoint(points, 0), null);
  assert.equal(removeSpeedCurvePoint(points, 1), null);
  assert.deepEqual(removeSpeedCurvePoint(points, 0.5).map((p) => p.source), [0, 0.25, 0.75, 1]);
  for (const rate of [0, 0.09, 10.1, NaN]) assert.equal(updateSpeedCurveRate(points, 0.5, rate), null);
  assert.equal(updateSpeedCurveRate(points, 0.5, 2)[2].rate, 2);
  assert.equal(points[2].rate, 1);
});

test('graph scale maps 10x, 1x and 0.1x to its upper, middle and lower edges', () => {
  for (const [y, rate] of [[0, 10], [0.5, 1], [1, 0.1]]) {
    assert.equal(curveRateAtY(y), rate);
    assert.equal(curveYAtRate(rate), y);
  }
  assert.equal(curveRateAtY(-1), 10);
  assert.equal(curveRateAtY(2), 0.1);
});

test('graph touches seek within the visible trimmed source', () => {
  assert.equal(curveSourceAtX(-20, 200, 2, 6), 2);
  assert.equal(curveSourceAtX(50, 200, 2, 6), 3);
  assert.equal(curveSourceAtX(100, 200, 2, 6), 4);
  assert.equal(curveSourceAtX(220, 200, 2, 6), 6);
  for (const args of [[0, 0, 0, 1], [NaN, 200, 0, 1], [0, 200, -1, 1], [0, 200, 4, 4]]) {
    assert.equal(curveSourceAtX(...args), null);
  }
});
