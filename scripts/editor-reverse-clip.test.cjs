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

const playback = load('lib/media/playbackSpeed.ts');
const curve = load('lib/media/speedCurve.ts');
const curveExport = load('lib/media/speedCurveExport.ts', { './speedCurve': curve });
const previewClock = load('lib/media/curvePreviewClock.ts', { './speedCurveExport': curveExport });
const curveTiming = load('lib/media/clipCurveTiming.ts', { './curvePreviewClock': previewClock, './speedCurveExport': curveExport });
const editorStore = load('src/store/editorStore.ts', {
  '../utils/format': load('src/utils/format.ts'),
  '@react-native-async-storage/async-storage': {},
  '@/lib/audius': {},
  '../data/editorPresets': {},
  '@/lib/launchCleanup': { ensureLaunchCleanup: async () => {} },
  '@/lib/media/playbackSpeed': playback,
  '@/lib/media/clipCurveTiming': curveTiming,
});
const {
  useEditorStore: store, clipOutputDuration, sourceForClipTime, timelineAtSource, sourceAtTimeline,
} = editorStore;
const asset = (id) => ({ id, type: 'video', uri: `file:///${id}.mp4`, width: 360, height: 640, duration: 8 });

function loadTimeline() {
  const adjustments = {};
  new Function('exports', ts.transpileModule(fs.readFileSync('lib/media/videoAdjustments.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText)(adjustments);
  const mocks = {
    './videoAdjustments': adjustments,
    './playbackSpeed': playback,
    './speedCurveExport': curveExport,
    '@esogram/audio-mixer': {
      default: { exportTimeline: async () => ({ uri: 'file:///joined.mp4', durationMs: 1000 }) },
      isTimelineExportAvailable: () => true,
    },
    'expo-file-system/legacy': { deleteAsync: async () => {} },
    'react-native': { Platform: { OS: 'android' } },
    './mixVideoAudio': { mixVideoAudio: async () => ({ uri: 'file:///mixed.mp4', durationMs: 1000 }) },
  };
  const js = ts.transpileModule(fs.readFileSync('lib/media/editorTimeline.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', js)((id) => {
    assert.ok(mocks[id], id);
    return mocks[id];
  }, mod.exports);
  return mod.exports;
}

test('reverse clips map timeline time to source frames in reverse order', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  state.setPlayhead(2);
  state.setPlaying(true);
  assert.equal(state.setActiveClipReverse(id, true), true);
  state = store.getState();
  assert.equal(state.clips[0].reverse, true);
  assert.equal(state.clips[1].reverse, undefined);
  assert.equal(state.playhead, 2);
  assert.equal(state.isPlaying, false);
  const clip = state.clips[0];
  assert.equal(sourceForClipTime(clip, 0, 1), 8);
  assert.equal(sourceForClipTime(clip, 2, 1), 6);
  assert.equal(sourceForClipTime(clip, 8, 1), 0);
  assert.equal(timelineAtSource(state.clips, 0, 6, 1), 2);
  const at = sourceAtTimeline(state.clips, 2, 1);
  assert.equal(at.index, 0);
  assert.ok(Math.abs(at.source - 6) < 1e-9);
  assert.equal(state.setActiveClipReverse(id, 'yes'), false);
  assert.equal(state.setActiveClipReverse('stale', false), false);
  assert.equal(state.setActiveClipSpeed(id, 2), true);
  state = store.getState();
  assert.equal(clipOutputDuration(state.clips[0], 1), 4);
  assert.equal(sourceForClipTime(state.clips[0], 1, 1), 6);
  assert.ok(Math.abs(state.playhead - 1) < 1e-9, 'speed change keeps the same reversed source frame');
  assert.equal(state.setActiveClipReverse(id, false), true);
  assert.equal(store.getState().clips[0].reverse, undefined);
  store.getState().initEditor([{ ...asset('photo'), type: 'photo' }], 'post');
  state = store.getState();
  assert.equal(state.setActiveClipReverse(state.clips[0].id, true), false);
});

test('reverse survives split, duplication, drafts and only matching source replacement', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipReverse(id, true), true);
  state = store.getState();
  state.setPlayhead(4);
  assert.equal(store.getState().splitAtPlayhead(), true);
  state = store.getState();
  assert.equal(state.clips.length, 2);
  assert.deepEqual(state.clips.map((item) => item.reverse), [true, true]);
  assert.deepEqual(state.clips.map((item) => [item.start, item.end]), [[4, 8], [0, 4]]);
  assert.equal(sourceAtTimeline(state.clips, 0, 1).source, 8);
  assert.equal(sourceAtTimeline(state.clips, 4, 1).source, 4);
  assert.ok(Math.abs(sourceAtTimeline(state.clips, 7.5, 1).source - 0.5) < 1e-9);
  assert.equal(state.duplicateClip(1), true);
  state = store.getState();
  assert.equal(state.clips[2].reverse, true);
  const draft = state.saveDraft();
  state.initEditor([asset('other')], 'reel');
  assert.equal(store.getState().loadDraft(draft), true);
  state = store.getState();
  assert.deepEqual(state.clips.map((item) => item.reverse), [true, true, true]);
  const original = state.clips[0];
  state.replaceClip(0, original.uri, original.type, original.sourceDuration);
  assert.equal(store.getState().clips[0].reverse, true);
  state.replaceClip(0, 'file:///different.mp4', 'video', 8);
  assert.equal(store.getState().clips[0].reverse, undefined);
});

test('reverse and a speed curve cannot be active on the same clip', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipReverse(id, true), true);
  assert.equal(state.setActiveClipCurve(id, [{ source: 0, rate: 1 }, { source: 1, rate: 1 }]), false);
  assert.equal(store.getState().clips[0].speedCurve, undefined);
  assert.equal(state.setActiveClipReverse(id, false), true);
  assert.equal(store.getState().setActiveClipCurve(id, [{ source: 0, rate: 1 }, { source: 1, rate: 1 }]), true);
  assert.equal(store.getState().setActiveClipReverse(id, true), false);
  assert.equal(store.getState().clips[0].reverse, undefined);
});

