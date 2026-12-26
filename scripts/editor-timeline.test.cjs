const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function loadExports(file, resolve = require) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('require', 'exports', js)(resolve, exports);
  return exports;
}
const playbackSpeed = loadExports('lib/media/playbackSpeed.ts');
const speedCurve = loadExports('lib/media/speedCurve.ts');
const speedCurveExport = loadExports('lib/media/speedCurveExport.ts', (id) => {
  assert.equal(id, './speedCurve');
  return speedCurve;
});

test('audio envelope bridge validates native availability, input and results', async () => {
  const calls = [];
  const loadBridge = (platform, native) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: platform } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => native };
    throw Error(id);
  });
  const native = { readAudioEnvelope: async (...args) => { calls.push(args); return { intervalMs: 20, levels: Array(25).fill(0.2) }; } };
  await assert.rejects(loadBridge('ios', native).readAudioEnvelope('file:///song', 0, 500), /updated Android/);
  await assert.rejects(loadBridge('android', {}).readAudioEnvelope('file:///song', 0, 500), /updated Android/);
  const bridge = loadBridge('android', native);
  await assert.rejects(bridge.readAudioEnvelope('javascript:bad', 0, 500), /Invalid/);
  await assert.rejects(bridge.readAudioEnvelope('file:///song', -1, 500), /Invalid/);
  await assert.rejects(bridge.readAudioEnvelope('file:///song', 0, 30001), /Invalid/);
  const result = await bridge.readAudioEnvelope('https://example.com/song', 1234, 500);
  assert.equal(result.levels.length, 25);
  assert.deepEqual(calls, [['https://example.com/song', 1234, 500]]);
  for (const bad of [null, { intervalMs: 20, levels: [] }, { intervalMs: 20, levels: Array(25).fill(NaN) }]) {
    await assert.rejects(loadBridge('android', { readAudioEnvelope: async () => bad }).readAudioEnvelope('file:///song', 0, 500), /Could not analyze/);
  }
});

