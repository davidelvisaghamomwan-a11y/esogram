import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
source = 'const AI_CHARACTER_SCHEMA = [];\n' + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source =
  source.slice(0, start) +
  `async function currentUser(request) { const id = request.headers.get('x-test-user'); return id ? { id } : null; }\n` +
  source.slice(end, source.indexOf('const ROUTES')) +
  '\nexport { getAudio, listAudioReels, saveAudio, reportAudio, mapReel };\n';
const { getAudio, listAudioReels, saveAudio, reportAudio, mapReel } = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
);

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0;
  ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
  ALTER TABLE posts ADD COLUMN video_volume REAL NOT NULL DEFAULT 1;
  ALTER TABLE posts ADD COLUMN music_volume REAL NOT NULL DEFAULT 1;
  INSERT INTO users (id, username, display_name, email, avatar_key, is_private, created_at) VALUES
    ('creator', 'creator', 'Creator', 'creator@example.test', 'avatars/creator.jpg', 0, '2026-01-01'),
    ('fan', 'fan', 'Fan', 'fan@example.test', NULL, 0, '2026-01-01'),
    ('private_user', 'private_user', 'Private', 'private@example.test', NULL, 1, '2026-01-01'),
    ('other', 'other', 'Other', 'other@example.test', NULL, 0, '2026-01-01');
  INSERT INTO follows (follower_id, following_id, created_at) VALUES
    ('fan', 'private_user', '2026-01-01'),
    ('fan', 'other', '2026-01-01');
  INSERT INTO audios (id, owner_id, title, artist, artwork_url, is_original, source_post_id, source_key, duration, created_at) VALUES
    ('orig_post1', 'creator', 'Original audio', 'creator', NULL, 1, 'post1', 'post/creator/video.mp4', 12, '2026-01-01T00:00:00Z'),
    ('track-song', 'other', 'Song', 'Artist', 'https://cdn.test/art.jpg', 0, 'post5', 'post/other/photo.jpg', 180, '2026-01-02T00:00:00Z');
  INSERT INTO posts (id, user_id, image_key, poster_key, media_type, caption, audio_track_id, audio_title, audio_artist, video_volume, music_volume, created_at, moderation_status, audience) VALUES
    ('post1', 'creator', 'post/creator/video.mp4', 'post/creator/poster.jpg', 'video', 'the original', 'orig_post1', 'Original audio', 'creator', 1, 1, '2026-01-01T00:00:00Z', 'approved', 'EVERYONE'),
    ('post2', 'fan', 'post/fan/video.mp4', 'post/fan/poster.jpg', 'video', 'fan use', 'orig_post1', 'Original audio', 'creator', 1, 1, '2026-01-03T00:00:00Z', 'approved', 'EVERYONE'),
    ('post3', 'private_user', 'post/private/video.mp4', 'post/private/poster.jpg', 'video', 'private account', 'orig_post1', 'Original audio', 'creator', 1, 1, '2026-01-04T00:00:00Z', 'approved', 'EVERYONE'),
    ('post4', 'other', 'post/other/followers.mp4', 'post/other/followers.jpg', 'video', 'followers only', 'orig_post1', 'Original audio', 'creator', 1, 1, '2026-01-05T00:00:00Z', 'approved', 'FOLLOWERS_ONLY'),
    ('post5', 'other', 'post/other/photo.jpg', 'post/other/photo.jpg', 'image', 'photo with song', 'track-song', 'Song', 'Artist', 1, 1, '2026-01-02T00:00:00Z', 'approved', 'EVERYONE'),
    ('post6', 'other', 'post/other/legacy.mp4', 'post/other/legacy.jpg', 'video', 'legacy original', NULL, NULL, NULL, 1, 1, '2025-12-30T00:00:00Z', 'approved', 'EVERYONE'),
    ('post7', 'creator', 'post/creator/delete.mp4', 'post/creator/delete.jpg', 'video', 'deleted', 'orig_post1', 'Original audio', 'creator', 1, 1, '2026-01-06T00:00:00Z', 'approved', 'EVERYONE');
  UPDATE posts SET deleted_at = '2026-01-07T00:00:00Z' WHERE id = 'post7';
  INSERT INTO post_views (post_id, user_id, viewed_at) VALUES
    ('post1', 'fan', '2026-01-01T01:00:00Z'), ('post1', 'other', '2026-01-01T02:00:00Z'),
    ('post2', 'fan', '2026-01-03T01:00:00Z'), ('post2', 'other', '2026-01-03T02:00:00Z'),
    ('post2', 'creator', '2026-01-03T03:00:00Z'),
    ('post3', 'private_user', '2026-01-04T01:00:00Z'),
    ('post5', 'fan', '2026-01-02T01:00:00Z');
