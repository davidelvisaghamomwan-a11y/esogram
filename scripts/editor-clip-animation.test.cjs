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

const animations = load('lib/media/clipAnimations.ts');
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
const asset = (id, type = 'video') => ({ id, type, uri: `file:///${id}.${type === 'photo' ? 'jpg' : 'mp4'}`, width: 360, height: 640, duration: 8 });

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

test('clip animation frames stay centred and cover the frame', () => {
  assert.deepEqual(animations.clipAnimationFrame('None', 0.5), { scale: 1, x: 0, y: 0 });
  assert.deepEqual(animations.clipAnimationFrame(undefined, 0.5), { scale: 1, x: 0, y: 0 });
  const zoomInStart = animations.clipAnimationFrame('Zoom in', 0);
  const zoomInEnd = animations.clipAnimationFrame('Zoom in', 1);
  assert.equal(zoomInStart.scale, 1);
  assert.ok(zoomInEnd.scale > 1.1);
  assert.ok(animations.clipAnimationFrame('Zoom in', 0.5).scale > 1);
  const zoomOutStart = animations.clipAnimationFrame('Zoom out', 0);
  assert.ok(zoomOutStart.scale > 1.1);
  assert.equal(animations.clipAnimationFrame('Zoom out', 1).scale, 1);
  for (const type of ['Zoom in', 'Zoom out', 'Pulse', 'Bounce', 'Shake']) {
    for (const t of [0, 0.1, 0.5, 0.9, 1]) {
      const frame = animations.clipAnimationFrame(type, t);
      assert.ok(frame.scale >= 1, `${type} scale at ${t}`);
      assert.ok(Math.abs(frame.x) <= 0.02 && Math.abs(frame.y) <= 0.02, `${type} offset at ${t}`);
    }
  }
  assert.deepEqual(animations.clipAnimationFrame('Zoom in', -1), animations.clipAnimationFrame('Zoom in', 0));
  assert.deepEqual(animations.clipAnimationFrame('Zoom in', 2), animations.clipAnimationFrame('Zoom in', 1));
  assert.equal(animations.isClipAnimation('Pulse'), true);
  assert.equal(animations.isClipAnimation('Sparkle'), false);
  assert.equal(animations.normalizeClipAnimation('Sparkle'), 'None');
  assert.deepEqual(animations.CLIP_ANIMATIONS.map((item) => item.id), ['None', 'Zoom in', 'Zoom out', 'Pulse', 'Bounce', 'Shake']);
});

test('clip animation action sets, clears and rejects bad clips or values', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipAnimation('stale', 'Pulse'), false);
  assert.equal(state.setActiveClipAnimation(id, 'Sparkle'), false);
  assert.equal(state.setActiveClipAnimation(id, 'Zoom in'), true);
  state = store.getState();
  assert.equal(state.clips[0].animation, 'Zoom in');
  assert.equal(state.isPlaying, false);
  assert.equal(state.setActiveClipAnimation(id, 'Shake'), true);
  assert.equal(store.getState().clips[0].animation, 'Shake');
  assert.equal(state.setActiveClipAnimation(id, 'None'), true);
  assert.equal(store.getState().clips[0].animation, undefined);
  store.getState().initEditor([asset('photo', 'photo')], 'post');
  const photo = store.getState();
  assert.equal(photo.clips[0].type, 'photo');
  assert.equal(photo.setActiveClipAnimation(photo.clips[0].id, 'Pulse'), false);
});

test('split and duplicate keep clip animation; replace keeps it only for the same source', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipAnimation(id, 'Zoom in'), true);
  store.getState().setPlayhead(4);
  assert.equal(store.getState().splitAtPlayhead(), true);
  state = store.getState();
  assert.equal(state.clips[0].animation, 'Zoom in');
  assert.equal(state.clips[1].animation, 'Zoom in');
  assert.equal(state.duplicateClip(0), true);
  assert.equal(store.getState().clips[1].animation, 'Zoom in');
  const same = store.getState().clips[0];
  store.getState().replaceClip(0, same.uri, same.type, same.sourceDuration);
  assert.equal(store.getState().clips[0].animation, 'Zoom in');
  store.getState().replaceClip(0, 'file:///two.mp4', 'video', 8);
  assert.equal(store.getState().clips[0].animation, undefined);
});

test('export plan puts each animation in output-time windows across speeds and freeze frames', () => {
  const editor = loadTimeline();
  const timeline = {
    clips: [
      { id: 'one', uri: 'file:///one.mp4', type: 'video', sourceDuration: 8, start: 0, end: 8, animation: 'Zoom in' },
      { id: 'freeze', uri: 'file:///one.mp4', type: 'video', sourceDuration: 8, start: 4, end: 4,
        freezeFrameUri: 'file:///freeze.jpg', freezeDuration: 2, animation: 'Shake' },
      { id: 'three', uri: 'file:///three.mp4', type: 'video', sourceDuration: 8, start: 0, end: 4, editSpeed: 2, animation: 'Bounce' },
    ],
    cameraVolume: 100, musicVolume: 100, speed: 2, audio: null,
    exportSettings: { resolution: '1080p', frameRate: 30 },
  };
  const plan = editor.makeTimelineExportPlan(timeline, []);
  assert.equal(plan.durationMs, 7000);
  assert.deepEqual(plan.options.clipAnimations, [
    { startMs: 0, endMs: 4000, type: 'Zoom in' },
    { startMs: 4000, endMs: 6000, type: 'Shake' },
    { startMs: 6000, endMs: 7000, type: 'Bounce' },
  ]);
  const noAnimation = editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...timeline.clips[0], animation: 'None' }] }, []);
  assert.equal(noAnimation.options.clipAnimations, undefined);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...timeline.clips[0], animation: 'Sparkle' }] }, []), /Invalid clip animation/);
});

test('editor, draft and native exporter wire clip animations', () => {
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /type VideoTool = [^;]*'anim'/);
  assert.match(editor, /label="Animation" icon="sparkles-outline"/);
  assert.match(editor, /videoTool === 'anim' \?/);
  assert.match(editor, /accessibilityLabel=\{`Clip animation \$\{item\.label\}`\}/);
  assert.match(editor, /setActiveClipAnimation\(id, animation \?\? 'None'\)/);
  assert.match(editor, /clipAnimationFrame\(clip\.animation/);
  assert.match(editor, /animationFrame\.scale/);
  const draftSource = fs.readFileSync('src/screens/TikTokStyleEditor/unifiedDraft.ts', 'utf8');
  assert.match(draftSource, /clip_animation: segment\.animation/);
  const editorData = fs.readFileSync('src/screens/TikTokStyleEditor/editorData.ts', 'utf8');
  assert.match(editorData, /animation: clip\.animation/);
  const moduleTs = fs.readFileSync('modules/esogram-audio-mixer/src/index.ts', 'utf8');
  assert.match(moduleTs, /supportsClipAnimation/);
  assert.match(moduleTs, /validateClipAnimations\(options\.clipAnimations\)/);
  const native = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/VideoExporter.kt', 'utf8');
  assert.match(native, /class ClipAnimationTransform/);
  assert.match(native, /compositionEffects\.add\(ClipAnimationTransform\(windows\)\)/);
  assert.match(native, /"Bounce" ->/);
  const options = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/VideoExportOptions.kt', 'utf8');
  assert.match(options, /class ClipAnimationOption/);
  assert.match(options, /@Field var clipAnimations: List<ClipAnimationOption>\? = null/);
});
