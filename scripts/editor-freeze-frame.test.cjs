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
  timelineDuration, timelineStartOf, isFreezeFrameClip,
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

test('a freeze frame splits a video clip around the playhead frame', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(isFreezeFrameClip(state.clips[0]), false);
  const index = state.addFreezeFrame(id, 4, 'file:///freeze.jpg', 2);
  state = store.getState();
  assert.equal(index, 1);
  assert.equal(state.currentClip, 1);
  assert.equal(state.clips.length, 3);
  assert.deepEqual(state.clips.map((item) => [item.start, item.end]), [[0, 4], [4, 4], [4, 8]]);
  assert.equal(state.clips[1].freezeFrameUri, 'file:///freeze.jpg');
  assert.equal(state.clips[1].freezeDuration, 2);
  assert.equal(isFreezeFrameClip(state.clips[1]), true);
  assert.equal(clipOutputDuration(state.clips[1], 1), 2);
  assert.equal(sourceForClipTime(state.clips[1], 1.5, 1), 4);
  assert.equal(timelineDuration(state.clips, 1), 10);
  assert.equal(timelineStartOf(state.clips, 1, 1), 4);
  assert.equal(state.playhead, 4);
  const at = sourceAtTimeline(state.clips, 4.75, 1);
  assert.equal(at.index, 1);
  assert.equal(at.source, 4);
  assert.equal(timelineAtSource(state.clips, 1, 4, 1), 4);
});

test('a freeze frame at a clip edge only keeps the non-empty side', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  const index = state.addFreezeFrame(id, 0, 'file:///start.jpg', 3);
  state = store.getState();
  assert.equal(index, 0);
  assert.equal(state.clips.length, 2);
  assert.equal(state.clips[0].freezeFrameUri, 'file:///start.jpg');
  assert.deepEqual([state.clips[1].start, state.clips[1].end], [0, 8]);
  assert.equal(state.playhead, 0);
});

test('a freeze frame on a reversed clip keeps the reversed sides in timeline order', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipReverse(id, true), true);
  state = store.getState();
  state.setPlayhead(2);
  const source = sourceAtTimeline(store.getState().clips, 2, 1).source;
  assert.equal(source, 6);
  const index = store.getState().addFreezeFrame(id, source, 'file:///reverse.jpg', 2);
  state = store.getState();
  assert.equal(index, 1);
  assert.equal(state.clips.length, 3);
  assert.deepEqual(state.clips.map((item) => [item.start, item.end, Boolean(item.reverse)]), [[6, 8, true], [6, 6, false], [0, 6, true]]);
  assert.equal(sourceAtTimeline(state.clips, 0.5, 1).source, 7.5);
  assert.equal(sourceAtTimeline(state.clips, 2.5, 1).source, 6);
  assert.equal(sourceAtTimeline(state.clips, 4.5, 1).source, 5.5);
  assert.equal(state.playhead, 2);
});

test('freeze frame rejects bad images, lengths and clip types and updates safely', () => {
  store.getState().initEditor([asset('one')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.addFreezeFrame('stale', 4, 'file:///freeze.jpg', 2), -1);
  assert.equal(state.addFreezeFrame(id, 4, 'https://example.com/freeze.jpg', 2), -1);
  assert.equal(state.addFreezeFrame(id, 4, 'file:///freeze.jpg', 0.2), -1);
  assert.equal(state.addFreezeFrame(id, 4, 'file:///freeze.jpg', 11), -1);
  const index = state.addFreezeFrame(id, 4, 'file:///freeze.jpg', 2);
  state = store.getState();
  const freeze = state.clips[index];
  assert.equal(isFreezeFrameClip(freeze), true);
  assert.equal(state.addFreezeFrame(freeze.id, 4, 'file:///other.jpg', 2), -1);
  assert.equal(state.setActiveClipSpeed(freeze.id, 2), false);
  assert.equal(state.setActiveClipCurve(freeze.id, [{ source: 0, rate: 1 }, { source: 1, rate: 1 }]), false);
  assert.equal(state.setActiveClipReverse(freeze.id, true), false);
  assert.equal(state.setActiveClipMotionBlur(freeze.id, 0.5), false);
  assert.equal(state.setActiveClipVoicePitch(freeze.id, 1.5), false);
  assert.equal(state.setActiveClipVoiceFilter(freeze.id, 'echo'), false);
  assert.equal(state.setClipBackgroundImage(freeze.id, 'file:///bg.jpg'), false);
  assert.equal(state.splitAtPlayhead(), false);
  const beforeTrim = state.clips;
  state.trimActiveClip(0, 1);
  assert.equal(store.getState().clips, beforeTrim);
  assert.equal(state.duplicateClip(index), true);
  assert.equal(store.getState().clips[index + 1].freezeFrameUri, 'file:///freeze.jpg');
  const screenshot = store.getState().clips[index];
  store.getState().replaceClip(index, screenshot.uri, screenshot.type, screenshot.sourceDuration);
  assert.equal(store.getState().clips[index].freezeFrameUri, undefined);
  assert.equal(store.getState().clips[index].freezeDuration, undefined);
});

test('freeze frame export plan uses a still image segment with the hold length', () => {
  const editor = loadTimeline();
  const clip = { id: 'freeze', uri: 'file:///video.mp4', type: 'video', sourceDuration: 8, start: 4, end: 4,
    freezeFrameUri: 'file:///freeze.jpg', freezeDuration: 2 };
  const timeline = {
    clips: [clip], cameraVolume: 100, musicVolume: 100, speed: 2, audio: null,
    exportSettings: { resolution: '1080p', frameRate: 30 },
  };
  const plan = editor.makeTimelineExportPlan(timeline, []);
  assert.equal(plan.durationMs, 2000);
  assert.equal(plan.options.segments.length, 1);
  assert.equal(plan.options.segments[0].sourceUri, 'file:///freeze.jpg');
  assert.equal(plan.options.segments[0].still, true);
  assert.equal(plan.options.segments[0].startMs, 0);
  assert.equal(plan.options.segments[0].endMs, 2000);
  assert.equal(plan.options.segments[0].volume, undefined);
  assert.equal(plan.options.segments[0].reverse, undefined);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...clip, freezeFrameUri: 'https://example.com/freeze.jpg' }] }, []), /Invalid freeze frame/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...clip, freezeDuration: 0.2 }] }, []), /Invalid freeze frame/);
  assert.throws(() => editor.makeTimelineExportPlan({ ...timeline, clips: [{ ...clip, editSpeed: 2 }] }, []), /cannot use speed or reverse/);
});