test('export plan carries reverse, mutes original audio and rejects a combined speed curve', () => {
  const editor = loadTimeline();
  const clip = { id: 'a', uri: 'file:///a.mp4', type: 'video', sourceDuration: 8, start: 0, end: 4, reverse: true, volume: 0.7 };
  const timeline = {
    clips: [clip], cameraVolume: 100, musicVolume: 100, speed: 1, audio: null,
    exportSettings: { resolution: '1080p', frameRate: 30 },
  };
  const plan = editor.makeTimelineExportPlan(timeline, []);
  assert.equal(plan.durationMs, 4000);
  assert.equal(plan.options.segments[0].reverse, true);
  assert.equal(plan.options.segments[0].volume, 0);
  assert.throws(() => editor.makeTimelineExportPlan({
    ...timeline, clips: [{ ...clip, speedCurve: [{ source: 0, rate: 1 }, { source: 1, rate: 1 }] }],
  }, []), /speed curve/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...clip, reverse: 'yes' }] }, []), /Invalid reverse/);
});

test('reverse availability stays gated until native support reports true', () => {
  const availability = load('lib/media/reverseAvailability.ts');
  assert.throws(() => availability.assertNoUnsupportedReverse([{ reverse: true }]), /Reverse clips/);
  assert.doesNotThrow(() => availability.assertNoUnsupportedReverse([{ reverse: true }], true));
  assert.doesNotThrow(() => availability.assertNoUnsupportedReverse([{ reverse: false }, {}]));
});

test('editor wires the reverse tool, preview loop and export guard', () => {
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /type VideoTool = [^;]*'reverse'/);
  assert.match(editor, /label="Reverse" icon="swap-vertical-outline"/);
  assert.match(editor, /videoTool === 'reverse' \?/);
  assert.match(editor, /accessibilityLabel="Reverse clip"/);
  assert.match(editor, /setInterval\(tick, 80\)/);
  assert.match(editor, /shouldPlay=\{playing && !reversePlayback && !freezePlayback\}/);
  assert.match(editor, /assertNoUnsupportedReverse\(state\.clips, supportsClipReverse\(\)\)/);
  const moduleSource = fs.readFileSync('modules/esogram-audio-mixer/src/index.ts', 'utf8');
  assert.match(moduleSource, /export function supportsClipReverse\(\)/);
  assert.match(moduleSource, /validateReverse\(options\.segments\)/);
  const native = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/AudioMixerModule.kt', 'utf8');
  assert.match(native, /Function\("supportsClipReverse"\) \{ true \}/);
  const exporter = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/VideoExporter.kt', 'utf8');
  assert.match(exporter, /ReverseVideo\.create\(/);
  const reversePass = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/ReverseVideo.kt', 'utf8');
  assert.match(reversePass, /object ReverseVideo/);
});
