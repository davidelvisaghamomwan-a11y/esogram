import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  aiCharacterRoutes, publishDueAiCharacterPosts, syncConnectedAiCharacterInstagram,
  syncConnectedAiCharacters,
} from '../worker/src/ai-characters.js';

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const NOW = '2026-12-12T00:00:00.000Z';
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
  ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE posts ADD COLUMN music_volume REAL NOT NULL DEFAULT 1;
`);

const objects = new Map();
const env = {
  SERPAPI_API_KEY: 'test-key',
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

const insertCharacter = db.prepare(`INSERT INTO ai_characters
  (id, handle, name, bio, active, created_at, instagram_username, instagram_connected_at, instagram_auto_sync)
  VALUES (?, ?, ?, ?, 1, ?, ?, ?, 1)`);
insertCharacter.run('aurora', 'aurora', 'Aurora', 'Sky watch.', '2026-12-01T00:00:00.000Z', 'aurora_ig', '2026-12-11T00:00:00.000Z');
insertCharacter.run('bella', 'bella', 'Bella', 'City walks.', '2026-12-01T00:00:00.000Z', 'bella_ig', '2026-12-11T00:00:00.000Z');

const serpAurora1 = {
  id: 'a1', shortcode: 'A1', is_video: false, product_type: 'feed',
  display_url: 'https://cdn.test/a1.jpg', media_captions: ['Aurora photo one'], taken_at: '2026-12-11T09:00:00.000Z',
};
const serpAurora2 = {
  id: 'a2', shortcode: 'A2', is_video: true, product_type: 'clips',
  display_url: 'https://cdn.test/a2.jpg', video_url: 'https://cdn.test/a2.mp4', media_captions: ['Aurora reel two'], taken_at: '2026-12-11T10:00:00.000Z',
};
const serpAurora3 = {
  id: 'a3', shortcode: 'A3', is_video: false, product_type: 'feed',
  display_url: 'https://cdn.test/a3.jpg', media_captions: ['Aurora photo three'], taken_at: '2026-12-11T11:00:00.000Z',
};
const serpBella1 = {
  id: 'b1', shortcode: 'B1', is_video: false, product_type: 'feed',
  display_url: 'https://cdn.test/b1.jpg', media_captions: ['Bella photo one'], taken_at: '2026-12-11T12:00:00.000Z',
};
const serpBella2 = {
  id: 'b2', shortcode: 'B2', is_video: false, product_type: 'feed',
  display_url: 'https://cdn.test/b2.jpg', media_captions: ['Bella photo two'], taken_at: '2026-12-12T09:00:00.000Z',
};
let auroraPosts = [serpAurora1, serpAurora2, serpAurora3];
let bellaPosts = [serpBella1];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const href = String(url);
  if (href.startsWith('https://serpapi.com/search.json')) {
    const profile = new URL(href).searchParams.get('profile_id');
    return Response.json({
      profile_results: {
        username: profile, full_name: profile, is_private: false,
        posts: profile === 'aurora_ig' ? auroraPosts : bellaPosts,
      },
      serpapi_pagination: {},
    });
  }
  if (href.startsWith('https://cdn.test/') && href.endsWith('.mp4')) {
    return new Response(Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112]), { headers: { 'content-type': 'video/mp4' } });
  }
  if (href.startsWith('https://cdn.test/') && href.endsWith('.jpg')) {
    return new Response(Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70]), { headers: { 'content-type': 'image/jpeg' } });
  }
  return new Response('missing', { status: 404 });
};

const json = (data, status = 200) => Response.json(data, { status });
const routes = aiCharacterRoutes({
  all: async (_env, sql, ...args) => db.prepare(sql).all(...args),
  one: async (_env, sql, ...args) => db.prepare(sql).get(...args) ?? null,
  run: async (_env, sql, ...args) => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  requireAdmin: async () => ({ id: 'admin', is_admin: true }),
  requirePlatformAdmin: async () => ({ id: 'admin', is_admin: true }),
  currentUser: async () => null,
  now: () => NOW,
  generateText: async () => '',
  json,
  HttpError,
});
const call = async (method, path, query = '') => {
  const pathname = `/api/${path}`;
  const route = routes.find(([verb, pattern]) => verb === method && pattern.test(pathname));
  assert.ok(route, `route ${method} ${path}`);
  const response = await route[2](new Request(`https://example.test${pathname}${query}`, { method }), env, route[1].exec(pathname).groups ?? {});
  return { status: response.status, ...await response.json() };
};

