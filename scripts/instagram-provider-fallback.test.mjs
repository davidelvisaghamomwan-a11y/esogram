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
const calls = { serp: 0, apify: 0, galleryProfile: 0, galleryExtract: 0, embed: 0 };
let providerScenario = 'success';
const background = [];
let releaseHighlights;
const pendingHighlights = new Promise((resolve) => { releaseHighlights = resolve; });
let highlightsWaiting = false;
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
    assert.ok(init.signal instanceof AbortSignal, 'SerpApi requests have an abort deadline');
    return Response.json({ error: providerScenario === 'unknown' ? 'internal detail should stay private' : 'Your account has run out of searches.' }, { status: 429 });
  }
  if (href.includes('instagram-highlights-scraper')) {
    highlightsWaiting = true;
    await pendingHighlights;
    return Response.json([]);
  }
  if (href.startsWith('https://api.apify.com/')) {
    calls.apify += 1;
    return Response.json({ error: { type: 'not-enough-usage-to-run-paid-actor' } }, { status: providerScenario === 'unknown' ? 500 : 402 });
  }
  if (href.startsWith('https://www.instagram.com/') && href.endsWith('/embed/')) {
    calls.embed += 1;
    assert.ok(init.signal instanceof AbortSignal, 'Instagram embed requests have an abort deadline');
    const userAgent = String(init.headers?.['user-agent'] ?? '');
    assert.match(userAgent, /Googlebot|facebookexternalhit/, 'embed requests use a crawler user agent');
    if (providerScenario !== 'embed') return new Response('missing', { status: 404 });
    const context = {
      username: 'sample_public',
      full_name: 'Sample Public',
      verified: true,
      followers_count: 321,
      profile_pic_url: 'https://cdn.test/avatar.jpg',
      graphql_media: [{
        shortcode_media: {
          id: 'EMBED1',
          shortcode: 'EMBED1',
          is_video: false,
          display_url: 'https://cdn.test/embed.jpg',
          taken_at_timestamp: 1798000000,
          edge_media_to_caption: { edges: [{ node: { text: 'Embedded photo' } }] },
        },
      }],
    };
    const payload = JSON.stringify({ contextJSON: JSON.stringify({ context }) });
    return new Response(`<html><script>${payload}</script></html>`, { status: 200, headers: { 'content-type': 'text/html' } });
  }
  if (href === 'https://gallery.test/profile') {
    calls.galleryProfile += 1;
    const body = JSON.parse(init.body);
    assert.equal(init.headers.authorization, 'Bearer token');
    assert.match(body.username, /^[a-z0-9._]+$/);
    assert.ok(body.limit <= 30, 'profile limit is bounded for speed');
    if (providerScenario === 'failure' || providerScenario === 'unknown') {
      return Response.json({ error: 'internal detail should stay private' }, { status: 502 });
    }
    if (providerScenario === 'embed') {
      return Response.json({ error: 'gallery-dl: Instagram login wall (session rejected or expired).', code: 'instagram_auth_failed' }, { status: 502 });
    }
    if (providerScenario === 'render502') {
      return Response.json({ error: 'gallery-dl: Instagram login wall (session rejected or expired).', code: 'instagram_auth_failed' }, { status: 502 });
    }
    if (providerScenario === 'renderprivate') {
      return Response.json({ error: 'Only public Instagram profiles can be imported.', code: 'instagram_profile_private' }, { status: 403 });
    }
    if (providerScenario === 'renderbad') {
      return new Response('not json', { status: 200, headers: { 'content-type': 'text/html' } });
    }
    return Response.json({
      profile: { username: 'sample_public', full_name: 'Sample Public', profile_pic_url: 'https://cdn.test/avatar.jpg', followers: 12, following: 3, is_verified: false, is_private: providerScenario === 'private' },
      posts: galleryPosts, provider: 'gallery-dl',
    });
  }
  if (href === 'https://gallery.test/extract') {
    calls.galleryExtract += 1;
    return Response.json({ items: galleryPosts, count: galleryPosts.length, provider: 'gallery-dl' });
  }
  if (href === 'https://cdn.test/avatar.jpg' || href === 'https://cdn.test/embed.jpg' || href.startsWith('https://cdn.test/g') && !href.endsWith('.mp4')) {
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
    inBackground: (_request, work) => { background.push(work); },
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

  const importBody = { profileUrl: '@sample_public', ownershipConfirmed: true, resumeExisting: true };
  providerScenario = 'failure';
  const failed = await call('POST', 'admin/ai-characters/import-instagram', importBody);
  assert.equal(failed.status, 502);
  assert.equal(failed.error, 'instagram_search_failed');
  assert.equal(failed.message, 'Could not import this Instagram profile. SerpApi: search quota exhausted. Apify: billing or usage limit. Gallery service: unavailable. Check provider accounts and the gallery service, then try again.');
  // A SerpApi quota error is never retried, so SerpApi is called exactly once.
  assert.equal(calls.serp, 1, 'SerpApi quota failure is not retried');
  providerScenario = 'unknown';
  const unknown = await call('POST', 'admin/ai-characters/import-instagram', importBody);
  // Provider cooldowns set by the quota and billing failures above are still active.
  assert.match(unknown.message, /SerpApi: search quota exhausted\. Gallery service: unavailable\. Apify: billing or usage limit \(cooldown active\)/);
  assert.doesNotMatch(unknown.message, /internal detail/);
  providerScenario = 'private';
  const privateProfile = await call('POST', 'admin/ai-characters/import-instagram', importBody);
  assert.equal(privateProfile.status, 403);
  assert.equal(privateProfile.error, 'instagram_profile_private');
  const configured = { SERPAPI_API_KEY: env.SERPAPI_API_KEY, APIFY_TOKEN: env.APIFY_TOKEN, GALLERY_DL_URL: env.GALLERY_DL_URL, GALLERY_DL_TOKEN: env.GALLERY_DL_TOKEN };
  delete env.SERPAPI_API_KEY; delete env.APIFY_TOKEN; delete env.GALLERY_DL_URL; delete env.GALLERY_DL_TOKEN;
  const missing = await call('POST', 'admin/ai-characters/import-instagram', importBody);
  assert.match(missing.message, /SerpApi: not configured\. Gallery service: check configuration\. Apify: billing or usage limit \(cooldown active\)/);
  Object.assign(env, configured);
  providerScenario = 'success';
  Object.keys(calls).forEach((key) => { calls[key] = 0; });

  const start = await call('POST', 'admin/ai-characters/import-instagram', {
    profileUrl: 'https://www.instagram.com/sample_public?avpt=fixture-tracking', ownershipConfirmed: true, resumeExisting: true,
  });
  assert.equal(start.status, 201, JSON.stringify(start));
  assert.equal(start.resolver.galleryDl, true);
  assert.equal(start.resolver.serpApi, false);
  assert.equal(start.resolver.apify, false);
  // SerpApi and Apify are both in cooldown from the quota and billing failures, so
  // neither is called and gallery-dl serves the import on its own.
  assert.equal(calls.serp, 0, 'SerpApi is skipped while its quota cooldown is active');
  assert.equal(calls.apify, 0, 'Apify is skipped while its billing cooldown is active');
  assert.equal(calls.galleryProfile, 1, 'gallery-dl profile result is reused, not extracted twice');
  assert.equal(calls.galleryExtract, 0);
  assert.equal(background.length, 1, 'Highlights start without delaying the import response');
  assert.ok(highlightsWaiting, 'the response arrived while the Highlights provider was still pending');
  assert.equal(db.prepare('SELECT instagram_highlights_checked_at AS checked FROM ai_characters WHERE id=?').get(start.character.id).checked, null);
  const callsBeforeResume = { ...calls };
  const resumed = await call('POST', 'admin/ai-characters/import-instagram', {
    profileUrl: '@sample_public', ownershipConfirmed: true, resumeExisting: true,
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.job.id, start.job.id, 'a lost start response is recoverable without making a new job');
  assert.deepEqual(resumed.resolver, start.resolver);
  assert.deepEqual(calls, callsBeforeResume, 'resuming does not make a new provider lookup');
  assert.equal((await call('GET', `admin/ai-characters/import-instagram/${resumed.job.id}`)).job.id, resumed.job.id);
  releaseHighlights();
  await Promise.all(background);
  assert.equal(db.prepare('SELECT instagram_highlights_last_status AS status FROM ai_characters WHERE id=?').get(start.character.id).status, 'ok');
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
  await Promise.all(background);

  const callsBeforeErrors = { ...calls };
  providerScenario = 'render502';
  const renderFailed = await call('POST', 'admin/ai-characters/import-instagram', {
    profileUrl: '@render_fail_user', ownershipConfirmed: true, resumeExisting: true,
  });
  assert.equal(renderFailed.status, 502);
  assert.equal(renderFailed.error, 'instagram_search_failed');
  assert.match(renderFailed.message, /Gallery service: Instagram login wall/);
  assert.doesNotMatch(renderFailed.message, /Bearer token/);
  assert.equal(calls.galleryProfile, callsBeforeErrors.galleryProfile + 1, 'Render 502 is preserved as a gallery failure');

  providerScenario = 'renderprivate';
  const renderPrivate = await call('POST', 'admin/ai-characters/import-instagram', {
    profileUrl: '@render_private_user', ownershipConfirmed: true, resumeExisting: true,
  });
  assert.equal(renderPrivate.status, 403);
  assert.equal(renderPrivate.error, 'instagram_profile_private');

  providerScenario = 'renderbad';
  const renderMalformed = await call('POST', 'admin/ai-characters/import-instagram', {
    profileUrl: '@render_bad_user', ownershipConfirmed: true, resumeExisting: true,
  });
  assert.equal(renderMalformed.status, 502);
  assert.match(renderMalformed.message, /Gallery service: invalid response/);
  providerScenario = 'embed';
  Object.keys(calls).forEach((key) => { calls[key] = 0; });
  const embedStart = await call('POST', 'admin/ai-characters/import-instagram', {
    profileUrl: '@sample_public', ownershipConfirmed: true, resumeExisting: true,
  });
  assert.equal(embedStart.status, 201, JSON.stringify(embedStart));
  assert.equal(embedStart.resolver.publicEmbed, true);
  assert.equal(embedStart.resolver.serpApi, false);
  assert.equal(embedStart.resolver.galleryDl, true, 'media resolution continues after public embed supplies profile metadata');
  assert.equal(calls.embed, 1, 'public embed fallback is used when providers fail');
  assert.equal(calls.galleryExtract, 1, 'gallery media extraction is still attempted after public embed succeeds');
  let embedJob = embedStart.job;
  for (let i = 0; embedJob.status === 'running' && i < 6; i += 1) {
    embedJob = (await call('POST', `admin/ai-characters/import-instagram/${embedJob.id}/step`)).job;
  }
  assert.equal(embedJob.status, 'completed', JSON.stringify(embedJob));
  assert.equal(embedJob.photos, 1);
  assert.equal(db.prepare("SELECT source_shortcode FROM ai_character_posts WHERE source_shortcode='EMBED1'").get()?.source_shortcode, 'EMBED1');
  await Promise.all(background);
  console.log('Instagram provider fallback, media save, and duplicate guard checks passed');
} finally {
  globalThis.fetch = originalFetch;
}