test('Curve, voice and motion blur edits cannot bypass the edited video export path', () => {
  const source = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  const begin = source.indexOf('      const hasVisualEdits =');
  const end = source.indexOf('\n      let media: CreateMedia =', begin);
  assert.ok(begin >= 0 && end > begin);
  const body = ts.transpileModule(`${source.slice(begin, end)}\nreturn { hasVisualEdits, edited };`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const run = new Function('context', `with (context) { ${body} }`);
  const clip = { type: 'video', start: 0, end: 10, sourceDuration: 10 };
  const context = {
    watermark: false, original: clip, cropToSelectedSize: false,
    textLayers: [], stickerLayers: [], captionLayers: [], effectWindows: [], exportVideoOverlays: [],
    slideSpan: undefined, magicPlan: { active: false }, filterSpans: [], filterLooks: {}, onlineFilterMatrices: {},
    videoFilterMatrix: () => null, hasVideoAdjustments: () => false, adjustments: {}, strokes: [],
    autoCut: false, exportClips: [clip], exportSpeed: 1, effectiveClipSpeed: () => 1,
    videoSize: '9:16', DEFAULT_VIDEO_SIZE: '9:16', transformMoved: false, transitionActive: false,
  };
  assert.deepEqual(run(context), { hasVisualEdits: false, edited: false });
  context.exportVideoOverlays = [{ id: 'layer' }];
  assert.deepEqual(run(context), { hasVisualEdits: true, edited: true });
  context.exportVideoOverlays = [];
  context.exportClips = [{ ...clip, speedCurve: [{ source: 0, rate: 1 }, { source: 1, rate: 2 }] }];
  assert.deepEqual(run(context), { hasVisualEdits: true, edited: true });
  context.exportClips = [{ ...clip, voicePitch: 1.5 }];
  assert.deepEqual(run(context), { hasVisualEdits: true, edited: true });
  context.exportClips = [{ ...clip, voiceFilter: 'echo' }];
  assert.deepEqual(run(context), { hasVisualEdits: true, edited: true });
  context.exportClips = [{ ...clip, motionBlur: 0.5 }];
  assert.deepEqual(run(context), { hasVisualEdits: true, edited: true });
  context.exportClips = [clip];
  context.effectiveClipSpeed = () => 2;
  assert.deepEqual(run(context), { hasVisualEdits: true, edited: true });
  context.effectiveClipSpeed = () => 1;
  context.exportClips = [{ ...clip, start: 1 }];
  assert.deepEqual(run(context), { hasVisualEdits: false, edited: true });
});

function load({ platform = 'android', available = true, mixFails = false } = {}) {
  const nativeCalls = [], mixCalls = [], deleted = [];
  const adjustmentsModule = {};
  new Function('exports', ts.transpileModule(fs.readFileSync('lib/media/videoAdjustments.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText)(adjustmentsModule);
  const mock = {
    './videoAdjustments': adjustmentsModule,
    './playbackSpeed': playbackSpeed,
    './speedCurveExport': speedCurveExport,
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

test('video layers preserve timeline placement and fail closed on old native builds', async () => {
  const editor = load();
  const layer = { id: 'layer', uri: 'file:///overlay.mp4', sourceDuration: 8, sourceStart: 1,
    start: 0.5, end: 2, width: 720, height: 1280, x: 0.3, y: 0.6, scale: 1.5, rotation: 0.2 };
  const result = editor.makeTimelineExportPlan({ ...project, videoOverlays: [layer] }, []);
  assert.deepEqual(result.options.videoLayers, [{ uri: layer.uri, sourceStartMs: 1000, startMs: 500, endMs: 2000,
    width: 720, height: 1280, x: 0.3, y: 0.6, scale: 1.5, rotation: 0.2 }]);
  assert.equal(editor.makeTimelineExportPlan(project, []).options.videoLayers, undefined);
  for (const bad of [{ ...layer, uri: 'https://example.com/v.mp4' }, { ...layer, end: 9 },
    { ...layer, sourceStart: 8 }, { ...layer, x: NaN }, { ...layer, scale: 0 }]) {
    assert.throws(() => editor.makeTimelineExportPlan({ ...project, videoOverlays: [bad] }, []), /overlay/i);
  }
  const bridge = loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => ({ exportTimeline: async () => ({}) }) };
    throw Error(id);
  });
  await assert.rejects(bridge.default.exportTimeline(result.options), /Video overlays require/);
});

test('beat-aligned video arrangement keeps its timing in the export plan', () => {
  const module = {};
  const js = ts.transpileModule(fs.readFileSync('lib/media/autoCut.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', js)(module);
  const source = [
    { ...clip('a', 1, 9), id: 'a' },
    { ...clip('b', 0, 10), id: 'b', initialSpeed: 2 },
  ];
  const beats = Array.from({ length: 16 }, (_, index) => (index + 1) * 500);
  const clips = module.arrangeAutoCutVideos(source.map((item) => ({ clip: item, speed: item.initialSpeed ?? 1 })), beats, 8000);
  const result = load().makeTimelineExportPlan({ ...project, clips, speed: 1, audio: null }, []);
  assert.equal(result.durationMs, 8000);
  assert.deepEqual(result.options.segments.map(({ startMs, endMs, playbackSpeed }) => ({ startMs, endMs, playbackSpeed })), [
    { startMs: 1000, endMs: 5000, playbackSpeed: undefined },
    { startMs: 0, endMs: 8000, playbackSpeed: 2 },
  ]);
  assert.equal(source[0].end, 9);
  assert.equal(source[1].end, 10);
});

test('exports color adjustments only for changed values and preserves overlay timing', async () => {
  const editor = load();
  const layers = [{ uri: 'file:///title.png', start: 1, end: 2 }];
  const plain = editor.makeTimelineExportPlan(project, layers);
  const adjusted = { ...project, audio: null, adjustments: { brightness: 0, contrast: 0, saturation: -100 } };
  await editor.renderEditorTimeline(adjusted, layers);
  const grayscale = [
    0.2126, 0.2126, 0.2126, 0, 0.7152, 0.7152, 0.7152, 0, 0.0722, 0.0722, 0.0722, 0, 0, 0, 0, 1,
  ];
  assert.deepEqual(editor.nativeCalls[0], {
    ...plain.options, segments: plain.options.segments.map((clip) => ({ ...clip, colorMatrix: grayscale })),
  });
  assert.ok(editor.makeTimelineExportPlan({ ...project, adjustments: { brightness: Infinity } }, [])
    .options.segments.every((clip) => clip.colorMatrix === undefined));
  const clamped = editor.makeTimelineExportPlan({ ...project, adjustments: { brightness: 999, contrast: -999 } }, [])
    .options.segments[0].colorMatrix;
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

test('exports different clip speeds and keeps overlays in preview time', async () => {
  const editor = load();
  const timeline = {
    ...project,
    speed: 1.5,
    clips: [
      { ...clip('slow', 3, 5), initialSpeed: 0.5 },
      { ...clip('fast', 7, 9), initialSpeed: 3 },
      clip('normal', 0, 1),
    ],
  };
  const layers = [{ uri: 'file:///end-title.png', start: 3, end: 5 }];
  const plan = editor.makeTimelineExportPlan(timeline, layers);
  assert.equal(plan.durationMs, 3833);
  assert.deepEqual(plan.options.segments, [
    { sourceUri: 'file:///slow.mp4', startMs: 3000, endMs: 5000, playbackSpeed: 0.75 },
    { sourceUri: 'file:///fast.mp4', startMs: 7000, endMs: 9000, playbackSpeed: 4 },
    { sourceUri: 'file:///normal.mp4', startMs: 0, endMs: 1000 },
  ]);
  assert.deepEqual(plan.options.overlays, [{ imageUri: 'file:///end-title.png', startMs: 3000, endMs: 3833, opacity: 1 }]);
  await editor.renderEditorTimeline(timeline, layers);
  assert.deepEqual(editor.nativeCalls, [plan.options]);
});

test('exports a selected clip speed together with capture and project rates', () => {
  const editor = load();
  const timeline = { ...project, speed: 1, clips: [
    { ...clip('first', 0, 8), initialSpeed: 0.5, editSpeed: 2 },
    { ...clip('second', 0, 8), editSpeed: 2 },
  ] };
  const plan = editor.makeTimelineExportPlan(timeline, []);
  assert.equal(plan.durationMs, 12000);
  assert.deepEqual(plan.options.segments.map((item) => item.playbackSpeed ?? plan.options.speed), [1, 2]);
});

test('curve export plan preserves the trimmed source, output timing and following clips', async () => {
  const editor = load();
  const points = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
  const clips = [{ ...clip('curve', 1, 5), id: 'ramp', initialSpeed: 0.5, editSpeed: 2 },
    { ...clip('next', 0, 2), id: 'next' }];
  const timeline = { ...project, clips, speed: 1, audio: null, speedCurves: { ramp: points } };
  const curve = speedCurveExport.makeSpeedCurveExportSchedule(points, 10, 1000, 5000);
  const duration = Math.round(curve.durationMs + 2000);
  const plan = editor.makeTimelineExportPlan(timeline, [{ uri: 'file:///caption.png', start: 0, end: 100 }]);
  assert.equal(plan.durationMs, duration);
  assert.deepEqual(plan.options.segments[0], { sourceUri: 'file:///curve.mp4', startMs: 1000, endMs: 5000, speedCurve: curve.changes });
  assert.deepEqual(plan.options.segments[1], { sourceUri: 'file:///next.mp4', startMs: 0, endMs: 2000 });
  assert.equal(plan.options.overlays[0].endMs, duration);
  await editor.renderEditorTimeline(timeline, []);
  assert.deepEqual(editor.nativeCalls[0].segments, plan.options.segments);
  const nativeBridge = loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => ({ exportTimeline: async () => { throw Error('must not export'); } }) };
    throw Error(id);
  }).default;
  await assert.rejects(nativeBridge.exportTimeline(plan.options), /not available/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, speedCurves: { missing: points } }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, speedCurves: { ramp: null } }, []), /Invalid speed curve/);
  assert.equal(editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...clips[0], id: 'toString' }], speedCurves: {} }, []).options.segments[0].speedCurve, undefined);
});