try {
  // Fetching 3 posts for one AI on the same day queues them on 3 different days.
  const firstSync = await syncConnectedAiCharacters(env, NOW, HttpError, { limit: 5 });
  assert.deepEqual(firstSync, { checked: 2, imported: 4, failed: 0 });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_character_posts').get().n, 0, 'nothing publishes before its scheduled time');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM posts').get().n, 0);

  const auroraQueued = db.prepare(`SELECT id, source_post_id, media_type, scheduled_at, created_at
    FROM ai_character_scheduled_posts WHERE character_id='aurora' AND status='pending'
    ORDER BY source_position, id`).all();
  assert.deepEqual(auroraQueued.map((post) => post.source_post_id), ['a3', 'a2', 'a1'], 'queue keeps fetched order, newest first');
  assert.deepEqual(auroraQueued.map((post) => post.scheduled_at.slice(0, 10)), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.deepEqual(auroraQueued.map((post) => post.media_type), ['image', 'video', 'image']);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='aurora' AND status='pending'").get().n, 3);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_instagram_seen WHERE character_id='aurora'").get().n, 3);

  const bellaQueued = db.prepare("SELECT scheduled_at FROM ai_character_scheduled_posts WHERE character_id='bella' AND status='pending'").get();
  assert.equal(bellaQueued.scheduled_at.slice(0, 10), '2026-12-12');
  assert.notEqual(
    auroraQueued[0].scheduled_at.slice(11, 16),
    bellaQueued.scheduled_at.slice(11, 16),
    'two characters get different publish minutes on the same day',
  );

  // The Scheduled tab API groups the queue A-Z > character with exact dates.
  const grouped = await call('GET', 'admin/ai-character-scheduled-posts', '?grouped=1');
  assert.equal(grouped.status, 200);
  assert.equal(grouped.total, 4);
  assert.deepEqual(grouped.folders.map((folder) => folder.letter), ['A', 'B']);
  const auroraFolder = grouped.folders[0].characters[0];
  assert.equal(auroraFolder.name, 'Aurora');
  assert.equal(auroraFolder.handle, 'aurora');
  assert.equal(auroraFolder.posts.length, 3);
  assert.deepEqual(auroraFolder.posts.map((post) => post.scheduled_date), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.ok(auroraFolder.posts.every((post) => post.author_name === 'Aurora' && post.character_active === 1));
  const bellaFolder = grouped.folders[1].characters[0];
  assert.equal(bellaFolder.name, 'Bella');
  assert.equal(bellaFolder.posts.length, 1);

  // Re-fetching the same page adds no duplicate.
  const refetch = await syncConnectedAiCharacterInstagram(env, db.prepare("SELECT * FROM ai_characters WHERE id='aurora'").get(), '2026-12-12T00:01:00.000Z', HttpError);
  assert.equal(refetch.imported, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='aurora'").get().n, 3);

  // Day 1 publishes only one post per character, with no approval action.
  await publishDueAiCharacterPosts(env, '2026-12-12T23:59:00.000Z');
  const day1 = db.prepare(`SELECT p.character_id, p.source_post_id, p.media_type, p.source FROM ai_character_posts p
    ORDER BY p.character_id`).all();
  assert.deepEqual(day1.map((post) => post.source_post_id), ['a3', 'b1']);
  assert.equal(day1.find((post) => post.source_post_id === 'a3').source, 'instagram');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id='aurora'").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id='aurora'").get().n, 1);

  // A second cron run on day 1 publishes no second post.
  await publishDueAiCharacterPosts(env, '2026-12-12T23:59:30.000Z');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id='aurora'").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id='bella'").get().n, 1);
  assert.deepEqual(
    db.prepare("SELECT source_post_id FROM ai_character_scheduled_posts WHERE character_id='aurora' AND status='pending' ORDER BY scheduled_at").all().map((row) => row.source_post_id),
    ['a2', 'a1'],
  );

  // A new post fetched after today's post already published goes to tomorrow.
  bellaPosts = [serpBella2, serpBella1];
  const lateSync = await syncConnectedAiCharacterInstagram(env, db.prepare("SELECT * FROM ai_characters WHERE id='bella'").get(), '2026-12-12T23:59:40.000Z', HttpError);
  assert.equal(lateSync.imported, 1);
  const bellaNew = db.prepare("SELECT scheduled_at FROM ai_character_scheduled_posts WHERE character_id='bella' AND source_post_id='b2'").get();
  assert.equal(bellaNew.scheduled_at.slice(0, 10), '2026-12-13', 'never a second post today');

  // Day 2 publishes the Reel for Aurora and the next Bella photo, again once each.
  await publishDueAiCharacterPosts(env, '2026-12-13T23:59:00.000Z');
  const auroraPublished = db.prepare(`SELECT source_post_id, media_type FROM ai_character_posts
    WHERE character_id='aurora' ORDER BY created_at`).all();
  assert.deepEqual(auroraPublished.map((row) => ({ ...row })), [
    { source_post_id: 'a3', media_type: 'image' },
    { source_post_id: 'a2', media_type: 'video' },
  ]);
  assert.equal(db.prepare("SELECT media_type FROM posts WHERE user_id='aurora' AND caption='Aurora reel two'").get().media_type, 'video');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id='bella'").get().n, 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id='aurora'").get().n, 2);

  // The character feed shows day 1 and day 2 posts in the normal grid shape.
  const feed = await call('GET', 'ai/character-posts', '?character=aurora');
  assert.equal(feed.status, 200);
  assert.equal(feed.posts.length, 2);
  assert.equal(feed.posts[0].source_post_id, 'a2');
  assert.equal(feed.posts[0].media_type, 'video');
  assert.ok(feed.posts[0].poster_url);
  assert.equal(feed.posts[1].media_type, 'image');

  // Day 3 drains the last queued post, then day 4 publishes nothing.
  await publishDueAiCharacterPosts(env, '2026-12-14T23:59:00.000Z');
  assert.deepEqual(
    db.prepare("SELECT source_post_id FROM ai_character_posts WHERE character_id='aurora' ORDER BY created_at").all().map((row) => row.source_post_id),
    ['a3', 'a2', 'a1'],
  );
  const beforeDay4 = db.prepare('SELECT COUNT(*) AS n FROM ai_character_posts').get().n;
  await publishDueAiCharacterPosts(env, '2026-12-15T23:59:00.000Z');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_character_posts').get().n, beforeDay4, 'no old post is reposted to fill an empty day');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_character_scheduled_posts').get().n, 0);

  console.log('Automatic 1-post-per-day scheduling, grouped queue and publication checks passed');
} finally {
  globalThis.fetch = originalFetch;
}