`);

const env = {
  DB: {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return {
        bind(...next) {
          args = next;
          return this;
        },
        all: async () => ({ results: statement.all(...args) }),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({ meta: statement.run(...args) }),
      };
    },
  },
};

function request(path, viewer, init = {}) {
  return new Request(`https://local.test${path}`, {
    ...init,
    headers: { ...(viewer ? { 'x-test-user': viewer } : {}), ...(init.headers ?? {}) },
  });
}
const getAudioJson = async (id, viewer) =>
  (await getAudio(request(`/api/audio/${id}`, viewer), env, { id })).json();
const listAudioJson = async (id, viewer, query = 'page=1&limit=10') =>
  (await listAudioReels(request(`/api/audio/${id}/reels?${query}`, viewer), env, { id })).json();

// Count and grid use the same audio_id; private and restricted posts stay out for guests.
const guestAudio = (await getAudioJson('orig_post1')).audio;
assert.equal(guestAudio.id, 'orig_post1');
assert.equal(guestAudio.title, 'Original audio');
assert.equal(guestAudio.username, 'creator');
assert.equal(guestAudio.artist, 'creator');
assert.equal(guestAudio.is_original, true);
assert.equal(guestAudio.reels_count, 2, 'only public posts count for a guest');
assert.equal(guestAudio.plays, 5, 'views of the visible posts only');
assert.equal(guestAudio.stream_url, 'https://local.test/media/post/creator/video.mp4');
assert.equal(guestAudio.artwork_url, 'https://local.test/media/post/creator/poster.jpg');
assert.equal(guestAudio.avatar_url, 'https://local.test/media/avatars/creator.jpg');
assert.equal(guestAudio.saved_by_me, false);

const guestGrid = await listAudioJson('orig_post1');
assert.deepEqual(guestGrid.reels.map((row) => row.id), ['post1', 'post2'], 'original post is first, then most viewed; hidden rows are left out');
assert.equal(guestGrid.reels[0].is_original_creator, true);
assert.equal(guestGrid.reels[1].is_original_creator, false);
assert.equal(guestGrid.reels[0].media_type, 'video');
assert.equal(guestGrid.reels[0].has_music, false, 'original audio is not a catalogue track');
assert.equal(guestGrid.reels[0].audio_id, 'orig_post1');
assert.equal(guestGrid.reels[1].audio_id, 'orig_post1');
assert.equal(guestGrid.reels[0].video_url, 'https://local.test/media/post/creator/video.mp4');

// A signed-in viewer sees their own restricted posts, and followers see followed rows.
const ownerAudio = (await getAudioJson('orig_post1', 'private_user')).audio;
assert.equal(ownerAudio.reels_count, 3, 'the owner sees their own private-account post');
const privateGrid = await listAudioJson('orig_post1', 'private_user');
assert.deepEqual(privateGrid.reels.map((row) => row.id), ['post1', 'post2', 'post3'], 'other posts sort by views; the private row is visible to its owner');
const fanAudio = (await getAudioJson('orig_post1', 'fan')).audio;
assert.equal(fanAudio.reels_count, 4, 'a follower sees followed private and followers-only posts');
assert.deepEqual((await listAudioJson('orig_post1', 'fan')).reels.map((row) => row.id), ['post1', 'post2', 'post3', 'post4']);
assert.equal((await listAudioJson('orig_post1')).next_cursor, null, 'a short page has no next cursor');
const paged = await listAudioJson('orig_post1', 'fan', 'page=1&limit=2');
assert.deepEqual(paged.reels.map((row) => row.id), ['post1', 'post2']);
assert.equal(paged.next_cursor, '2');

// A photo post with music counts too, and songs sort by views with no Original badge.
const songAudio = (await getAudioJson('track-song')).audio;
assert.equal(songAudio.title, 'Song');
assert.equal(songAudio.artist, 'Artist');
assert.equal(songAudio.is_original, false);
assert.equal(songAudio.reels_count, 1);
assert.equal(songAudio.stream_url, null, 'catalogue songs stream through their track id');
const songGrid = await listAudioJson('track-song');
assert.deepEqual(songGrid.reels.map((row) => row.id), ['post5']);
assert.equal(songGrid.reels[0].media_type, 'image');
assert.equal(songGrid.reels[0].is_original_creator, false);

// Old reels with no track id still resolve by their legacy creator audio id.
const legacy = (await getAudioJson('audio-original-other')).audio;
assert.equal(legacy.is_original, true);
assert.equal(legacy.username, 'other');
assert.equal(legacy.reels_count, 1);
assert.deepEqual((await listAudioJson('audio-original-other')).reels.map((row) => row.id), ['post6']);

