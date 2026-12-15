const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

function load(path, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import: ${id}`);
    return mocks[id];
  }, module, module.exports);
  return module.exports;
}

let releaseCache;
const cached = new Promise((resolve) => { releaseCache = resolve; });
global.window = {};
const profile = load('store/profileStore.ts', {
  '@react-native-async-storage/async-storage': { __esModule: true, default: {
    getItem: () => cached, setItem: async () => {}, removeItem: async () => {},
  } },
  zustand: { create: () => (init) => createStore(init) },
  'firebase/auth': { onAuthStateChanged: () => () => {} },
  '@/lib/firebase': { auth: { currentUser: { uid: 'alice-uid' }, authStateReady: async () => {} } },
  '@/lib/restrictedActions': { guardRestrictedAction: () => true },
});
let response;
const { refreshOwnBio } = load('lib/profileBio.ts', {
  '@/lib/api': { fetchProfile: () => response },
  '@/lib/config': { isApiConfigured: true },
  '@/store/profileStore': profile,
});
const server = (bio) => ({ id: 'alice-id', username: 'alice', displayName: 'Alice', avatar: '', bio, website: null });
const store = profile.useProfileStore;

(async () => {
  let applied = false;
  const login = profile.profileStoreReady.then(() => { store.getState().setAuthenticatedProfile(server('Server bio')); applied = true; });
  await Promise.resolve();
  assert.equal(applied, false, 'login must wait for delayed profile storage');
  releaseCache(JSON.stringify({ me: 'alice', users: { alice: { ...server('Old cached bio'), links: [], isPrivate: false } } }));
  await login;
  assert.equal(store.getState().users.alice.bio, 'Server bio', 'cached data cannot overwrite the authenticated bio');

  response = Promise.resolve(server('Fresh bio'));
  await refreshOwnBio('alice', 'alice-id', () => true);
  assert.equal(store.getState().users.alice.bio, 'Fresh bio');
  response = Promise.resolve(server(''));
  await refreshOwnBio('alice', 'alice-id', () => true);
  assert.equal(store.getState().users.alice.bio, '', 'a server-confirmed deletion must stay deleted');
  response = Promise.reject(new Error('offline'));
  await assert.rejects(() => refreshOwnBio('alice', 'alice-id', () => true), /offline/);
  assert.equal(store.getState().users.alice.bio, '', 'network failures preserve the current bio');

  let finish;
  response = new Promise((resolve) => { finish = resolve; });
  const pending = refreshOwnBio('alice', 'alice-id', () => true);
  await Promise.resolve();
  store.getState().updateUser({ bio: 'New local edit' });
  finish(server('Stale server bio'));
  await pending;
  assert.equal(store.getState().users.alice.bio, 'New local edit', 'a response started before an edit cannot overwrite it');

  response = Promise.resolve({ ...server('Wrong account'), id: 'other-id' });
  await refreshOwnBio('alice', 'alice-id', () => true);
  assert.equal(store.getState().users.alice.bio, 'New local edit', 'a response for another identity is ignored');
  response = Promise.resolve(server('Hidden screen'));
  let focused = true;
  const blurred = refreshOwnBio('alice', 'alice-id', () => focused);
  await Promise.resolve();
  focused = false;
  await blurred;
  assert.equal(store.getState().users.alice.bio, 'New local edit', 'a response after the profile closes is ignored');

  response = new Promise((resolve) => { finish = resolve; });
  const switched = refreshOwnBio('alice', 'alice-id', () => true);
  await Promise.resolve();
  store.getState().setAuthenticatedProfile({ ...server('Bob bio'), id: 'bob-id', username: 'bob' });
  finish(server('Alice bio'));
  await switched;
  assert.equal(store.getState().users.bob.bio, 'Bob bio', 'an account switch rejects an old response');
  console.log('Profile bio hydration and refresh checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
