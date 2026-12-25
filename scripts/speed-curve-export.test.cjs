const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
function load(file, imports = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => imports[id] ?? require(id), module, module.exports);
  return module.exports;
}
const curve = load('lib/media/speedCurve.ts');
const { makeSpeedCurveExportSchedule } = load('lib/media/speedCurveExport.ts', { './speedCurve': curve });
const points = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];

test('export steps preserve curve output time over a trimmed video', () => {
  const start = 250, end = 4173;
  const plan = makeSpeedCurveExportSchedule(points, 6, start, end);
  assert.equal(plan.changes[0].offsetMs, 0);
  assert.equal(plan.changes.at(-1).offsetMs, 3900);
  const timing = curve.compileSpeedCurve(points, 6, start / 1000, end / 1000);
  let output = 0;
  plan.changes.forEach((change, index) => {
    const next = plan.changes[index + 1]?.offsetMs ?? end - start;
    assert.ok(change.speed >= 0.25 && change.speed <= 4);
    output += (next - change.offsetMs) / change.speed;
    assert.ok(Math.abs(output - timing.outputAt((start + next) / 1000) * 1000) < 1e-7);
  });
  assert.ok(Math.abs(output - plan.durationMs) < 1e-7);
});

test('unsupported rates, invalid ranges and unbounded schedules fail explicitly', () => {
  assert.throws(() => makeSpeedCurveExportSchedule([{ source: 0, rate: 0.1 }, { source: 1, rate: 1 }], 6, 0, 6000), /supported export range/);
  assert.throws(() => makeSpeedCurveExportSchedule(points, 6, 0, 6000, 4), /supported export range/);
  assert.throws(() => makeSpeedCurveExportSchedule(points, 6, 1.5, 3000), /export range/);
  assert.throws(() => makeSpeedCurveExportSchedule(points, 1100, 0, 1000050), /export range/);
  assert.equal(makeSpeedCurveExportSchedule([{ source: 0, rate: 1 }, { source: 1, rate: 1 }], 600, 0, 600000).changes.length, 12000);
});

function bridge(supported) {
  const calls = [];
  const native = {
    ...(supported === null ? {} : { supportsSpeedCurve: () => supported }),
    exportTimeline: async (options) => { calls.push(['timeline', options]); },
    exportVideo: async (uri, options) => { calls.push(['video', uri, options]); },
  };
  return { calls, mixer: load('modules/esogram-audio-mixer/src/index.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireOptionalNativeModule: () => native },
  }).default };
}
const valid = [{ offsetMs: 0, speed: 1 }, { offsetMs: 50, speed: 2 }];
const segment = (speedCurve = valid) => ({ sourceUri: 'file:///sample.mp4', startMs: 250, endMs: 500, speedCurve });
const options = (segments) => ({ segments, speed: 1, overlays: [], width: 1080, height: 1920, maxFrameRate: 30, cameraVolume: 1 });

test('old and gated Android builds refuse curve export instead of ignoring it', async () => {
  for (const supported of [null, false]) {
    const { mixer, calls } = bridge(supported);
    await assert.rejects(mixer.exportTimeline(options([segment()])), /not available/);
    await assert.rejects(mixer.exportVideo('file:///sample.mp4', { segments: [segment()] }), /not available/);
    assert.deepEqual(calls, []);
  }
});

test('a compatible bridge forwards valid schedules and rejects malformed schedules', async () => {
  const { mixer, calls } = bridge(true);
  const timeline = options([segment()]);
  await mixer.exportTimeline(timeline);
  await mixer.exportVideo('file:///sample.mp4', { segments: [segment()] });
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1], timeline);
  for (const speedCurve of [[], null, [null], [{ offsetMs: 10, speed: 1 }],
    [{ offsetMs: 0, speed: 1 }, { offsetMs: 0, speed: 2 }], [{ offsetMs: 0, speed: 5 }],
    [{ offsetMs: 0, speed: 1 }, { offsetMs: 250, speed: 2 }]]) {
    await assert.rejects(mixer.exportTimeline(options([segment(speedCurve)])), /Invalid speed curve/);
  }
  await assert.rejects(mixer.exportTimeline(options([{ ...segment(), playbackSpeed: 2 }])), /Invalid speed curve/);
  await assert.rejects(mixer.exportTimeline(options([{ ...segment(), still: true }])), /Invalid speed curve/);
  assert.equal(calls.length, 2);
});