// The legacy audio backfill names each old video by its own post id.
db.exec(`
  INSERT INTO posts (id, user_id, image_key, poster_key, media_type, caption, created_at, moderation_status, audience) VALUES
    ('post8', 'other', 'post/other/post8.mp4', 'post/other/post8.jpg', 'video', 'migrated original', '2025-12-29T00:00:00Z', 'approved', 'EVERYONE');
  UPDATE posts SET audio_track_id = 'audio-original-post8', audio_title = 'Original audio', audio_artist = 'other' WHERE id = 'post8';
`);
const migrated = (await getAudioJson('audio-original-post8')).audio;
assert.equal(migrated.is_original, true);
assert.equal(migrated.username, 'other');
assert.equal(migrated.username, 'other');
assert.equal(migrated.reels_count, 1);
assert.equal(migrated.stream_url, 'https://local.test/media/post/other/post8.mp4');
assert.deepEqual((await listAudioJson('audio-original-post8')).reels.map((row) => row.id), ['post8']);

// Save and unsave are stored in audio_saves; report writes platform_reports.
const saved = await (await saveAudio(request('/api/audio/orig_post1/save', 'fan', { method: 'POST', body: JSON.stringify({ saved: true }) }), env, { id: 'orig_post1' })).json();
assert.equal(saved.saved, true);
assert.equal((await getAudioJson('orig_post1', 'fan')).audio.saved_by_me, true);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audio_saves WHERE audio_id = ? AND user_id = ?').get('orig_post1', 'fan').n, 1);
const unsaved = await (await saveAudio(request('/api/audio/orig_post1/save', 'fan', { method: 'DELETE', body: JSON.stringify({ saved: false }) }), env, { id: 'orig_post1' })).json();
assert.equal(unsaved.saved, false);
assert.equal((await getAudioJson('orig_post1', 'fan')).audio.saved_by_me, false);
const reported = await (await reportAudio(request('/api/audio/orig_post1/report', 'fan', { method: 'POST', body: JSON.stringify({ reason: 'spam' }) }), env, { id: 'orig_post1' })).json();
assert.equal(reported.ok, true);
const reportRow = db.prepare("SELECT content_type, content_id, target_user_id, reason FROM platform_reports WHERE content_type = 'audio'").get();
assert.deepEqual({ ...reportRow }, { content_type: 'audio', content_id: 'orig_post1', target_user_id: 'creator', reason: 'spam' });

// Unknown audio ids answer 404.
await assert.rejects(() => getAudio(request('/api/audio/missing'), env, { id: 'missing' }), /No such audio/);

// Source contract checks for the write path and no name-text lookup.
const rawWorker = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
assert.match(rawWorker, /const audioTrackId = requestedAudioId \|\| \(mediaType === 'video' \? `orig_\$\{id\}` : null\)/, 'every video gets an audio id; a new original audio is created from the first video');
assert.match(rawWorker, /const createsOriginalAudio = mediaType === 'video' && !requestedAudioId;/, 'reusing an original sound keeps its first creator as owner');
assert.match(rawWorker, /INSERT OR IGNORE INTO audios \(id, owner_id, title, artist, artwork_url, is_original, source_post_id, source_key, duration, created_at\)/, 'the audio row is created with its owner');
assert.match(rawWorker, /function audioMatchSql[\s\S]*?audio_track_id = \?/, 'count, grid and audio matching use the audio id, never the title or name text');
assert.doesNotMatch(rawWorker.slice(rawWorker.indexOf('function audioMatchSql'), rawWorker.indexOf('async function resolveAudioRow')), /audio_title|audio_name/, 'audio lookup does not search name text');
for (const route of [
  "['GET', /^\\/api\\/audio\\/(?<id>[^/]+)\\/reels$/, listAudioReels]",
  "['POST', /^\\/api\\/audio\\/(?<id>[^/]+)\\/save$/, saveAudio]",
  "['DELETE', /^\\/api\\/audio\\/(?<id>[^/]+)\\/save$/, saveAudio]",
  "['POST', /^\\/api\\/audio\\/(?<id>[^/]+)\\/report$/, reportAudio]",
  "['GET', /^\\/api\\/audio\\/(?<id>[^/]+)$/, getAudio]",
]) {
  assert.ok(rawWorker.includes(route), `missing audio route: ${route}`);
}
assert.ok(rawWorker.includes('CREATE TABLE IF NOT EXISTS audios'), 'audios table');
assert.ok(rawWorker.includes('CREATE TABLE IF NOT EXISTS audio_saves'), 'audio_saves table');
assert.ok(rawWorker.includes('${VISIBLE_POSTS}') && rawWorker.includes('${POST_AUDIENCE_VISIBILITY}'), 'audio count/grid apply the post visibility rules');

console.log('Audio Worker checks passed');
