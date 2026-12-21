const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');
function load(path, mocks) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}
global.window = {};
const profile = createStore(() => ({ me: 'alice', users: { alice: { id: 'alice-id' }, bob: { id: 'bob-id' } }, following: { alice: ['Already'] }, blocked: ['blocked'] }));
const privacy = createStore((set) => ({ requested: ['pending'], markRequested: (name) => set((state) => ({ requested: [...state.requested, name] })) }));
let result;
let followResult;
const user = (username, extra = {}) => ({ id: `id-${username}`, username, name: username, avatarUrl: '', isVerified: false, reason: 'popular', mutualNames: [], mutualCount: 0, followersCount: 0, isFollowing: false, isRequested: false, category: 'Creator', bio: '', isPrivate: false, followsYou: false, ...extra });
const mocks = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
  'expo-haptics': { ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, impactAsync: async () => {} },
  zustand: { create: (init) => createStore(init) },
  '@/data/mockSuggested': { SUGGESTED_SEEDS: [], SUGGESTED_DISMISS_DAYS: 30, shuffleSuggested: (rows) => [...rows].reverse(), toProfileUser: (row) => ({ id: row.id, username: row.username, isPrivate: row.isPrivate, avatar: row.avatarUrl }) },
  '@/lib/suggestedApi': { fetchSuggested: async () => result, dismissSuggestedRemote: async () => {}, undoDismissSuggestedRemote: async () => {} },
  '@/lib/followApi': { followRemote: async () => followResult }, '@/lib/config': { isApiConfigured: true },
  '@/store/profileStore': { useProfileStore: profile }, '@/store/privateStore': { usePrivateStore: privacy },
  '@/store/followStore': { useFollowStore: { getState: () => ({ followUser: () => 'none' }) } },
};
const store = load('store/suggestedStore.ts', mocks).useSuggestedStore;

(async () => {
  await store.getState().hydrate();
  result = { users: [user('alice'), user('already'), user('server-followed', { isFollowing: true }), user('pending'), user('blocked'), user('public'), user('follower', { followsYou: true }), user('private', { isPrivate: true })] };
  await store.getState().refreshSuggested();
  assert.deepEqual(store.getState().suggested.map((row) => row.username), ['follower', 'private', 'public'], 'follow-back accounts stay ahead of shuffled suggestions');
  followResult = null;
  assert.equal(await store.getState().followFromFeed('public'), 'failed');
  assert.equal(store.getState().suggested.some((row) => row.username === 'public'), true);
  followResult = { following: true, requested: false };
  assert.equal(await store.getState().followFromFeed('public'), 'following');
  assert.ok(profile.getState().following.alice.includes('public'));
  assert.ok(profile.getState().users.public);
  assert.equal(store.getState().suggested.some((row) => row.username === 'public'), false);
  assert.equal(store.getState().suggested[0].username, 'follower');
  followResult = { following: false, requested: true };
  assert.equal(await store.getState().followFromFeed('private'), 'requested');
  assert.ok(privacy.getState().requested.includes('private'));
  assert.deepEqual(store.getState().suggested.map((row) => row.username), ['follower']);

  let release;
  result = new Promise((resolve) => { release = resolve; });
  const old = store.getState().refreshSuggested();
  profile.setState({ me: 'bob' });
  result = { users: [user('bob-only')] };
  await store.getState().refreshSuggested();
  release({ users: [user('alice-only')] });
  await old;
  assert.equal(store.getState().loadedFor, 'bob');
  assert.deepEqual(store.getState().suggested.map((row) => row.username), ['bob-only']);
  let finishFollow;
  followResult = new Promise((resolve) => { finishFollow = resolve; });
  const switching = store.getState().followFromFeed('bob-only');
  profile.setState({ me: 'alice' });
  finishFollow({ following: true, requested: false });
  assert.equal(await switching, 'failed');
  assert.equal((profile.getState().following.alice ?? []).includes('bob-only'), false, 'a response for a switched account cannot alter the current account');
  let requiresAuth;
  const api = load('lib/suggestedApi.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: {} },
    '@/lib/config': { isApiConfigured: true },
    '@/lib/api': { apiRequest: async (_path, _options, _timeout, _refresh, required) => { requiresAuth = required; throw new Error('no session'); } },
    '@/data/mockSuggested': { SUGGESTED_SEEDS: [] },
  });
  assert.deepEqual((await api.fetchSuggested({ requireSession: true })).users, []);
  assert.equal(requiresAuth, true, 'home suggestions must not use an anonymous request');
  const fullApi = fs.readFileSync('lib/api.ts', 'utf8');
  const first = fullApi.indexOf('export class ApiError');
  const last = fullApi.indexOf('/** R2 object key', first);
  assert.ok(first >= 0 && last > first);
  const apiJs = ts.transpileModule(fullApi.slice(first, last), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } }).outputText;
  const apiModule = { exports: {} };
  let sent = false;
  new Function('module', 'exports', 'loadSession', 'setMediaAuthToken', 'fetch', apiJs)(apiModule, apiModule.exports,
    async () => null, () => {}, async () => { sent = true; throw new Error('unexpected network call'); });
  await assert.rejects(apiModule.exports.apiRequest('/api/suggested', undefined, 20000, false, true), (error) => error.status === 401);
  assert.equal(sent, false, 'missing authentication must not send an anonymous suggestions request');
  console.log('Suggested account follow and account-isolation checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
