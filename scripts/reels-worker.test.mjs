import { ensurePostAudio } from '../worker/src/post-audio.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { RANKING_TABLES } from '../worker/src/ranking.js';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
source = `import { hasReusableEdits, parseReusableEditorTemplate } from ${JSON.stringify(new URL('../lib/media/reusableEditorTemplate.js', import.meta.url).href)};\nimport { getRankingProfile, rankReels } from ${JSON.stringify(new URL('../worker/src/ranking.js', import.meta.url).href)};\nimport { buildTasteVector, rankTasteNeighbors, collaborativeCandidateIds, collaborativePostScores } from ${JSON.stringify(new URL('../worker/src/reel-intelligence.js', import.meta.url).href)};\nconst AI_CHARACTER_SCHEMA = [];\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request) { const id = request.headers.get('x-test-user'); return id ? { id } : null; }\n` + source.slice(end, source.indexOf('const ROUTES')) + '\nexport { listReels, serveMedia, tagPermission, mapPosts, getPostAudio, streamOriginalAudio };\n';
const { listReels, serveMedia, tagPermission, mapPosts, getPostAudio, streamOriginalAudio } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
for (const statement of RANKING_TABLES) db.exec(statement);
db.exec(`
  ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0;
  ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
  ALTER TABLE posts ADD COLUMN video_volume REAL NOT NULL DEFAULT 1;
  ALTER TABLE posts ADD COLUMN music_volume REAL NOT NULL DEFAULT 1;
  ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE posts ADD COLUMN editor_data TEXT;
  CREATE TABLE IF NOT EXISTS user_mutes (muter_id TEXT, muted_id TEXT, mute_posts INTEGER);
  CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT, blocked_id TEXT, created_at TEXT, PRIMARY KEY (blocker_id, blocked_id));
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
  UPDATE posts SET allow_reuse = 1 WHERE id = 'video';
`);
const env = { DB: { prepare(sql) {
  let args = [];
  return {
    bind(...values) { args = values; return this; },
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  };
} } };
async function list(viewer) {
  const headers = viewer ? { 'x-test-user': viewer } : {};
  return (await listReels(new Request('https://local.test/api/reels?page=1&limit=5', { headers }), env)).json();
}
const publicPage = await list();
assert.deepEqual(publicPage.reels.map((r) => r.id), ['video']);
assert.equal(publicPage.reels[0].video_url, 'https://local.test/media/post/public/video.mp4');
// Authenticated feeds are ranked; verify visibility independently of score order.
assert.deepEqual((await list('private')).reels.map((r) => r.id).sort(), ['private-video', 'video']);
assert.deepEqual((await list('follower')).reels.map((r) => r.id).sort(), ['private-video', 'video']);
db.exec(`
  INSERT INTO follows (follower_id, following_id, created_at) VALUES ('follower', 'public', '2026-01-01'), ('public', 'follower', '2026-01-01');
  INSERT INTO user_settings (user_id, key, value, updated_at) VALUES ('public', 'closeFriends', '["follower"]', '2026-01-01');
  INSERT INTO posts (id, user_id, image_key, media_type, created_at, moderation_status, audience) VALUES
    ('followers-video', 'public', 'post/public/followers.mp4', 'video', '2026-01-07', 'approved', 'FOLLOWERS_ONLY'),
    ('close-video', 'public', 'post/public/close.mp4', 'video', '2026-01-06', 'approved', 'CLOSE_FRIENDS');
`);
assert.deepEqual((await list()).reels.map((r) => r.id), ['video'], 'restricted audiences stay hidden from guests');
assert.deepEqual((await list('follower')).reels.map((r) => r.id).sort(), ['close-video', 'followers-video', 'private-video', 'video']);
assert.deepEqual((await list('public')).reels.map((r) => r.id).sort(), ['close-video', 'followers-video', 'video']);
console.log('Reels server visibility and video URL checks passed');

