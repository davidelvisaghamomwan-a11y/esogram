import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  AI_CHARACTER_SCHEMA, aiCharacterRoutes, ensureAiCharacterPhotoColumns,
  publishDueAiCharacterPosts, refreshAiCharacterStories, syncConnectedAiCharacterInstagram, syncConnectedAiCharacters,
} from '../worker/src/ai-characters.js';

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// The hand-written schema and the bootstrap schema must describe the same tables.
const completeSchema = new DatabaseSync(':memory:');
completeSchema.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
const bootstrapSchema = new DatabaseSync(':memory:');
for (const sql of AI_CHARACTER_SCHEMA) bootstrapSchema.exec(sql);
for (const table of ['ai_characters', 'ai_character_instagram_seen']) {
  const statement = `SELECT sql FROM sqlite_master WHERE name='${table}'`;
  assert.equal(completeSchema.prepare(statement).get().sql, bootstrapSchema.prepare(statement).get().sql, `${table} schema matches`);
}

// Older databases get the connection and story columns through the migration.
const legacy = new DatabaseSync(':memory:');
legacy.exec('CREATE TABLE users (id TEXT PRIMARY KEY); CREATE TABLE ai_characters (id TEXT PRIMARY KEY); CREATE TABLE ai_character_posts (id TEXT PRIMARY KEY); CREATE TABLE ai_character_scheduled_posts (id TEXT PRIMARY KEY)');
await ensureAiCharacterPhotoColumns({ DB: { prepare: (sql) => ({ run: async () => legacy.exec(sql) }) } });
const legacyColumns = legacy.prepare('PRAGMA table_info(ai_characters)').all().map((column) => column.name);
for (const column of ['instagram_username', 'instagram_checked_at', 'instagram_last_error', 'instagram_auto_sync', 'story_post_id', 'instagram_sync_lock', 'instagram_sync_lock_until']) {
  assert.ok(legacyColumns.includes(column), `legacy ai_characters gets ${column}`);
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
const env = {
  SERPAPI_API_KEY: 'test-key',
  APIFY_TOKEN: 'test-token',
  CLOUDFLARE_STREAM_API_TOKEN: 'stream-test-token',
  CLOUDFLARE_ACCOUNT_ID: 'acct-test',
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
      try {
        const result = statements.map((statement) => statement.run());
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  },
  FILES: {
    async put(key, bytes, options) { objects.set(key, { bytes, type: options.httpMetadata.contentType }); },
    async get(key) { return objects.get(key) ?? null; },
    async delete(key) { objects.delete(key); },
  },
};

const NOW = '2026-12-12T00:00:00.000Z';
const at = (minutes) => new Date(Date.parse(NOW) + minutes * 60_000).toISOString();

const serpPhoto = {
  id: 'photo-1', shortcode: 'PHOTO1', is_video: false, product_type: 'feed',
  display_url: 'https://cdn.test/photo-1.jpg', media_captions: ['First photo caption'], taken_at: '2026-12-11T09:00:00.000Z',
};
const serpReel = {
  id: 'reel-1', shortcode: 'REEL1', is_video: true, product_type: 'clips',
  display_url: 'https://cdn.test/photo-reel1-fallback.jpg', taken_at: '2026-12-11T10:00:00.000Z',
};
const serpMissing = {
  id: 'missing-1', shortcode: 'MISSING1', is_video: false, product_type: 'feed',
  display_url: 'https://cdn.test/missing-1.jpg', media_captions: ['Gone'], taken_at: '2026-12-11T08:00:00.000Z',
};
const serpNew = {
  id: 'new-1', shortcode: 'NEWPHOTO', is_video: false, product_type: 'feed',
  display_url: 'https://cdn.test/photo-new.jpg', media_captions: ['Brand new post'], taken_at: '2026-12-11T23:00:00.000Z',
};
let serpPosts = [serpPhoto, serpReel, serpMissing];
const apifyReel = {
  id: 'reel-1', shortCode: 'REEL1', type: 'Video', productType: 'clips', url: 'https://www.instagram.com/reel/REEL1/',
  videoUrl: 'https://cdn.test/video-reel1.mp4', displayUrl: 'https://cdn.test/photo-reel1-poster.jpg',
  timestamp: '2026-12-11T10:00:00.000Z', caption: 'Reel caption',
};
const providerCalls = { serp: 0, apify: 0, apifyLimit: 0, apifyUsername: '' };
// When set, the next SerpAPI call waits until the test releases it, so a
// second sync can start while the first one is still in flight.
let serpHold = null;
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url);
  if (href.startsWith('https://serpapi.com/search.json')) {
    providerCalls.serp += 1;
    if (serpHold) { const wait = serpHold; serpHold = null; await wait; }
    const profile = new URL(href).searchParams.get('profile_id');
    return Response.json({
      profile_results: { username: profile, full_name: 'Studio One', is_private: false, posts: serpPosts },
      serpapi_pagination: {},
    });
  }
  if (href.startsWith('https://api.apify.com/')) {
    providerCalls.apify += 1;
    const body = JSON.parse(init.body ?? '{}');
    providerCalls.apifyLimit = body.resultsLimit;
    providerCalls.apifyUsername = String(body.directUrls?.[0] ?? '');
    return Response.json([apifyReel]);
  }
  if (href.startsWith('https://api.cloudflare.com/client/v4/accounts/acct-test/stream')) {
    // Cloudflare Stream returns an encoded MP4 for every imported video.
    const path = new URL(href).pathname.replace('/client/v4/accounts/acct-test/stream', '');
    const uid = 'a'.repeat(32);
    if (init?.method === 'DELETE') return Response.json({ success: true, result: {} });
    if (path === '/copy' || path === `/${uid}`) return Response.json({ success: true, result: { uid, readyToStream: true } });
    if (path === `/${uid}/downloads/default`) return Response.json({ success: true, result: { default: { status: 'ready', url: 'https://stream.test/encoded.mp4' } } });
    throw new Error(`unexpected Stream call ${init?.method ?? 'GET'} ${path}`);
  }
  if (href.startsWith('https://stream.test/')) {
    return new Response(Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]), { headers: { 'content-type': 'video/mp4' } });
  }
  if (href.startsWith('https://cdn.test/photo-')) {
    return new Response(Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]), { headers: { 'content-type': 'image/jpeg' } });
  }
  if (href.startsWith('https://cdn.test/video-')) {
    return new Response(Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]), { headers: { 'content-type': 'video/mp4' } });
  }
  return new Response('missing', { status: 404 });
};

