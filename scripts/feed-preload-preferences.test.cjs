const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { create } = require('zustand');

let read;
const storage = {
  getItem: () => new Promise((resolve, reject) => { read = { resolve, reject }; }),
  setItem: async () => {},
  removeItem: async () => {},
};
const js = ts.transpileModule(fs.readFileSync('store/feedVideoStore.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: storage };
  if (id === 'zustand') return { create };
  throw new Error(`Unexpected import: ${id}`);
}, mod, mod.exports);

(async () => {
  const store = mod.exports.useFeedVideoStore;
  assert.equal(store.getState().preferencesHydrated, false);
  const pending = store.getState().hydrate();
  assert.equal(store.getState().preferencesHydrated, false, 'preloads wait while preferences are loading');
  read.resolve(JSON.stringify({ dataSaver: true, autoplay: false }));
  await pending;
  assert.equal(store.getState().preferencesHydrated, true);
  assert.equal(store.getState().dataSaver, true);
  assert.equal(store.getState().autoplay, false);

  store.setState({ preferencesHydrated: false });
  const missing = store.getState().hydrate();
  read.resolve(null);
  await missing;
  assert.equal(store.getState().preferencesHydrated, true, 'missing settings do not prevent playback');

  store.setState({ preferencesHydrated: false });
  const failed = store.getState().hydrate();
  read.reject(new Error('storage unavailable'));
  await failed;
  assert.equal(store.getState().preferencesHydrated, true, 'storage errors do not leave preloading blocked');
  console.log('Feed preload preference hydration checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
