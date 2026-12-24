const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { setImmediate: turn } = require('node:timers/promises');

const source = fs.readFileSync('app/post/[postId].tsx', 'utf8');
const start = source.indexOf('  // A shared post may be anywhere');
const end = source.indexOf('  // A Search/Explore photo opens', start);
assert.ok(start >= 0 && end > start);
const js = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const run = new Function('useEffect', 'post', 'cachedVideo', 'postId', 'me', 'rememberPost', 'setFeedLoading', 'isFeedApiConfigured', 'fetchPostById', 'loadHomeFeed', js);

(async () => {
  let complete, cleanup;
  const remembered = [], loading = [], requests = [];
  const setup = (options = {}) => run(fn => { cleanup = fn(); }, options.post, options.cached, 'target', 'viewer',
    item => remembered.push(item), value => loading.push(value), options.configured !== false,
    id => { requests.push(id); return new Promise((resolve, reject) => { complete = { resolve, reject }; }); },
    async () => ({ posts: [{ id: 'other' }, { id: 'target' }] }));
  setup();
  assert.deepEqual(requests, ['target']);
  complete.resolve({ id: 'target' });
  await turn();
  assert.deepEqual(remembered, [{ id: 'target' }]);
  assert.deepEqual(loading, [true, false]);

  remembered.length = 0; loading.length = 0;
  setup(); cleanup(); complete.resolve({ id: 'target' });
  await turn();
  assert.deepEqual(remembered, [], 'an old link or account must not populate the cache after cleanup');
  assert.deepEqual(loading, [true]);

  loading.length = 0;
  setup(); complete.reject(new Error('unavailable'));
  await turn();
  assert.deepEqual(remembered, []);
  assert.deepEqual(loading, [true, false]);

  remembered.length = 0; loading.length = 0;
  setup({ configured: false });
  await turn();
  assert.deepEqual(remembered, [{ id: 'target' }], 'mock mode retains local feed lookup');
  assert.deepEqual(loading, [true, false]);
  console.log('Shared post lookup fetches the requested post and ignores stale responses');
})().catch(error => { console.error(error); process.exitCode = 1; });
