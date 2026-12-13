const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const source = fs.readFileSync('worker/src/index.js', 'utf8');
const start = source.indexOf("const AUDIUS_API_BASE =");
const end = source.indexOf('/** Stream bytes', start);
assert.ok(start >= 0 && end > start);
const calls = [];
const upstream = [{ id: 'track-1', title: 'Song', user: { name: 'Artist' }, duration: 123 }];
const worker = new Function('fetch', 'HttpError', 'json', `${source.slice(start, end)}
  return { musicTrending, musicTrackSearch };`)(
  async (url, init) => {
    calls.push({ url: new URL(url), init });
    return { status: 200, ok: true, json: async () => ({ data: upstream }) };
  },
  class HttpError extends Error {},
  (data) => data
);

const clientSource = fs.readFileSync('lib/audius.ts', 'utf8');
const js = ts.transpileModule(clientSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const requests = [];
const moduleObject = { exports: {} };
new Function('module', 'exports', 'require', js)(moduleObject, moduleObject.exports, (name) => {
  if (name === './api') return { apiRequest: async (path) => { requests.push(path); return { tracks: [{ id: 'id' }] }; } };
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
  assert.equal(calls[3].url.searchParams.get('offset'), '0');
  await worker.musicTrackSearch(new Request('https://example.test/api/music/tracks/search?q=Jazz&offset=999999'), env);
  assert.equal(calls[4].url.searchParams.get('offset'), '10000');

  const client = moduleObject.exports;
  await client.getTrendingAudiusTracks('R&B/Soul', 25);
  await client.searchAudiusTracks('  K-pop  ', 50);
  assert.equal(requests[0], '/api/music/trending?limit=25&offset=25&genre=R%26B%2FSoul');
  assert.equal(requests[1], '/api/music/tracks/search?q=K-pop&limit=25&offset=50');
  assert.deepEqual(await client.searchAudiusTracks('  '), []);
  assert.equal(client.getAudiusStreamUrl('id/1'), 'https://example.test/api/music/tracks/id%2F1/stream');
  console.log('Music catalogue proxy and client checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
