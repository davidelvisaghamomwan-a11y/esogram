const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('lib/media/speedCurve.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = { exports: {} };
new Function('exports', 'module', js)(mod.exports, mod);
const { compileSpeedCurve } = mod.exports;
const close = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test('constant speed and trimming preserve source coordinates', () => {
  const points = [{ source: 0, rate: 2 }, { source: 1, rate: 2 }];
  const timing = compileSpeedCurve(points, 10, 2, 8);
  assert.equal(timing.duration, 3);
  assert.equal(timing.rateAt(4), 2);
  assert.equal(timing.outputAt(4), 1);
  assert.equal(timing.sourceAt(1), 4);
  assert.equal(timing.outputAt(-4), 0);
  assert.equal(timing.sourceAt(100), 8);
  assert.equal(compileSpeedCurve(points, 10, 2, 8, 0.5).duration, 6);
});

test('linear speed ramp duration matches independent numeric integration', () => {
  const points = [{ source: 0, rate: 0.1 }, { source: 0.2, rate: 2 }, { source: 0.7, rate: 0.4 }, { source: 1, rate: 10 }];
  const timing = compileSpeedCurve(points, 12, 1, 11, 1.3);
  const steps = 100000, delta = 10 / steps;
  let integral = 0;
  for (let i = 0; i < steps; i += 1) {
    const x = (1 + (i + 0.5) * delta) / 12;
    const index = points.findIndex((point, j) => j > 0 && x <= point.source);
    const left = points[index - 1], right = points[index];
    const rate = 1.3 * (left.rate + (right.rate - left.rate) * (x - left.source) / (right.source - left.source));
    integral += delta / rate;
  }
  close(timing.duration, integral, 1e-7);
  for (let i = 0; i <= 1000; i += 1) {
    const source = 1 + 10 * i / 1000;
    close(timing.sourceAt(timing.outputAt(source)), source, 1e-8);
  }
});

test('nearly flat ramps and both curve ends are stable', () => {
  const timing = compileSpeedCurve([{ source: 0, rate: 1 }, { source: 1, rate: 1 + 1e-12 }], 10, 0, 10);
  close(timing.duration, 10, 1e-9);
  close(timing.outputAt(10), timing.duration);
  close(timing.sourceAt(timing.duration), 10);
  close(timing.sourceAt(timing.outputAt(5)), 5);
});

test('invalid points and ranges are rejected instead of producing an export plan', () => {
  const good = [{ source: 0, rate: 1 }, { source: 1, rate: 1 }];
  for (const points of [[], [good[0]], [{ source: 0.1, rate: 1 }, good[1]], [good[0], { source: 1, rate: 0 }],
    [good[0], { source: 0.5, rate: 1 }, { source: 0.5, rate: 1 }, good[1]], [good[0], { source: 1, rate: Infinity }]]) {
    assert.throws(() => compileSpeedCurve(points, 10, 0, 10), /Invalid speed curve/);
  }
  for (const [duration, start, end, base] of [[0, 0, 1, 1], [10, -1, 2, 1], [10, 2, 2, 1], [10, 0, 11, 1], [10, 0, 10, NaN]]) {
    assert.throws(() => compileSpeedCurve(good, duration, start, end, base), /Invalid speed curve/);
  }
  const timing = compileSpeedCurve(good, 10, 0, 10);
  for (const calculate of [timing.rateAt, timing.outputAt, timing.sourceAt]) assert.throws(() => calculate(NaN), /Invalid curve position/);
});