test('voice pitch targets only the selected clip without changing timeline duration or source', async () => {
  const editor = load();
  const clips = [{ ...clip('first', 1, 5), id: 'first' }, { ...clip('second', 0, 2), id: 'second' }];
  const timeline = { ...project, clips, speed: 1, audio: null, voicePitches: { second: 1.5 } };
  const before = JSON.stringify(timeline);
  const plain = editor.makeTimelineExportPlan({ ...timeline, voicePitches: undefined }, []);
  const plan = editor.makeTimelineExportPlan(timeline, []);
  assert.equal(plan.durationMs, plain.durationMs);
  assert.equal(plan.options.segments[0].voicePitch, undefined);
  assert.equal(plan.options.segments[1].voicePitch, 1.5);
  assert.equal(JSON.stringify(timeline), before);
  await editor.renderEditorTimeline(timeline, []);
  assert.deepEqual(editor.nativeCalls[0].segments, plan.options.segments);
  const speedCurves = { second: [{ source: 0, rate: 1 }, { source: 1, rate: 2 }] };
  const curved = editor.makeTimelineExportPlan({ ...timeline, speedCurves }, []);
  const curvedWithoutPitch = editor.makeTimelineExportPlan({ ...timeline, voicePitches: undefined, speedCurves }, []);
  assert.equal(curved.durationMs, curvedWithoutPitch.durationMs);
  assert.deepEqual(curved.options.segments[1].speedCurve, curvedWithoutPitch.options.segments[1].speedCurve);
  assert.equal(curved.options.segments[1].voicePitch, 1.5);
  const nativeBridge = loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => ({ exportTimeline: async () => { throw Error('must not export'); } }) };
    throw Error(id);
  }).default;
  await assert.rejects(nativeBridge.exportTimeline(plan.options), /Voice effect export is not available/);
});

