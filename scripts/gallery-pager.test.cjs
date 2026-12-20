const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('src/lib/galleryPager.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const moduleUnderTest = { exports: {} };
new Function('module', 'exports', js)(moduleUnderTest, moduleUnderTest.exports);
const { GalleryPager } = moduleUnderTest.exports;

async function main() {
  const fixtures = Array.from({ length: 235 }, (_, index) => ({ id: String(index), type: index % 2 ? 'video' : 'photo' }));
  const requests = [];
  let state;
  let failPage = false;
  const pager = new GalleryPager(async (album, cursor) => {
    requests.push({ album, cursor });
    if (failPage) throw new Error('read failed');
    const start = cursor ? Number(cursor) : 0;
    const assets = fixtures.slice(start, start + 100);
    const end = start + assets.length;
    return { assets, endCursor: String(end), hasNextPage: end < fixtures.length, totalCount: fixtures.length };
  }, (next) => { state = next; });

  await pager.reset('recents');
  assert.equal(state.assets.length, 100);
  assert.equal(state.totalCount, 235);
  assert.equal(state.hasMore, true);
  pager.updateAssets((items) => items.map((item) => item.id === '0' ? { ...item, trim: true } : item));
  await Promise.all([pager.next(), pager.next()]);
  assert.equal(requests.length, 2, 'overlapping end-of-list events share one request');
  assert.equal(state.assets.length, 200);
  assert.equal(state.assets[0].trim, true, 'paging preserves selected edits');
  await pager.next();
  assert.equal(state.assets.length, 235);
  assert.equal(state.hasMore, false);
  assert.equal(state.assets.filter((item) => item.type === 'video').length, 117);

  await pager.reset('downloads');
  assert.deepEqual(requests.at(-1), { album: 'downloads', cursor: null });
  failPage = true;
  await pager.next();
  assert.equal(state.moreError, true);
  assert.equal(state.assets.length, 100, 'a later failure keeps loaded items');
  await pager.next();
  assert.equal(requests.length, 5, 'automatic retry does not loop');
  failPage = false;
  await pager.next(true);
  assert.equal(state.assets.length, 200);
  assert.equal(state.moreError, false);
  assert.deepEqual(requests.at(-1), { album: 'downloads', cursor: '100' });

  let resolveOld;
  const race = new GalleryPager((album) => album === 'old'
    ? new Promise((resolve) => { resolveOld = resolve; })
    : Promise.resolve({ assets: [{ id: 'new' }], endCursor: null, hasNextPage: false, totalCount: 1 }),
  (next) => { state = next; });
  const pending = race.reset('old');
  await race.reset('new');
  resolveOld({ assets: [{ id: 'old' }], endCursor: null, hasNextPage: false, totalCount: 1 });
  await pending;
  assert.deepEqual(state.assets, [{ id: 'new' }], 'old album cannot overwrite new album');

  let call = 0;
  const duplicate = new GalleryPager(async (_album, cursor) => {
    call += 1;
    return cursor === null
      ? { assets: [{ id: 'a' }], endCursor: 'cursor', hasNextPage: true, totalCount: 2 }
      : { assets: [{ id: 'a' }, { id: 'b' }], endCursor: 'cursor', hasNextPage: true, totalCount: 2 };
  }, (next) => { state = next; });
  await duplicate.reset('recents');
  await duplicate.next();
  assert.deepEqual(state.assets.map((item) => item.id), ['a', 'b']);
  assert.equal(state.moreError, true, 'a repeated cursor is visible instead of looping');
  await duplicate.next();
  assert.equal(call, 2);

  let resolveMore;
  const switchDuringPage = new GalleryPager((album, cursor) => {
    if (album === 'old' && cursor) return new Promise((resolve) => { resolveMore = resolve; });
    return Promise.resolve(album === 'old'
      ? { assets: [{ id: 'old' }], endCursor: '1', hasNextPage: true, totalCount: 2 }
      : { assets: [{ id: 'new' }], endCursor: null, hasNextPage: false, totalCount: 1 });
  }, (next) => { state = next; });
  await switchDuringPage.reset('old');
  const latePage = switchDuringPage.next();
  await switchDuringPage.reset('new');
  resolveMore({ assets: [{ id: 'late' }], endCursor: null, hasNextPage: false, totalCount: 2 });
  await latePage;
  assert.deepEqual(state.assets, [{ id: 'new' }], 'old next page cannot leak into the new album');

  let firstAttempt = true;
  const invalidCursor = new GalleryPager(async () => {
    if (firstAttempt) {
      firstAttempt = false;
      return { assets: [{ id: 'one' }], endCursor: null, hasNextPage: true, totalCount: 2 };
    }
    return { assets: [{ id: 'one' }, { id: 'two' }], endCursor: null, hasNextPage: false, totalCount: 2 };
  }, (next) => { state = next; });
  await invalidCursor.reset('recents');
  assert.equal(state.moreError, true);
  await invalidCursor.next(true);
  assert.equal(state.assets.length, 2, 'retry can recover a missing first cursor');

  let rejectFirst = true;
  const firstPageError = new GalleryPager(async () => {
    if (rejectFirst) throw new Error('read failed');
    return { assets: [{ id: 'recovered' }], endCursor: null, hasNextPage: false, totalCount: 1 };
  }, (next) => { state = next; });
  await firstPageError.reset('recents');
  assert.equal(state.error, true);
  rejectFirst = false;
  await firstPageError.reset('recents');
  assert.equal(state.error, false);
  assert.equal(state.assets[0].id, 'recovered');

  let settleCanceled;
  const canceled = new GalleryPager(() => new Promise((resolve) => { settleCanceled = resolve; }), () => {
    if (settleCanceled) throw new Error('canceled response should not update');
  });
  const canceledRequest = canceled.reset('recents');
  canceled.cancel();
  settleCanceled({ assets: [], endCursor: null, hasNextPage: false, totalCount: 0 });
  await canceledRequest;
  console.log('Gallery paging, retries, deduplication and album races passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

// Verify the query options passed to MediaStore and the limited-access route.
const queryCode = ts.transpileModule(fs.readFileSync('src/lib/galleryLibrary.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const queryModule = { exports: {} };
const queries = [];
const platform = { OS: 'android' };
const sorts = { addedTime: 'addedTime', default: 'default', modificationTime: 'modificationTime', creationTime: 'creationTime' };
let settingsOpened = 0;
let reselectFailed = false;
let reselected;
new Function('module', 'exports', 'require', queryCode)(queryModule, queryModule.exports, (name) =>
  name === 'react-native'
    ? { Platform: platform, Linking: { openSettings: async () => { settingsOpened++; } } }
    : { SortBy: sorts, getAssetsAsync: async (opts) => { queries.push(opts); }, presentPermissionsPickerAsync: async (types) => {
      if (reselectFailed) throw new Error('Unavailable');
      reselected = types;
    } });
void (async () => {
  const { getGalleryAssets, manageGalleryAccess } = queryModule.exports;
  await getGalleryAssets({ first: 100 });
  assert.deepEqual(queries[0], {
    first: 100, mediaType: ['photo', 'video'],
    sortBy: [['addedTime', false], ['modificationTime', false], ['default', false]],
  });
  await getGalleryAssets({ first: 100, after: '100', album: 'downloads' });
  assert.equal(queries[1].after, '100');
  assert.equal(queries[1].album, 'downloads');
  delete sorts.addedTime;
  await getGalleryAssets({ first: 100 });
  assert.deepEqual(queries[2].sortBy, [['modificationTime', false], ['default', false]]);
  platform.OS = 'ios';
  await getGalleryAssets({ first: 100 });
  assert.deepEqual(queries[3].sortBy, [['creationTime', false]]);
  await manageGalleryAccess();
  assert.deepEqual(reselected, ['photo', 'video']);
  reselectFailed = true;
  await manageGalleryAccess();
  assert.equal(settingsOpened, 1);
})().catch((error) => { console.error(error); process.exitCode = 1; });
