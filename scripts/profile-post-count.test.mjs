import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Run the real handlers and SQL; replace only authentication and provider imports.
const workerSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
let source = `const AI_CHARACTER_SCHEMA = [];\n` + workerSource.replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request) {\n  const id = request.headers.get('x-test-user');\n  return id ? { id } : null;\n}\n` + source.slice(end, source.indexOf('const ROUTES')) + '\nexport { getUser, getUserPosts, postPayload, taggedPosts };\n';
const { getUser, getUserPosts, postPayload, taggedPosts } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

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
  CREATE TABLE user_blocks (blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, reason TEXT, block_and_unfollow INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, PRIMARY KEY (blocker_id, blocked_id));
  INSERT INTO users (id, username, email, is_private, created_at)
    VALUES ('owner', 'creator', 'creator@example.test', 1, '2026-01-01');
  INSERT INTO posts (id, user_id, image_key, thumb_key, media_type, duration_ms, created_at, deleted_at, moderation_status) VALUES
    ('a', 'owner', 'a.jpg', 'a-thumb.jpg', 'image', NULL, '2026-01-03', NULL, 'approved'),
    ('b', 'owner', 'b.jpg', NULL, 'video', 4200, '2026-01-02', NULL, 'sensitive'),
    ('c', 'owner', 'c.jpg', NULL, 'image', NULL, '2026-01-04', '2026-01-05', 'approved'),
    ('d', 'owner', 'd.jpg', NULL, 'image', NULL, '2026-01-05', NULL, 'rejected');
`);
const env = {
  DB: {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            first: async () => db.prepare(sql).get(...args),
            all: async () => ({ results: db.prepare(sql).all(...args) }),
            run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
          };
        },
      };
    },
  },
};
async function page(viewer, cursor) {
  const params = new URLSearchParams({ limit: '1' });
  if (cursor) params.set('cursor', cursor);
  const request = new Request(`https://local.test/api/users/creator/posts?${params}`, {
    headers: { 'x-test-user': viewer },
  });
  return (await getUserPosts(request, env, { username: 'creator' })).json();
}

// Slim grid contract: only { items: [{ id, thumbUrl, type, duration }], nextCursor }.
const first = await page('owner');
assert.deepEqual(Object.keys(first).sort(), ['items', 'nextCursor']);
assert.equal(first.items.length, 1);
assert.deepEqual(first.items[0], {
  id: 'a',
  thumbUrl: 'https://local.test/media/a-thumb.jpg',
  type: 'image',
  duration: null,
});
assert.ok(first.nextCursor);
const second = await page('owner', first.nextCursor);
assert.deepEqual(second.items, [{
  id: 'b',
  thumbUrl: 'https://local.test/media/b.jpg',
  type: 'video',
  duration: 4200,
}]);
assert.equal(second.nextCursor, null);
assert.deepEqual(await page('outsider'), { items: [], nextCursor: null });

// Header contract: stored counters, no rich post rows, viewer-relative follow.
const headerResponse = await getUser(
  new Request('https://local.test/api/users/creator', { headers: { 'x-test-user': 'owner' } }),
  env,
  { username: 'creator' }
);
const { user: header } = await headerResponse.json();
assert.deepEqual(Object.keys(header).sort(), [
  'avatarUrl', 'bio', 'displayName', 'followersCount', 'followingCount', 'id',
  'isFollowing', 'isPrivate', 'isVerified', 'postsCount', 'username',
]);
assert.equal(header.id, 'owner');
assert.equal(header.username, 'creator');
assert.equal(header.isPrivate, true);
assert.equal(header.isFollowing, false);
// a + b are visible; c is deleted and d is rejected, so neither is counted.
assert.equal(header.postsCount, 2);
assert.equal(header.followersCount, 0);
assert.equal(header.followingCount, 0);

