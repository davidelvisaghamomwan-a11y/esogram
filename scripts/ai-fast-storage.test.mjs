/**
 * Fast AI media storage checks on the Worker code:
 * pre-uploaded keys + variants, mirrored posts, CDN URLs, scheduled posts,
 * video thumbnail/quality URLs, validation and migrations.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  AI_CHARACTER_SCHEMA,
  aiCharacterRoutes,
  ensureAiCharacterPhotoColumns,
  publishDueAiCharacterPosts,
} from '../worker/src/ai-characters.js';

const NOW = '2026-12-12T00:00:00.000Z';
const CDN = 'https://cdn.esogram.test';

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// --- Legacy migration: new columns are added once and again safely.
const legacy = new DatabaseSync(':memory:');
legacy.exec(`
  CREATE TABLE users (id TEXT PRIMARY KEY);
  CREATE TABLE posts (id TEXT PRIMARY KEY);
  CREATE TABLE ai_characters (id TEXT PRIMARY KEY);
  CREATE TABLE ai_character_posts (id TEXT PRIMARY KEY);
  CREATE TABLE ai_character_scheduled_posts (id TEXT PRIMARY KEY);
`);
const legacyEnv = { DB: { prepare: (sql) => ({ run: async () => legacy.exec(sql) }) } };
await ensureAiCharacterPhotoColumns(legacyEnv);
await ensureAiCharacterPhotoColumns(legacyEnv);
const columnNames = (table) => legacy.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name);
for (const column of ['thumb_key', 'preview_key', 'low_key', 'thumb_keys', 'preview_keys', 'media_metadata']) {
  assert.ok(columnNames('ai_character_posts').includes(column), `ai_character_posts.${column}`);
  assert.ok(columnNames('ai_character_scheduled_posts').includes(column), `ai_character_scheduled_posts.${column}`);
}
assert.ok(columnNames('posts').includes('low_key'));
await assert.rejects(
  ensureAiCharacterPhotoColumns({ DB: { prepare: () => ({ run: async () => { throw new Error('database unavailable'); } }) } }),
  /database unavailable/
);

// --- Full schema for route tests.
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const sql of AI_CHARACTER_SCHEMA) db.exec(sql);
const completeSchema = new DatabaseSync(':memory:');
completeSchema.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
for (const table of ['ai_characters', 'ai_character_posts', 'ai_character_replies', 'ai_character_scheduled_posts']) {
  const statement = `SELECT sql FROM sqlite_master WHERE name='${table}'`;
  assert.equal(completeSchema.prepare(statement).get().sql, db.prepare(statement).get().sql, `${table} matches schema.sql`);
}
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec("ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'; ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0; ALTER TABLE posts ADD COLUMN music_volume REAL DEFAULT 1");
db.prepare("INSERT INTO users (id, username, display_name, bio, created_at, is_ai, role) VALUES ('c1', 'nova_ai', 'Nova', 'AI star', ?, 1, 'user')").run(NOW);
db.prepare("INSERT INTO ai_characters (id, handle, name, bio, active, created_at) VALUES ('c1', 'nova_ai', 'Nova', 'AI star', 1, ?)").run(NOW);
db.prepare("INSERT INTO users (id, username, display_name, bio, created_at, is_ai, role) VALUES ('c2', 'orion', 'Orion', 'Second', ?, 1, 'user')").run(NOW);
db.prepare("INSERT INTO ai_characters (id, handle, name, bio, active, created_at) VALUES ('c2', 'orion', 'Orion', 'Second', 1, ?)").run(NOW);

const objects = new Map();
const env = {
  MEDIA_CDN_URL: '',
  DB: {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        run() { return { meta: db.prepare(sql).run(...args) }; },
        all() { return { results: db.prepare(sql).all(...args) }; },
      };
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  },
  FILES: {
    async put(key, bytes, options = {}) {
      objects.set(key, { bytes, type: options?.httpMetadata?.contentType ?? 'application/octet-stream' });
    },
    async get(key) {
      const object = objects.get(key);
      return object ? { body: object.bytes, writeHttpMetadata(headers) { headers.set('content-type', object.type); } } : null;
    },
    async head(key) {
      const object = objects.get(key);
      return object ? { size: object.bytes.byteLength ?? object.bytes.length, httpMetadata: { contentType: object.type } } : null;
    },
    async delete(key) { objects.delete(key); },
  },
};

const all = async (_env, sql, ...args) => db.prepare(sql).all(...args);
const one = async (_env, sql, ...args) => db.prepare(sql).get(...args);
const run = async (_env, sql, ...args) => ({ meta: db.prepare(sql).run(...args) });
const json = (data, status = 200) => Response.json(data, { status });
const routes = aiCharacterRoutes({
  all,
  one,
  run,
  requireAdmin: async () => ({ id: 'admin-1', is_admin: true }),
  currentUser: async () => null,
  now: () => NOW,
  generateText: async () => 'Sample character reply.',
  generateImage: async () => Uint8Array.from([1, 2, 3]),
  json,
  HttpError,
});

async function dispatch(method, path, body) {
  const pathname = new URL(path, 'https://example.test').pathname;
  const route = routes.find(([routeMethod, pattern]) => routeMethod === method && pattern.test(pathname));
  assert.ok(route, `route ${method} ${path}`);
  const headers = body !== undefined ? { 'content-type': 'application/json' } : {};
  const request = new Request(`https://example.test${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  try {
    const response = await route[2](request, env, route[1].exec(pathname).groups ?? {});
    return { status: response.status, ...(await response.json()) };
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return { status: error.status, error: { code: error.code, message: error.message } };
  }
}

function putObject(key, type = 'image/webp', size = 16) {
  objects.set(key, { bytes: new Uint8Array(size), type });
  return key;
}

async function characterPosts(character = 'c1') {
  const result = await dispatch('GET', `/api/ai/character-posts?character=${character}`);
  assert.equal(result.status, 200);
  return result;
}

// --- 1. Photo post from pre-uploaded compressed keys + variants.
const p1 = putObject('ai-character/staff-1/photo-1.webp', 'image/webp');
const p2 = putObject('ai-character/staff-1/photo-2.webp', 'image/webp');
const t1 = putObject('ai-character/staff-1/photo-1-thumb.jpg', 'image/jpeg');
const t2 = putObject('ai-character/staff-1/photo-2-thumb.jpg', 'image/jpeg');
const pv1 = putObject('ai-character/staff-1/photo-1-preview.jpg', 'image/jpeg');
const pv2 = putObject('ai-character/staff-1/photo-2-preview.jpg', 'image/jpeg');
const photoPublish = await dispatch('POST', '/api/admin/ai-characters/c1/posts', {
  body: 'Fast photo post',
  media_keys: [p1, p2],
  thumb_keys: [t1, t2],
  preview_keys: [pv1, pv2],
  media_metadata: { quality: 'recommended', format: 'webp', optimized_bytes: 120, optimized_mime_type: 'image/webp' },
});
assert.equal(photoPublish.status, 201);
const photoId = photoPublish.id;
const photoRow = db.prepare('SELECT * FROM ai_character_posts WHERE id=?').get(photoId);
assert.equal(photoRow.media_key, p1);
assert.equal(photoRow.media_keys, JSON.stringify([p1, p2]));
assert.equal(photoRow.media_type, 'image');
assert.equal(photoRow.thumb_key, t1);
assert.equal(photoRow.preview_key, pv1);
assert.equal(JSON.parse(photoRow.thumb_keys)[1], t2);
assert.equal(JSON.parse(photoRow.media_metadata).format, 'webp');
const photoMirror = db.prepare('SELECT * FROM posts WHERE id=?').get(photoId);
assert.equal(photoMirror.image_key, p1);
assert.equal(photoMirror.media_type, 'image');
assert.equal(photoMirror.thumb_key, t1, 'profile grid gets the 320 px cover thumbnail');
assert.equal(photoMirror.preview_key, pv1);
assert.equal(photoMirror.caption, 'Fast photo post');
const photoFeed = await characterPosts('c1');
const photoEntry = photoFeed.posts.find((post) => post.id === photoId);
assert.ok(photoEntry);
assert.equal(photoEntry.thumbnail_url, `https://example.test/media/${t1}`);
assert.equal(photoEntry.thumb_url, `https://example.test/media/${t1}`);
assert.equal(photoEntry.preview_url, `https://example.test/media/${pv1}`);
assert.deepEqual(photoEntry.thumb_urls, [`https://example.test/media/${t1}`, `https://example.test/media/${t2}`]);
assert.deepEqual(photoEntry.preview_urls, [`https://example.test/media/${pv1}`, `https://example.test/media/${pv2}`]);
assert.deepEqual(photoEntry.qualities, []);
assert.equal(photoEntry.low_url, null);
assert.equal(photoEntry.media_urls.length, 2);
assert.equal(photoEntry.media_metadata.format, 'webp');
assert.equal(photoEntry.media_key, undefined);
assert.equal(photoEntry.thumb_key, undefined);

// --- 2. Video post: H.264 main + smaller H.264 quality + poster + thumbnail; CDN URLs.
const vk = putObject('ai-character/staff-1/clip.mp4', 'video/mp4', 64);
const low = putObject('ai-character/staff-1/clip-low.mp4', 'video/mp4', 32);
const vPoster = putObject('ai-character/staff-1/clip-poster.jpg', 'image/jpeg');
const vThumb = putObject('ai-character/staff-1/clip-thumb.jpg', 'image/jpeg');
const vPreview = putObject('ai-character/staff-1/clip-preview.jpg', 'image/jpeg');
env.MEDIA_CDN_URL = `${CDN}/`;
const videoPublish = await dispatch('POST', '/api/admin/ai-characters/c1/posts', {
  body: 'Fast video post',
  video_key: vk,
  poster_key: vPoster,
  thumb_key: vThumb,
  preview_key: vPreview,
  low_key: low,
  media_metadata: { quality: 'recommended', format: 'h264-mp4', low: { format: 'h264-mp4', bytes: 32 } },
});
assert.equal(videoPublish.status, 201);
const videoId = videoPublish.id;
const videoRow = db.prepare('SELECT * FROM ai_character_posts WHERE id=?').get(videoId);
assert.equal(videoRow.media_type, 'video');
assert.equal(videoRow.media_key, vk);
assert.equal(videoRow.poster_key, vPoster);
assert.equal(videoRow.thumb_key, vThumb);
assert.equal(videoRow.preview_key, vPreview);
assert.equal(videoRow.low_key, low);
assert.equal(JSON.parse(videoRow.media_metadata).low.format, 'h264-mp4');
const videoMirror = db.prepare('SELECT * FROM posts WHERE id=?').get(videoId);
assert.equal(videoMirror.media_type, 'video');
assert.equal(videoMirror.image_key, vk);
assert.equal(videoMirror.poster_key, vPoster);
assert.equal(videoMirror.thumb_key, vThumb);
assert.equal(videoMirror.preview_key, vPreview);
assert.equal(videoMirror.low_key, low);
const videoFeed = await characterPosts('c1');
const videoEntry = videoFeed.posts.find((post) => post.id === videoId);
assert.equal(videoEntry.media_type, 'video');
assert.equal(videoEntry.thumbnail_url, `${CDN}/media/${vThumb}`, 'every video has a thumbnail URL');
assert.equal(videoEntry.preview_url, `${CDN}/media/${vPreview}`);
assert.equal(videoEntry.low_url, `${CDN}/media/${low}`);
assert.match(videoEntry.poster_url, new RegExp(`/api/ai/character-media/poster/${videoId}$`));
assert.deepEqual(videoEntry.qualities.map((quality) => quality.quality), ['high', 'low']);
assert.equal(videoEntry.qualities[0].url, `${CDN}/media/${vk}`);
assert.equal(videoEntry.qualities[1].url, `${CDN}/media/${low}`);
assert.ok(videoEntry.qualities.every((quality) => quality.mime_type === 'video/mp4'));
assert.equal(videoEntry.media_url, `https://example.test/api/ai/character-media/post/${videoId}`);
assert.ok(!JSON.stringify(videoEntry).includes('cdnesogram.test/media//'), 'CDN base trailing slash is trimmed');
// The mirrored post's thumbnail/preview/low keys are public URLs from the posts mapper too.
const postsSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
assert.ok(postsSource.includes('low_url: mediaUrl(request, row.low_key, env)'));
assert.ok(postsSource.includes('thumb_url: Number(row.is_ai) === 1'));
assert.ok(postsSource.includes('? `${originOf(request)}/api/ai/character-media/post/${encodeURIComponent(row.id)}/0`'));
assert.ok(postsSource.includes(': mediaUrl(request, row.thumb_key, env),'));
env.MEDIA_CDN_URL = '';

// --- 3. Video with only a poster still gets a thumbnail URL (fallback).
const vk2 = putObject('ai-character/staff-1/clip2.mp4', 'video/mp4', 64);
const poster2 = putObject('ai-character/staff-1/clip2-poster.jpg', 'image/jpeg');
const oldStyle = await dispatch('POST', '/api/admin/ai-characters/c1/posts', { body: 'Poster only', video_key: vk2, poster_key: poster2 });
assert.equal(oldStyle.status, 201);
const oldFeed = await characterPosts('c1');
const oldEntry = oldFeed.posts.find((post) => post.id === oldStyle.id);
assert.equal(oldEntry.thumbnail_url, `https://example.test/media/${poster2}`);
assert.deepEqual(oldEntry.qualities.map((quality) => quality.quality), ['high']);

// --- 4. Scheduled post keeps its variants private, then publishes them with the post.
const sKeys = {
  video: putObject('ai-scheduled/staff-1/later.mp4', 'video/mp4', 64),
  low: putObject('ai-scheduled/staff-1/later-low.mp4', 'video/mp4', 32),
  poster: putObject('ai-scheduled/staff-1/later-poster.jpg', 'image/jpeg'),
  thumb: putObject('ai-scheduled/staff-1/later-thumb.jpg', 'image/jpeg'),
  preview: putObject('ai-scheduled/staff-1/later-preview.jpg', 'image/jpeg'),
};
env.MEDIA_CDN_URL = CDN;
const scheduled = await dispatch('POST', '/api/admin/ai-characters/c1/posts', {
  body: 'Scheduled video',
  scheduledAt: '2026-12-13T10:00:00.000Z',
  video_key: sKeys.video,
  poster_key: sKeys.poster,
  thumb_key: sKeys.thumb,
  preview_key: sKeys.preview,
  low_key: sKeys.low,
  media_metadata: { format: 'h264-mp4' },
});
assert.equal(scheduled.status, 201);
assert.equal(scheduled.scheduled_at, '2026-12-13T10:00:00.000Z');
assert.equal(db.prepare('SELECT count(*) AS count FROM ai_character_posts WHERE id=?').get(scheduled.id).count, 0);
const scheduledRow = db.prepare('SELECT * FROM ai_character_scheduled_posts WHERE id=?').get(scheduled.id);
assert.equal(scheduledRow.low_key, sKeys.low);
assert.equal(scheduledRow.thumb_key, sKeys.thumb);
assert.equal(scheduledRow.preview_key, sKeys.preview);
assert.equal(scheduledRow.poster_key, sKeys.poster);
assert.equal(JSON.parse(scheduledRow.media_metadata).format, 'h264-mp4');
assert.equal((await characterPosts('c1')).posts.some((post) => post.id === scheduled.id), false, 'scheduled post stays hidden');
await publishDueAiCharacterPosts(env, '2026-12-14T00:00:00.000Z', async () => 'Generated reply.');
const publishedRow = db.prepare('SELECT * FROM ai_character_posts WHERE id=?').get(scheduled.id);
assert.ok(publishedRow);
assert.equal(publishedRow.low_key, sKeys.low);
assert.equal(publishedRow.thumb_key, sKeys.thumb);
assert.equal(publishedRow.preview_key, sKeys.preview);
assert.equal(publishedRow.poster_key, sKeys.poster);
const publishedMirror = db.prepare('SELECT * FROM posts WHERE id=?').get(scheduled.id);
assert.equal(publishedMirror.media_type, 'video');
assert.equal(publishedMirror.low_key, sKeys.low);
assert.equal(publishedMirror.thumb_key, sKeys.thumb);
assert.equal(publishedMirror.preview_key, sKeys.preview);
assert.equal(publishedMirror.poster_key, sKeys.poster);
const scheduledFeed = await characterPosts('c1');
const scheduledEntry = scheduledFeed.posts.find((post) => post.id === scheduled.id);
assert.equal(scheduledEntry.low_url, `${CDN}/media/${sKeys.low}`);
assert.equal(scheduledEntry.thumbnail_url, `${CDN}/media/${sKeys.thumb}`);
assert.deepEqual(scheduledEntry.qualities.map((quality) => quality.url), [`${CDN}/media/${sKeys.video}`, `${CDN}/media/${sKeys.low}`]);
env.MEDIA_CDN_URL = '';

// --- 5. Validation: keys must exist and stay inside the post namespace.
const missing = await dispatch('POST', '/api/admin/ai-characters/c1/posts', { body: 'Missing', media_keys: ['ai-character/staff-1/not-there.webp'] });
assert.equal(missing.status, 400);
assert.equal(missing.error.code, 'invalid_media');
const foreign = putObject('post/someone/else.webp');
const wrongNamespace = await dispatch('POST', '/api/admin/ai-characters/c1/posts', { body: 'Wrong', media_keys: [foreign] });
assert.equal(wrongNamespace.status, 400);
assert.equal(wrongNamespace.error.code, 'invalid_media');
const badVariant = await dispatch('POST', '/api/admin/ai-characters/c1/posts', { body: 'Bad low', video_key: vk, low_key: foreign });
assert.equal(badVariant.status, 400);
assert.equal(badVariant.error.code, 'invalid_low');
const noMedia = await dispatch('POST', '/api/admin/ai-characters/c1/posts', { body: 'Text only' });
assert.equal(noMedia.status, 422);
assert.equal(noMedia.error.code, 'media_required');
const both = await dispatch('POST', '/api/admin/ai-characters/c1/posts', { body: 'Both', media_keys: [p1], video_key: vk });
assert.equal(both.status, 400);
assert.equal(both.error.code, 'invalid_character_input');
const missingCharacter = await dispatch('POST', '/api/admin/ai-characters/nope/posts', { body: 'Nope', media_keys: [p1] });
assert.equal(missingCharacter.status, 404);
const scheduledKeyInLivePost = await dispatch('POST', '/api/admin/ai-characters/c1/posts', { body: 'Wrong namespace', media_keys: [sKeys.video] });
assert.equal(scheduledKeyInLivePost.status, 400);
assert.equal(scheduledKeyInLivePost.error.code, 'invalid_media');

// --- 6. Worker source wiring: upload namespace, staff gate, media cache and visibility.
const indexSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
assert.ok(indexSource.includes("'ai-character', 'ai-scheduled'"));
assert.ok(indexSource.includes('await requireAiCharacterAdmin(request, env)'));
assert.ok(indexSource.includes("kind === 'ai-character' ? 'public, max-age=31536000, immutable'"));
assert.ok(indexSource.includes('p.low_key=?'));
assert.ok(indexSource.includes("json_valid(p.thumb_keys)"));
assert.ok(indexSource.includes('low_key: input.lowKey') === false, 'client field lives in lib/api.ts');
assert.ok(indexSource.includes('lowKey || null'));
assert.ok(indexSource.includes("new Array(51).fill('?')"));
const schemaSource = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8');
assert.ok(schemaSource.includes('media_metadata TEXT'));
assert.ok(schemaSource.includes('low_key TEXT'));
const docs = readFileSync(new URL('../docs/api-contract.md', import.meta.url), 'utf8');
assert.ok(docs.includes('MEDIA_CDN_URL'), 'api contract documents MEDIA_CDN_URL');
assert.ok(docs.includes('EXPO_PUBLIC_MEDIA_CDN_URL'), 'api contract documents EXPO_PUBLIC_MEDIA_CDN_URL');
assert.ok(docs.includes('publishPrepared') || docs.includes('video_key'), 'api contract documents prepared AI post keys');

console.log('AI fast storage checks passed');