test('editor wires the freeze tool, still preview and still export metadata', () => {
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /type VideoTool = [^;]*'freeze'/);
  assert.match(editor, /label="Freeze" icon="pause-circle-outline"/);
  assert.match(editor, /videoTool === 'freeze' \?/);
  assert.match(editor, /accessibilityLabel="Add freeze frame at playhead"/);
  assert.match(editor, /VideoThumbnails\.getThumbnailAsync\(current\.uri/);
  assert.match(editor, /addFreezeFrame\(current\.id, source, frame\.uri, freezeDuration\)/);
  assert.match(editor, /source=\{\{ uri: clip\.freezeFrameUri \}\}/);
  assert.match(editor, /Freeze \$\{index \+ 1\}/);
  const draft = fs.readFileSync('src/screens/TikTokStyleEditor/unifiedDraft.ts', 'utf8');
  assert.match(draft, /freeze_frame_uri: segment\.freezeFrameUri/);
  const native = fs.readFileSync('modules/esogram-audio-mixer/android/src/main/java/com/esogram/audiomixer/VideoExporter.kt', 'utf8');
  assert.match(native, /if \(segment\.still\) mediaBuilder\.setImageDurationMs/);
});

test('split and freeze keep one AutoCut clip id, and discard clears the plan', () => {
  store.getState().initEditor([asset('one')], 'reel');
  const originalId = store.getState().clips[0].id;
  store.getState().setAutoCutPlan({ presetId: 'fast_punch', maxDurationMs: 15000, clipId: originalId, segments: [
    { id: 'a', startMs: 0, endMs: 4000, playbackRate: 1, transition: 'cut' },
    { id: 'b', startMs: 4000, endMs: 8000, playbackRate: 1, transition: 'punch_zoom' },
  ] });
  // A split at 0.1s on a 8s clip must be allowed and must keep the original id once.
  store.getState().setPlayhead(0.1);
  assert.equal(store.getState().splitAtPlayhead(), true);
  let state = store.getState();
  assert.equal(state.clips.length, 2);
  assert.equal(state.clips.filter((clip) => clip.id === originalId).length, 1);
  // The AutoCut id moves to the larger half so a tiny 0.1s clip does not get the plan.
  assert.ok(state.clips.some((clip) => clip.id === originalId && clip.start === 0.1 && clip.end === 8));
  // Freezing the right half creates three clips; the AutoCut id stays unique.
  const main = state.clips.find((clip) => clip.id === originalId);
  assert.equal(store.getState().addFreezeFrame(main.id, 2, 'file:///freeze.jpg', 2), 2);
  state = store.getState();
  assert.equal(state.clips.length, 4);
  assert.equal(state.clips.filter((clip) => clip.id === originalId).length, 1);
  // Deleting the AutoCut clip clears the plan instead of breaking export.
  const planId = state.autoCutPlan.clipId;
  const planIndex = state.clips.findIndex((clip) => clip.id === planId);
  store.getState().setCurrentClip(planIndex);
  assert.equal(store.getState().discardClip(planIndex), true);
  assert.equal(store.getState().autoCutPlan, null);
});