// Followers/following counters move with the follows trigger.
db.exec(`
  INSERT INTO users (id, username, email, created_at) VALUES ('fan', 'fan', 'fan@example.test', '2026-01-01');
  INSERT INTO follows (follower_id, following_id, created_at) VALUES ('fan', 'owner', '2026-01-06');
`);
const followedHeader = await (await getUser(
  new Request('https://local.test/api/users/creator', { headers: { 'x-test-user': 'fan' } }),
  env,
  { username: 'owner' }
)).json();
assert.equal(followedHeader.user.isFollowing, true);
assert.equal(followedHeader.user.followersCount, 1);
assert.equal((await page('fan')).items.length, 1, 'a follower sees the private grid (limit 1)');

db.exec(`
  INSERT INTO users (id, username, email, is_ai, created_at)
    VALUES ('character', 'nova', 'nova@example.test', 1, '2026-01-01');
  INSERT INTO ai_characters (id, handle, name, bio, created_at)
    VALUES ('character', 'nova', 'Nova', '', '2026-01-01');
  INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
    VALUES ('ai-post', 'character', 'Hello', 'one', '["one","two","three","four","five"]', 'image', '2026-01-03');
`);
const aiHeader = await (await getUser(new Request('https://local.test/api/users/nova'), env, { username: 'nova' })).json();
assert.equal(aiHeader.user.postsCount, 1, 'AI character header counts mirrored posts');
const aiPage = await (await getUserPosts(new Request('https://local.test/api/users/nova/posts'), env, { username: 'nova' })).json();
assert.equal(aiPage.items.length, 1);
assert.equal(aiPage.items[0].id, 'ai-post');
assert.equal(aiPage.items[0].type, 'image');
assert.equal(aiPage.items[0].thumbUrl, 'https://local.test/api/ai/character-media/post/ai-post/0');
assert.equal(aiPage.nextCursor, null);
// Full post details stay available lazily for the viewer, including carousel slides.
const fullAiPost = await postPayload(new Request('https://local.test/api/posts/ai-post'), env, 'ai-post', 'owner');
assert.deepEqual(fullAiPost.carousel.map(({ image_url }) => image_url), [1, 2, 3, 4].map(
  index => `https://local.test/api/ai/character-media/post/ai-post/${index}`,
));
console.log('Profile slim header, stored counters, cursor grid and private visibility checks passed');

for (const [username, userId, photo] of [['creator','owner','a'], ['nova','character','ai-post']]) {
  const mixed = userId + '-mixed';
  db.prepare("INSERT INTO posts (id,user_id,image_key,media_type,created_at) VALUES (?,?, 'first.jpg','image','2026-02-01')").run(mixed,userId);
  db.prepare("INSERT INTO post_media (post_id,position,image_key,media_type) VALUES (?,1,'clip.mp4','video')").run(mixed);
  const grid = async (tab) => {
    const request = new Request('https://local.test/api/users/' + username + '/posts?tab=' + tab, { headers: { 'x-test-user': 'owner' } });
    return (await (await getUserPosts(request, env, { username })).json()).items;
  };
  const photos = await grid('posts');
  const reels = await grid('reels');
  assert.ok(photos.some(row => row.id === photo));
  assert.ok(photos.every(row => row.type === 'image' && row.id !== mixed));
  assert.ok(reels.some(row => row.id === mixed));
  assert.ok(reels.every(row => row.type === 'video'));
  console.log(username, JSON.stringify({ posts: photos.map(p => p.id), reels: reels.map(p => p.id) }));
}

db.exec(`INSERT INTO post_tags (id,post_id,user_id,tagged_by,status,created_at)
  VALUES ('tag1','a','character','owner','approved','2026-02-01')`);
const tagged = await (await taggedPosts(new Request('https://local.test/api/profile/nova/tagged', {
  headers: { 'x-test-user': 'owner' },
}), env, { username: 'nova' })).json();
assert.deepEqual(tagged.map(post => post.id), ['a']);
