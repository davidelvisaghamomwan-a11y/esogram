const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { test } = require('node:test');

const read = (file) => fs.readFileSync(file, 'utf8');
const js = ts.transpileModule(read('src/navigation/createFlow.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
}).outputText;
const calls = [];
let postingAllowed = true;
const curveGuard = { exports: {} };
new Function('module', 'exports', ts.transpileModule(read('lib/media/curveAvailability.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(curveGuard, curveGuard.exports);
const voiceGuard = { exports: {} };
new Function('module', 'exports', ts.transpileModule(read('lib/media/voiceEffectAvailability.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(voiceGuard, voiceGuard.exports);
const motionGuard = { exports: {} };
new Function('module', 'exports', ts.transpileModule(read('lib/media/motionBlurAvailability.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(motionGuard, motionGuard.exports);
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'expo-router') return { router: {
    push: (route) => calls.push(['push', route]), replace: (route) => calls.push(['replace', route]),
  } };
  if (id === '@esogram/audio-mixer') return {
    supportsMotionBlur: () => false, supportsSpeedCurve: () => false, supportsVoicePitch: () => false, supportsVoiceFilter: () => false,
  };
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => postingAllowed };
  if (id === '@/lib/media/curveAvailability') return curveGuard.exports;
  if (id === '@/lib/media/voiceEffectAvailability') return voiceGuard.exports;
  if (id === '@/lib/media/motionBlurAvailability') return motionGuard.exports;
  throw Error(`Unexpected import ${id}`);
}, mod, mod.exports);
const nav = mod.exports;
const photo = (id) => ({ id, uri: `file:///${id}.jpg`, type: 'photo', width: 800, height: 1200, duration: 0 });
const video = { id: 'v', uri: 'file:///v.mp4', type: 'video', width: 1080, height: 1920, duration: 12, trim: {start: 2, end: 7} };

test('Post, Story, and Reel all open the shared editor with their selected media and mode', () => {
  calls.length = 0;
  const photos = [photo('one'), photo('two')];
  nav.openCreatePostEditor(photos);
  assert.deepEqual(calls.pop(), ['push', '/create-flow/editor']);
  assert.deepEqual(nav.peekEditorHandoff().assets, photos);
  assert.equal(nav.peekEditorHandoff().storyMode, false);
  assert.equal(nav.peekEditorHandoff().type, 'post');
  nav.openCreateStoryFlow(photos, { audience: 'CLOSE_FRIENDS', replace: true });
  assert.deepEqual(calls.pop(), ['replace', '/create-flow/editor']);
  assert.deepEqual(nav.peekEditorHandoff().assets, photos);
  assert.equal(nav.peekEditorHandoff().storyMode, true);
  assert.equal(nav.peekEditorHandoff().audience, 'CLOSE_FRIENDS');
  nav.createRouterNavigation().navigate('Editor', { assets: [video], type: 'reel' });
  assert.deepEqual(calls.pop(), ['push', '/create-flow/editor']);
  assert.deepEqual(nav.peekEditorHandoff().assets, [video]);
  assert.equal(nav.peekEditorHandoff().type, 'reel');
});

test('a saved project is handed to the editor with its identity and edits intact', () => {
  const draft = { draftId: 'saved-project', currentClip: 1, playhead: 7, caption: 'kept', speed: 1, storyMode: true,
    clips: [{ id: 'c1', uri: 'file:///1.mp4', type: 'video', sourceDuration: 8, start: 1, end: 6 },
      { id: 'c2', uri: 'file:///2.mp4', type: 'video', sourceDuration: 10, start: 2, end: 7 }] };
  assert.equal(nav.resumeSharedEditorDraft(draft, { replace: true }), true);
  assert.deepEqual(calls.pop(), ['replace', '/create-flow/editor']);
  assert.equal(nav.peekEditorHandoff().draft, draft);
  assert.equal(nav.peekEditorHandoff().draft.draftId, 'saved-project');
  assert.equal(nav.peekEditorHandoff().draft.playhead, 7);
  assert.equal(nav.peekEditorHandoff().storyMode, true);
});

test('an unsupported Curve draft is preserved and never handed to the editor', () => {
  const draft = { draftId: 'curve', speed: 1, clips: [
    { id: 'c', uri: 'file:///c.mp4', type: 'video', sourceDuration: 8, start: 0, end: 8,
      speedCurve: [{ source: 0, rate: 1 }, { source: 1, rate: 2 }] },
  ] };
  const previous = nav.peekEditorHandoff();
  const serialized = JSON.stringify(draft);
  calls.length = 0;
  assert.throws(() => nav.resumeSharedEditorDraft(draft), /Speed Curve edits are not available/);
  assert.equal(nav.peekEditorHandoff(), previous);
  assert.deepEqual(calls, []);
  assert.equal(JSON.stringify(draft), serialized);
  assert.throws(() => nav.handoffFromSharedDraft({ ...draft, clips: [{ ...draft.clips[0], speedCurve: null }] }), /not available/);
});

test('an unsupported voice draft remains intact and is not opened', () => {
  const draft = { draftId: 'voice', speed: 1, clips: [{ id: 'c', uri: 'file:///c.mp4', type: 'video', sourceDuration: 8, start: 0, end: 8, voicePitch: 1.5 }] };
  const previous = nav.peekEditorHandoff();
  const serialized = JSON.stringify(draft);
  calls.length = 0;
  assert.throws(() => nav.resumeSharedEditorDraft(draft), /Voice effects are not available/);
  assert.equal(nav.peekEditorHandoff(), previous);
  assert.deepEqual(calls, []);
  assert.equal(JSON.stringify(draft), serialized);
  assert.throws(() => nav.handoffFromSharedDraft({ ...draft, clips: [{ ...draft.clips[0], voicePitch: null }] }), /not available/);
  const filtered = { ...draft, clips: [{ ...draft.clips[0], voicePitch: undefined, voiceFilter: 'echo' }] };
  assert.throws(() => nav.resumeSharedEditorDraft(filtered), /Voice effects are not available/);
  assert.throws(() => nav.handoffFromSharedDraft({ ...filtered, clips: [{ ...filtered.clips[0], voiceFilter: null }] }), /not available/);
  assert.equal(filtered.clips[0].voiceFilter, 'echo');
});

test('an unsupported motion blur draft remains intact and is not opened', () => {
  const draft = { draftId: 'motion', speed: 1, clips: [{ id: 'c', uri: 'file:///c.mp4', type: 'video', sourceDuration: 8, start: 0, end: 8, motionBlur: 0.6 }] };
  const before = JSON.stringify(draft);
  calls.length = 0;
  assert.throws(() => nav.resumeSharedEditorDraft(draft), /Motion Blur edits are not available/);
  assert.deepEqual(calls, []);
  assert.equal(JSON.stringify(draft), before);
});

test('camera photo without a direct flag and audio presets still reach the shared editor', () => {
  calls.length = 0;
  const music = { id: 'test-audio', title: 'Track', artist: 'Artist' };
  nav.openCreateWithAudio(music);
  calls.length = 0;
  nav.createRouterNavigation().replace('Editor', { assets: [photo('three')], type: 'post' });
  assert.deepEqual(calls.pop(), ['replace', '/create-flow/editor']);
  assert.equal(nav.peekEditorHandoff().assets[0].uri, 'file:///three.jpg');
  assert.equal(nav.peekEditorHandoff().audio.id, 'test-audio');
  assert.equal(nav.peekEditorHandoff().type, 'post');
  assert.equal(nav.openCreatePostEditor([]), false);
  assert.deepEqual(calls, []);
});

test('camera filters, effects and sound stay on the capture when opening the editor', () => {
  const navigation = nav.createRouterNavigation();
  const sound = { id: 'sound', title: 'Camera soundtrack', artist: 'Artist' };
  for (const media of [photo('filtered-photo'), video]) {
    const asset = { ...media, initialFilter: 'Juno', initialEffectId: 'sparkle' };
    navigation.replace('Editor', { assets: [asset], storyMode: true, audio: sound });
    assert.deepEqual(calls.pop(), ['replace', '/create-flow/editor']);
    assert.equal(nav.peekEditorHandoff().assets[0].initialFilter, 'Juno');
    assert.equal(nav.peekEditorHandoff().assets[0].initialEffectId, 'sparkle');
    assert.equal(nav.peekEditorHandoff().storyMode, true);
    assert.equal(nav.peekEditorHandoff().audio.id, sound.id);
  }
  navigation.replace('Editor', { assets: [photo('gallery-photo')], audio: null });
  assert.equal(nav.peekEditorHandoff().assets[0].initialFilter, undefined);
  assert.equal(nav.peekEditorHandoff().assets[0].initialEffectId, undefined);
  assert.equal(nav.peekEditorHandoff().audio, null);
});

test('mixed selections and video-first Posts retain their order and Post mode', () => {
  const mixed = [video, photo('two')];
  nav.openCreatePostEditor(mixed);
  assert.deepEqual(nav.peekEditorHandoff().assets, mixed);
  assert.equal(nav.peekEditorHandoff().type, 'post');
  nav.createRouterNavigation().navigate('Editor', { assets: mixed, type: 'post' });
  assert.deepEqual(nav.peekEditorHandoff().assets, mixed);
});

test('accepting a camera shot opens the editor with the original capture facts', () => {
  nav.clearEditorHandoff();
  calls.length = 0;
  const still = { ...photo('camera'), type: 'image', fileName: 'shot.jpg' };
  assert.equal(nav.openPickerCaptureEditor(still, { storyMode: true, replace: true }), true);
  assert.deepEqual(calls.pop(), ['replace', '/create-flow/editor']);
  assert.equal(nav.peekEditorHandoff().storyMode, true);
  assert.equal(nav.peekEditorHandoff().assets[0].type, 'photo');
  assert.equal(nav.peekEditorHandoff().assets[0].filename, 'shot.jpg');

  assert.equal(nav.openPickerCaptureEditor(video, { storyMode: false }), true);
  assert.deepEqual(calls.pop(), ['push', '/create-flow/editor']);
  assert.equal(nav.peekEditorHandoff().type, 'reel');
  assert.equal(nav.peekEditorHandoff().assets[0].uri, video.uri);
  assert.equal(nav.peekEditorHandoff().assets[0].duration, video.duration);

  postingAllowed = false;
  try {
    assert.equal(nav.openPickerCaptureEditor(still, { storyMode: true }), false);
    assert.deepEqual(calls, []);
    assert.equal(nav.peekEditorHandoff().assets[0].uri, video.uri);
  } finally {
    postingAllowed = true;
  }
});

test('both photo pickers call the common handoff and the old Reel component is removed', () => {
  assert.match(read('src/screens/PostPicker.tsx'), /openCreatePostEditor\(ordered\.map/);
  assert.match(read('components/media-picker/MediaPickerScreen.tsx'), /openCreatePostEditor\(assets\.map/);
  assert.equal(fs.existsSync('src/screens/ReelEditor.tsx'), false);
  assert.match(read('app/create/reel/edit.tsx'), /resumeSharedEditorDraft/);
});
