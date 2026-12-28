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
const adjustments = load('lib/media/videoAdjustments.ts');
const presets = load('src/data/editorPresets.ts');
const calls = [];
const timeline = load('lib/media/editorTimeline.ts', {
  '@esogram/audio-mixer': { __esModule: true, default: { exportTimeline: async (options) => { calls.push(options); return { uri: 'file:///edited.mp4', durationMs: 4000 }; } }, isTimelineExportAvailable: () => true },
  'expo-file-system/legacy': { deleteAsync: async () => {} },
  'react-native': { Platform: { OS: 'android' } },
  './videoAdjustments': adjustments,
  './mixVideoAudio': { mixVideoAudio: async () => { throw Error('unexpected audio'); } },
  './playbackSpeed': load('lib/media/playbackSpeed.ts'),
  './speedCurveExport': load('lib/media/speedCurveExport.ts', { './speedCurve': load('lib/media/speedCurve.ts') }),
});
const clip = (id) => ({ id, uri: `file:///${id}.mp4`, type: 'video', start: 0, end: 2, sourceDuration: 2 });
const project = { clips: [clip('a'), clip('b')], speed: 1, cameraVolume: 100, musicVolume: 0, audio: null,
  exportSettings: { resolution: '1080p', frameRate: 30 } };
const pixel = (matrix, rgba) => Array.from({ length: 4 }, (_, row) =>
  rgba.reduce((sum, value, column) => sum + matrix[column * 4 + row] * value, 0));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('monochrome and partial filters change the intended output clip', async () => {
  const blackWhite = presets.filterLook('Moon', 100);
  const oldDraft = presets.filterLook('Moon', 0);
  assert.deepEqual(oldDraft, blackWhite, 'saved intensity values load at the fixed 90% strength');
  assert.equal(adjustments.videoFilterMatrix(presets.filterLook('Normal', 100)), undefined);
  assert.notEqual(adjustments.videoFilterMatrix(oldDraft), undefined);
  const matrix = adjustments.videoFilterMatrix(blackWhite);
  const sample = [0.25, 0.5, 0.75, 1];
  const gray = pixel(matrix, sample);
  const raw = pixel([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], sample);
  gray.slice(0, 3).forEach((value, index) => assert.ok(Math.abs(value - raw[index]) > 0.01));
  assert.deepEqual(pixel(adjustments.videoFilterMatrix(oldDraft), sample), gray);
  const filtered = { ...project, filterLooks: { a: blackWhite } };
  await timeline.renderEditorTimeline(filtered, []);
  assert.deepEqual(calls.at(-1).segments[0].colorMatrix, matrix);
  assert.equal(calls.at(-1).segments[1].colorMatrix, undefined);
  assert.equal(timeline.makeTimelineExportPlan(project, []).options.segments[0].colorMatrix, undefined);
});

test('clip adjustments are composed after filter tone', () => {
  const filter = adjustments.videoFilterMatrix({ brightness: 1.1, contrast: 1.12, saturation: 1.15 });
  const adjustment = adjustments.videoAdjustmentMatrix({ brightness: 20, saturation: -40 });
  const combined = adjustments.combineVideoColorMatrices(filter, adjustment);
  const sample = [0.18, 0.32, 0.44, 1];
  const sequential = pixel(adjustment, pixel(filter, sample));
  pixel(combined, sample).forEach((value, index) => close(value, sequential[index]));
  assert.equal(adjustments.combineVideoColorMatrices(undefined, adjustment), adjustment);
  assert.equal(adjustments.combineVideoColorMatrices(filter, undefined), filter);
  const plan = timeline.makeTimelineExportPlan({ ...project, filterLooks: { a: { brightness: 1.1, contrast: 1.12, saturation: 1.15 } },
    clips: [{ ...clip('a'), adjustments: { brightness: 20, saturation: -40 } }, clip('b')] }, []);
  assert.deepEqual(plan.options.segments[0].colorMatrix, combined);
  assert.equal(plan.options.segments[1].colorMatrix, undefined);
});

test('invalid or unsupported matrix values do not silently drop an edit', () => {
  assert.throws(() => adjustments.videoFilterMatrix({ brightness: NaN, contrast: 1, saturation: 1 }), /invalid/i);
  assert.throws(() => timeline.makeTimelineExportPlan({ ...project, filterLooks: { a: { brightness: 20, contrast: 1, saturation: 1 } } }, []), /too strong/i);
});

test('older Android builds reject a filtered export instead of saving the original', async () => {
  const bridge = load('modules/esogram-audio-mixer/src/index.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireOptionalNativeModule: () => ({ exportTimeline: async () => { throw Error('must not run'); } }) },
  });
  const options = timeline.makeTimelineExportPlan({ ...project, filterLooks: { a: presets.filterLook('Moon', 100) } }, []).options;
  await assert.rejects(bridge.default.exportTimeline(options), /new Esogram Android app build/i);
});
