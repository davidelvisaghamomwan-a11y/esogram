import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { aiCharacterRoutes } from '../worker/src/ai-characters.js';

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT);
  ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
  ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE posts ADD COLUMN music_volume REAL NOT NULL DEFAULT 1;
  ALTER TABLE stories ADD COLUMN media_type TEXT NOT NULL DEFAULT 'IMAGE';
  ALTER TABLE stories ADD COLUMN poster_key TEXT;
  ALTER TABLE stories ADD COLUMN duration INTEGER NOT NULL DEFAULT 5;
  ALTER TABLE stories ADD COLUMN caption TEXT;
  ALTER TABLE stories ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
`);
const objects = new Map();
const calls = { serp: 0, apify: 0, galleryProfile: 0, galleryExtract: 0 };
let failGalleryProfile = false;
const env = {
  SERPAPI_API_KEY: 'x', APIFY_TOKEN: 'x',
  GALLERY_DL_URL: 'https://gallery.test', GALLERY_DL_TOKEN: 'token',
  DB: {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
        all() { return { results: db.prepare(sql).all(...args) }; },
        first() { return db.prepare(sql).get(...args) ?? null; },
      };
    },
    async batch(statements) {
      db.exec('BEGIN');
      try { const r = statements.map((s) => s.run()); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  },
  FILES: {
    async put(key, bytes, options) { objects.set(key, { bytes, type: options?.httpMetadata?.contentType }); },
    async get(key) { const value = objects.get(key); return value ? { body: value.bytes } : null; },
    async delete(key) { objects.delete(key); },
  },
};
const NOW = '2026-12-22T10:00:00.000Z';
const galleryPosts = [
  { shortCode: 'PHOTO1', id: '1', type: 'Image', productType: 'image', caption: 'Photo', timestamp: '2026-12-20T10:00:00.000Z', url: 'https://www.instagram.com/p/PHOTO1/', displayUrl: 'https://cdn.test/g1.jpg', images: ['https://cdn.test/g1.jpg'], childPosts: [{ type: 'image', displayUrl: 'https://cdn.test/g1.jpg' }] },
  { shortCode: 'CAR1', id: '2', type: 'Sidecar', productType: 'carousel_container', caption: 'Carousel', timestamp: '2026-12-21T10:00:00.000Z', url: 'https://www.instagram.com/p/CAR1/', displayUrl: 'https://cdn.test/g2a.jpg', images: ['https://cdn.test/g2a.jpg', 'https://cdn.test/g2b.jpg'], childPosts: [{ type: 'image', displayUrl: 'https://cdn.test/g2a.jpg' }, { type: 'image', displayUrl: 'https://cdn.test/g2b.jpg' }] },
  { shortCode: 'REEL1', id: '3', type: 'Video', productType: 'clips', caption: 'Reel', timestamp: '2026-12-22T09:00:00.000Z', url: 'https://www.instagram.com/reel/REEL1/', displayUrl: 'https://cdn.test/g3.jpg', images: ['https://cdn.test/g3.jpg'], videoUrl: 'https://cdn.test/g3.mp4', childPosts: [{ type: 'video', videoUrl: 'https://cdn.test/g3.mp4' }] },
];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url);
  if (href.startsWith('https://serpapi.com/')) {
    calls.serp += 1;
    return Response.json({ error: 'Your account has run out of searches.' }, { status: 429 });
  }
  if (href.startsWith('https://api.apify.com/')) {
    calls.apify += 1;
    return Response.json({ error: { type: 'not-enough-usage-to-run-paid-actor' } }, { status: 402 });
  }
  if (href === 'https://gallery.test/profile') {
    calls.galleryProfile += 1;
    const body = JSON.parse(init.body);
    assert.equal(init.headers.authorization, 'Bearer token');
    assert.equal(body.username, 'sample_public');
    assert.ok(body.limit <= 30, 'profile limit is bounded for speed');
    if (failGalleryProfile) {
      return Response.json({ error: 'All extraction providers failed: gallery-dl blocked; Instaloader blocked.' }, { status: 502 });
    }
    return Response.json({
      profile: { username: 'sample_public', full_name: 'Sample Public', profile_pic_url: 'https://cdn.test/avatar.jpg', followers: 12, following: 3, is_verified: false, is_private: false },
      posts: galleryPosts, provider: 'gallery-dl',
    });
  }
  if (href === 'https://gallery.test/extract') {
    calls.galleryExtract += 1;
    return Response.json({ items: galleryPosts, count: galleryPosts.length, provider: 'gallery-dl' });
  }
  if (href === 'https://cdn.test/avatar.jpg' || href.startsWith('https://cdn.test/g') && !href.endsWith('.mp4')) {
    return new Response(Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]), { headers: { 'content-type': 'image/jpeg' } });
  }
  if (href.endsWith('.mp4')) {
    return new Response(Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]), { headers: { 'content-type': 'video/mp4' } });
  }
  return new Response('missing', { status: 404 });
};
try {
  db.prepare(`INSERT INTO users (id,username,email,verified_email,email_verified,firebase_uid,created_at)
    VALUES ('admin','fixture_admin','admin-fixture@example.test','admin-fixture@example.test',1,'fixture-firebase',?)`).run(NOW);
  const json = (data, status = 200) => Response.json(data, { status });
  const routes = aiCharacterRoutes({
    adminEmail: 'admin-fixture@example.test',
    all: async (_env, sql, ...args) => db.prepare(sql).all(...args),
    one: async (_env, sql, ...args) => db.prepare(sql).get(...args) ?? null,
    run: async (_env, sql, ...args) => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    requireAdmin: async () => ({ id: 'admin', is_admin: true }),
    requirePlatformAdmin: async () => ({ id: 'admin', is_admin: true }),
    currentUser: async () => null,
    now: () => NOW,
    json,
    HttpError,
  });
  const call = async (method, path, body) => {
    const url = `/api/${path}`;
    const route = routes.find(([verb, pattern]) => verb === method && pattern.test(url));
    assert.ok(route, `route ${method} ${path}`);
    try {
      const response = await route[2](new Request(`https://example.test${url}`, {
        method, ...(body ? { body: JSON.stringify(body) } : {}),
      }), env, route[1].exec(url).groups ?? {});
      return { status: response.status, ...await response.json() };
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      return { status: error.status, error: error.code, message: error.message };
    }
  };

  const start = await call('POST', 'admin/ai-characters/import-instagram', { profileUrl: '@sample_public', ownershipConfirmed: true });
  assert.equal(start.status, 201, JSON.stringify(start));
  assert.equal(start.resolver.galleryDl, true);
  assert.equal(start.resolver.serpApi, false);
  assert.equal(start.resolver.apify, false);
  assert.equal(calls.serp, 1, 'no extra SerpApi retry after gallery-dl succeeds');
  assert.ok(calls.apify >= 1, 'Apify tried before gallery-dl');
  assert.equal(calls.galleryProfile, 1, 'gallery-dl profile result is reused, not extracted twice');
  assert.equal(calls.galleryExtract, 0);
  let job = start.job;
  for (let i = 0; job.status === 'running' && i < 6; i += 1) {
    job = (await call('POST', `admin/ai-characters/import-instagram/${job.id}/step`)).job;
  }
  assert.equal(job.status, 'completed', JSON.stringify(job));
  assert.equal(job.photos + job.carousels + job.videos + job.reels, 3);
  assert.equal(job.carousels, 1);
  assert.ok(job.videos + job.reels === 1);
  const rows = db.prepare('SELECT source_shortcode, media_type, media_keys, poster_key FROM ai_character_posts ORDER BY source_shortcode').all();
  assert.deepEqual(rows.map((r) => r.source_shortcode).sort(), ['CAR1', 'PHOTO1', 'REEL1']);
  const carousel = rows.find((r) => r.source_shortcode === 'CAR1');
  assert.equal(JSON.parse(carousel.media_keys).length, 2, 'all carousel slides saved');
  const reel = rows.find((r) => r.source_shortcode === 'REEL1');
  assert.equal(reel.media_type, 'video');
  assert.ok(reel.poster_key, 'Reel keeps its poster image in R2');
  assert.ok([...objects.keys()].some((key) => key.endsWith('.mp4')), 'Reel video saved to R2');
  assert.ok([...objects.keys()].some((key) => key.includes('/avatar-')), 'avatar saved to R2');

  const again = await call('POST', 'admin/ai-characters/import-instagram', { profileUrl: '@sample_public', ownershipConfirmed: true });
  assert.equal(again.status, 201, JSON.stringify(again));
  let second = again.job;
  for (let i = 0; second.status === 'running' && i < 6; i += 1) {
    second = (await call('POST', `admin/ai-characters/import-instagram/${second.id}/step`)).job;
  }
  assert.equal(second.imported, 0, 'repeat import does not duplicate posts');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_character_posts').get().n, 3);

  // A depleted SerpApi allowance must not be queried a second time after the
  // alternate providers also fail. Preserve the extractor's actionable error.
  failGalleryProfile = true;
  const unavailable = await call('POST', 'admin/ai-characters/import-instagram', { profileUrl: '@provider_down', ownershipConfirmed: true });
  assert.equal(unavailable.status, 502);
  assert.match(unavailable.message, /All extraction providers failed/);
  assert.equal(calls.serp, 3, 'do not spend a second SerpApi search after an exhausted-quota response');
  console.log('Instagram provider fallback, quota guard, diagnostics and duplicate guard checks passed');
} finally {
  globalThis.fetch = originalFetch;
}
