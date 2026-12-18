import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Run the real handler and SQL; replace only authentication and provider imports.
const workerSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
let source = `const AI_CHARACTER_SCHEMA = [];\n` + workerSource.replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request) {
  const id = request.headers.get('x-test-user');
  return id ? { id } : null;
}
` + source.slice(end, source.indexOf('const ROUTES')) + '\nexport { getUserPosts };\n';
const { getUserPosts } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
// The checked-in schema is supplemented by the Worker's runtime migrations.
// Apply the profile-related column additions to this in-memory fixture too.
const migrations = workerSource.matchAll(/(?:'(ALTER TABLE (?:posts|users|post_tags) ADD COLUMN [^']+)'|"(ALTER TABLE (?:posts|users|post_tags) ADD COLUMN [^"]+)")/g);
for (const match of migrations) {
  const sql = match[1] ?? match[2];
  const [, table, column] = sql.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/);
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((entry) => entry.name === column)) db.exec(sql);
}
db.exec('ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0');
db.exec(`
  CREATE TABLE post_media (post_id TEXT, position INTEGER, image_key TEXT, media_type TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT);
  INSERT INTO users (id, username, email, is_private, created_at)
    VALUES ('owner', 'creator', 'creator@example.test', 1, '2026-01-01');
  INSERT INTO posts (id, user_id, image_key, created_at, deleted_at, moderation_status) VALUES
    ('a', 'owner', 'a.jpg', '2026-01-03', NULL, 'approved'),
    ('b', 'owner', 'b.jpg', '2026-01-02', NULL, 'sensitive'),
    ('c', 'owner', 'c.jpg', '2026-01-04', '2026-01-05', 'approved'),
    ('d', 'owner', 'd.jpg', '2026-01-05', NULL, 'rejected');
`);
const env = { DB: { prepare(sql) {
  return { bind(...args) {
    return {
      first: async () => db.prepare(sql).get(...args),
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
    };
  } };
} } };
async function page(viewer, cursor) {
  const params = new URLSearchParams({ limit: '1' });
  if (cursor) params.set('cursor', cursor);
  const request = new Request(`https://local.test/api/users/creator/posts?${params}`, {
    headers: { 'x-test-user': viewer },
  });
  return (await getUserPosts(request, env, { username: 'creator' })).json();
}

const first = await page('owner');
assert.equal(first.total, 2);
assert.deepEqual(first.posts.map(({ id }) => id), ['a']);
assert.ok(first.next_cursor);
const second = await page('owner', first.next_cursor);
assert.deepEqual(second.posts.map(({ id }) => id), ['b']);
assert.equal(second.total, undefined);
assert.deepEqual(await page('outsider'), { posts: [], next_cursor: null, total: 0 });
db.exec(`
  INSERT INTO users (id, username, email, is_ai, created_at)
    VALUES ('character', 'nova', 'nova@example.test', 1, '2026-01-01');
  INSERT INTO ai_characters (id, handle, name, bio, created_at)
    VALUES ('character', 'nova', 'Nova', '', '2026-01-01');
  INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
    VALUES ('ai-post', 'character', 'Hello', 'one', '["one","two","three","four","five"]', 'image', '2026-01-03');
`);
const aiResponse = await getUserPosts(new Request('https://local.test/api/users/nova/posts'), env, { username: 'nova' });
const aiPage = await aiResponse.json();
assert.equal(aiPage.total, 1);
assert.deepEqual(aiPage.posts[0].carousel.map(({ image_url }) => image_url), [1, 2, 3, 4].map(
  index => `https://local.test/api/ai/character-media/post/ai-post/${index}`,
));
console.log('Profile count, pagination and private visibility checks passed');
