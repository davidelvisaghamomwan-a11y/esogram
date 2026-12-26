const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
function load(file, imports = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'exports', 'module', js)((id) => imports[id] ?? require(id), module.exports, module);
  return module.exports;
}
const curve = load('lib/media/speedCurve.ts');
const curveExport = load('lib/media/speedCurveExport.ts', { './speedCurve': curve });
const clock = load('lib/media/curvePreviewClock.ts', { './speedCurveExport': curveExport });
const { createCurveTimeline } = load('lib/media/curveTimeline.ts', {
  './curvePreviewClock': clock, './speedCurveExport': curveExport, './playbackSpeed': load('lib/media/playbackSpeed.ts'),
});
const ramp = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
const first = { id: 'first', type: 'video', uri: 'file:///first.mp4', sourceDuration: 8, start: 1, end: 5, initialSpeed: 0.5, editSpeed: 2 };
const second = { id: 'second', type: 'video', uri: 'file:///second.mp4', sourceDuration: 4, start: 0, end: 4, initialSpeed: 2 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('seeking a curved clip and following clip uses export timeline positions', () => {
  const timeline = createCurveTimeline([first, second], 1, { first: ramp });
  const schedule = curveExport.makeSpeedCurveExportSchedule(ramp, 8, 1000, 5000);
  const boundary = timeline.atSource(0, 5).timelineSeconds;
  close(boundary, schedule.durationMs / 1000);
  close(timeline.duration, boundary + 2);
  const atBoundary = timeline.atTimeline(boundary);
  assert.equal(atBoundary.clipIndex, 1);
  assert.equal(atBoundary.sourceSeconds, 0);
  assert.equal(atBoundary.rate, 2);
  for (let i = 0; i <= 100; i += 1) {
    const source = 1 + 4 * i / 100;
    const point = timeline.atSource(0, source);
    const expected = clock.makeCurvePreviewClock(ramp, 8, 1000, 5000).atSource(source * 1000);
    close(point.timelineSeconds, expected.outputMs / 1000);
    if (source < 5) close(timeline.atTimeline(point.timelineSeconds).sourceSeconds, source);
  }
  close(timeline.atSource(1, 3).timelineSeconds, boundary + 1.5);
  assert.equal(timeline.atTimeline(1e6).sourceSeconds, 4);
  assert.equal(timeline.atTimeline(-1).sourceSeconds, 1);
});

test('splitting a curved clip preserves source-based timing and the original', () => {
  const whole = createCurveTimeline([first], 1, { first: ramp });
  const before = JSON.stringify(first);
  const left = { ...first, id: 'left', end: 3 };
  const right = { ...first, id: 'right', start: 3 };
  const split = createCurveTimeline([left, right], 1, { left: ramp, right: ramp });
  close(split.duration, whole.duration);
  close(split.atSource(1, 4).timelineSeconds, whole.atSource(0, 4).timelineSeconds);
  assert.equal(JSON.stringify(first), before);
});

test('legacy clips keep their speed and fractional source duration stays within the file', () => {
  const normal = createCurveTimeline([first, second], 1);
  close(normal.duration, 6);
  close(normal.atSource(0, 3).timelineSeconds, 2);
  const fractional = { ...first, sourceDuration: 4.0006, start: 0, end: 4.0006 };
  const timeline = createCurveTimeline([fractional], 1, { first: ramp });
  assert.equal(timeline.atTimeline(timeline.duration).sourceSeconds, 4);
  assert.equal(fractional.end, 4.0006);
});

test('invalid curves and missing clips do not silently drop edits', () => {
  assert.throws(() => createCurveTimeline([first], 1, { missing: ramp }), /missing or duplicated/);
  assert.throws(() => createCurveTimeline([first, { ...first }], 1, { first: ramp }), /missing or duplicated/);
  assert.throws(() => createCurveTimeline([first], 1, { first: null }), /Invalid speed curve/);
  assert.throws(() => createCurveTimeline([{ ...first, type: 'photo' }], 1, { first: ramp }), /Invalid speed curve/);
  assert.throws(() => createCurveTimeline([first], 1, { first: [{ source: 0, rate: 0.1 }, { source: 1, rate: 1 }] }), /supported export range/);
  assert.throws(() => createCurveTimeline([first], 1).atSource(0, NaN), /Invalid curve timeline position/);
});