test('voice pitch rejects invalid factors and missing or duplicate clips', () => {
  const editor = load();
  const first = { ...clip('first', 0, 2), id: 'first' };
  const base = { ...project, clips: [first], audio: null };
  for (const pitch of [null, NaN, Infinity, 0.49, 2.01, '1']) {
    assert.throws(() => editor.makeTimelineExportPlan({ ...base, voicePitches: { first: pitch } }, []), /Invalid voice effect pitch/);
  }
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, voicePitches: { missing: 1.2 } }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [first, first], voicePitches: { first: 1.2 } }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [{ ...first, id: '' }], voicePitches: { '': 1.2 } }, []), /missing or duplicated/);
  const named = { ...first, id: 'toString' };
  assert.equal(editor.makeTimelineExportPlan({ ...base, clips: [named], voicePitches: {} }, []).options.segments[0].voicePitch, undefined);
  const pitched = { ...first, voicePitch: 1.5 };
  assert.equal(editor.makeTimelineExportPlan({ ...base, clips: [pitched] }, []).options.segments[0].voicePitch, 1.5);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [pitched], voicePitches: { first: 1.5 } }, []), /conflicting/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [{ ...first, voicePitch: null }] }, []), /Invalid voice effect pitch/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [pitched, pitched] }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [{ ...pitched, id: '' }] }, []), /missing or duplicated/);
});

test('voice filters target the chosen clip without changing duration or the source', () => {
  const editor = load();
  const clips = [{ ...clip('first', 1, 5), id: 'first' }, { ...clip('second', 0, 2), id: 'second' }];
  const timeline = { ...project, clips, audio: null, voiceFilters: { second: 'echo' } };
  const before = JSON.stringify(timeline);
  const plan = editor.makeTimelineExportPlan(timeline, []);
  const plain = editor.makeTimelineExportPlan({ ...timeline, voiceFilters: undefined }, []);
  assert.equal(plan.durationMs, plain.durationMs);
  assert.equal(plan.options.segments[0].voiceFilter, undefined);
  assert.equal(plan.options.segments[1].voiceFilter, 'echo');
  assert.equal(JSON.stringify(timeline), before);
});

test('voice filters reject invalid effects, conflicting pitch and ambiguous clip IDs', () => {
  const editor = load();
  const first = { ...clip('first', 0, 2), id: 'first' };
  const base = { ...project, clips: [first], audio: null };
  for (const effect of [null, undefined, 1, '', 'robotic']) {
    assert.throws(() => editor.makeTimelineExportPlan({ ...base, voiceFilters: { first: effect } }, []), /Invalid voice effect filter/);
  }
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, voiceFilters: { missing: 'echo' } }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [first, first], voiceFilters: { first: 'echo' } }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [{ ...first, id: '' }], voiceFilters: { '': 'echo' } }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, voiceFilters: { first: 'echo' }, voicePitches: { first: 1.5 } }, []), /Invalid voice effect filter/);
  const filtered = { ...first, voiceFilter: 'robot' };
  assert.equal(editor.makeTimelineExportPlan({ ...base, clips: [filtered] }, []).options.segments[0].voiceFilter, 'robot');
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [filtered], voiceFilters: { first: 'echo' } }, []), /conflicting/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [filtered, filtered] }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [{ ...filtered, voiceFilter: null }] }, []), /Invalid voice effect filter/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...base, clips: [{ ...filtered, voicePitch: 1.5 }] }, []), /Invalid voice effect filter/);
});

