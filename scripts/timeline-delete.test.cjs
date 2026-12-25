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
const playbackSpeed = load('lib/media/playbackSpeed.ts');
const { useEditorStore: store } = load('src/store/editorStore.ts', {
  '../utils/format': load('src/utils/format.ts'),
  '@react-native-async-storage/async-storage': {},
  '@/lib/audius': {}, '../data/editorPresets': {},
  '@/lib/launchCleanup': { ensureLaunchCleanup: async () => {} },
  '@/lib/media/playbackSpeed': playbackSpeed,
  '@/lib/media/clipCurveTiming': { clipCurveClock: () => null },
});
const asset = (id, duration, initialSpeed = 1) => ({ id, type: 'video', uri: `file:///${id}.mp4`, width: 360, height: 640, duration, initialSpeed });

test('deleting a middle clip shifts existing text and sticker ranges in output time', () => {
  store.getState().initEditor([asset('first', 4), asset('middle', 6, 2), asset('last', 4)], 'reel');
  const before = store.getState().clips;
  store.setState({ texts: [
    { id: 'before', start: 1, end: 3 }, { id: 'crossing', start: 2, end: 9 },
    { id: 'inside', start: 4.5, end: 6.5 },
  ], stickers: [{ id: 'after', start: 7.5, end: 10 }], captions: [{ id: 'caption', start: 8, end: 9 }] });
  assert.equal(store.getState().discardClip(1), true);
  const state = store.getState();
  assert.deepEqual(state.clips.map((clip) => clip.id), [before[0].id, before[2].id]);
  assert.deepEqual(state.clips.map((clip) => clip.uri), ['file:///first.mp4', 'file:///last.mp4']);
  assert.deepEqual(state.texts, [{ id: 'before', start: 1, end: 3 }, { id: 'crossing', start: 2, end: 6 }]);
  assert.deepEqual(state.stickers, [{ id: 'after', start: 4.5, end: 7 }]);
  assert.deepEqual(state.captions, [{ id: 'caption', start: 5, end: 6 }]);
  assert.equal(state.currentClip, 1);
  assert.equal(state.playhead, 4);
  assert.equal(state.isPlaying, false);
});

test('cannot remove the last clip or an invalid clip', () => {
  store.getState().initEditor([asset('only', 4)], 'reel');
  const before = store.getState();
  assert.equal(before.discardClip(0), false);
  assert.equal(before.discardClip(5), false);
  assert.equal(store.getState(), before);
});
