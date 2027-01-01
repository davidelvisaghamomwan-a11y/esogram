const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const source = fs.readFileSync('worker/src/index.js', 'utf8');
const start = source.indexOf("const AUDIUS_API_BASE =");
const end = source.indexOf('const EMAIL_PATTERN', start);
assert.ok(start >= 0 && end > start);
const calls = [];
let rejectCatalogue = false;
let stallKeyedGateway = false;
let streamTarget = 'https://cdn.example.test/audio-1';
let expiredTarget = null;
const upstream = [{ id: 'track-1', title: 'Song', user: { name: 'Artist' }, duration: 123 }];
const worker = new Function('fetch', 'HttpError', 'json', 'CORS', `${source.slice(start, end)}
  return { musicTrending, musicTrackSearch, musicTrackStream };`)(
  async (url, init) => {
    calls.push({ url: new URL(url), init });
    if (stallKeyedGateway && init?.headers?.['x-api-key']) {
      // The keyed gateway is rate-limited and hangs until the Worker's
      // header timeout aborts it, so the public gateway must take over.
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('gateway timeout')));
      });
    }
    if (url === expiredTarget) return new Response(null, { status: 403 });
    if (url.startsWith('https://cdn.example.test/')) {
      if (init?.method === 'HEAD') return new Response(null, { status: 200 });
      return new Response('ab', { status: 206, headers: { 'content-range': 'bytes 0-1/20' } });
    }
    if (url.includes('/tracks/id/stream') || url.includes('/tracks/slow/stream')) return new Response(null, { status: 302, headers: { location: streamTarget } });
    if (rejectCatalogue) return new Response(null, { status: 503 });
    return { status: 200, ok: true, json: async () => ({ data: upstream }) };
  },
  class HttpError extends Error {},
  (data) => data,
  {}
);