test('curve points travel with a clip into the export plan and conflicting data fails closed', () => {
  const editor = load();
  const points = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
  const curved = { ...clip('curve', 1, 5), id: 'curve', speedCurve: points };
  const timeline = { ...project, speed: 1, audio: null, clips: [curved, { ...clip('next', 0, 2), id: 'next' }] };
  const schedule = speedCurveExport.makeSpeedCurveExportSchedule(points, 10, 1000, 5000);
  const plan = editor.makeTimelineExportPlan(timeline, []);
  assert.deepEqual(plan.options.segments[0].speedCurve, schedule.changes);
  assert.equal(plan.durationMs, Math.round(schedule.durationMs + 2000));
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, speedCurves: { curve: points } }, []), /conflicting/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...curved, speedCurve: null }] }, []), /Invalid speed curve/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [curved, { ...curved }] }, []), /missing or duplicated/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...curved, id: '' }] }, []), /missing or duplicated/);
});

test('curve export never rounds the trim beyond a fractional-duration source', () => {
  const editor = load();
  const clipWithFraction = { ...clip('fraction', 0, 4.0006), id: 'fraction', sourceDuration: 4.0006 };
  const points = [{ source: 0, rate: 1 }, { source: 1, rate: 1 }];
  const plan = editor.makeTimelineExportPlan({ ...project, speed: 1, clips: [clipWithFraction], speedCurves: { fraction: points } }, []);
  assert.equal(plan.options.segments[0].endMs, 4000);
  assert.equal(clipWithFraction.end, 4.0006);
  assert.equal(plan.durationMs, 4000);
});

test('native compatibility rejects a speed override only on older builds', async () => {
  const calls = [];
  const bridge = (supportsSpeed) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    assert.equal(id, 'expo-modules-core');
    return { requireOptionalNativeModule: () => ({
      ...(supportsSpeed ? { supportsSegmentPlaybackSpeed: () => true } : {}),
      exportTimeline: async (options) => { calls.push(options); },
    }) };
  }).default;
  const editor = load();
  const oldPlan = editor.makeTimelineExportPlan(project, []).options;
  const newPlan = editor.makeTimelineExportPlan({
    ...project, clips: [{ ...clip('slow', 3, 5), initialSpeed: 0.5 }],
  }, []).options;
  await bridge(false).exportTimeline(oldPlan);
  await assert.rejects(bridge(false).exportTimeline(newPlan), /individual clip speeds/);
  await bridge(true).exportTimeline(newPlan);
  assert.deepEqual(calls, [oldPlan, newPlan]);
});

test('Four effect windows use output time and require a compatible native exporter', async () => {
  const editor = load();
  const strength = loadExports('lib/media/effectStrength.ts');
  const timed = loadExports('lib/media/timedEffect.ts', (id) => {
    if (id === './playbackSpeed') return playbackSpeed;
    if (id === './effectStrength') return strength;
    if (id === './clipCurveTiming') return { clipCurveClock: () => null };
    throw Error(id);
  });
  const calls = [];
  const bridge = (supported) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => ({
      supportsFourEffect: () => supported,
      exportTimeline: async (options) => { calls.push(options); },
    }) };
    throw Error(id);
  }).default;
  const options = editor.makeTimelineExportPlan({ ...project,
    fourEffectWindows: [{ start: 0.4, end: 1.8, strength: 75 }],
  }, []).options;
  assert.deepEqual(options.fourEffectWindows, [{ startMs: 400, endMs: 1800, strength: 0.75 }]);
  await assert.rejects(bridge(false).exportTimeline(options), /Four effect/);
  await assert.rejects(bridge(true).exportTimeline({ ...options,
    fourEffectWindows: [{ startMs: 100, endMs: 100, strength: 1 }],
  }), /Invalid Four/);
  await bridge(true).exportTimeline(options);
  assert.deepEqual(calls, [options]);
  const clips = [
    { ...clip('first', 1, 5), initialSpeed: 2, effect: { id: 'four', start: 2, end: 4, strength: 75 } },
    { ...clip('second', 0, 2), effect: null },
  ];
  const windows = timed.effectTimelineWindows(clips, 1, null).filter((window) => window.id === 'four');
  const plan = editor.makeTimelineExportPlan({ ...project, clips, speed: 1, fourEffectWindows: windows }, []);
  assert.deepEqual(plan.options.fourEffectWindows, [{ startMs: 500, endMs: 1500, strength: 0.75 }]);
});

