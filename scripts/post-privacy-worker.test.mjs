import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Run the real Worker handlers against an in-memory D1 database.
const workerSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
let source = `import { screenCommentText, combineModerationDecisions, createCommentModerationPipeline, containsHiddenWord, sanitizeHiddenWords, moderationCategoryLabel } from ${JSON.stringify(new URL('../worker/src/comment-moderation.js', import.meta.url).href)};\nconst AI_CHARACTER_SCHEMA = [];\nconst characterCount = (value) => Array.from(String(value)).length;\nconst COMMENT_LIMIT = 2200;\nconst hashtagPattern = /#[a-z]+/g;\nconst mentionsIn = () => [];\nconst captionIssue = () => null;\n` + workerSource.replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start)
  + `async function currentUser(request, env) {\n  const id = request.headers.get('x-test-user');\n  return id ? env.__db.prepare('SELECT * FROM users WHERE id = ?').get(id) ?? null : null;\n}\n`
  + source.slice(end, source.indexOf('const ROUTES'))
  + '\nexport { createPost, postPayload, getUserPosts, listComments, addComment, reusePost, updatePostPrivacy, mutualFriends };\n';
const api = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
const migrations = workerSource.matchAll(/(?:'(ALTER TABLE (?:posts|users|post_tags|comments) ADD COLUMN [^']+)'|"(ALTER TABLE (?:posts|users|post_tags|comments) ADD COLUMN [^"]+)")/g);
for (const match of migrations) {
  const sql = match[1] ?? match[2];
  const [, table, column] = sql.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/);
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((entry) => entry.name === column)) db.exec(sql);
}
db.exec('ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0');
db.exec(`
  CREATE TABLE IF NOT EXISTS ai_characters (id TEXT PRIMARY KEY, active INTEGER NOT NULL DEFAULT 1, handle TEXT, name TEXT, avatar_key TEXT);
  CREATE TABLE IF NOT EXISTS post_media (post_id TEXT, position INTEGER, image_key TEXT, media_type TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT);
  CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, reason TEXT, block_and_unfollow INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, PRIMARY KEY (blocker_id, blocked_id));
  INSERT INTO users (id, username, email, is_private, created_at) VALUES
    ('owner', 'creator', 'creator@example.test', 0, '2026-01-01'),
    ('friend', 'friend', 'friend@example.test', 0, '2026-01-01'),
    ('nonmutual', 'nonmutual', 'nonmutual@example.test', 0, '2026-01-01'),
    ('subscriber', 'subscriber', 'subscriber@example.test', 0, '2026-01-01'),
    ('stranger', 'stranger', 'stranger@example.test', 0, '2026-01-01');
  INSERT INTO follows (follower_id, following_id, created_at) VALUES
    ('owner', 'friend', '2026-01-02'), ('friend', 'owner', '2026-01-02'),
    ('nonmutual', 'owner', '2026-01-02');
  INSERT INTO subscriptions (id, subscriber_id, creator_id, created_at) VALUES
    ('s1', 'subscriber', 'owner', '2026-01-02');
  INSERT INTO posts (id, user_id, image_key, media_type, created_at, moderation_status, audience, allow_comments, allow_reuse, content_disclosure, ai_generated) VALUES
    ('public', 'owner', 'public.jpg', 'image', '2026-01-10', 'approved', 'EVERYONE', 1, 0, 'none', 0),
    ('friends', 'owner', 'friends.jpg', 'image', '2026-01-09', 'approved', 'FRIENDS', 1, 0, 'none', 0),
    ('subs', 'owner', 'subs.jpg', 'image', '2026-01-08', 'approved', 'SUBSCRIBERS', 1, 0, 'none', 0),
    ('private', 'owner', 'private.jpg', 'image', '2026-01-07', 'approved', 'ONLY_ME', 1, 0, 'none', 0),
    ('comments-off', 'owner', 'off.jpg', 'image', '2026-01-06', 'approved', 'EVERYONE', 0, 0, 'own_brand', 1),
    ('reusable', 'owner', 'reuse.jpg', 'image', '2026-01-05', 'approved', 'EVERYONE', 1, 1, 'third_party', 0);
  INSERT INTO comments (id, post_id, user_id, body, created_at) VALUES
    ('c1', 'comments-off', 'stranger', 'hidden when comments are off', '2026-01-11');
`);
const env = {
  __db: db,
  FILES: { head: async () => true, get: async () => null },
  DB: {
    batch(statements) {
      db.exec('BEGIN');
      try { const results = statements.map((item) => item.run()); db.exec('COMMIT'); return results; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    prepare(sql) {
      return {
        bind(...args) {
          return {
            first: async () => db.prepare(sql).get(...args),
            all: async () => ({ results: db.prepare(sql).all(...args) }),
            run: () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
          };
        },
      };
    },
  },
};
const req = (path, user, method = 'GET', body) => new Request(`https://local.test${path}`, {
  method,
  headers: { ...(user ? { 'x-test-user': user } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});
async function visible(viewer) {
  const ids = [];
  for (const id of ['public', 'friends', 'subs', 'private']) {
    try { await api.postPayload(req('/api/posts/' + id, viewer), env, id, viewer); ids.push(id); }
    catch (error) { assert.equal(error.message, 'This post is private or unavailable'); }
  }
  return ids;
}

assert.deepEqual(await visible('owner'), ['public', 'friends', 'subs', 'private']);
assert.deepEqual(await visible('friend'), ['public', 'friends']);
assert.deepEqual(await visible('nonmutual'), ['public'], 'one-way follow is not Friends');
assert.deepEqual(await visible('subscriber'), ['public', 'subs'], 'subscriber sees subscriber posts and not Friends posts');
assert.deepEqual(await visible('stranger'), ['public']);
assert.equal((await visible(null)).includes('private'), false);
await assert.rejects(api.postPayload(req('/api/posts/private', 'stranger'), env, 'private', 'stranger'), { status: 404, code: 'post_unavailable', message: 'This post is private or unavailable' });

const ownerGrid = await (await api.getUserPosts(req('/api/users/creator/posts', 'owner'), env, { username: 'creator' })).json();
assert.ok(ownerGrid.items.some((item) => item.id === 'private' && item.audience === 'ONLY_ME'), 'owner grid shows ONLY_ME with lock data');
const strangerGrid = await (await api.getUserPosts(req('/api/users/creator/posts', 'stranger'), env, { username: 'creator' })).json();
assert.deepEqual(strangerGrid.items.map((item) => item.id), ['public', 'comments-off', 'reusable']);

assert.deepEqual(await (await api.listComments(req('/api/posts/comments-off/comments', 'stranger'), env, { id: 'comments-off' })).json(), []);
await assert.rejects(api.addComment(req('/api/posts/comments-off/comments', 'stranger', 'POST', { body: 'blocked' }), env, { id: 'comments-off' }), { status: 403, code: 'comments_disabled' });
await assert.rejects(api.reusePost(req('/api/posts/comments-off/reuse', 'stranger', 'POST'), env, { id: 'comments-off' }), { status: 403, code: 'reuse_disabled' });
assert.deepEqual(await (await api.reusePost(req('/api/posts/reusable/reuse', 'stranger', 'POST'), env, { id: 'reusable' })).json(), { allowed: true });
await assert.rejects(api.addComment(req('/api/posts/private/comments', 'stranger', 'POST', { body: 'leak' }), env, { id: 'private' }), { status: 404, code: 'post_unavailable' });

const offPost = await api.postPayload(req('/api/posts/comments-off', 'owner'), env, 'comments-off', 'owner');
assert.equal(offPost.allow_comments, 0);
assert.deepEqual(offPost.comments, []);
assert.equal(offPost.content_disclosure, 'own_brand');
assert.equal(offPost.ai_generated, 1);

const patched = await (await api.updatePostPrivacy(req('/api/posts/friends/privacy', 'owner', 'PATCH', {
  audience: 'EVERYONE', allow_comments: false, allow_reuse: true, content_disclosure: 'third_party', ai_generated: true, subscriber_preview_seconds: 12,
}), env, { id: 'friends' })).json();
assert.equal(patched.audience, 'EVERYONE');
assert.equal(patched.allow_comments, 0);
assert.equal(patched.allow_reuse, 1);
assert.equal(patched.content_disclosure, 'third_party');
assert.equal(patched.ai_generated, 1);
assert.equal(patched.subscriber_preview_seconds, 12);
await assert.rejects(api.updatePostPrivacy(req('/api/posts/friends/privacy', 'stranger', 'PATCH', { audience: 'EVERYONE' }), env, { id: 'friends' }), { status: 403, code: 'forbidden' });

const mutual = await (await api.mutualFriends(req('/api/users/creator/mutual', 'owner'), env, { username: 'creator' })).json();
  assert.equal(mutual.count, 1);
  assert.deepEqual(mutual.users.map((user) => user.username).sort(), ['friend']);
console.log('post privacy worker tests passed');

const payload = {
  image_key: 'post/owner/photo.jpg', title: 'A title', caption: 'A title\n\nThe description',
  link_url: 'https://example.test/product', audience: 'FRIENDS',
  allow_comments: false, allow_reuse: true, content_disclosure: 'own_brand', ai_generated: true,
};
const published = await api.createPost(req('/api/posts', 'owner', 'POST', payload), env);
assert.equal(published.status, 201);
const publishedPost = await published.json();
assert.equal(publishedPost.title, payload.title);
assert.equal(publishedPost.link_url, payload.link_url);
assert.equal(publishedPost.caption, payload.caption);
assert.equal(publishedPost.allow_comments, 0);
assert.equal(publishedPost.allow_reuse, 1);
assert.equal(publishedPost.content_disclosure, 'own_brand');
assert.equal(publishedPost.ai_generated, 1);
await assert.rejects(api.postPayload(req('/api/posts/' + publishedPost.id, 'stranger'), env, publishedPost.id, 'stranger'), { code: 'post_unavailable' });
for (const link_url of ['javascript:alert(1)', 'https://user:pass@example.test/']) {
  await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', { ...payload, link_url }), env), { code: 'invalid_link' });
}
await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', { ...payload, title: 'a\nb' }), env), { code: 'invalid_title' });
console.log('post details publication tests passed');

const untitledVideo = await api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/video.mp4', media_type: 'video', title: '', caption: 'A video description #hello',
}), env);
assert.equal(untitledVideo.status, 201);
const untitledVideoPost = await untitledVideo.json();
assert.equal(untitledVideoPost.title, null);
assert.equal(untitledVideoPost.caption, 'A video description #hello');
assert.equal(untitledVideoPost.media_type, 'video');
console.log('untitled video post accepted');
