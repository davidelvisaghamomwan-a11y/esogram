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
const { inheritClipFilter } = load('lib/media/clipFilterEdits.ts');
const playbackSpeed = load('lib/media/playbackSpeed.ts');
const { useEditorStore: store } = load('src/store/editorStore.ts', {
  '../utils/format': load('src/utils/format.ts'),
  '@react-native-async-storage/async-storage': {},
  '@/lib/audius': {}, '../data/editorPresets': {},
  '@/lib/launchCleanup': { ensureLaunchCleanup: async () => {} },
  '@/lib/media/playbackSpeed': playbackSpeed,
  '@/lib/media/clipCurveTiming': { clipCurveClock: () => null },
});

test('a split and a duplicate retain the source clip filter independently', () => {
  store.getState().initEditor([{ id: 'video', type: 'video', uri: 'file:///video.mp4', width: 360, height: 640, duration: 10 }], 'reel');
  const original = store.getState().clips[0].id;
  const before = { [original]: { name: 'Moon', intensity: 47 }, other: { name: 'Vivid', intensity: 20 } };
  store.getState().setPlayhead(5);
  assert.equal(store.getState().splitAtPlayhead(), true);
  const split = store.getState();
  const ids = split.clips.map((item) => item.id);
  let filters = inheritClipFilter(before, original, ids);
  assert.deepEqual(ids.map((id) => filters[id]), [{ name: 'Moon', intensity: 47 }, { name: 'Moon', intensity: 47 }]);
  assert.deepEqual(before, { [original]: { name: 'Moon', intensity: 47 }, other: { name: 'Vivid', intensity: 20 } });
  assert.notEqual(filters[ids[0]], filters[ids[1]]);
  assert.equal(store.getState().duplicateClip(1), true);
  const copy = store.getState().clips[2];
  filters = inheritClipFilter(filters, ids[1], [copy.id]);
  assert.deepEqual(filters[copy.id], { name: 'Moon', intensity: 47 });
  filters[copy.id].intensity = 11;
  assert.equal(filters[ids[1]].intensity, 47);
  assert.deepEqual(JSON.parse(JSON.stringify(filters))[ids[0]], { name: 'Moon', intensity: 47 });
  store.getState().reorderClip(2, 0);
  assert.equal(filters[store.getState().clips[0].id].intensity, 11);
});

test('a clip without an explicit filter stays unfiltered', () => {
  const filters = { unrelated: { name: 'Vivid', intensity: 90 } };
  assert.equal(inheritClipFilter(filters, 'plain', ['new']), filters);
  assert.equal(inheritClipFilter(filters, 'unrelated', []), filters);
});
