const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: turn } = require('node:timers/promises');
const test = require('node:test');
const ts = require('typescript');

function load(file, mocks) {
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', js)((name) => {
    assert.ok(name in mocks, name);
    return mocks[name];
  }, exports);
  return exports;
}

test('range warmup is bounded, aborts stale work, and pauses for playback', async () => {
  const requests = [];
  const { createReelPrefetchQueue } = load('lib/media/reelPrefetchQueue.ts', {
    '@esogram/audio-mixer': { prefetchNativeReelHead: async () => false },
    'expo/fetch': { fetch: (url, options) => new Promise((resolve, reject) => {
      requests.push({ url, options, resolve });
      options.signal.addEventListener('abort', () => reject(new Error('aborted')));
    }) },
    './reelPlayerSources': { workerHeadersFor: () => undefined },
  });
  const queue = createReelPrefetchQueue();
  const first = 'https://example.test/first', second = 'https://example.test/second';
  queue.update([first, second]);
  assert.equal(requests.length, 0);
  queue.setPausedForPlayback(false);
  await turn();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.headers.Range, 'bytes=0-655359');
  queue.update([second]);
  assert.equal(requests[0].options.signal.aborted, true);
  await turn();
  assert.equal(requests[1].url, second);
  queue.setPausedForPlayback(true);
  await turn();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].options.signal.aborted, true);
  queue.setPausedForPlayback(false);
  await turn();
  assert.equal(requests[2].url, second);
  let cancelled = false;
  requests[2].resolve({ status: 200, headers: new Headers(), body: { cancel: () => { cancelled = true; } } });
  await turn();
  assert.equal(cancelled, true, 'do not read a server response that ignored Range');
  queue.update([]);
});

test('a late source replacement cannot restart a slot reassigned to another reel', async () => {
  const players = [];
  let release;
  const pool = load('lib/media/reelPlayerPool.ts', {
    'react-native': { Platform: { OS: 'android' } },
    '@/lib/media/reelPlayback': { REEL_PLAYER_POOL_SIZE: 6 },
    'expo-video': { createVideoPlayer: () => {
      const p = { muted: true, currentTime: 0, playing: false, playCount: 0,
        play() { this.playCount++; this.playing = true; },
        pause() { this.playing = false; },
        async replaceAsync(source) {
          if (source?.uri === 'high') await new Promise((resolve) => { release = resolve; });
          this.uri = source?.uri;
        },
      };
      players.push(p);
      return p;
    } },
  });
  pool.activateReel('a');
  pool.syncReelPlayerPool([{ key: 'a', source: { uri: 'low' } }, { key: 'b', source: { uri: 'b' } }]);
  await turn();
  assert.equal(players.length, 6);
  const a = pool.getReelPlayer('a'), b = pool.getReelPlayer('b');
  pool.primeOnDragStart(['a', 'b'], 1);
  assert.equal(b.playCount, 0);
  const epoch = pool.getReelPlayerEpoch('a', a);
  const swap = pool.replaceActiveReelSource('a', a, epoch, { uri: 'high' }, () => true, 2);
  const before = a.playCount;
  pool.activateReel('b');
  pool.syncReelPlayerPool([{ key: 'b', source: { uri: 'b' } }, { key: 'c', source: { uri: 'c' } }]);
  assert.equal(pool.getReelPlayer('c'), a);
  release();
  assert.equal(await swap, false);
  await turn();
  assert.equal(a.uri, 'c');
  assert.equal(a.playCount, before);
  assert.equal(a.muted, true);
  assert.equal(await pool.replaceActiveReelSource('a', a, epoch, { uri: 'stale' }, () => true), false);
});

test('Worker serves the low variant range while keeping full file responses compatible', async () => {
  const worker = readFileSync('worker/src/index.js', 'utf8');
  const body = worker.slice(worker.indexOf('async function serveMedia('), worker.indexOf('async function savePushToken('));
  const serve = new Function('one', `${worker.match(/const CORS = \{[\s\S]*?\n\};/)[0]}\n${body}\nreturn serveMedia;`)(
    async (_env, sql, key) => {
      assert.ok(sql.includes('p.low_key = ?'));
      assert.equal(key, 'post/user/low.mp4');
      return { id: 'reel', user_id: 'user', audience: 'EVERYONE', author_private: 0 };
    },
  );
  const payload = Buffer.alloc(900000, 4);
  const env = { FILES: { get: async (_key, options) => ({
    size: payload.length, httpEtag: '"fixture"',
    range: options?.range,
    body: options ? payload.subarray(0, options.range.length) : payload,
    writeHttpMetadata: (headers) => headers.set('content-type', 'video/mp4'),
  }) } };
  const key = 'post/user/low.mp4', url = `https://example.test/media/${key}`;
  const ranged = await serve(new Request(url, { headers: { Range: 'bytes=0-655359' } }), env, { key });
  assert.equal(ranged.status, 206);
  assert.equal(ranged.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(ranged.headers.get('Content-Range'), 'bytes 0-655359/900000');
  assert.equal((await ranged.arrayBuffer()).byteLength, 655360);
  const full = await serve(new Request(url), env, { key });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('Content-Range'), null);
  assert.equal((await full.arrayBuffer()).byteLength, 900000);
});