// Additional carousel media must stream through the same permissions as the parent.
db.exec(`
  CREATE TABLE post_media (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, position INTEGER NOT NULL, image_key TEXT NOT NULL, media_type TEXT NOT NULL, poster_key TEXT, thumb_key TEXT, preview_key TEXT, created_at TEXT NOT NULL);
  INSERT INTO post_media (id, post_id, position, image_key, media_type, created_at) VALUES
    ('slide', 'video', 1, 'post/public/slide.mp4', 'video', '2026-01-05'),
    ('private-slide', 'private-video', 1, 'post/private/slide.mp4', 'video', '2026-01-04'),
    ('followers-slide', 'followers-video', 1, 'post/public/followers-slide.mp4', 'video', '2026-01-07'),
    ('blocked-slide', 'blocked', 1, 'post/public/blocked-slide.mp4', 'video', '2026-01-01');
`);
env.FILES = {
  async get(_key, { range }) {
    assert.deepEqual(range, { offset: 0, length: 2 });
    return {
      size: 100, range, body: Uint8Array.of(0, 1), httpEtag: '"fixture"',
      writeHttpMetadata(headers) { headers.set('content-type', 'video/mp4'); },
    };
  },
};
const readClip = (key, viewer) => serveMedia(new Request(`https://local.test/media/${key}`, {
  headers: { Range: 'bytes=0-1', ...(viewer ? { 'x-test-user': viewer } : {}) },
}), env, { key });
const slide = await readClip('post/public/slide.mp4');
assert.equal(slide.status, 206);
assert.equal(slide.headers.get('content-range'), 'bytes 0-1/100');
assert.deepEqual(new Uint8Array(await slide.arrayBuffer()), Uint8Array.of(0, 1));
assert.equal((await readClip('post/private/slide.mp4')).status, 404);
assert.equal((await readClip('post/private/slide.mp4', 'follower')).status, 206);
assert.equal((await readClip('post/public/followers-slide.mp4')).status, 404);
assert.equal((await readClip('post/public/followers-slide.mp4', 'follower')).status, 206);
assert.equal((await readClip('post/public/blocked-slide.mp4', 'public')).status, 404);

// Bottom reel UI data: tagged people by user id, audio flag and comment preview.
db.exec(`
  UPDATE users SET display_name = 'Public Creator', avatar_key = 'avatars/public.jpg' WHERE id = 'public';
  UPDATE users SET display_name = 'Follower Name' WHERE id = 'follower';
  INSERT INTO users (id, username, display_name, email, avatar_key, is_verified, is_private, created_at) VALUES
    ('tag-id', 'tagged_person', 'Tagged Person', 'tagged@example.test', 'avatars/tagged.jpg', 1, 0, '2026-01-01');
  UPDATE posts SET audio_track_id = 'track-1', audio_title = 'Proposal - SNL', audio_artist = 'eo' WHERE id = 'video';
  UPDATE posts SET editor_data = '{"template_v1":{"version":1,"slots":[{"kind":"video","filter":"Paris"}]}}' WHERE id = 'video';
  INSERT INTO post_tags (id, post_id, user_id, tagged_by, x, y, status, created_at, tag_time, tag_track) VALUES
    ('tag-1', 'video', 'tag-id', 'public', 0.25, 0.6, 'approved', '2026-01-05T03:00:00Z', 1.5, '[{"t":1.5,"x":0.25,"y":0.6}]');
  INSERT INTO comments (id, post_id, user_id, body, created_at) VALUES
    ('comment-1', 'video', 'tag-id', 'first', '2026-01-05T01:00:00Z'),
    ('comment-2', 'video', 'follower', 'latest', '2026-01-05T02:00:00Z');
`);
const rich = (await list('public')).reels.find((reel) => reel.id === 'video');
assert.ok(rich, 'the public video is listed with its extras');
assert.equal(rich.user_id, 'public');
assert.equal(rich.display_name, 'Public Creator');
assert.equal(rich.has_music, true);
assert.equal(rich.audio_id, 'track-1');
assert.equal(rich.audio_name, 'Proposal - SNL');
assert.equal(rich.audio_artist, 'eo');
assert.equal(rich.has_editor_template, true);
assert.equal(rich.tagged_users.length, 1);
assert.deepEqual(rich.tagged_users[0], {
  user_id: 'tag-id',
  username: 'tagged_person',
  display_name: 'Tagged Person',
  avatar_url: 'https://local.test/media/avatars/tagged.jpg',
  is_verified: true,
  is_private: false,
  x: 0.25,
  y: 0.6,
  time: 1.5,
  track: [{ t: 1.5, x: 0.25, y: 0.6 }],
});
assert.deepEqual(rich.comment_preview, {
  username: 'follower',
  display_name: 'Follower Name',
  avatar_url: '',
  is_verified: false,
});
assert.equal(rich.comments, 2);
db.exec(`
  INSERT INTO ai_characters (id, handle, name, bio, active, created_at)
    VALUES ('ai-reel-commenter', 'ai_reel_commenter', 'AI Reel Commenter', '', 1, '2026-01-05');
  INSERT INTO comments (id, post_id, user_id, body, created_at)
    VALUES ('ai-reel-comment', 'video', 'ai-reel-commenter', 'AI reply', '2026-01-05T03:00:00Z');
`);
const aiPreview = (await list()).reels.find((row) => row.id === 'video');
assert.equal(aiPreview.comments, 3);
assert.equal(aiPreview.comment_preview.username, 'ai_reel_commenter');
db.exec("UPDATE ai_characters SET active = 0 WHERE id = 'ai-reel-commenter'");
const pausedPreview = (await list()).reels.find((row) => row.id === 'video');
assert.equal(pausedPreview.comments, 2);
assert.equal(pausedPreview.comment_preview.username, rich.comment_preview.username);