try {
  const insertCharacter = db.prepare(`INSERT INTO ai_characters (id, handle, name, bio, active, created_at, instagram_username, instagram_connected_at, instagram_auto_sync)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertCharacter.run('linked', 'linked', 'Linked', 'Copies a public Instagram profile.', 1, '2026-12-01T00:00:00.000Z', 'studio_one', '2026-12-11T00:00:00.000Z', 1);
  insertCharacter.run('storychar', 'storychar', 'Story Char', 'Posts stories every 2 days.', 1, '2026-12-01T00:00:00.000Z', null, null, 1);
  insertCharacter.run('pausedchar', 'pausedchar', 'Paused Char', 'Paused characters stay quiet.', 0, '2026-12-01T00:00:00.000Z', null, null, 1);
  insertCharacter.run('plainchar', 'plainchar', 'Plain Char', 'No media posts yet.', 1, '2026-12-01T00:00:00.000Z', null, null, 1);
  insertCharacter.run('brokenchar', 'brokenchar', 'Broken Char', 'Invalid media must not become a story.', 1, '2026-12-01T00:00:00.000Z', null, null, 1);
  insertCharacter.run('routechar', 'routechar', 'Route Char', 'Connects from the admin screen.', 1, '2026-12-01T00:00:00.000Z', null, null, 1);

  // ---- Instagram auto-sync -------------------------------------------------
  const first = await syncConnectedAiCharacters(env, NOW, HttpError, { limit: 2 });
  assert.deepEqual(first, { checked: 1, imported: 2, failed: 0 });
  assert.equal(providerCalls.serp, 1);
  assert.equal(providerCalls.apify, 1, 'Apify runs only because the page holds new posts');
  assert.equal(providerCalls.apifyLimit, 30);
  assert.match(providerCalls.apifyUsername, /instagram\.com\/studio_one\/$/);
  const staged = db.prepare("SELECT id, body, media_key, poster_key, media_type, source_post_id, source_position, scheduled_at, created_at, source_published_at FROM ai_character_scheduled_posts WHERE character_id='linked' ORDER BY source_position").all();
  assert.deepEqual(staged.map((post) => post.source_post_id), ['reel-1', 'photo-1']);
  assert.equal(staged.find((post) => post.source_post_id === 'reel-1').media_type, 'video');
  assert.ok(staged.find((post) => post.source_post_id === 'reel-1').poster_key);
  assert.equal(staged.find((post) => post.source_post_id === 'photo-1').body, 'First photo caption');
  assert.equal(staged[0].created_at, NOW);
  assert.equal(staged[0].source_published_at, '2026-12-11T10:00:00.000Z');
  assert.deepEqual([...new Set(staged.map((post) => post.scheduled_at.slice(0, 10)))].sort(), ['2026-12-12', '2026-12-13'], 'one post per day in fetched order');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id='linked'").get().n, 0, 'auto-fetched posts wait for their publish day');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id='linked'").get().n, 0);
  const seen = db.prepare("SELECT shortcode, status FROM ai_character_instagram_seen WHERE character_id='linked' ORDER BY shortcode").all()
    .map((row) => ({ shortcode: row.shortcode, status: row.status }));
  assert.deepEqual(seen, [
    { shortcode: 'MISSING1', status: 'unavailable' },
    { shortcode: 'PHOTO1', status: 'imported' },
    { shortcode: 'REEL1', status: 'imported' },
  ]);
  const linked = () => db.prepare("SELECT * FROM ai_characters WHERE id='linked'").get();
  assert.equal(linked().instagram_checked_at, NOW);
  assert.equal(linked().instagram_last_synced_at, NOW);
  assert.equal(linked().instagram_last_error, null);

  // Inside the 60-minute interval the connected profile is not checked again.
  assert.deepEqual(await syncConnectedAiCharacters(env, at(59), HttpError), { checked: 0, imported: 0, failed: 0 });
  assert.equal(providerCalls.serp, 1);

  // After the interval the profile is checked, but known shortcodes cause no Apify call and no duplicates.
  assert.deepEqual(await syncConnectedAiCharacters(env, at(61), HttpError), { checked: 1, imported: 0, failed: 0 });
  assert.equal(providerCalls.serp, 2);
  assert.equal(providerCalls.apify, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='linked'").get().n, 2);

  // A new public post on Instagram arrives on the next check.
  serpPosts = [serpNew, ...serpPosts];
  assert.deepEqual(await syncConnectedAiCharacters(env, at(122), HttpError), { checked: 1, imported: 1, failed: 0 });
  assert.equal(providerCalls.serp, 3);
  assert.equal(providerCalls.apify, 2);
  const newest = db.prepare("SELECT body, scheduled_at, created_at, source_published_at FROM ai_character_scheduled_posts WHERE character_id='linked' AND source_post_id='new-1'").get();
  assert.equal(newest.body, 'Brand new post');
  assert.equal(newest.scheduled_at.slice(0, 10), '2026-12-14', 'extra posts queue on the next open day');
  assert.equal(newest.created_at, at(122));
  assert.equal(newest.source_published_at, '2026-12-11T23:00:00.000Z', 'original source date is kept');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_instagram_seen WHERE character_id='linked'").get().n, 4);

  // A provider failure is stored for the admin screen and does not stop other work.
  const savedKey = env.SERPAPI_API_KEY;
  const savedApifyToken = env.APIFY_TOKEN;
  delete env.SERPAPI_API_KEY;
  delete env.APIFY_TOKEN;
  assert.deepEqual(await syncConnectedAiCharacters(env, at(183), HttpError), { checked: 0, imported: 0, failed: 1 });
  assert.match(linked().instagram_last_error, /not configured|no provider|unavailable/i);
  env.SERPAPI_API_KEY = savedKey;
  env.APIFY_TOKEN = savedApifyToken;
  serpPosts = [serpPhoto, serpReel, serpMissing];

  const json = (data, status = 200) => Response.json(data, { status });
  db.prepare(`INSERT INTO users (id,username,email,verified_email,email_verified,firebase_uid,created_at)
    VALUES ('admin','fixture_admin','admin-fixture@example.test','admin-fixture@example.test',1,'fixture-firebase',?)`).run(NOW);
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

  // ---- Two syncs for the same character never overlap ---------------------
  const racePost = {
    id: 'race-1', shortcode: 'RACE1', is_video: false, product_type: 'feed',
    display_url: 'https://cdn.test/photo-race.jpg', media_captions: ['Race post'], taken_at: '2026-12-12T01:00:00.000Z',
  };
  // The provider repeats the same shortcode on its page: it must import once.
  serpPosts = [racePost, { ...racePost }, serpPhoto, serpReel, serpMissing];
  const beforeRace = { serp: providerCalls.serp, apify: providerCalls.apify };
  let releaseSerp;
  serpHold = new Promise((resolve) => { releaseSerp = resolve; });
  const slowSync = syncConnectedAiCharacterInstagram(env, linked(), at(200), HttpError);
  while (serpHold) await new Promise((resolve) => setTimeout(resolve, 0));
  const held = db.prepare("SELECT instagram_sync_lock, instagram_sync_lock_until FROM ai_characters WHERE id='linked'").get();
  assert.ok(held.instagram_sync_lock, 'the running sync holds the per-character lock');
  assert.equal(held.instagram_sync_lock_until, new Date(Date.parse(at(200)) + 15 * 60_000).toISOString());
  // A second sync for the same character starts while the first one waits on SerpAPI.
  const overlapping = await syncConnectedAiCharacterInstagram(env, linked(), at(200), HttpError);
  assert.equal(overlapping.alreadyRunning, true, 'the overlapping sync does not run');
  assert.equal(overlapping.imported, 0);
  assert.equal(providerCalls.serp, beforeRace.serp + 1, 'the overlapping sync makes no SerpAPI call');
  assert.equal(providerCalls.apify, beforeRace.apify, 'the overlapping sync makes no Apify call');
  const busyRoute = await call('POST', 'admin/ai-characters/linked/instagram/sync');
  assert.equal(busyRoute.status, 409);
  assert.equal(busyRoute.error, 'instagram_sync_running');
  // The cron tick leaves the locked character alone and counts no failure.
  assert.deepEqual(await syncConnectedAiCharacters(env, at(200), HttpError, { intervalMinutes: 5 }), { checked: 0, imported: 0, failed: 0 });
  assert.equal(providerCalls.serp, beforeRace.serp + 1, 'neither the route nor the cron calls SerpAPI while locked');
  releaseSerp();
  const firstResult = await slowSync;
  assert.equal(firstResult.imported, 1, 'the running sync imports the new post once');
  assert.equal(firstResult.alreadyRunning, undefined);
  assert.equal(providerCalls.serp, beforeRace.serp + 1);
  assert.equal(providerCalls.apify, beforeRace.apify + 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='linked' AND source_post_id='race-1'").get().n, 1, 'no duplicate scheduled post');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='linked' AND source_shortcode='RACE1'").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id='linked' AND caption='Race post'").get().n, 0, 'queued post is not public yet');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='linked'").get().n, 4);
  assert.equal(db.prepare("SELECT scheduled_at FROM ai_character_scheduled_posts WHERE character_id='linked' AND source_post_id='race-1'").get().scheduled_at.slice(0, 10), '2026-12-15');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_instagram_seen WHERE character_id='linked' AND shortcode='RACE1'").get().n, 1);
  const released = db.prepare("SELECT instagram_sync_lock, instagram_sync_lock_until FROM ai_characters WHERE id='linked'").get();
  assert.equal(released.instagram_sync_lock, null, 'the lock is released after the sync');
  assert.equal(released.instagram_sync_lock_until, null);
  assert.equal(linked().instagram_checked_at, at(200));

  // After the release the same page runs again and imports nothing new.
  const again = await syncConnectedAiCharacterInstagram(env, linked(), at(210), HttpError);
  assert.equal(again.imported, 0);
  assert.equal(again.alreadyRunning, undefined);
  assert.equal(providerCalls.serp, beforeRace.serp + 2);
  assert.equal(providerCalls.apify, beforeRace.apify + 1, 'known shortcodes cause no Apify call');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='linked'").get().n, 4);

  // A lock left behind by a stopped Worker expires and does not block the next sync.
  db.prepare("UPDATE ai_characters SET instagram_sync_lock='stale', instagram_sync_lock_until=? WHERE id='linked'").run(at(210));
  const afterExpiry = await syncConnectedAiCharacterInstagram(env, linked(), at(211), HttpError);
  assert.equal(afterExpiry.alreadyRunning, undefined, 'an expired lock does not block a new sync');
  assert.equal(db.prepare("SELECT instagram_sync_lock FROM ai_characters WHERE id='linked'").get().instagram_sync_lock, null, 'the expired lock is replaced and released');
  serpPosts = [serpPhoto, serpReel, serpMissing];

  // ---- Stories: one per character in a 2-day window, videos preferred ----
  const insertPost = db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
    VALUES (?, ?, ?, ?, NULL, 'image', ?)`);
  insertPost.run('linked-existing', 'linked', 'Linked existing', 'ai-character/imported/linked/existing.jpg', '2026-12-09T00:00:00.000Z');
  insertPost.run('story-old', 'storychar', 'Older caption', 'ai-character/imported/storychar/old.jpg', '2026-12-10T00:00:00.000Z');
  insertPost.run('story-new', 'storychar', 'Newest caption', 'ai-character/imported/storychar/new.jpg', '2026-12-11T00:00:00.000Z');
  insertPost.run('paused-post', 'pausedchar', 'Paused caption', 'ai-character/imported/pausedchar/one.jpg', '2026-12-11T00:00:00.000Z');
  insertPost.run('broken-post', 'brokenchar', 'Empty image', 'ai-character/imported/brokenchar/empty.jpg', '2026-12-11T00:00:00.000Z');

  // Story fallback only publishes real, non-empty media objects from R2.
  const validJpeg = new Uint8Array(1024);
  validJpeg.set([0xff, 0xd8, 0xff, 0xe0]);
  for (const key of [
    'ai-character/imported/storychar/old.jpg',
    'ai-character/imported/storychar/new.jpg',
    'ai-character/imported/pausedchar/one.jpg',
    'ai-character/imported/linked/existing.jpg',
  ]) objects.set(key, { bytes: validJpeg, type: 'image/jpeg' });
  objects.set('ai-character/imported/brokenchar/empty.jpg', { bytes: new Uint8Array(0), type: 'image/jpeg' });
  // Both characters with media posts get a story; the active character without posts is skipped.
  assert.deepEqual(await refreshAiCharacterStories(env, NOW), { created: 2, skipped: 3, live: 0, fallback: 2 });
  const stories = () => db.prepare("SELECT * FROM stories WHERE user_id='storychar' ORDER BY created_at").all();
  let rows = stories();
  assert.equal(rows.length, 1);
  assert.match(rows[0].media_key, /^story\/storychar\/[^/]+\.jpg$/, 'first story copies the newest post media');
  assert.equal(objects.get(rows[0].media_key)?.bytes, validJpeg);
  assert.ok(objects.has('ai-character/imported/storychar/new.jpg'), 'post cover key stays separate from the story');
  assert.equal(rows[0].media_type, 'IMAGE');
  assert.equal(rows[0].duration, 5);
  assert.equal(rows[0].caption, null, 'photo Stories do not inherit post captions');
  assert.equal(db.prepare("SELECT body FROM ai_character_posts WHERE id='story-new'").get().body, 'Newest caption');
  assert.equal(rows[0].moderation_status, 'approved');
  assert.equal(rows[0].audience, 'EVERYONE');
  assert.equal(rows[0].created_at, NOW);
  assert.equal(rows[0].expires_at, '2026-12-13T00:00:00.000Z', 'stories expire after 24 hours');
  assert.ok(db.prepare("SELECT 1 AS ok FROM users WHERE id='storychar' AND is_ai=1").get(), 'story owner has a normal user row');
  assert.equal(db.prepare('SELECT story_post_id FROM ai_characters WHERE id=?').get('storychar').story_post_id, 'story-new');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM stories WHERE user_id IN ('pausedchar','plainchar')").get().n, 0);

  // Ten hours later the story is still fresh; nothing new is created.
  assert.deepEqual(await refreshAiCharacterStories(env, at(600)), { created: 0, skipped: 5, live: 0, fallback: 0 });
  assert.equal(stories().length, 1);

  // After 2 days a new story replaces it and rotates to the next recent post.
  assert.deepEqual(await refreshAiCharacterStories(env, at(2 * 24 * 60 + 1)), { created: 2, skipped: 3, live: 0, fallback: 2 });
  rows = stories();
  assert.equal(rows.length, 2);
  assert.match(rows[1].media_key, /^story\/storychar\/[^/]+\.jpg$/);
  assert.equal(objects.get(rows[1].media_key)?.bytes, validJpeg);
  assert.equal(rows[1].expires_at, new Date(Date.parse(at(2 * 24 * 60 + 1)) + 86_400_000).toISOString());

  // A character's video Story is used when the character has video posts;
  // a picture is only used when there is no video.
  db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
    VALUES (?, ?, ?, ?, NULL, 'video', ?)`).run(
    'story-video', 'storychar', 'Caption stays on the post',
    'ai-character/imported/storychar/video.mp4', '2026-12-13T00:00:00.000Z');
  const validMp4 = new Uint8Array(1024);
  validMp4.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
  objects.set('ai-character/imported/storychar/video.mp4', { bytes: validMp4, type: 'video/mp4' });
  assert.deepEqual(await refreshAiCharacterStories(env, at(2 * 24 * 60 + 1 + 2 * 24 * 60 + 1)), { created: 2, skipped: 3, live: 0, fallback: 2 });
  rows = stories();
  assert.equal(rows.length, 3);
  assert.match(rows[2].media_key, /^story\/storychar\/[^/]+\.mp4$/);
  assert.equal(objects.get(rows[2].media_key)?.bytes, validMp4);
  assert.ok(objects.has('ai-character/imported/storychar/video.mp4'), 'post video key stays separate from the story');
  assert.equal(rows[2].media_type, 'VIDEO');
  assert.equal(rows[2].caption, null, 'video Stories do not inherit the post caption');
  assert.equal(db.prepare("SELECT body FROM ai_character_posts WHERE id='story-video'").get().body, 'Caption stays on the post');
  assert.equal(rows[0].caption, null, 'photo Stories remain without post captions');

  // ---- Admin connect, list, sync-now and disconnect routes ----------------
  const refused = await call('POST', 'admin/ai-characters/routechar/instagram', { profileUrl: 'instagram.com/studio_one', ownershipConfirmed: false });
  assert.equal(refused.status, 400);
  assert.equal(db.prepare("SELECT instagram_username FROM ai_characters WHERE id='routechar'").get().instagram_username, null);
  const connected = await call('POST', 'admin/ai-characters/routechar/instagram', { profileUrl: 'https://www.instagram.com/studio_one/', ownershipConfirmed: true });
  assert.equal(connected.status, 200);
  assert.equal(connected.character.instagram_username, 'studio_one');
  assert.equal(connected.profile.username, 'studio_one');
  const listed = await call('GET', 'admin/ai-characters');
  const listedChar = listed.characters.find((character) => character.id === 'routechar');
  assert.equal(listedChar.instagram_username, 'studio_one');
  assert.equal(listedChar.instagram_auto_sync, 1);
  assert.equal(listedChar.instagram_checked_at, null);
  const synced = await call('POST', 'admin/ai-characters/routechar/instagram/sync');
  assert.equal(synced.status, 200);
  assert.equal(synced.imported, 2);
  assert.equal(synced.skipped, 1);
  assert.ok(db.prepare("SELECT 1 AS ok FROM ai_character_scheduled_posts WHERE character_id='routechar' AND source_post_id='photo-1'").get());
  assert.equal(db.prepare("SELECT instagram_checked_at FROM ai_characters WHERE id='routechar'").get().instagram_checked_at, NOW);
  const disconnected = await call('DELETE', 'admin/ai-characters/routechar/instagram');
  assert.equal(disconnected.status, 200);
  const afterDisconnect = db.prepare("SELECT instagram_username, instagram_connected_at, instagram_last_error, instagram_auto_sync FROM ai_characters WHERE id='routechar'").get();
  assert.equal(afterDisconnect.instagram_username, null);
  assert.equal(afterDisconnect.instagram_auto_sync, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='routechar'").get().n, 2, 'disconnect keeps scheduled posts');
  const syncWithoutLink = await call('POST', 'admin/ai-characters/routechar/instagram/sync');
  assert.equal(syncWithoutLink.status, 409);

  serpPosts = Array.from({ length: 45 }, (_, i) => ({
    ...serpPhoto, id: String(i), shortcode: 'SET' + i, taken_at: at(i),
    ...(i % 2 ? { is_video: true, product_type: 'clips', video_url: 'https://cdn.test/video-test.mp4' } : {}),
  }));
  const start = await call('POST', 'admin/ai-characters/import-instagram', { profileUrl: '@sample_ai', ownershipConfirmed: true });
  assert.equal(start.status, 201);
  assert.equal(db.prepare("SELECT created_at FROM follows WHERE follower_id=? AND following_id='admin'").get(start.character.id).created_at, NOW);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ai_character_posts WHERE character_id=?').get(start.character.id).n, 0);
  assert.equal((await call('POST', 'admin/ai-characters/import-instagram', { profileUrl: '@sample_ai', ownershipConfirmed: true })).status, 409);
  assert.equal((await call('POST', 'admin/ai-characters/' + start.character.id + '/instagram/sync')).status, 409);
  let job = start.job;
  for (let i = 0; job.status === 'running' && i < 5; i++) {
    job = (await call('POST', 'admin/ai-characters/import-instagram/' + job.id + '/step')).job;
  }
  assert.equal(job.imported, 30);
  assert.equal(job.reels, 15);
  assert.equal(job.photos, 15);
  const author = start.character.id;
  const report = () => db.prepare('SELECT instagram_initial_count,instagram_watermark,instagram_new_count FROM ai_characters WHERE id=?').get(author);
  assert.equal(report().instagram_watermark, at(44));
  assert.equal(db.prepare('SELECT MIN(published_at) AS oldest FROM ai_character_posts WHERE character_id=?').get(author).oldest, at(15));
  db.prepare('INSERT INTO follows VALUES (?,?,?), (?,?,?)').run(author, 'linked', NOW, 'linked', author, NOW);
  const sync = () => call('POST', 'admin/ai-characters/' + author + '/instagram/sync');
  const fresh = { ...serpPhoto, id: 'fresh', shortcode: 'FRESH', taken_at: at(46), media_captions: ['Hello @studio_one @plainchar @outsider'] };
  serpPosts = [fresh, { ...fresh, shortcode: 'DUP' }, serpPosts[1]];
  assert.equal((await sync()).imported, 1);
  assert.equal(report().instagram_initial_count, 30);
  console.log('Import', JSON.stringify({ photos: job.photos, reels: job.reels, ...report() }));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id=? AND source_shortcode='FRESH'").get(author).n, 0, 'fetched post waits in the scheduled queue');
  await publishDueAiCharacterPosts(env, '2026-12-13T23:59:00.000Z');
  const tagged = db.prepare("SELECT p.body, t.status FROM ai_character_posts p JOIN post_tags t ON t.post_id=p.id WHERE t.user_id='linked' AND p.character_id=?").all(author);
  assert.deepEqual(tagged.map(row => ({ ...row })), [{ body: 'Hello @linked plainchar outsider', status: 'approved' }]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id='linked' AND type='tag'").get().n, 0, 'tags create no notification');
  db.prepare('INSERT INTO user_blocks VALUES (?,?)').run('linked', author);
  serpPosts = [{ ...fresh, shortcode: 'BLOCK', id: 'blocked', taken_at: at(47) }];
  assert.equal((await sync()).imported, 1);
  await publishDueAiCharacterPosts(env, '2026-12-14T23:59:00.000Z');
  assert.equal(db.prepare("SELECT body FROM ai_character_posts WHERE source_shortcode='BLOCK'").get().body, 'Hello studio_one plainchar outsider');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM post_tags WHERE tagged_by=?').get(author).n, 1);
  console.log('Tags', JSON.stringify(tagged[0]), 'Non-mutual and blocked mentions stripped; previous tag retained.');

  console.log('Instagram auto-sync, connect routes and 2-day character story checks passed');
} finally {
  globalThis.fetch = originalFetch;
}
