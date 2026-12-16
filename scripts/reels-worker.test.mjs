import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
source = 'const AI_CHARACTER_SCHEMA = [];\n' + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request) { const id = request.headers.get('x-test-user'); return id ? { id } : null; }\n` + source.slice(end, source.indexOf('const ROUTES')) + '\nexport { listReels };\n';
const { listReels } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0;
  ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
  ALTER TABLE posts ADD COLUMN video_volume REAL NOT NULL DEFAULT 1;
  ALTER TABLE posts ADD COLUMN music_volume REAL NOT NULL DEFAULT 1;
  INSERT INTO users (id, username, email, is_private, created_at) VALUES
    ('public', 'public', 'public@example.test', 0, '2026-01-01'),
    ('private', 'private', 'private@example.test', 1, '2026-01-01'),
    ('follower', 'follower', 'follower@example.test', 0, '2026-01-01');
  INSERT INTO follows (follower_id, following_id, created_at) VALUES ('follower', 'private', '2026-01-01');
  INSERT INTO posts (id, user_id, image_key, media_type, created_at, deleted_at, moderation_status) VALUES
    ('video', 'public', 'post/public/video.mp4', 'video', '2026-01-05', NULL, 'approved'),
    ('private-video', 'private', 'post/private/video.mp4', 'video', '2026-01-04', NULL, 'approved'),
    ('image', 'public', 'post/public/photo.jpg', 'image', '2026-01-03', NULL, 'approved'),
    ('deleted', 'public', 'post/public/deleted.mp4', 'video', '2026-01-02', '2026-01-03', 'approved'),
    ('blocked', 'public', 'post/public/blocked.mp4', 'video', '2026-01-01', NULL, 'blocked');
`);
const env = { DB: { prepare(sql) { return { bind(...args) { return { all: async () => ({ results: db.prepare(sql).all(...args) }) }; } }; } } };
async function list(viewer) {
  const headers = viewer ? { 'x-test-user': viewer } : {};
  return (await listReels(new Request('https://local.test/api/reels?page=1&limit=5', { headers }), env)).json();
}
const publicPage = await list();
assert.deepEqual(publicPage.reels.map((r) => r.id), ['video']);
assert.equal(publicPage.reels[0].video_url, 'https://local.test/media/post/public/video.mp4');
assert.deepEqual((await list('private')).reels.map((r) => r.id), ['video', 'private-video']);
assert.deepEqual((await list('follower')).reels.map((r) => r.id), ['video', 'private-video']);
db.exec(`
  INSERT INTO follows (follower_id, following_id, created_at) VALUES ('follower', 'public', '2026-01-01');
  INSERT INTO user_settings (user_id, key, value, updated_at) VALUES ('public', 'closeFriends', '["follower"]', '2026-01-01');
  INSERT INTO posts (id, user_id, image_key, media_type, created_at, moderation_status, audience) VALUES
    ('followers-video', 'public', 'post/public/followers.mp4', 'video', '2026-01-07', 'approved', 'FOLLOWERS_ONLY'),
    ('close-video', 'public', 'post/public/close.mp4', 'video', '2026-01-06', 'approved', 'CLOSE_FRIENDS');
`);
assert.deepEqual((await list()).reels.map((r) => r.id), ['video'], 'restricted audiences stay hidden from guests');
assert.deepEqual((await list('follower')).reels.map((r) => r.id), ['followers-video', 'close-video', 'video', 'private-video']);
assert.deepEqual((await list('public')).reels.map((r) => r.id), ['followers-video', 'close-video', 'video']);
console.log('Reels server visibility and video URL checks passed');