const clientSource = fs.readFileSync('lib/audius.ts', 'utf8');
const js = ts.transpileModule(clientSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const requests = [];
const moduleObject = { exports: {} };
new Function('module', 'exports', 'require', js)(moduleObject, moduleObject.exports, (name) => {
  if (name === './api') return { apiRequest: async (path) => { requests.push(path); return { tracks: [{ id: 'id' }] }; } };
  if (name === '@react-native-async-storage/async-storage') return { default: { getItem: async () => null, setItem: async () => {} } };
  if (name === './config') return { API_BASE_URL: 'https://example.test' };
  throw new Error(name);
});

(async () => {
  const env = { AUDIUS_API_KEY: 'synthetic' };
  const response = await worker.musicTrending(new Request('https://example.test/api/music/trending?genre=R%26B%2FSoul&offset=25&limit=25'), env);
  assert.equal(calls[0].url.searchParams.get('genre'), 'R&B/Soul');
  assert.equal(calls[0].url.searchParams.get('offset'), '25');
  assert.equal(calls[0].init.headers['x-api-key'], 'synthetic');
  assert.deepEqual(response.tracks[0], { id: 'track-1', name: 'Song', artist: 'Artist', artworkUrl: null, duration: 123 });

  await worker.musicTrending(new Request('https://example.test/api/music/trending'), env);
  assert.equal(calls[1].url.searchParams.has('genre'), false);
  assert.equal(calls[1].url.searchParams.get('offset'), '0');

  await worker.musicTrackSearch(new Request('https://example.test/api/music/tracks/search?q=K-pop&offset=25'), env);
  assert.equal(calls[2].url.searchParams.get('query'), 'K-pop');
  assert.equal(calls[2].url.searchParams.get('offset'), '25');
  const empty = await worker.musicTrackSearch(new Request('https://example.test/api/music/tracks/search?q='), env);
  assert.deepEqual(empty.tracks, []);
  assert.equal(calls.length, 3);

  await worker.musicTrending(new Request('https://example.test/api/music/trending?offset=-1'), env);
  assert.equal(calls.length, 3, 'clamped zero should reuse the canonical trending page');
  await worker.musicTrackSearch(new Request('https://example.test/api/music/tracks/search?q=Jazz&offset=999999'), env);
  assert.equal(calls[3].url.searchParams.get('offset'), '10000');

  const query = new Request('https://example.test/api/music/tracks/search?q=ambient');
  await Promise.all([worker.musicTrackSearch(query, env), worker.musicTrackSearch(query, env)]);
  assert.equal(calls.length, 5, 'simultaneous cache misses should share the upstream request');

  rejectCatalogue = true;
  const retry = new Request('https://example.test/api/music/tracks/search?q=blues');
  await assert.rejects(worker.musicTrackSearch(retry, env));
  rejectCatalogue = false;
  const afterFailure = calls.length;
  assert.equal((await worker.musicTrackSearch(retry, env)).tracks.length, 1);
  assert.equal(calls.length, afterFailure + 1, 'provider failures must not poison the cache');

  const stream = new Request('https://example.test/api/music/tracks/id/stream', { headers: { Range: 'bytes=0-1' } });
  const first = await worker.musicTrackStream(stream, env, { id: 'id' });
  assert.equal(first.status, 302, 'the player is sent to the audio CDN');
  assert.equal(first.headers.get('location'), streamTarget);
  assert.equal(calls.at(-1).init.headers['x-api-key'], 'synthetic');
  const beforeReplay = calls.length;
  const replay = await worker.musicTrackStream(stream, env, { id: 'id' });
  assert.equal(replay.status, 302);
  assert.equal(replay.headers.get('location'), streamTarget);
  assert.equal(calls.length, beforeReplay + 1, 'a replay only probes the audio CDN with HEAD');
  assert.equal(calls.at(-1).init.method, 'HEAD');

  expiredTarget = streamTarget;
  streamTarget = 'https://cdn.example.test/audio-2';
  const beforeRefresh = calls.length;
  const refreshed = await worker.musicTrackStream(stream, env, { id: 'id' });
  assert.equal(refreshed.status, 302, 'resolve a new location when the old one expires');
  assert.equal(refreshed.headers.get('location'), streamTarget);
  assert.equal(calls.length, beforeRefresh + 2, 'the expired HEAD probe is followed by one gateway call');
  assert.equal(calls.at(-1).url.href, 'https://api.audius.co/v1/tracks/id/stream');

  // A hanging keyed gateway must not hold playback for several seconds.
  stallKeyedGateway = true;
  const startedAt = Date.now();
  const fallback = await worker.musicTrackStream(new Request('https://example.test/api/music/tracks/slow/stream'), env, { id: 'slow' });
  stallKeyedGateway = false;
  assert.equal(fallback.status, 302, 'public gateway resolves the stream after the keyed gateway times out');
  assert.equal(fallback.headers.get('location'), streamTarget);
  assert.ok(Date.now() - startedAt < 4000, 'a stalled gateway falls back in about 2 seconds');
  assert.ok(calls.some((call) => call.url.hostname === 'discoveryprovider.audius.co'), 'the public discovery gateway is tried');

  const client = moduleObject.exports;
  await Promise.all([client.getTrendingAudiusTracks('R&B/Soul', 25), client.getTrendingAudiusTracks('R&B/Soul', 25)]);
  await client.getTrendingAudiusTracks('R&B/Soul', 25);
  await client.searchAudiusTracks('  K-pop  ', 50);
  assert.equal(requests[0], '/api/music/trending?limit=25&offset=25&genre=R%26B%2FSoul');
  assert.equal(requests[1], '/api/music/tracks/search?q=K-pop&limit=25&offset=50');
  assert.deepEqual(await client.searchAudiusTracks('  '), []);
  assert.equal(requests.length, 2);
  assert.equal(client.getAudiusStreamUrl('id/1'), 'https://example.test/api/music/tracks/id%2F1/stream');

  // AI character sounds and Audius tracks share the first page in one list.
  const aiRows = Array.from({ length: 20 }, (_, index) => ({
    id: `ai-${index}`, audio_title: '', audio_artist: '', duration_ms: 5000, username: 'ai_artist',
  }));
  const audiusRows = Array.from({ length: 5 }, (_, index) => ({
    id: `audius-${index}`, title: `Song ${index}`, duration: 100, user: { name: 'Artist' },
  }));
  const mergeWorker = new Function('fetch', 'HttpError', 'json', 'CORS', 'all', `${source.slice(start, end)}
    return { musicTrending, musicTrackSearch };`)(
    async () => ({ status: 200, ok: true, json: async () => ({ data: audiusRows }) }),
    class HttpError extends Error {},
    (data) => data,
    {},
    async (env, sql) => (sql.includes('p.audio_title') ? aiRows : [])
  );
  const mergeEnv = { AUDIUS_API_KEY: 'synthetic', DB: {} };
  const mergedTrending = await mergeWorker.musicTrending(new Request('https://example.test/api/music/trending?limit=6'), mergeEnv);
  assert.deepEqual(mergedTrending.tracks.map((track) => track.id), [
    'audius-0', 'audio-original-ai-0', 'audius-1', 'audio-original-ai-1', 'audius-2', 'audio-original-ai-2',
  ]);
  const mergedSearch = await mergeWorker.musicTrackSearch(new Request('https://example.test/api/music/tracks/search?q=love&limit=4'), mergeEnv);
  assert.deepEqual(mergedSearch.tracks.map((track) => track.id), [
    'audius-0', 'audio-original-ai-0', 'audius-1', 'audio-original-ai-1',
  ]);
  const laterPage = await mergeWorker.musicTrending(new Request('https://example.test/api/music/trending?limit=4&offset=25'), mergeEnv);
  assert.equal(laterPage.tracks.every((track) => track.id.startsWith('audius-')), true, 'later pages must not repeat AI tracks');
  console.log('Music catalogue proxy and client checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