test('Four preview requires the native capability and validates strength', async () => {
  const calls = [];
  const loadBridge = (native) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => native };
    throw Error(id);
  });
  const player = { id: 'preview-player' };
  const unavailable = loadBridge({ supportsFourEffect: () => false });
  await assert.rejects(unavailable.setFourEffectPreview(player, 1), /not available/);
  const bridge = loadBridge({ supportsFourEffect: () => true,
    setFourEffectPreview: async (...args) => { calls.push(args); } });
  await assert.rejects(bridge.setFourEffectPreview(player, NaN), /Invalid/);
  await assert.rejects(bridge.setFourEffectPreview(player, 1.1), /Invalid/);
  await bridge.setFourEffectPreview(player, 0.5);
  await bridge.setFourEffectPreview(player, 0);
  assert.deepEqual(calls, [[player, 0.5], [player, 0]]);
});

test('motion blur preview and export require native support and valid video strengths', async () => {
  const calls = [];
  const bridge = (supported) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => ({
      supportsMotionBlur: () => supported,
      setMotionBlurPreview: async (...args) => { calls.push(['preview', ...args]); },
      exportTimeline: async (options) => { calls.push(['timeline', options]); },
      exportVideo: async (uri, options) => { calls.push(['video', uri, options]); },
    }) };
    throw Error(id);
  });
  const player = { id: 'preview' };
  const options = { segments: [{ sourceUri: 'file:///video.mp4', startMs: 0, endMs: 3000, motionBlur: 0.5 }], overlays: [], speed: 1 };
  await assert.rejects(bridge(false).setMotionBlurPreview(player, 0.5), /not available/);
  await assert.rejects(bridge(false).default.exportTimeline(options), /not available/);
  await assert.rejects(bridge(true).setMotionBlurPreview(player, NaN), /Invalid/);
  await assert.rejects(bridge(true).default.exportVideo('file:///video.mp4', { segments: [{ ...options.segments[0], still: true }] }), /Invalid/);
  await assert.rejects(bridge(true).default.exportTimeline({ ...options, segments: [{ ...options.segments[0], motionBlur: 1.1 }] }), /Invalid/);
  await bridge(true).setMotionBlurPreview(player, 0.5);
  await bridge(true).default.exportTimeline(options);
  await bridge(true).default.exportVideo('file:///video.mp4', options);
  assert.deepEqual(calls, [['preview', player, 0.5], ['timeline', options], ['video', 'file:///video.mp4', options]]);
});

test('motion blur follows its clip into the export plan', () => {
  const editor = load();
  const clips = [{ ...clip('first', 1, 4), id: 'first', motionBlur: 0.6 }, { ...clip('second', 0, 3), id: 'second' }];
  const options = editor.makeTimelineExportPlan({ ...project, clips }, []).options;
  assert.equal(options.segments[0].motionBlur, 0.6);
  assert.equal(options.segments[1].motionBlur, undefined);
  assert.throws(() => editor.makeTimelineExportPlan({ ...project, clips: [{ ...clips[0], motionBlur: NaN }] }, []), /Invalid motion blur/);
});

test('video backgrounds are gated on both export paths and only accept local photos', async () => {
  const calls = [];
  const bridge = (supported) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => ({
      supportsVideoBackground: () => supported,
      exportTimeline: async (options) => { calls.push(['timeline', options]); },
      exportVideo: async (uri, options) => { calls.push(['video', uri, options]); },
    }) };
    throw Error(id);
  }).default;
  const segment = { sourceUri: 'file:///clip.mp4', startMs: 0, endMs: 2000, backgroundImageUri: 'content://photo/1' };
  const options = { segments: [segment], overlays: [], speed: 1 };
  await assert.rejects(bridge(false).exportTimeline(options), /not available/);
  await assert.rejects(bridge(false).exportVideo('file:///clip.mp4', options), /not available/);
  await assert.rejects(bridge(true).exportTimeline({
    ...options, segments: [{ ...segment, backgroundImageUri: 'https://example.com/photo' }],
  }), /local photo/);
  await assert.rejects(bridge(true).exportTimeline({
    ...options, segments: [{ ...segment, still: true }],
  }), /local photo/);
  await bridge(true).exportTimeline(options);
  await bridge(true).exportVideo('file:///clip.mp4', options);
  assert.deepEqual(calls, [['timeline', options], ['video', 'file:///clip.mp4', options]]);
});

