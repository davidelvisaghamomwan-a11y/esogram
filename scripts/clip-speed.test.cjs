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
  '@react-native-async-storage/async-storage': {}, '@/lib/audius': {}, '../data/editorPresets': {},
  '@/lib/launchCleanup': { ensureLaunchCleanup: async () => {} }, '@/lib/media/playbackSpeed': playback,
  '@/lib/media/clipCurveTiming': curveTiming,
});
const { useEditorStore: store, clipOutputDuration, timelineDuration, sourceAtTimeline, timelineAtSource, sourceForClipTime } = editorStore;
const transactionRef = { current: null };
const { useCurveSpeedSession } = load('src/screens/TikTokStyleEditor/useCurveSpeedSession.ts', {
  react: { useRef: () => transactionRef }, '@/src/store/editorStore': editorStore,
});
const { effectTimelineWindows } = load('lib/media/timedEffect.ts', {
  './effectStrength': load('lib/media/effectStrength.ts'), './playbackSpeed': playback,
  './clipCurveTiming': curveTiming,
});
const { mixedSlideSpan } = load('lib/media/mixedPost.ts');
const { storyClip } = load('lib/media/storyCut.ts', { '../storyDuration': load('lib/storyDuration.ts') });
const asset = (id, initialSpeed = 1) => ({ id, type: 'video', uri: `file:///${id}.mp4`, width: 360, height: 640, duration: 8, initialSpeed });

test('motion blur stays with its clip through split, duplication and replacement', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipMotionBlur(id, 0.6), true);
  state = store.getState();
  assert.equal(state.clips[0].motionBlur, 0.6);
  assert.equal(state.clips[1].motionBlur, undefined);
  assert.equal(state.setActiveClipMotionBlur(id, NaN), false);
  state.setPlayhead(4);
  assert.equal(store.getState().splitAtPlayhead(), true);
  state = store.getState();
  assert.deepEqual(state.clips.map(item => item.motionBlur), [0.6, 0.6, undefined]);
  assert.equal(state.duplicateClip(1), true);
  state = store.getState();
  assert.equal(state.clips[2].motionBlur, 0.6);
  state.replaceClip(2, 'file:///replacement.mp4', 'video', 8);
  assert.equal(store.getState().clips[2].motionBlur, undefined);
});

test('voice pitch stays with a clip through split, duplication and in-memory draft restore', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  state.setPlayhead(4);
  state.setPlaying(true);
  assert.equal(state.setActiveClipVoicePitch(state.clips[0].id, 1.5), true);
  state = store.getState();
  assert.equal(state.playhead, 4);
  assert.equal(state.isPlaying, false);
  assert.equal(state.clips[1].voicePitch, undefined);
  assert.equal(state.splitAtPlayhead(), true);
  state = store.getState();
  assert.deepEqual(state.clips.map(item => item.voicePitch), [1.5, 1.5, undefined]);
  assert.equal(state.duplicateClip(1), true);
  state = store.getState();
  assert.deepEqual(state.clips.map(item => item.voicePitch), [1.5, 1.5, 1.5, undefined]);
  const draft = state.saveDraft();
  state.initEditor([asset('other')], 'reel');
  assert.equal(store.getState().loadDraft(draft), true);
  state = store.getState();
  assert.deepEqual(state.clips.map(item => item.voicePitch), [1.5, 1.5, 1.5, undefined]);
  state.replaceClip(0, 'file:///different.mp4', 'video', 8);
  assert.equal(store.getState().clips[0].voicePitch, undefined);
});

test('voice pitch rejects invalid input and can be cleared without changing other clips', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  for (const pitch of [NaN, Infinity, 0.49, 2.01, '1']) assert.equal(state.setActiveClipVoicePitch(id, pitch), false);
  assert.equal(state.setActiveClipVoicePitch('stale', 1.5), false);
  assert.equal(store.getState(), state);
  assert.equal(state.setActiveClipVoicePitch(id, 1.5), true);
  state = store.getState();
  assert.equal(state.setActiveClipVoicePitch(id, null), true);
  assert.equal(store.getState().clips[0].voicePitch, undefined);
  state.initEditor([{ ...asset('photo'), type: 'photo' }], 'post');
  state = store.getState();
  assert.equal(state.setActiveClipVoicePitch(state.clips[0].id, 1.5), false);
  assert.equal(store.getState(), state);
});

