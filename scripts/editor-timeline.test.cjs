const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load({ platform = 'android', available = true, mixFails = false } = {}) {
  const nativeCalls = [], mixCalls = [], deleted = [];
  const mock = {
    '@esogram/audio-mixer': {
      default: { mix: async (...args) => {
        mixCalls.push(args);
        return { uri: args[1] === 'file:///chime.wav' ? 'file:///fx.mp4' : 'file:///voice.mp4', durationMs: 2500 };
      }, exportTimeline: async (options) => {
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

test('preserves a timed photo between video segments and starts music at the selected offset', async () => {
  const editor = load();
  const still = { uri: 'file:///image.jpg', type: 'photo', start: 1, end: 3, sourceDuration: 3 };
  const mixed = { ...project, clips: [project.clips[0], still, project.clips[1]],
    audio: { ...project.audio, startSeconds: 14 } };
  const plan = editor.makeTimelineExportPlan(mixed, []);
  assert.equal(plan.durationMs, 3000);
  assert.deepEqual(plan.options.segments[1], { sourceUri: still.uri, photo: true, startMs: 1000, endMs: 3000 });
  await editor.renderEditorTimeline(mixed, []);
  assert.equal(editor.mixCalls[0][2].musicStartMs, 14000);
  assert.equal(editor.mixCalls[0][2].musicDurationMs, 1000);
});

test('caption timing accounts for photos, speed and repeated source trims', async () => {
  const js = ts.transpileModule(fs.readFileSync('lib/media/studioCaptions.ts', 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  let requests = 0;
  const apiRequest = async () => {
    requests++;
    return { words: [{ text: 'Hello', start: 1, end: 3 }] };
  };
  const exports = {};
  new Function('require', 'exports', 'fetch', js)(() => ({ apiRequest }), exports,
    async () => new Response(new Blob(['fixture'], { type: 'video/mp4' })));
  const result = await exports.transcribeClips([
    clip('a', 0, 2), { type: 'photo', start: 0, end: 4 }, clip('a', 2, 4),
  ], 2);
  assert.equal(requests, 1);
  assert.deepEqual(result.map(word => [word.text, word.start, word.end]), [['Hello', 0.5, 1], ['Hello', 3, 3.5]]);
});

test('both renderers receive graded clips and timed motion before voice and song mixing', async () => {
  for (const platform of ['android', 'ios']) {
    const editor = load({ platform });
    const adjustments = { rotation: 90, contrast: 0.4, fade: true, crop: true };
    const clips = [{ ...clip('a', 1, 6), adjustments }];
    await editor.renderEditorTimeline({ ...project, clips, effectUri: 'file:///chime.wav', voiceoverUri: 'file:///take.m4a', voiceoverVolume: 35 },
      [{ uri: 'file:///label.png', animation: 'Pop', anchorX: 0.4, anchorY: 0.2, start: 0.4, end: 3 }]);
    assert.deepEqual(editor.nativeCalls[0].segments, [
      { sourceUri: 'file:///a.mp4', startMs: 1000, endMs: 6000, ...adjustments },
    ]);
    assert.deepEqual(editor.nativeCalls[0].overlays, [
      { imageUri: 'file:///label.png', animation: 'Pop', anchorX: 0.4, anchorY: 0.2, opacity: 1, startMs: 400, endMs: 2500 },
    ]);
    assert.deepEqual(editor.mixCalls.map(([input, track, params]) => [input, track, params.musicVolume]), [
      ['file:///joined.mp4', 'file:///take.m4a', 0.35],
      ['file:///voice.mp4', 'file:///chime.wav', 1],
      ['file:///fx.mp4', 'music', 0.8],
    ]);
    assert.deepEqual(editor.deleted, ['file:///joined.mp4', 'file:///voice.mp4', 'file:///fx.mp4']);
  }
});

test('split, duplicate and reorder survive restart after picker cache eviction; failed writes do not add a draft', async () => {
  const entries = new Map();
  const files = new Map([['file:///cache/photo.jpg', 'still'], ['file:///cache/clip.mp4', 'video'], ['file:///cache/voice.wav', 'speech']]);
  let full = false;
  const storage = {
    getItem: async key => entries.get(key),
    setItem: async (key, content) => {
      if (full) throw Error('full');
      entries.set(key, content);
    },
  };
  const mocks = {
    'react-native': { Platform: { OS: 'android' } },
    'expo-file-system/legacy': {
      documentDirectory: 'file:///docs/',
      makeDirectoryAsync: async () => {},
      copyAsync: async ({ from, to }) => { assert.ok(files.has(from)); files.set(to, files.get(from)); },
      deleteAsync: async dir => { for (const key of files.keys()) if (key.startsWith(dir)) files.delete(key); },
    },
    '@react-native-async-storage/async-storage': { default: storage },
    zustand: require('zustand'),
    '../utils/format': { clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)) },
  };
  async function open() {
    const exports = {};
    const js = ts.transpileModule(fs.readFileSync('src/store/editorStore.ts', 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'exports', 'window', js)(key => mocks[key] ?? {}, exports, {});
    await new Promise(resolve => setImmediate(resolve));
    return exports.useEditorStore;
  }
  const store = await open();
  const edit = store.getState();
  edit.initEditor([
    { type: 'video', uri: 'file:///cache/clip.mp4', duration: 6 },
    { type: 'photo', uri: 'file:///cache/photo.jpg', duration: 0 },
  ], 'reel');
  edit.setPlayhead(2);
  assert.equal(edit.splitAtPlayhead(), true);
  edit.reorderClip(2, 0);
  assert.equal(edit.duplicateClip(0), true);
  assert.equal(edit.discardClip(1), true);
  edit.setVoiceoverUri('file:///cache/voice.wav');
  edit.setVoiceoverVolume(31);
  const id = await edit.saveDraft();
  full = true;
  await assert.rejects(edit.saveDraft(), /full/);
  assert.equal(store.getState().drafts.length, 1);
  for (const path of files.keys()) if (path.startsWith('file:///cache/')) files.delete(path);
  assert.equal(files.size, 3);
  const reopened = await open();
  assert.equal(reopened.getState().loadDraft(id), true);
  const state = reopened.getState();
  assert.deepEqual(state.clips.map(c => [files.get(c.uri), c.start, c.end]), [
    ['still', 0, 3], ['video', 0, 2], ['video', 2, 6],
  ]);
  assert.equal(files.get(state.voiceoverUri), 'speech');
  assert.equal(state.voiceoverVolume, 31);
});
