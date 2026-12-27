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
const { useEditorStore: store } = editorStore;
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

test('clip flip mirrors only the active video clip and toggles off', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipMirror('stale', 'x', true), false);
  assert.equal(state.setActiveClipMirror(id, 'z', true), false);
  assert.equal(state.setActiveClipMirror(id, 'x', true), true);
  state = store.getState();
  assert.equal(state.clips[0].mirrorX, true);
  assert.equal(state.clips[0].mirrorY, undefined);
  assert.equal(state.isPlaying, false);
  assert.equal(state.setActiveClipMirror(id, 'y', true), true);
  state = store.getState();
  assert.equal(state.clips[0].mirrorX, true);
  assert.equal(state.clips[0].mirrorY, true);
  assert.equal(state.setActiveClipMirror(id, 'x', false), true);
  state = store.getState();
  assert.equal(state.clips[0].mirrorX, undefined);
  assert.equal(state.clips[0].mirrorY, true);
  assert.equal(state.setActiveClipMirror(id, 'x', false), true);
});

test('split and duplicate keep flip flags; replace keeps them only for the same source', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipMirror(id, 'x', true), true);
  store.getState().setPlayhead(4);
  assert.equal(store.getState().splitAtPlayhead(), true);
  state = store.getState();
  assert.equal(state.clips[0].mirrorX, true);
  assert.equal(state.clips[1].mirrorX, true);
  assert.equal(state.duplicateClip(0), true);
  assert.equal(store.getState().clips[1].mirrorX, true);
  const same = store.getState().clips[0];
  store.getState().replaceClip(0, same.uri, same.type, same.sourceDuration);
  assert.equal(store.getState().clips[0].mirrorX, true);
  store.getState().replaceClip(0, 'file:///two.mp4', 'video', 8);
  assert.equal(store.getState().clips[0].mirrorX, undefined);
});

test('export plan sends flip flags for video and freeze segments and rejects bad values', () => {
  const editor = loadTimeline();
  const clip = { id: 'one', uri: 'file:///video.mp4', type: 'video', sourceDuration: 8, start: 0, end: 8, mirrorX: true, mirrorY: true };
  const timeline = {
    clips: [clip], cameraVolume: 100, musicVolume: 100, speed: 1, audio: null,
    exportSettings: { resolution: '1080p', frameRate: 30 },
  };
  const plan = editor.makeTimelineExportPlan(timeline, []);
  assert.equal(plan.options.segments[0].flipHorizontal, true);
  assert.equal(plan.options.segments[0].flipVertical, true);
  const onlyX = editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...clip, mirrorY: undefined }] }, []);
  assert.equal(onlyX.options.segments[0].flipHorizontal, true);
  assert.equal(onlyX.options.segments[0].flipVertical, undefined);
  const freeze = { id: 'freeze', uri: 'file:///video.mp4', type: 'video', sourceDuration: 8, start: 4, end: 4,
    freezeFrameUri: 'file:///freeze.jpg', freezeDuration: 2, mirrorX: true, mirrorY: true };
  const still = editor.makeTimelineExportPlan({ ...timeline, clips: [freeze] }, []);
  assert.equal(still.options.segments[0].still, true);
  assert.equal(still.options.segments[0].flipHorizontal, true);
  assert.equal(still.options.segments[0].flipVertical, true);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...clip, mirrorX: 'yes' }] }, []), /Invalid flip setting/);
});

test('editor and native exporter wire flip preview controls and transform', () => {
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /type VideoTool = [^;]*'flip'/);
  assert.match(editor, /label="Flip" icon="git-compare-outline"/);
  assert.match(editor, /videoTool === 'flip' \?/);
  assert.match(editor, /accessibilityLabel="Flip clip horizontally"/);
  assert.match(editor, /accessibilityLabel="Flip clip vertically"/);
  assert.match(editor, /setActiveClipMirror\(id, axis, mirrored\)/);
  assert.match(editor, /clip\.mirrorX \? \[\{ scaleX: -1 \}\]/);
  assert.match(editor, /clip\.mirrorY \? \[\{ scaleY: -1 \}\]/);
  const draft = fs.readFileSync('src/screens/TikTokStyleEditor/unifiedDraft.ts', 'utf8');
  assert.match(draft, /mirror_x: true/);
  assert.match(draft, /mirror_y: true/);
  const moduleTs = fs.readFileSync('modules/esogram-audio-mixer/src/index.ts', 'utf8');
  assert.match(moduleTs, /function validateFlip/);
  assert.match(moduleTs, /validateFlip\(options\.segments\)/);
  const native = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/VideoExporter.kt', 'utf8');
  assert.match(native, /if \(flipHorizontal\) -scale else scale/);
  assert.match(native, /segment\.flipHorizontal/);
  assert.match(native, /segment\.flipVertical/);
});
