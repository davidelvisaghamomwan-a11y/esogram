import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
const start = source.indexOf('async function mapPosts(request, env, rows, viewerId) {');
const end = source.indexOf('\nasync function postPayload(', start);
assert.ok(start >= 0 && end > start, 'find actual post mapper');
const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE post_media (post_id TEXT, position INTEGER, image_key TEXT, media_type TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT);
  CREATE TABLE post_tags (post_id TEXT, user_id TEXT, x REAL, y REAL, tag_time REAL, tag_track TEXT);
  CREATE TABLE reposts (post_id TEXT, user_id TEXT, created_at TEXT);
  CREATE TABLE users (id TEXT, username TEXT, display_name TEXT, avatar_key TEXT, is_verified INTEGER, is_private INTEGER);
  CREATE TABLE ai_character_posts (id TEXT, media_keys TEXT);
  INSERT INTO ai_character_posts VALUES
    ('multi', '["one","two","three","four","five"]'),
    ('single', '["one"]'),
    ('invalid', '["one",null,"three"]'),
    ('regular', '["one","two"]'),
    ('already', '["one","two"]');
  INSERT INTO post_media VALUES ('already', 1, 'post/slide', 'image', NULL, NULL, NULL);
`);
const all = async (_env, sql, ...args) => db.prepare(sql).all(...args);
const mapPosts = new Function('commentsFor', 'all', 'mediaUrl', 'originOf', 'hasPublicEditorTemplate',
  `${source.slice(source.indexOf('function parseEditorData('), start)} return (${source.slice(start, end)})`)(
  async () => new Map(), all,
  (request, key) => key ? `${new URL(request.url).origin}/media/${key}` : null,
  request => new URL(request.url).origin,
  () => false,
);
const row = (id, isAi = 1) => ({
  id, is_ai: isAi, user_id: 'character', username: 'nova', image_key: 'one',
  media_type: 'image', created_at: '2026-01-01', caption: '',
});
const request = new Request('https://example.test/api/users/nova/posts');
const results = await mapPosts(request, {}, [
  row('multi'), row('single'), row('invalid'), row('regular', 0), row('already'),
], null);
assert.equal(results[0].image_url, 'https://example.test/api/ai/character-media/post/multi/0');
assert.equal(results[1].image_url, 'https://example.test/api/ai/character-media/post/single/0');
assert.equal(results[3].image_url, 'https://example.test/media/one');
assert.deepEqual(results[0].carousel.map(slide => slide.image_url), [
  'https://example.test/api/ai/character-media/post/multi/1',
  'https://example.test/api/ai/character-media/post/multi/2',
  'https://example.test/api/ai/character-media/post/multi/3',
  'https://example.test/api/ai/character-media/post/multi/4',
]);
assert.deepEqual(results[1].carousel, []);
assert.deepEqual(results[2].carousel, []);
assert.deepEqual(results[3].carousel, []);
assert.deepEqual(results[4].carousel.map(slide => slide.image_url), ['https://example.test/media/post/slide']);
console.log('Character profile and post mapper preserves carousel order and existing slides');
