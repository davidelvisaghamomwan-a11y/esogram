import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/src/index.js';

const sqlite = new DatabaseSync(':memory:');
function prepare(sql) {
  let args = [];
  return {
    sql,
    bind(...values) { args = values; return this; },
    async run() { const value = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(value.changes) } }; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
  };
}
const assets = [];
const env = {
  DB: { prepare, async batch(statements) { return Promise.all(statements.map(statement => statement.sql.startsWith('PRAGMA') ? statement.all() : statement.run())); } },
  FILES: { async get() { return null; } },
  ASSETS: { async fetch(request) { assets.push(new URL(request.url).pathname); return new Response('synthetic web asset', { headers: { 'content-type': 'text/html' } }); } },
};
const ctx = { waitUntil() {} };
const call = (origin, path, method = 'GET') => worker.fetch(new Request(`${origin}${path}`, { method }), env, ctx);
for (const origin of ['https://esogram.com', 'https://www.esogram.com']) {
  for (const [path, method] of [['/', 'GET'], ['/post/123', 'GET'], ['/.well-known/assetlinks.json', 'GET'], ['/', 'HEAD']]) {
    let result = await call(origin, path, method);
    if (origin === 'https://www.esogram.com') {
      assert.equal(result.status, 301);
      assert.equal(result.headers.get('location'), 'https://esogram.com' + path);
      result = await call('https://esogram.com', path, method);
    }
    assert.equal(result.status, 200, `${origin}${path} is served by assets`);
    assert.equal(await result.text(), 'synthetic web asset');
  }
  const before = assets.length;
  const health = await call(origin, '/api/health');
  assert.equal(health.status, 200, 'API health still reaches the Worker');
  assert.equal((await health.json()).service, 'esogram-api');
  const unknownApi = await call(origin, '/api/unknown');
  assert.equal(unknownApi.status, 404, 'unknown API paths do not receive website HTML');
  const missingMedia = await call(origin, '/media/unknown');
  assert.notEqual(missingMedia.status, 200, 'missing media does not receive website HTML');
  const post = await call(origin, '/', 'POST');
  assert.equal(post.status, 404, 'non-GET website requests retain API behavior');
  assert.equal(assets.length, before, 'API and media bypass static assets');
}
const before = assets.length;
const oldOrigin = await call('https://esogram-api.example.workers.dev', '/');
assert.equal(oldOrigin.status, 404, 'other Worker domains keep the old root behavior');
assert.equal(assets.length, before);
console.log('Domain Worker: website assets, API/media separation, and existing origin passed');
