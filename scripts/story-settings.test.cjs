const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');
let stored = JSON.stringify({ closeFriends: ['old'], hideStoryFrom: [] });
let allowed = true;
let calls = [];
let remote = { closeFriends: ['remote'], hideStoryFrom: [] };
const storage = { getItem: async () => stored, setItem: async (_key, value) => { stored = value; }, removeItem: async () => {} };
const profile = { me: 'owner' };
const mocks = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
  zustand: { create: (init) => createStore(init) },
  'firebase/auth': { onAuthStateChanged: () => () => {} },
  '@/lib/firebase': { auth: null },
  '@/lib/settingsData': { STORAGE_CATEGORIES: [] },
  '@/lib/config': { isApiConfigured: true },
  '@/lib/storyApi': {
    isStoryPrivacyEnforced: async () => true,
    updateStoryAudienceMember: async (key, username, included) => {
      calls.push([key, username, included]);
      if (!allowed) return null;
      const list = remote[key].filter((item) => item !== username);
      if (included) list.push(username);
      remote = { ...remote, [key]: list };
      return list;
    },
  },
  '@/lib/settingsApi': {
    loadRemoteSettings: async () => remote,
    saveSetting: async (key, value) => { calls.push([key, value]); if (allowed) remote = { ...remote, [key]: value }; return { ok: allowed }; },
  },
  '@/store/profileStore': { useProfileStore: { getState: () => profile } },
};
const js = ts.transpileModule(fs.readFileSync('store/settingsStore.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
  return mocks[id];
}, mod, mod.exports);
(async () => {
  const store = mod.exports.useSettingsStore;
  await store.getState().hydrate();
  assert.deepEqual(store.getState().closeFriends, ['remote']);
  allowed = false;
  assert.equal(await store.getState().setStoryAudienceMember('closeFriends', 'remote', false), false);
  assert.deepEqual(store.getState().closeFriends, ['remote']);
  allowed = true;
  const first = store.getState().setStoryAudienceMember('closeFriends', 'one', true);
  const second = store.getState().setStoryAudienceMember('closeFriends', 'two', true);
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.deepEqual(store.getState().closeFriends, ['remote', 'one', 'two']);
  assert.deepEqual(calls.at(-1), ['closeFriends', 'two', true]);
  assert.deepEqual(JSON.parse(stored).closeFriends, ['remote', 'one', 'two']);
  console.log('Story privacy setting checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