test('voice filters follow the clip through split, duplicate, draft and source replacement', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipVoiceFilter(id, 'echo'), true);
  state.setPlayhead(4);
  assert.equal(store.getState().splitAtPlayhead(), true);
  assert.equal(store.getState().duplicateClip(1), true);
  state = store.getState();
  assert.deepEqual(state.clips.map(item => item.voiceFilter), ['echo', 'echo', 'echo', undefined]);
  const draft = state.saveDraft();
  state.initEditor([asset('other')], 'reel');
  assert.equal(store.getState().loadDraft(draft), true);
  state = store.getState();
  assert.deepEqual(state.clips.map(item => item.voiceFilter), ['echo', 'echo', 'echo', undefined]);
  const original = state.clips[0];
  state.replaceClip(0, original.uri, original.type, original.sourceDuration);
  assert.equal(store.getState().clips[0].voiceFilter, 'echo');
  state.replaceClip(0, 'file:///different.mp4', 'video', 8);
  assert.equal(store.getState().clips[0].voiceFilter, undefined);
});

test('voice filter changes reject invalid targets and replace pitch only when selected', () => {
  store.getState().initEditor([asset('one'), asset('two')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  for (const filter of [undefined, 'none', 2, 'Robot']) assert.equal(state.setActiveClipVoiceFilter(id, filter), false);
  assert.equal(state.setActiveClipVoiceFilter('stale', 'robot'), false);
  assert.equal(store.getState(), state);
  assert.equal(state.setActiveClipVoicePitch(id, 1.5), true);
  assert.equal(store.getState().setActiveClipVoiceFilter(id, 'robot'), true);
  assert.equal(store.getState().clips[0].voicePitch, undefined);
  assert.equal(store.getState().clips[1].voiceFilter, undefined);
  assert.equal(store.getState().setActiveClipVoicePitch(id, 1.25), true);
  assert.equal(store.getState().clips[0].voiceFilter, undefined);
  assert.equal(store.getState().setActiveClipVoiceFilter(id, 'megaphone'), true);
  assert.equal(store.getState().setActiveClipVoiceFilter(id, 'vibrato'), true);
  assert.equal(store.getState().clips[0].voiceFilter, 'vibrato');
  assert.equal(store.getState().setActiveClipVoiceFilter(id, null), true);
  assert.equal(store.getState().clips[0].voiceFilter, undefined);
  store.getState().initEditor([{ ...asset('photo'), type: 'photo' }], 'post');
  state = store.getState();
  assert.equal(state.setActiveClipVoiceFilter(state.clips[0].id, 'echo'), false);
  assert.equal(store.getState(), state);
});

test('a voice filter and imported audio survive saving and loading a shared draft', async () => {
  const values = new Map();
  const files = new Map([['file:///one.mp4', 'source'], ['file:///music.mp3', 'audio'], ['file:///sound-video.mp4', 'video sound']]);
  let sequence = 0;
  const storage = { getItem: async key => values.get(key) ?? null, getAllKeys: async () => [...values.keys()],
    setItem: async (key, value) => values.set(key, value), removeItem: async key => values.delete(key) };
  const fileSystem = { documentDirectory: 'file:///private/', makeDirectoryAsync: async () => {},
    getInfoAsync: async uri => ({ exists: files.has(uri) }),
    copyAsync: async ({ from, to }) => { if (!files.has(from)) throw Error('missing'); files.set(to, files.get(from)); },
    deleteAsync: async () => {} };
  const service = load('src/screens/TikTokStyleEditor/editorDraft.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    'expo-file-system/legacy': fileSystem,
    'expo-crypto': { randomUUID: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}` },
    'react-native': { Platform: { OS: 'android' } },
  });
  const draft = { clips: [{ id: 'one', type: 'video', uri: 'file:///one.mp4', start: 0, end: 8, sourceDuration: 8, voiceFilter: 'echo' }],
    voiceover: { uri: 'file:///music.mp3', seconds: 3, start: 0, sourceStart: 0, volume: 1, keepsOriginal: true } };
  await service.saveSharedEditorDraft('owner', draft, 'name');
  const [saved] = await service.listProjects('owner', 'name');
  const restored = await service.loadSharedEditorDraft(saved);
  assert.equal(restored.clips[0].voiceFilter, 'echo');
  assert.equal(files.get(restored.clips[0].uri), 'source');
  assert.match(restored.voiceover.uri, /\.mp3$/);
  assert.equal(files.get(restored.voiceover.uri), 'audio');
  assert.equal(draft.clips[0].uri, 'file:///one.mp4');
  const videoSoundDraft = { ...draft, voiceover: { ...draft.voiceover, uri: 'file:///sound-video.mp4' },
    videoOverlays: [{ id: 'overlay', uri: 'file:///sound-video.mp4', sourceDuration: 6, sourceStart: 1,
      start: 2, end: 5, width: 720, height: 1280, x: 0.5, y: 0.5, scale: 1, rotation: 0 }] };
  await service.saveSharedEditorDraft('video-owner', videoSoundDraft, 'name');
  const [savedVideoSound] = await service.listProjects('video-owner', 'name');
  const restoredVideoSound = await service.loadSharedEditorDraft(savedVideoSound);
  assert.match(restoredVideoSound.voiceover.uri, /\.mp4$/);
  assert.equal(files.get(restoredVideoSound.voiceover.uri), 'video sound');
  assert.equal(restoredVideoSound.videoOverlays[0].uri, restoredVideoSound.voiceover.uri);
  assert.deepEqual({ ...restoredVideoSound.videoOverlays[0], uri: videoSoundDraft.videoOverlays[0].uri }, videoSoundDraft.videoOverlays[0]);
  assert.equal(videoSoundDraft.voiceover.uri, 'file:///sound-video.mp4');
});

test('a speed edit affects only the selected video and keeps the source frame', () => {
  store.getState().initEditor([asset('first'), asset('second', 0.5)], 'reel');
  const before = store.getState();
  before.setCurrentClip(1);
  before.setPlayhead(12);
  before.setPlaying(true);
  const second = store.getState().clips[1];
  const source = sourceAtTimeline(store.getState().clips, 12, 1);
  assert.equal(before.setActiveClipSpeed(second.id, 2), true);
  const after = store.getState();
  assert.equal(after.clips[0], before.clips[0]);
  assert.equal(after.clips[1].editSpeed, 2);
  assert.equal(after.clips[1].initialSpeed, 0.5);
  assert.equal(after.playhead, 10);
  assert.equal(after.isPlaying, false);
  assert.deepEqual(sourceAtTimeline(after.clips, after.playhead, 1), source);
  assert.equal(timelineDuration(after.clips, 1), 16);
  assert.equal(second.uri, after.clips[1].uri);
});

test('speed edits reject stale clips, invalid values and photos without changing state', () => {
  store.getState().initEditor([asset('a')], 'reel');
  const state = store.getState();
  for (const speed of [0, 0.1, 5, NaN, Infinity]) assert.equal(state.setActiveClipSpeed(state.clips[0].id, speed), false);
  assert.equal(state.setActiveClipSpeed('stale', 2), false);
  assert.equal(store.getState(), state);
  state.initEditor([{ ...asset('p'), type: 'photo' }], 'post');
  const photo = store.getState();
  assert.equal(photo.setActiveClipSpeed(photo.clips[0].id, 2), false);
  assert.equal(store.getState(), photo);
});

test('speed survives splitting and drafts; Story keeps its 60 second rule', () => {
  store.getState().initEditor([asset('video')], 'reel');
  let state = store.getState();
  assert.equal(state.setActiveClipSpeed(state.clips[0].id, 2), true);
  state.setPlayhead(2);
  assert.equal(state.splitAtPlayhead(), true);
  state = store.getState();
  assert.deepEqual(state.clips.map((clip) => [clip.start, clip.end, clip.editSpeed]), [[0, 4, 2], [4, 8, 2]]);
  const draft = state.saveDraft();
  state.initEditor([asset('replacement')], 'reel');
  assert.equal(store.getState().loadDraft(draft), true);
  assert.deepEqual(store.getState().clips.map((clip) => clip.editSpeed), [2, 2]);
  const original = { ...state.clips[0], sourceDuration: 72, end: 72 };
  const story = storyClip(original);
  assert.equal(timelineDuration([story], 1), 60);
  assert.equal(original.editSpeed, 2);
});

test('Curve timing follows real store clips through speed changes, splits and draft restore', () => {
  store.getState().initEditor([asset('first'), asset('second')], 'reel');
  let state = store.getState();
  state.setPlayhead(3);
  const points = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
  const id = state.clips[0].id;
  assert.equal(state.setActiveClipCurve(id, points), true);
  state = store.getState();
  assert.ok(Math.abs(sourceAtTimeline(state.clips, state.playhead, 1).source - 3) < 1e-7);
  const storedPoints = JSON.stringify(state.clips[0].speedCurve);
  points[1].rate = 3;
  assert.equal(JSON.stringify(state.clips[0].speedCurve), storedPoints, 'caller mutations cannot alter a saved clip');
  const expected = previewClock.makeCurvePreviewClock(state.clips[0].speedCurve, 8, 0, 8000);
  assert.ok(Math.abs(timelineDuration(state.clips, 1) - (expected.durationMs / 1000 + 8)) < 1e-8);
  const savedOutput = expected.atSource(5000).outputMs / 1000;
  assert.ok(Math.abs(sourceForClipTime(state.clips[0], savedOutput, 1) - 5) < 1e-7, 'draft resume seeks to the saved Curve frame');
  state.setPlayhead(timelineAtSource(state.clips, 0, 4, 1));
  const beforeSplit = timelineDuration(state.clips, 1);
  assert.equal(state.splitAtPlayhead(), true);
  state = store.getState();
  assert.equal(state.clips[0].end, 4);
  assert.equal(state.clips[1].start, 4);
  assert.deepEqual(state.clips[0].speedCurve, state.clips[1].speedCurve);
  assert.ok(Math.abs(timelineDuration(state.clips, 1) - beforeSplit) < 1e-7);
  const draftId = state.saveDraft();
  state.initEditor([asset('other')], 'reel');
  assert.equal(store.getState().loadDraft(draftId), true);
  state = store.getState();
  assert.equal(JSON.stringify(state.clips[0].speedCurve), storedPoints);
  assert.equal(JSON.stringify(state.clips[1].speedCurve), storedPoints);
  state.replaceClip(0, 'file:///different.mp4', 'video', 8);
  assert.equal(store.getState().clips[0].speedCurve, undefined, 'a replacement source does not inherit the old curve');
});

test('invalid Curve and unsupported combined rates do not change the editor state', () => {
  store.getState().initEditor([asset('video')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  for (const bad of [[], [{ source: 0, rate: 0.1 }, { source: 1, rate: 1 }]]) {
    assert.equal(state.setActiveClipCurve(id, bad), false);
    assert.equal(store.getState(), state);
  }
  assert.equal(state.setActiveClipCurve('stale', [{ source: 0, rate: 1 }, { source: 1, rate: 1 }]), false);
  assert.equal(state.setActiveClipCurve(id, [{ source: 0, rate: 1 }, { source: 1, rate: 2 }]), true);
  state = store.getState();
  assert.equal(state.setActiveClipSpeed(id, 4), false);
  assert.equal(store.getState(), state);
  state.setSpeed(4);
  assert.equal(store.getState(), state);
  assert.equal(state.setActiveClipCurve(id, null), true);
  assert.equal(store.getState().clips[0].speedCurve, undefined);
});

test('Curve sheet commits and seeks through the real editor state', () => {
  transactionRef.current = null;
  store.getState().initEditor([asset('first'), asset('second')], 'reel');
  let state = store.getState();
  state.setPlayhead(2);
  const render = (enabled = true) => {
    const current = store.getState();
    return useCurveSpeedSession(enabled, current.clips, current.currentClip, current.speed, current.playhead,
      (time) => store.getState().setPlayhead(time), () => assert.fail('restore failed'));
  };
  assert.equal(render(false), undefined);
  const points = [{ source: 0, rate: 0.5 }, { source: 1, rate: 2 }];
  let session = render();
  const before = store.getState();
  assert.equal(session.onChange([{ source: 0, rate: 1 }, { source: 1, rate: 10 }]), false);
  assert.equal(store.getState(), before);
  assert.equal(transactionRef.current, null);
  assert.equal(session.onChange(points), true);
  session = render();
  assert.deepEqual(session.points, points);
  session.onSeek(5);
  state = store.getState();
  assert.ok(Math.abs(sourceAtTimeline(state.clips, state.playhead, state.speed).source - 5) < 1e-7);
  session.onFinish(true);
  assert.deepEqual(store.getState().clips[0].speedCurve, points);
  assert.equal(transactionRef.current, null);
});

test('canceling after a clip switch restores the original speed without moving the new clip frame', () => {
  transactionRef.current = null;
  store.getState().initEditor([asset('first'), asset('second')], 'reel');
  let state = store.getState();
  const id = state.clips[0].id;
  const original = [{ source: 0, rate: 1 }, { source: 1, rate: 1.5 }];
  assert.equal(state.setActiveClipSpeed(id, 1.5), true);
  assert.equal(store.getState().setActiveClipCurve(id, original), true);
  state = store.getState();
  let restoreErrors = 0;
  const session = useCurveSpeedSession(true, state.clips, 0, state.speed, state.playhead, () => {}, () => { restoreErrors++; });
  assert.equal(session.onChange([{ source: 0, rate: 1 }, { source: 1, rate: 0.5 }]), true);
  assert.equal(store.getState().setActiveClipSpeed(id, 0.5), true);
  store.setState((current) => ({ clips: current.clips.map((item) => item.id === id ? { ...item, adjustments: { brightness: 25 } } : item) }));
  store.getState().setCurrentClip(1);
  state = store.getState();
  state.setPlayhead(timelineAtSource(state.clips, 1, 3, state.speed));
  session.onFinish(false);
  state = store.getState();
  assert.equal(state.clips[0].editSpeed, 1.5);
  assert.deepEqual(state.clips[0].speedCurve, original);
  assert.deepEqual(state.clips[0].adjustments, { brightness: 25 }, 'cancel preserves unrelated clip edits');
  assert.ok(Math.abs(sourceAtTimeline(state.clips, state.playhead, state.speed).source - 3) < 1e-7);
  assert.equal(state.currentClip, 1);
  assert.equal(restoreErrors, 0);
  assert.equal(session.onChange(original), false, 'a stale sheet cannot edit another clip');
});

test('cancel never applies an old curve to a replacement source', () => {
  transactionRef.current = null;
  store.getState().initEditor([asset('first')], 'reel');
  const state = store.getState();
  let restoreErrors = 0;
  const session = useCurveSpeedSession(true, state.clips, 0, state.speed, state.playhead, () => {}, () => { restoreErrors++; });
  assert.equal(session.onChange([{ source: 0, rate: 1 }, { source: 1, rate: 2 }]), true);
  store.getState().replaceClip(0, 'file:///replacement.mp4', 'video', 8);
  assert.equal(session.onChange([{ source: 0, rate: 1 }, { source: 1, rate: 0.5 }]), false);
  session.onFinish(false);
  assert.equal(store.getState().clips[0].uri, 'file:///replacement.mp4');
  assert.equal(store.getState().clips[0].speedCurve, undefined);
  assert.equal(restoreErrors, 1);
});

test('timed effects use the edited clip rate and shift subsequent windows', () => {
  const clips = [
    { type: 'video', start: 0, end: 8, initialSpeed: 0.5, editSpeed: 2, effect: { id: 'glow', strength: 50, start: 2, end: 6 } },
    { type: 'video', start: 0, end: 4, editSpeed: 2, effect: { id: 'neon', strength: 80, start: 1, end: 3 } },
  ];
  assert.deepEqual(effectTimelineWindows(clips, 1, null), [
    { id: 'glow', strength: 50, start: 2, end: 6 },
    { id: 'neon', strength: 80, start: 8.5, end: 9.5 },
  ]);
  assert.equal(playback.resolvePlaybackSpeed(1, 0.3, 0.25), 0.25);
  assert.equal(playback.resolvePlaybackSpeed(2, 3, 2), 4);
});

test('Curve effect windows and mixed-slide offsets follow the exported source clock', () => {
  const points = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
  const first = { id: 'curve', type: 'video', uri: 'file:///curve.mp4', sourceDuration: 8, start: 1, end: 7,
    speedCurve: points, effect: { id: 'glow', strength: 70, start: 2, end: 6 } };
  const second = { id: 'photo', type: 'photo', uri: 'file:///photo.jpg', sourceDuration: 3, start: 0, end: 3 };
  const clock = previewClock.makeCurvePreviewClock(points, 8, 1000, 7000);
  const [effect] = effectTimelineWindows([first, second], 1, null);
  assert.ok(Math.abs(effect.start - clock.atSource(2000).outputMs / 1000) < 1e-8);
  assert.ok(Math.abs(effect.end - clock.atSource(6000).outputMs / 1000) < 1e-8);
  assert.ok(Math.abs(timelineAtSource([first, second], 0, 2, 1) - effect.start) < 1e-8, 'caption source times share effect timing');
  const span = mixedSlideSpan([first, second], 1, 1, clipOutputDuration);
  assert.ok(Math.abs(span.start - clock.durationMs / 1000) < 1e-8);
  assert.ok(Math.abs(span.end - (clock.durationMs / 1000 + 3)) < 1e-8);
  assert.throws(() => mixedSlideSpan([first, second], 1, 1), /Curve timing is required/);
});