test('green-screen person position is exported, previewed and gated on native support', async () => {
  const editor = load();
  const clips = [{ ...clip('first', 1, 4), id: 'first', backgroundImageUri: 'content://photo/1',
    backgroundTransform: { scale: 0.8, x: 0.1, y: -0.2 } }];
  const plan = editor.makeTimelineExportPlan({ ...project, clips }, []).options;
  assert.equal(plan.segments[0].backgroundScale, 0.8);
  assert.equal(plan.segments[0].backgroundX, 0.1);
  assert.equal(plan.segments[0].backgroundY, -0.2);
  assert.throws(() => editor.makeTimelineExportPlan({ ...project,
    clips: [{ ...clips[0], backgroundTransform: { scale: 2, x: 0, y: 0 } }] }, []), /Invalid green-screen position/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...project,
    clips: [{ ...clips[0], backgroundImageUri: undefined }] }, []), /Invalid green-screen position/);

  const calls = [];
  const bridge = (transformSupported) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => ({
      supportsVideoBackground: () => true,
      supportsVideoBackgroundTransform: () => transformSupported,
      setVideoBackgroundPreview: async (...args) => { calls.push(['preview', ...args]); },
      ...(transformSupported ? {
        setVideoBackgroundPreviewTransform: async (...args) => { calls.push(['transform', ...args]); },
      } : {}),
      exportTimeline: async (options) => { calls.push(['timeline', options]); },
    }) };
    throw Error(id);
  });
  const segment = { sourceUri: 'file:///clip.mp4', startMs: 0, endMs: 2000,
    backgroundImageUri: 'content://photo/1', backgroundScale: 0.8, backgroundX: 0.1, backgroundY: -0.2 };
  const options = { segments: [segment], overlays: [], speed: 1 };
  const player = { id: 'player' };
  const old = bridge(false), current = bridge(true);
  assert.equal(old.supportsVideoBackgroundTransform(), false);
  assert.equal(current.supportsVideoBackgroundTransform(), true);
  await assert.rejects(old.default.exportTimeline(options), /position is not available/);
  await assert.rejects(current.default.exportTimeline({ ...options, segments: [{ ...segment, backgroundY: undefined }] }),
    /Invalid green-screen position/);
  await assert.rejects(current.default.exportTimeline({ ...options,
    segments: [{ ...segment, backgroundImageUri: undefined }] }), /Invalid green-screen position/);
  await current.default.exportTimeline(options);
  await old.setVideoBackgroundPreview(player, 'content://photo/1');
  await assert.rejects(old.setVideoBackgroundPreview(player, 'content://photo/1', { scale: 0.8, x: 0.1, y: -0.2 }),
    /position is not available/);
  await assert.rejects(current.setVideoBackgroundPreview(player, 'content://photo/1', { scale: 2, x: 0, y: 0 }),
    /Invalid green-screen position/);
  await current.setVideoBackgroundPreview(player, 'content://photo/1', { scale: 0.8, x: 0.1, y: -0.2 });
  assert.deepEqual(calls, [
    ['timeline', options],
    ['preview', player, 'content://photo/1'],
    ['transform', player, 'content://photo/1', 0.8, 0.1, -0.2],
  ]);
});

test('person masking requires a supported native build and a local image', async () => {
  const calls = [];
  const loadBridge = (platform, native) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: platform } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => native };
    throw new Error(id);
  });
  const native = { createPersonMask: async (uri) => {
    calls.push(uri);
    return { uri: 'file:///cache/mask.png', width: 256, height: 256 };
  } };
  await assert.rejects(loadBridge('web', native).createPersonMask('file:///photo.jpg'), /updated Android/);
  await assert.rejects(loadBridge('android', {}).createPersonMask('file:///photo.jpg'), /updated Android/);
  const bridge = loadBridge('android', native);
  await assert.rejects(bridge.createPersonMask('https://example.com/person.jpg'), /image from your device/);
  assert.deepEqual(await bridge.createPersonMask('content://images/person'), {
    uri: 'file:///cache/mask.png', width: 256, height: 256,
  });
  assert.deepEqual(calls, ['content://images/person']);
});

