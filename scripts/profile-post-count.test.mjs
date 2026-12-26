import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { aiCharacterRoutes, runAiCharacterSocialActivity } from '../worker/src/ai-characters.js';
import { bindAiFollowAdmin, getAiFollowAdmin } from '../worker/src/ai-admin-follow.js';

// Run the real handlers and SQL; replace only authentication and provider imports.
const workerSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
let source = `const AI_CHARACTER_SCHEMA = [];\n` + workerSource.replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request) {\n  const id = request.headers.get('x-test-user');\n  return id ? { id } : null;\n}\n` + source.slice(end, source.indexOf('const ROUTES')) + '\nexport { getUser, getUserPosts, postPayload, taggedPosts, followListRows, blockUser, unblockUser, removeFollowerByUsername };\n';
const { getUser, getUserPosts, postPayload, taggedPosts, followListRows, blockUser, unblockUser, removeFollowerByUsername } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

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
  carousel: false,
  pinned: false,
  pinnedAt: null,
  createdAt: '2026-01-03',
  audience: 'EVERYONE',
  privacyLabels: [],
  duration: null,
});
assert.ok(first.nextCursor);
const second = await page('owner', first.nextCursor);
assert.deepEqual(second.items, [{
  id: 'b',
  thumbUrl: '',
  type: 'video',
  carousel: false,
  pinned: false,
  pinnedAt: null,
  createdAt: '2026-01-02',
  audience: 'EVERYONE',
  privacyLabels: [],
  duration: 4200,
}], 'a video without a poster never returns the video file as a grid image');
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
assert.equal(aiPage.items[0].carousel, true, 'AI photo carousel shows the carousel mark in Grid');
assert.equal(aiPage.items[0].duration, null, 'AI Grid photo has no duration');
assert.equal(aiPage.items[0].thumbUrl, 'https://local.test/api/ai/character-media/post/ai-post/0');
assert.equal(aiPage.nextCursor, null);
db.prepare("INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, media_metadata, created_at) VALUES ('ai-reel','character','AI reel','clip.mp4','[]','video','{\"duration_ms\":13000}','2026-01-04')").run();
await getUser(new Request('https://local.test/api/users/nova'), env, { username: 'nova' });
const aiPhotos = await (await getUserPosts(new Request('https://local.test/api/users/nova/posts?tab=posts'), env, { username: 'nova' })).json();
const aiReels = await (await getUserPosts(new Request('https://local.test/api/users/nova/posts?tab=reels'), env, { username: 'nova' })).json();
assert.ok(aiPhotos.items.some(row => row.id === 'ai-post') && !aiPhotos.items.some(row => row.id === 'ai-reel'), 'AI photos stay in Grid');
assert.ok(aiReels.items.some(row => row.id === 'ai-reel') && !aiReels.items.some(row => row.id === 'ai-post'), 'AI videos stay in Reels only');
assert.equal(aiReels.items.find(row => row.id === 'ai-reel').duration, 13000, 'AI Reel keeps its duration');
assert.equal(aiPhotos.items.find(row => row.id === 'ai-post').duration, null);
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
  assert.ok(photos.every(row => row.type === 'image' && row.duration === null), 'Grid has photos only and no duration label');
  const mixedTile = photos.find(row => row.id === mixed);
  assert.ok(mixedTile, 'mixed carousel stays in Grid');
  assert.equal(mixedTile.carousel, true, 'mixed carousel shows the carousel mark in Grid');
  assert.ok(!reels.some(row => row.id === mixed), 'mixed carousel does not appear in Reels');
  assert.ok(reels.every(row => row.type === 'video' && row.id !== photo), 'Reels has videos only and no photos');

  // The same mixed media published as a Reel lives in Reels only.
  const reelPost = userId + '-mixed-reel';
  db.prepare("INSERT INTO posts (id,user_id,image_key,media_type,post_kind,created_at) VALUES (?,?, 'first.jpg','image','reel','2026-02-02')").run(reelPost,userId);
  db.prepare("INSERT INTO post_media (post_id,position,image_key,media_type) VALUES (?,1,'clip.mp4','video')").run(reelPost);
  const photosAfterReel = await grid('posts');
  const reelsAfterReel = await grid('reels');
  assert.ok(!photosAfterReel.some(row => row.id === reelPost), 'mixed posted as Reel stays out of Grid');
  const reelTile = reelsAfterReel.find(row => row.id === reelPost);
  assert.ok(reelTile, 'mixed posted as Reel appears in Reels');
  assert.equal(reelTile.type, 'video');
  assert.ok(reelsAfterReel.every(row => row.type === 'video'));
  const overlap = photosAfterReel.filter(row => reelsAfterReel.some(reel => reel.id === row.id));
  assert.deepEqual(overlap, [], 'no item appears in both tabs');
  console.log(username, JSON.stringify({ posts: photosAfterReel.map(p => p.id), reels: reelsAfterReel.map(p => p.id) }));
}

db.exec(`INSERT INTO post_tags (id,post_id,user_id,tagged_by,status,created_at)
  VALUES ('tag1','a','character','owner','approved','2026-02-01')`);
const tagged = await (await taggedPosts(new Request('https://local.test/api/profile/nova/tagged', {
  headers: { 'x-test-user': 'owner' },
}), env, { username: 'nova' })).json();
assert.deepEqual(tagged.map(post => post.id), ['a']);


// A fresh character has its Admin follow before any post or import step.
const adminEmail = 'admin-fixture@example.test';
const adminTime = '2026-12-21T08:00:00.000Z';
db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
db.prepare("INSERT INTO users (id,username,email,firebase_uid,created_at) VALUES ('main-admin','main_admin',?,'admin-firebase',?)").run(adminEmail, adminTime);
assert.equal(await getAiFollowAdmin(env, adminEmail), undefined, 'unverified profile email cannot select Admin');
env.FILES = { delete: async () => {} };
class TestError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const routes = aiCharacterRoutes({
  requireAdmin: async () => ({ id: 'main-admin', is_admin: true }),
  requirePlatformAdmin: async (request) => {
    if (request.headers.get('x-test-user') !== 'main-admin') throw new TestError(403, 'admin_required', 'Admin only');
    return { id: 'main-admin', is_admin: true };
  },
  adminEmail,
  all: async (_e, sql, ...args) => db.prepare(sql).all(...args),
  one: async (_e, sql, ...args) => db.prepare(sql).get(...args),
  run: async (_e, sql, ...args) => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
  json: (data, status = 200) => Response.json(data, { status }),
  HttpError: TestError,
  now: () => adminTime,
});
async function studio(method, path, body, userId = 'main-admin') {
  const url = '/api/admin/ai-characters' + path;
  const route = routes.find(([verb, pattern]) => verb === method && pattern.test(url));
  try {
    const response = await route[2](new Request('https://local.test' + url, {
      method, headers: { 'x-test-user': userId, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }), env, route[1].exec(url).groups ?? {});
    return { status: response.status, ...await response.json() };
  } catch (error) {
    if (!(error instanceof TestError)) throw error;
    return { status: error.status, error: error.code };
  }
}
const requestAs = (user, method = 'GET') => new Request('https://local.test/profile', { method, headers: { 'x-test-user': user } });
const adminProfile = async () => (await (await getUser(requestAs('main-admin'), env, { username: 'main_admin' })).json()).user;
const followList = async (username, mode) => (await followListRows(requestAs('main-admin'), env, { username }, mode)).json();
const profileSetup = { handle: 'new_fixture_ai', name: 'New Fixture AI', bio: 'Created in this test, with no posts.' };
assert.equal((await studio('POST', '', profileSetup)).status, 409);
await bindAiFollowAdmin(env, 'main-admin', adminTime);
const before = await adminProfile();
const created = await studio('POST', '', profileSetup);
assert.equal(created.status, 201);
const newId = created.character.id;
const initialFollow = db.prepare('SELECT created_at FROM follows WHERE follower_id=? AND following_id=?').get(newId, 'main-admin');
assert.equal(initialFollow.created_at, adminTime, 'follow commits in the same request and minute');
assert.equal(db.prepare('SELECT count(*) AS n FROM posts WHERE user_id=?').get(newId).n, 0);
assert.equal(db.prepare('SELECT count(*) AS n FROM ai_character_import_jobs WHERE character_id=?').get(newId).n, 0);
const adminAfter = await adminProfile();
assert.equal(adminAfter.followersCount, before.followersCount + 1);
const adminFollowers = await followList('main_admin', 'followers');
assert.ok(adminFollowers.users.some((u) => u.username === profileSetup.handle));
const characterFollowing = await followList(profileSetup.handle, 'following');
assert.ok(characterFollowing.users.some((u) => u.username === 'main_admin' && !u.is_follower), 'Admin did not have to follow back');
const characterProfile = (await (await getUser(requestAs('main-admin'), env, { username: profileSetup.handle })).json()).user;
assert.equal(characterProfile.followingCount, 1);
const statusAfterCreate = await studio('GET', '/admin-follow');
assert.equal(statusAfterCreate.total, statusAfterCreate.following);
assert.equal((await studio('POST', '/' + newId + '/admin-follow', null, 'owner')).status, 403);
await studio('PATCH', '/' + newId, { active: false });
assert.equal((await adminProfile()).followersCount, adminAfter.followersCount, 'pausing keeps the follow');

// Test a real removal endpoint and the next sync, including a paused character.
await removeFollowerByUsername(requestAs('main-admin', 'DELETE'), env, { username: profileSetup.handle });
const gap = await studio('GET', '/admin-follow');
assert.ok(gap.missing.some((entry) => entry.id === newId && !entry.blocked));
assert.equal((await adminProfile()).followersCount, before.followersCount);
await runAiCharacterSocialActivity(env, adminTime, adminEmail);
assert.equal((await adminProfile()).followersCount, adminAfter.followersCount);
await removeFollowerByUsername(requestAs('main-admin', 'DELETE'), env, { username: profileSetup.handle });
assert.equal((await studio('POST', '/' + newId + '/admin-follow')).missing.length, 0);
await blockUser(requestAs('main-admin', 'POST'), env, { username: profileSetup.handle });
await runAiCharacterSocialActivity(env, adminTime, adminEmail);
assert.equal((await adminProfile()).followersCount, before.followersCount);
assert.ok((await studio('POST', '/' + newId + '/admin-follow')).missing.some((entry) => entry.id === newId && entry.blocked));
await unblockUser(requestAs('main-admin', 'DELETE'), env, { username: profileSetup.handle });
await studio('PATCH', '/' + newId, { active: true });
assert.equal((await adminProfile()).followersCount, adminAfter.followersCount, 'reactivation repairs the missing follow');
if (process.env.ESOGRAM_ADMIN_FOLLOW_OUTPUT) writeFileSync(process.env.ESOGRAM_ADMIN_FOLLOW_OUTPUT, JSON.stringify({
  admin: adminAfter, followers: adminFollowers, character: characterProfile, following: characterFollowing,
  before: before.followersCount, check: statusAfterCreate, gap,
}, null, 2));
console.log('New AI follows verified Admin before posts; profile counts and lists, next sync, Fix, pause, block and reactivation passed');
