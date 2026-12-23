const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load({ platform = 'android', available = true, mixFails = false } = {}) {
  const nativeCalls = [], mixCalls = [], deleted = [];
  const adjustmentsModule = {};
  new Function('exports', ts.transpileModule(fs.readFileSync('lib/media/videoAdjustments.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText)(adjustmentsModule);
  const mock = {
    './videoAdjustments': adjustmentsModule,
    '@esogram/audio-mixer': {
      default: { exportTimeline: async (options) => {
        nativeCalls.push(options);
        return { uri: 'file:///joined.mp4', durationMs: 2500 };
      } },
      isTimelineExportAvailable: () => available,
    },
    'expo-file-system/legacy': { deleteAsync: async (uri) => { deleted.push(uri); } },
    'react-native': { Platform: { OS: platform } },
    './mixVideoAudio': { mixVideoAudio: async (...args) => {
      mixCalls.push(args);
      if (mixFails) throw Error('No audio stream');
      return { uri: 'file:///mixed.mp4', durationMs: 2500 };
    } },
  };
  const raw = fs.readFileSync('lib/media/editorTimeline.ts', 'utf8');
  const js = ts.transpileModule(raw, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', js)((id) => {
    assert.ok(mock[id], id);
    return mock[id];
  }, mod.exports);
  return { ...mod.exports, nativeCalls, mixCalls, deleted };
}
const clip = (name, start, end) => ({ uri: `file:///${name}.mp4`, type: 'video', start, end, sourceDuration: 10 });
const project = {
  clips: [clip('last', 3, 5), clip('first', 1, 3), clip('last', 0, 1)],
  cameraVolume: 40,
  musicVolume: 80,
  speed: 2,
  audio: { id: 'music', duration: 15 },
  exportSettings: { resolution: '1080p', frameRate: 30 },
};

test('exports color adjustments only for changed values and preserves overlay timing', async () => {
  const editor = load();
  const layers = [{ uri: 'file:///title.png', start: 1, end: 2 }];
  const plain = editor.makeTimelineExportPlan(project, layers);
  const adjusted = { ...project, audio: null, adjustments: { brightness: 0, contrast: 0, saturation: -100 } };
  await editor.renderEditorTimeline(adjusted, layers);
  const [{ colorMatrix, ...nativeOther }] = editor.nativeCalls;
  assert.deepEqual(nativeOther, plain.options);
  assert.deepEqual(colorMatrix, [
    0.2126, 0.2126, 0.2126, 0, 0.7152, 0.7152, 0.7152, 0, 0.0722, 0.0722, 0.0722, 0, 0, 0, 0, 1,
  ]);
  assert.equal(editor.makeTimelineExportPlan({ ...project, adjustments: { brightness: Infinity } }, []).options.colorMatrix, undefined);
  const clamped = editor.makeTimelineExportPlan({ ...project, adjustments: { brightness: 999, contrast: -999 } }, []).options.colorMatrix;
  assert.deepEqual(clamped, [0.75, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0.75, 0, 0.25, 0.25, 0.25, 1]);
});

test('keeps each source, trim and clip order and applies overlays in output time', () => {
  const editor = load();
  const plan = editor.makeTimelineExportPlan(project, [
    { uri: 'file:///title.png', start: 1, end: 5 },
    { uri: 'file:///finished.png', start: 3, end: 4 },
  ]);
  assert.equal(plan.durationMs, 2500);
  assert.deepEqual(plan.options.segments, [
    { sourceUri: 'file:///last.mp4', startMs: 3000, endMs: 5000 },
    { sourceUri: 'file:///first.mp4', startMs: 1000, endMs: 3000 },
    { sourceUri: 'file:///last.mp4', startMs: 0, endMs: 1000 },
  ]);
  assert.deepEqual(plan.options.overlays, [{ imageUri: 'file:///title.png', startMs: 1000, endMs: 2500, opacity: 1 }]);
  assert.equal(plan.options.speed, 2);
  assert.equal(plan.options.cameraVolume, 0.4);
  assert.deepEqual([plan.options.width, plan.options.height, plan.options.maxFrameRate], [1080, 1920, 30]);
  assert.throws(() => editor.makeTimelineExportPlan({ ...project, clips: [clip('bad', 5, 4)] }, []), /invalid trim/i);
});

test('mixes music into the rendered timeline and removes its intermediate; mix failure never returns an unedited clip', async () => {
  const editor = load();
  assert.deepEqual(await editor.renderEditorTimeline(project, []), {
    uri: 'file:///mixed.mp4', durationSec: 2.5, width: 1080, height: 1920,
  });
  assert.deepEqual(editor.mixCalls[0], [
    'file:///joined.mp4', 'music',
    { musicStartMs: 0, musicDurationMs: 2500, videoDurationMs: 2500, videoVolume: 1, musicVolume: 0.8 },
    false,
  ]);
  assert.deepEqual(editor.deleted, ['file:///joined.mp4']);
  const failing = load({ mixFails: true });
  await assert.rejects(failing.renderEditorTimeline(project, []), /No audio stream/);
  assert.deepEqual(failing.deleted, ['file:///joined.mp4']);
});

test('web and older Android builds never fall back to saving the first clip', async () => {
  for (const editor of [load({ platform: 'web' }), load({ available: false })]) {
    await assert.rejects(editor.renderEditorTimeline(project, []), /Android app|Update Esogram/);
    assert.equal(editor.nativeCalls.length, 0);
  }
});

test('renders every Video Size choice at the selected aspect ratio, including landscape', async () => {
  const editor = load();
  for (const [videoSize, ratio] of Object.entries({ '1:1': 1, '3:4': 0.75, '4:5': 0.8, '9:16': 9 / 16, '16:9': 16 / 9 })) {
    const timeline = { ...project, audio: null, videoSize };
    const result = await editor.renderEditorTimeline(timeline, []);
    assert.equal(result.width / result.height, ratio, videoSize);
    assert.equal(result.width % 2, 0);
    assert.equal(result.height % 2, 0);
    assert.equal(editor.nativeCalls.at(-1).width, result.width);
    assert.equal(editor.nativeCalls.at(-1).height, result.height);
  }
});

test('adding and removing slides keeps the surviving photo overlays on their original photos', () => {
  const raw = fs.readFileSync('src/store/editorStore.ts', 'utf8');
  const js = ts.transpileModule(raw, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const format = {};
  new Function('exports', ts.transpileModule(fs.readFileSync('src/utils/format.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText)(format);
  new Function('require', 'exports', js)((id) => {
    if (id === 'zustand') return require('zustand');
    if (id === '../utils/format') return format;
    if (id === '@react-native-async-storage/async-storage') return {};
    if (id === '@/lib/audius' || id === '../data/editorPresets') return {};
    if (id === '@/lib/launchCleanup') return { ensureLaunchCleanup: async () => {} };
    throw new Error(id);
  }, mod.exports);
  const store = mod.exports.useEditorStore;
  const photo = (id) => ({ id, type: 'photo', uri: `file:///${id}.jpg`, width: 360, height: 640, duration: 0 });
  store.getState().initEditor([photo('a'), photo('b')], 'post');
  store.getState().setCurrentClip(1);
  const overlay = store.getState().addText({ text: 'Only on B', font: 'Classic', color: '#ffffff', background: false });
  store.getState().appendMedia([photo('c'), { ...photo('video'), type: 'video', duration: 4 }]);
  assert.deepEqual(store.getState().clips.map(({ uri }) => uri), ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg']);
  assert.equal(store.getState().texts[0].id, overlay);
  assert.equal(store.getState().texts[0].start, 3);
  store.getState().discardClip(0);
  assert.deepEqual(store.getState().texts.map(({ id, start, end }) => ({ id, start, end })), [{ id: overlay, start: 0, end: 3 }]);
  store.getState().discardClip(0);
  assert.equal(store.getState().texts.length, 0);

  store.getState().initEditor([
    { ...photo('video-a'), type: 'video', duration: 4 },
    { ...photo('video-b'), type: 'video', duration: 2 },
  ], 'reel');
  store.getState().addText({ text: 'Only on A', font: 'Classic', color: '#ffffff', background: false }, 'slide');
  assert.deepEqual(store.getState().texts.map(({ start, end }) => ({ start, end })), [{ start: 0, end: 4 }]);

  store.getState().initEditor([photo('mixed-photo')], 'post');
  store.getState().appendMedia([{ ...photo('mixed-video'), type: 'video', duration: 10,
    trim: { start: 2, end: 8 }, initialSpeed: 2, initialMuted: true }], { allowMixed: true });
  const mixed = store.getState();
  assert.deepEqual(mixed.clips.map(({ type }) => type), ['photo', 'video']);
  assert.equal(mixed.clips[1].initialMuted, true);
  assert.equal(mod.exports.clipOutputDuration(mixed.clips[1], 1), 3);
  assert.deepEqual(mod.exports.sourceAtTimeline(mixed.clips, 4, 1), { index: 1, source: 4 });
  mixed.addText({ text: 'Video only', font: 'Classic', color: '#ffffff', background: false }, 'slide');
  assert.deepEqual(store.getState().texts.map(({ start, end }) => ({ start, end })), [{ start: 3, end: 6 }]);
  store.getState().discardClip(0);
  assert.equal(store.getState().createType, 'post');
  assert.deepEqual(store.getState().texts.map(({ start, end }) => ({ start, end })), [{ start: 0, end: 3 }]);
});

test('forwards the watermark pulse only for the overlay requested by the share exporter', async () => {
  const editor = load();
  await editor.renderEditorTimeline({ ...project, audio: null }, [
    { uri: 'file:///text.png', start: 0, end: 2.5 },
    { uri: 'file:///watermark.png', start: 0, end: 2.5, pulsePeriodMs: 2400 },
  ]);
  assert.deepEqual(editor.nativeCalls[0].overlays, [
    { imageUri: 'file:///text.png', startMs: 0, endMs: 2500, opacity: 1 },
    { imageUri: 'file:///watermark.png', startMs: 0, endMs: 2500, opacity: 1, pulsePeriodMs: 2400 },
  ]);
});

test('forwards spatial adjustments without supplying an identity color matrix', async () => {
  const editor = load();
  await editor.renderEditorTimeline({
    ...project, audio: null, adjustments: { sharpen: 140, vignette: 100 },
  }, [{ uri: 'file:///title.png', start: 0, end: 2 }]);
  const [options] = editor.nativeCalls;
  assert.deepEqual(options.detail, { sharpen: 0.5, vignette: 0.7 });
  assert.equal('colorMatrix' in options, false);
  assert.equal(options.overlays.length, 1);
  const oldDraft = editor.makeTimelineExportPlan({ ...project, adjustments: { brightness: 10 } }, []);
  assert.equal('detail' in oldDraft.options, false);
  const invalid = editor.makeTimelineExportPlan({ ...project, adjustments: { sharpen: -5, vignette: NaN } }, []);
  assert.equal('detail' in invalid.options, false);
});