test('photo position requires the updated native bridge and validates its inputs', async () => {
  const calls = [];
  const bridge = (native) => loadExports('modules/esogram-audio-mixer/src/index.ts', (id) => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => native };
    throw Error(id);
  });
  const old = bridge({});
  assert.equal(old.supportsPersonPhotoTransform(), false);
  await assert.rejects(old.compositePersonPhotoWithTransform('file:///a', 'file:///b', 'file:///m', { scale: 1, x: 0, y: 0 }), /updated Android/);
  const updated = bridge({ compositePersonPhotoWithTransform: async (...args) => { calls.push(args); return { uri: 'file:///result' }; } });
  assert.equal(updated.supportsPersonPhotoTransform(), true);
  await assert.rejects(updated.compositePersonPhotoWithTransform('https://a', 'file:///b', 'file:///m', { scale: 1, x: 0, y: 0 }), /device/);
  await assert.rejects(updated.compositePersonPhotoWithTransform('file:///a', 'file:///b', 'file:///m', { scale: NaN, x: 0, y: 0 }), /Invalid/);
  await assert.rejects(updated.compositePersonPhotoWithTransform('file:///a', 'file:///b', 'file:///m', { scale: 1, x: 0.6, y: 0 }), /Invalid/);
  await updated.compositePersonPhotoWithTransform('file:///a', 'content://b', 'file:///m', { scale: 0.8, x: -0.1, y: 0.2 });
  assert.deepEqual(calls, [['file:///a', 'content://b', 'file:///m', 0.8, -0.1, 0.2]]);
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
    if (id === '@/lib/media/playbackSpeed') return playbackSpeed;
    if (id === '@/lib/media/clipCurveTiming') return { clipCurveClock: () => null };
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
  for (const clip of options.segments) {
    assert.deepEqual(clip.detail, { sharpen: 0.5, vignette: 0.7, grain: 0 });
    assert.equal('colorMatrix' in clip, false);
  }
  assert.equal(options.overlays.length, 1);
  const oldDraft = editor.makeTimelineExportPlan({ ...project, adjustments: { brightness: 10 } }, []);
  assert.ok(oldDraft.options.segments.every((clip) => clip.detail === undefined));
  const invalid = editor.makeTimelineExportPlan({ ...project, adjustments: { sharpen: Infinity, vignette: NaN } }, []);
  assert.ok(invalid.options.segments.every((clip) => clip.detail === undefined));
});


test('timed effects follow actual clip edits and map to native overlay windows', () => {
  const strength = loadExports('lib/media/effectStrength.ts');
  const timed = loadExports('lib/media/timedEffect.ts', id => {
    if (id === './playbackSpeed') return playbackSpeed;
    if (id === './effectStrength') return strength;
    if (id === './clipCurveTiming') return { clipCurveClock: () => null };
    throw new Error(id);
  });
  const format = loadExports('src/utils/format.ts');
  const mod = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync('src/store/editorStore.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  new Function('require', 'exports', js)((id) => {
    if (id === 'zustand') return require('zustand');
    if (id === '../utils/format') return format;
    if (id === '@react-native-async-storage/async-storage') return {};
    if (id === '@/lib/audius' || id === '../data/editorPresets') return {};
    if (id === '@/lib/launchCleanup') return { ensureLaunchCleanup: async () => {} };
    if (id === '@/lib/media/playbackSpeed') return playbackSpeed;
    if (id === '@/lib/media/clipCurveTiming') return { clipCurveClock: () => null };
    throw new Error(id);
  }, mod.exports);
  const store = mod.exports.useEditorStore;
  store.getState().initEditor([{ id: 'video', type: 'video', uri: 'file:///video.mp4', width: 360, height: 640, duration: 10 }], 'reel');
  const effect = { id: 'sparkle', strength: 55, start: 2, end: 8 };
  store.setState(state => ({ clips: state.clips.map(item => ({ ...item, effect })) }));
  store.getState().setPlayhead(5);
  assert.equal(store.getState().splitAtPlayhead(), true);
  assert.deepEqual(store.getState().clips.map(c => c.effect), [effect, effect]);
  store.getState().reorderClip(1, 0);
  store.getState().setSpeed(2);
  const clips = store.getState().clips;
  const windows = timed.effectTimelineWindows(clips, 2, null);
  assert.deepEqual(windows, [
    { id: 'sparkle', strength: 55, start: 0, end: 1.5 },
    { id: 'sparkle', strength: 55, start: 3.5, end: 5 },
  ]);
  const plan = load().makeTimelineExportPlan({ ...project, clips, speed: 2, audio: null }, windows.map(w => ({ uri: 'file:///effect.png', start: w.start, end: w.end })));
  assert.deepEqual(plan.options.overlays.map(({ startMs, endMs }) => [startMs, endMs]), [[0, 1500], [3500, 5000]]);
  store.getState().trimActiveClip(6, 10);
  assert.deepEqual(timed.effectTimelineWindows(store.getState().clips, 2, null), [
    { id: 'sparkle', strength: 55, start: 0, end: 1 },
    { id: 'sparkle', strength: 55, start: 3, end: 4.5 },
  ]);
  store.getState().replaceClip(0, 'file:///different.mp4', 'video', 8);
  assert.equal(store.getState().clips[0].effect, null);
});
