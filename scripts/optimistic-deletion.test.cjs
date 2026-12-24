const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

function load(path, mocks) {
  const source = fs.readFileSync(path, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}

const requests = new Map();
const deferred = (id, reason) => new Promise((resolve, reject) => requests.set(id, { resolve, reject, reason }));
const feed = createStore((set) => ({ pendingDeleteIds: [], posts: [{ id: 'one' }, { id: 'two' }], hiddenIds: [],
  removePost: (id) => set((state) => ({ posts: state.posts.filter((post) => post.id !== id), hiddenIds: [...state.hiddenIds, id] })) }));
const profile = createStore(() => ({ posts: [{ id: 'one' }, { id: 'two' }], savedPostIds: ['one', 'two'], archivePosts: [{ id: 'one' }, { id: 'two' }] }));
const { deletePostOptimistically, deleteModeratedPostOptimistically } = load('lib/postRemoval.ts', {
  '@/lib/api': { deletePost: deferred }, '@/store/feedStore': { useFeedStore: feed }, '@/store/profileStore': { useProfileStore: profile },
});
const { useHighlightDeletionStore: highlights } = load('store/highlightDeletionStore.ts', {
  zustand: { create: (init) => createStore(init) }, '@/lib/highlightApi': { deleteHighlight: deferred },
});
const create = { create: (init) => createStore(init) };
const staleDraft = { id: 'draft-one', type: 'CAPTION' };
const { useAiStudioStore: ai } = load('store/aiStudioStore.ts', {
  zustand: create,
  '@/lib/aiStudioApi': { deleteAiDraft: deferred, fetchAiDrafts: async () => [staleDraft] },
});
const normal = { id: 'original', name: 'Normal' };
const custom = { id: 'remote-filter', name: 'Custom', isCustom: true, isFavorite: true };
const { useFilterStore: filters } = load('store/filterStore.ts', {
  zustand: create,
  '@react-native-async-storage/async-storage': { __esModule: true, default: { setItem: async () => {}, getItem: async () => null } },
  '@/config/filters': { FILTERS: [normal], NORMAL_FILTER: normal, findBuiltIn: () => null },
  '@/lib/filters': { deleteFilter: deferred, fetchFilters: async () => [custom], fetchFavorites: async () => [custom], fetchMyFilters: async () => [custom] },
});

(async () => {
  const first = deletePostOptimistically('one');
  const second = deletePostOptimistically('two');
  assert.deepEqual(feed.getState().pendingDeleteIds, ['one', 'two']);
  requests.get('one').reject(new Error('offline'));
  assert.equal(await first, false);
  assert.deepEqual(feed.getState().pendingDeleteIds, ['two']);
  assert.equal(feed.getState().posts.some((post) => post.id === 'one'), true);
  requests.get('two').resolve();
  assert.equal(await second, true);
  assert.deepEqual(feed.getState().pendingDeleteIds, []);
  assert.deepEqual(feed.getState().hiddenIds, ['two']);
  assert.deepEqual(profile.getState().posts, [{ id: 'one' }]);
  assert.deepEqual(profile.getState().savedPostIds, ['one']);
  assert.deepEqual(profile.getState().archivePosts, [{ id: 'one' }]);
  const customCalls = [];
  assert.equal(await deletePostOptimistically('two', async (id) => { customCalls.push(id); }), true);
  assert.deepEqual(customCalls, ['two'], 'staff AI removal uses the supplied remover');
  const moderated = deleteModeratedPostOptimistically('one', 'Community rules');
  assert.equal(requests.get('one').reason, 'Community rules');
  requests.get('one').resolve();
  assert.equal(await moderated, true);

  const failing = highlights.getState().remove('failed-highlight');
  assert.deepEqual(highlights.getState().hiddenIds, ['failed-highlight']);
  requests.get('failed-highlight').reject(new Error('offline'));
  assert.equal(await failing, false);
  assert.deepEqual(highlights.getState().hiddenIds, []);
  const success = highlights.getState().remove('deleted-highlight');
  requests.get('deleted-highlight').resolve();
  assert.equal(await success, true);
  assert.deepEqual(highlights.getState().hiddenIds, ['deleted-highlight']);

  ai.setState({ drafts: [staleDraft] });
  const draftDeletion = ai.getState().removeDraft('draft-one');
  assert.deepEqual(ai.getState().drafts, []);
  await ai.getState().loadDrafts();
  assert.deepEqual(ai.getState().drafts, [], 'refresh cannot restore a pending draft');
  requests.get('draft-one').resolve(false);
  assert.equal(await draftDeletion, false);
  assert.deepEqual(ai.getState().drafts, [staleDraft]);
  const draftSuccess = ai.getState().removeDraft('draft-one');
  requests.get('draft-one').resolve(true);
  assert.equal(await draftSuccess, true);
  await ai.getState().loadDrafts();
  assert.deepEqual(ai.getState().drafts, [], 'stale refresh cannot restore a deleted draft');

  filters.setState({ customFilters: [custom], allFilters: [normal, custom], favorites: [custom.id] });
  const filterDeletion = filters.getState().deleteCustomFilter(custom.id);
  assert.equal(filters.getState().customFilters.length, 0);
  await filters.getState().loadFilters();
  assert.equal(filters.getState().customFilters.length, 0, 'refresh cannot restore a pending filter');
  requests.get(custom.id).resolve(false);
  assert.equal(await filterDeletion, false);
  assert.equal(filters.getState().customFilters[0].id, custom.id);
  assert.ok(filters.getState().favorites.includes(custom.id));
  const filterSuccess = filters.getState().deleteCustomFilter(custom.id);
  requests.get(custom.id).resolve(true);
  assert.equal(await filterSuccess, true);
  await filters.getState().loadFilters();
  assert.equal(filters.getState().customFilters.length, 0, 'stale refresh cannot restore a deleted filter');
  console.log('Optimistic post, highlight, draft and filter deletion checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
