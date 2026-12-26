const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
function load(file, imports = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  new Function('require', 'exports', 'module', js)((id) => imports[id] ?? require(id), module.exports, module);
  return module.exports;
}
const speedCurve = load('lib/media/speedCurve.ts');
const speedCurveExport = load('lib/media/speedCurveExport.ts', { './speedCurve': speedCurve });
const { makeCurvePreviewClock, createCurveRateController, startCurveStatusPolling } = load('lib/media/curvePreviewClock.ts', { './speedCurveExport': speedCurveExport });
const points = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('web volume changes preserve a Curve playback rate and still update normal clips', async () => {
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const start = editor.indexOf('  const syncWebVideoSettings = useCallback(');
  const end = editor.indexOf('\n  useEffect(syncWebVideoSettings', start);
  assert.ok(start >= 0 && end > start);
  const source = ts.transpileModule(`${editor.slice(start, end)}\nreturn syncWebVideoSettings;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const makeCallback = new Function('context', `with (context) { ${source} }`);
  const status = { rate: 1.75, volume: 0.8 };
  const calls = [];
  const context = {
    useCallback: (fn) => fn, Platform: { OS: 'web' }, clip: { speedCurve: [{ source: 0, rate: 1 }] },
    videoRef: { current: { setStatusAsync: async (update) => { calls.push(update); Object.assign(status, update); } } },
    activeClipSpeed: 1, soundOpen: true, multiTrackOpen: false, voiceUri: null,
    keepOriginalSound: true, duckedOriginalLevel: 0.8,
  };
  makeCallback(context)();
  assert.deepEqual(status, { rate: 1.75, volume: 0 });
  context.soundOpen = false;
  makeCallback(context)();
  assert.deepEqual(status, { rate: 1.75, volume: 0.8 });
  context.multiTrackOpen = true; context.voiceUri = 'file:///voice'; context.keepOriginalSound = false;
  makeCallback(context)();
  assert.deepEqual(status, { rate: 1.75, volume: 0 });
  context.clip = {}; context.activeClipSpeed = 2; context.keepOriginalSound = true;
  makeCallback(context)();
  assert.deepEqual(status, { rate: 2, volume: 0.8 });
  context.Platform.OS = 'android';
  makeCallback(context)();
  assert.equal(calls.length, 4);
});

test('preview and export share step rates and source/output positions after trim', () => {
  const start = 250, end = 4173;
  const clock = makeCurvePreviewClock(points, 6, start, end);
  const schedule = speedCurveExport.makeSpeedCurveExportSchedule(points, 6, start, end);
  assert.ok(Math.abs(clock.durationMs - schedule.durationMs) < 1e-7);
  let elapsed = 0;
  schedule.changes.forEach((change, index) => {
    const state = clock.atSource(start + change.offsetMs);
    assert.equal(state.rate, change.speed);
    assert.ok(Math.abs(state.outputMs - elapsed) < 1e-7);
    assert.ok(Math.abs(clock.sourceAtOutput(elapsed) - state.sourceMs) < 1e-7);
    elapsed += ((schedule.changes[index + 1]?.offsetMs ?? end - start) - change.offsetMs) / change.speed;
  });
  for (let i = 0; i <= 500; i += 1) {
    const source = start + (end - start) * i / 500;
    assert.ok(Math.abs(clock.sourceAtOutput(clock.atSource(source).outputMs) - source) < 1e-7);
  }
  assert.equal(clock.atSource(-100).sourceMs, start);
  assert.equal(clock.sourceAtOutput(clock.durationMs + 100), end);
});

test('invalid positions and unsupported rates are rejected', () => {
  const clock = makeCurvePreviewClock(points, 6, 250, 4173);
  assert.throws(() => clock.sourceAtOutput(Infinity), /Invalid curve preview position/);
  assert.throws(() => clock.atSource(NaN), /Invalid curve preview position/);
  assert.throws(() => makeCurvePreviewClock([{ source: 0, rate: 0.1 }, { source: 1, rate: 1 }], 6, 0, 6000), /supported export range/);
});

test('rate updates are serialized and coalesce to the latest requested rate', async () => {
  const calls = [], finish = [];
  const controller = createCurveRateController((rate) => { calls.push(rate); return new Promise((resolve) => finish.push(resolve)); }, () => assert.fail('unexpected error'));
  controller.request(1);
  controller.request(1.5);
  controller.request(2);
  await tick();
  assert.deepEqual(calls, [1]);
  finish.shift()();
  await tick();
  assert.deepEqual(calls, [1, 2]);
  finish.shift()();
  await tick();
  assert.equal(controller.request(NaN), false);
  controller.dispose();
  assert.equal(controller.request(1), false);
});

test('disposed and failed controllers never keep issuing rate requests', async () => {
  const calls = [], errors = [];
  const disposed = createCurveRateController(async (rate) => calls.push(rate), (error) => errors.push(error));
  disposed.request(1);
  disposed.dispose();
  await tick();
  assert.deepEqual(calls, []);
  const failing = createCurveRateController(async () => { throw Error('player failed'); }, (error) => errors.push(error.message));
  failing.request(1);
  await tick();
  assert.equal(failing.request(2), false);
  await tick();
  assert.deepEqual(errors, ['player failed']);
});

test('a replacement player receives the same rate even when it was applied before', async () => {
  const calls = [];
  let player = 'first';
  const controller = createCurveRateController(async (rate) => calls.push([player, rate]), () => assert.fail('unexpected error'));
  controller.request(1.5);
  await tick();
  player = 'second';
  assert.equal(controller.replacePlayer(), true);
  controller.request(1.5);
  await tick();
  assert.deepEqual(calls, [['first', 1.5], ['second', 1.5]]);
  controller.dispose();
  assert.equal(controller.replacePlayer(), false);
});

test('late failure from a replaced player cannot disable or override its replacement', async () => {
  const calls = [], errors = [];
  let player = 'first', rejectFirst;
  const controller = createCurveRateController((rate) => {
    calls.push([player, rate]);
    return player === 'first' ? new Promise((_resolve, reject) => { rejectFirst = reject; }) : Promise.resolve();
  }, (error) => errors.push(error.message));
  controller.request(1.5);
  await tick();
  player = 'second';
  controller.replacePlayer();
  controller.request(2);
  rejectFirst(new Error('old player unloaded'));
  await tick();
  assert.deepEqual(errors, []);
  assert.deepEqual(calls, [['first', 1.5], ['second', 2]]);
  assert.equal(controller.request(2), true);
  await tick();
  assert.equal(calls.length, 2);
  controller.dispose();
});

test('late success from a replaced player cannot suppress the replacement rate', async () => {
  const calls = [];
  let player = 'first', finishFirst;
  const controller = createCurveRateController((rate) => {
    calls.push([player, rate]);
    return player === 'first' ? new Promise((resolve) => { finishFirst = resolve; }) : Promise.resolve();
  }, () => assert.fail('unexpected error'));
  controller.request(1.5);
  await tick();
  player = 'second';
  controller.replacePlayer();
  controller.request(1.5);
  finishFirst();
  await tick();
  assert.deepEqual(calls, [['first', 1.5], ['second', 1.5]]);
  controller.dispose();
});

test('replacing a failed player permits playback on a new player', async () => {
  const calls = [], errors = [];
  let player = 'first';
  const controller = createCurveRateController(async (rate) => {
    calls.push([player, rate]);
    if (player === 'first') throw Error('first failed');
  }, (error) => errors.push(error.message));
  controller.request(1);
  await tick();
  assert.equal(controller.request(2), false);
  player = 'second';
  controller.replacePlayer();
  assert.equal(controller.request(2), true);
  await tick();
  assert.deepEqual(errors, ['first failed']);
  assert.deepEqual(calls, [['first', 1], ['second', 2]]);
  controller.dispose();
});

test('replacing a player discards requests that have not started', async () => {
  const calls = [];
  const controller = createCurveRateController(async (rate) => calls.push(rate), () => assert.fail('unexpected error'));
  controller.request(1);
  controller.replacePlayer();
  await tick();
  assert.deepEqual(calls, []);
  controller.request(2);
  await tick();
  assert.deepEqual(calls, [2]);
  controller.dispose();
});

test('status polling never overlaps reads and stops cleanly', async () => {
  let calls = 0, release, firstCall, secondCall;
  const first = new Promise((resolve) => { firstCall = resolve; });
  const second = new Promise((resolve) => { secondCall = resolve; });
  const stop = startCurveStatusPolling(() => {
    calls += 1;
    if (calls === 1) firstCall(); else if (calls === 2) secondCall();
    return new Promise((resolve) => { release = resolve; });
  }, () => assert.fail('unexpected error'), 10);
  await first;
  await new Promise((resolve) => setTimeout(resolve, 35));
  assert.equal(calls, 1);
  release();
  await second;
  assert.equal(calls, 2);
  stop();
  release();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(calls, 2);
});

test('status polling stops and reports a failed read once', async () => {
  let calls = 0;
  const errors = [];
  let report;
  const reported = new Promise((resolve) => { report = resolve; });
  const stop = startCurveStatusPolling(async () => { calls += 1; throw Error('unloaded'); }, (error) => { errors.push(error.message); report(); }, 10);
  await reported;
  await new Promise((resolve) => setTimeout(resolve, 30));
  stop();
  assert.equal(calls, 1);
  assert.deepEqual(errors, ['unloaded']);
});