const withoutMusic = (await list('follower')).reels.find((reel) => reel.id === 'private-video');
assert.equal(withoutMusic.has_music, false, 'a reel with no selected track hides the music pill');
assert.deepEqual(withoutMusic.tagged_users, []);
assert.equal(withoutMusic.comment_preview, null);
db.exec(`CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (blocker_id, blocked_id));`);
const byId = await tagPermission(env, 'public', 'tag-id');
assert.equal(byId.target.username, 'tagged_person', 'tagging resolves a stable user id');
const rawVideo = db.prepare('SELECT * FROM posts WHERE id = ?').get('video');
const [postedRow] = await mapPosts(new Request('https://local.test/api/posts/video'), env, [{
  ...rawVideo,
  username: 'public',
  display_name: 'Public Creator',
  avatar_key: 'avatars/public.jpg',
  is_verified: 0,
  is_private: 0,
}], 'public');
assert.equal(postedRow.tagged_users[0].user_id, 'tag-id');
assert.equal(postedRow.tagged_users[0].display_name, 'Tagged Person', 'a fresh post row carries enriched tags for the sheet');
assert.equal(postedRow.tagged_users[0].avatar_url, 'https://local.test/media/avatars/tagged.jpg');
assert.equal(postedRow.tagged_users[0].is_verified, true);

// Audio detail and sound reuse must enforce the same visibility as Reels.
// Reset the earlier rich-row fixture: this section checks the legacy video with no credit.
db.exec("UPDATE posts SET audio_track_id = NULL, audio_title = NULL, audio_artist = NULL WHERE id = 'video'");
db.exec(`
  ALTER TABLE posts ADD COLUMN allow_downloads INTEGER NOT NULL DEFAULT 1;
  INSERT INTO posts (id,user_id,image_key,media_type,created_at,audio_track_id,audio_title,audio_artist)
  VALUES ('photo-music','public','post/public/song.jpg','image','2026-01-05','song','Song name','Artist');`);
await ensurePostAudio({ DB: { prepare: (sql) => sql, batch: (sql) => sql.forEach(statement => db.exec(statement)) } });
const detail = async (id, viewer) => (await getPostAudio(new Request('https://local.test', {
  headers: viewer ? { 'x-test-user': viewer } : {},
}), env, { id })).json();
const original = await detail('audio-original-video');
assert.equal(original.count, 1);
assert.equal(original.reusable, true);
assert.equal(original.reels[0].audio_id, 'audio-original-video');
assert.equal(original.artist, 'public');
assert.equal((await detail('song')).name, 'Song name');
assert.equal((await detail('song')).count, 0);
await assert.rejects(detail('audio-original-private-video'), { status: 404 });
assert.equal((await detail('audio-original-private-video', 'follower')).reusable, false);
const sound = () => streamOriginalAudio(new Request('https://local.test', {
  headers: { Range: 'bytes=0-1' },
}), env, { id: 'audio-original-video' });
assert.equal((await sound()).status, 206);
db.exec("UPDATE users SET is_private=1 WHERE id='public'");
await assert.rejects(sound(), { status: 404 });
console.log('Audio detail, real video audio reuse, and private source permissions passed');
