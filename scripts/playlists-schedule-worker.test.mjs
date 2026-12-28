import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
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
  + '\nexport { createPost, postPayload, ensureSchema, listScheduledPosts, rescheduleScheduledPost, cancelScheduledPost, publishDueScheduledPosts, listPlaylists, createPlaylist, getPlaylist, updatePlaylist, deletePlaylist, addPlaylistItem, removePlaylistItem };';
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
    ('other', 'otheruser', 'other@example.test', 0, '2026-01-01'),
    ('visitor', 'visitor', 'visitor@example.test', 0, '2026-01-01');
  INSERT INTO posts (id, user_id, image_key, media_type, created_at, moderation_status, audience, allow_comments, allow_reuse, content_disclosure, ai_generated) VALUES
    ('p-public', 'owner', 'post/owner/public.jpg', 'image', '2026-01-10', 'approved', 'EVERYONE', 1, 0, 'none', 0),
    ('p-friends', 'owner', 'post/owner/friends.jpg', 'image', '2026-01-09', 'approved', 'FRIENDS', 1, 0, 'none', 0),
    ('p-private', 'owner', 'post/owner/private.jpg', 'image', '2026-01-08', 'approved', 'ONLY_ME', 1, 0, 'none', 0),
    ('p-other', 'other', 'post/other/public.jpg', 'image', '2026-01-07', 'approved', 'EVERYONE', 1, 0, 'none', 0),
    ('p-video', 'owner', 'post/owner/video.mp4', 'video', '2026-01-06', 'approved', 'EVERYONE', 1, 1, 'none', 0),
    ('p-scheduled', 'other', 'post/other/scheduled.jpg', 'image', '2026-01-06', 'scheduled', 'EVERYONE', 1, 0, 'none', 0);
  UPDATE posts SET schedule_status = 'scheduled', scheduled_at = '2027-01-01T00:00:00.000Z' WHERE id = 'p-scheduled';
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
            first: async () => db.prepare(sql).get(...args) ?? null,
            all: async () => ({ results: db.prepare(sql).all(...args) }),
            run: () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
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
const delays = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const future = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();

/* ------------------------------ Scheduled posts ----------------------------- */
const publishKey = '11111111-1111-4111-8111-111111111111';
const firstSchedule = future(10);
const scheduledResponse = await api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/later.jpg', caption: 'Later post', scheduled_at: firstSchedule,
  publish_key: publishKey, audience: 'EVERYONE',
}), env);
assert.equal(scheduledResponse.status, 201);
const scheduledBody = await scheduledResponse.json();
assert.equal(scheduledBody.scheduled, true);
assert.equal(scheduledBody.scheduled_post.id, `editor-${publishKey}`);
assert.equal(scheduledBody.scheduled_post.scheduled_at, firstSchedule);
assert.equal(scheduledBody.post, undefined, 'a scheduled create does not return a published post');
const scheduledId = scheduledBody.scheduled_post.id;
let row = db.prepare('SELECT * FROM posts WHERE id = ?').get(scheduledId);
assert.equal(row.schedule_status, 'scheduled');
assert.equal(row.moderation_status, 'scheduled');
assert.equal(row.scheduled_moderation_status, 'approved');
await assert.rejects(api.postPayload(req('/api/posts/' + scheduledId, 'owner'), env, scheduledId, 'owner'), { status: 404, code: 'post_unavailable' });

const replay = await api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/later.jpg', caption: 'Later post', scheduled_at: firstSchedule, publish_key: publishKey,
}), env);
assert.equal(replay.status, 201);
assert.equal((await replay.json()).scheduled_post.id, scheduledId);
assert.equal(db.prepare("SELECT COUNT(*) AS total FROM posts WHERE caption = 'Later post'").get().total, 1, 'a publish-key retry does not duplicate the scheduled row');

await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/past.jpg', caption: 'Past', scheduled_at: new Date(Date.now() - 60_000).toISOString(),
}), env), { status: 400, code: 'invalid_schedule' });
await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/far.jpg', caption: 'Far', scheduled_at: future(75 * 24 * 60 + 10),
}), env), { status: 400, code: 'invalid_schedule' });
await assert.rejects(api.listScheduledPosts(req('/api/scheduled-posts', null), env), { status: 401 });

let listed = await (await api.listScheduledPosts(req('/api/scheduled-posts', 'owner'), env)).json();
assert.deepEqual(listed.items.map((item) => item.id), [scheduledId]);
assert.ok(listed.items[0].preview_url.includes('post/owner/later.jpg'));
assert.equal(listed.items[0].caption, 'Later post');
assert.equal(listed.items[0].media_type, 'image');
assert.deepEqual((await (await api.listScheduledPosts(req('/api/scheduled-posts', 'visitor'), env)).json()).items, []);

const rescheduledAt = future(30);
await assert.rejects(api.rescheduleScheduledPost(req('/api/scheduled-posts/' + scheduledId, 'visitor', 'PATCH', { scheduled_at: rescheduledAt }), env, { id: scheduledId }), { status: 403, code: 'not_owner' });
await assert.rejects(api.rescheduleScheduledPost(req('/api/scheduled-posts/' + scheduledId, 'owner', 'PATCH', { scheduled_at: new Date(Date.now() - 1000).toISOString() }), env, { id: scheduledId }), { status: 400, code: 'invalid_schedule' });
const rescheduled = await (await api.rescheduleScheduledPost(req('/api/scheduled-posts/' + scheduledId, 'owner', 'PATCH', { scheduled_at: rescheduledAt }), env, { id: scheduledId })).json();
assert.deepEqual(rescheduled, { id: scheduledId, scheduled_at: rescheduledAt });
assert.equal(db.prepare('SELECT scheduled_at FROM posts WHERE id = ?').get(scheduledId).scheduled_at, rescheduledAt);
await assert.rejects(api.rescheduleScheduledPost(req('/api/scheduled-posts/missing', 'owner', 'PATCH', { scheduled_at: rescheduledAt }), env, { id: 'missing' }), { status: 404, code: 'not_found' });

// A due post becomes visible only after the due sweep runs.
const past = new Date(Date.now() - 1000).toISOString();
db.prepare('UPDATE posts SET scheduled_at = ? WHERE id = ?').run(past, scheduledId);
listed = await (await api.listScheduledPosts(req('/api/scheduled-posts', 'owner'), env)).json();
assert.deepEqual(listed.items, [], 'a due post leaves the scheduled list');
row = db.prepare('SELECT * FROM posts WHERE id = ?').get(scheduledId);
assert.equal(row.schedule_status, 'published');
assert.equal(row.moderation_status, 'approved');
assert.equal(row.created_at, past);
const publishedPost = await api.postPayload(req('/api/posts/' + scheduledId, 'visitor'), env, scheduledId, 'visitor');
assert.equal(publishedPost.caption, 'Later post');
await assert.rejects(api.cancelScheduledPost(req('/api/scheduled-posts/' + scheduledId, 'owner', 'DELETE'), env, { id: scheduledId }), { status: 404, code: 'not_found' });

// An audience-restricted scheduled post stays private until due, then obeys audience.
const friendsKey = '22222222-2222-4222-8222-222222222222';
const friendsScheduled = await (await api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/friends-later.jpg', caption: 'Friends later', audience: 'FRIENDS',
  scheduled_at: future(15), publish_key: friendsKey,
}), env)).json();
const friendsId = friendsScheduled.scheduled_post.id;
await assert.rejects(api.postPayload(req('/api/posts/' + friendsId, 'owner'), env, friendsId, 'owner'), { status: 404, code: 'post_unavailable' });
db.prepare('UPDATE posts SET scheduled_at = ? WHERE id = ?').run(past, friendsId);
await api.publishDueScheduledPosts(env);
assert.equal(db.prepare('SELECT schedule_status FROM posts WHERE id = ?').get(friendsId).schedule_status, 'published');
assert.equal((await api.postPayload(req('/api/posts/' + friendsId, 'owner'), env, friendsId, 'owner')).caption, 'Friends later');
await assert.rejects(api.postPayload(req('/api/posts/' + friendsId, 'visitor'), env, friendsId, 'visitor'), { status: 404, code: 'post_unavailable' });

// A scheduled post whose stored moderation was blocked stays hidden after the sweep.
const blockedKey = '33333333-3333-4333-8333-333333333333';
const blockedScheduled = await (await api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/blocked-later.jpg', caption: 'Blocked later', scheduled_at: future(20), publish_key: blockedKey,
}), env)).json();
const blockedId = blockedScheduled.scheduled_post.id;
db.prepare("UPDATE posts SET scheduled_at = ?, scheduled_moderation_status = 'blocked' WHERE id = ?").run(past, blockedId);
await api.publishDueScheduledPosts(env);
const blockedRow = db.prepare('SELECT * FROM posts WHERE id = ?').get(blockedId);
assert.equal(blockedRow.schedule_status, 'published');
assert.equal(blockedRow.moderation_status, 'blocked');
await assert.rejects(api.postPayload(req('/api/posts/' + blockedId, 'owner'), env, blockedId, 'owner'), { status: 404, code: 'post_unavailable' });

// Cancel removes the scheduled post and blocks publish-key replay.
const cancelKey = '44444444-4444-4444-8444-444444444444';
const cancelScheduled = await (await api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/cancel-later.jpg', caption: 'Cancel later', scheduled_at: future(25), publish_key: cancelKey,
}), env)).json();
const cancelId = cancelScheduled.scheduled_post.id;
await assert.rejects(api.cancelScheduledPost(req('/api/scheduled-posts/' + cancelId, 'visitor', 'DELETE'), env, { id: cancelId }), { status: 403, code: 'not_owner' });
assert.deepEqual(await (await api.cancelScheduledPost(req('/api/scheduled-posts/' + cancelId, 'owner', 'DELETE'), env, { id: cancelId })).json(), { success: true, id: cancelId });
const cancelRow = db.prepare('SELECT * FROM posts WHERE id = ?').get(cancelId);
assert.equal(cancelRow.schedule_status, 'cancelled');
assert.ok(cancelRow.deleted_at);
await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/cancel-later.jpg', caption: 'Cancel later', scheduled_at: future(25), publish_key: cancelKey,
}), env), { status: 409, code: 'publish_conflict' });
assert.deepEqual((await (await api.listScheduledPosts(req('/api/scheduled-posts', 'owner'), env)).json()).items, []);
console.log('scheduled post worker tests passed');

/* ------------------------------ Internal video link ------------------------- */
const linkedResponse = await api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/linked-post.jpg', caption: 'A post with a linked video', linked_post_id: 'p-video',
}), env);
assert.equal(linkedResponse.status, 201);
const linkedBody = await linkedResponse.json();
assert.equal(linkedBody.linked_post_id, 'p-video');
assert.equal((await api.postPayload(req('/api/posts/' + linkedBody.id, 'owner'), env, linkedBody.id, 'owner')).linked_post_id, 'p-video');
await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/bad-link.jpg', caption: 'Link to a photo', linked_post_id: 'p-public',
}), env), { status: 400, code: 'invalid_linked_post' });
await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/bad-link-2.jpg', caption: 'Link to a hidden video', linked_post_id: 'p-scheduled',
}), env), { status: 400, code: 'invalid_linked_post' });
await assert.rejects(api.createPost(req('/api/posts', 'owner', 'POST', {
  image_key: 'post/owner/bad-link-3.jpg', caption: 'Link to a missing video', linked_post_id: 'missing',
}), env), { status: 400, code: 'invalid_linked_post' });
console.log('internal video link worker tests passed');

/* --------------------------------- Playlists -------------------------------- */
await assert.rejects(api.listPlaylists(req('/api/playlists', null), env), { status: 401 });
await assert.rejects(api.createPlaylist(req('/api/playlists', 'owner', 'POST', { name: '   ' }), env), { status: 400, code: 'invalid_name' });
await assert.rejects(api.createPlaylist(req('/api/playlists', 'owner', 'POST', { name: 'x'.repeat(81) }), env), { status: 400, code: 'invalid_name' });

const publicPlaylist = (await (await api.createPlaylist(req('/api/playlists', 'owner', 'POST', {
  name: 'Favorites', description: 'My picks', is_private: false,
}), env)).json()).playlist;
assert.equal(publicPlaylist.item_count, 0);
assert.equal(publicPlaylist.is_private, false);
assert.equal(publicPlaylist.cover_url, '');
const privatePlaylist = (await (await api.createPlaylist(req('/api/playlists', 'owner', 'POST', {
  name: 'Private picks', is_private: true,
}), env)).json()).playlist;
assert.equal(privatePlaylist.is_private, true);
let ownerLists = (await (await api.listPlaylists(req('/api/playlists', 'owner'), env)).json()).playlists;
assert.deepEqual(ownerLists.map((item) => item.name).sort(), ['Favorites', 'Private picks']);
assert.deepEqual((await (await api.listPlaylists(req('/api/playlists', 'visitor'), env)).json()).playlists, []);

const add = (playlistId, postId, user = 'owner') => api.addPlaylistItem(req(`/api/playlists/${playlistId}/items`, user, 'POST', { post_id: postId }), env, { id: playlistId });
const remove = (playlistId, postId, user = 'owner') => api.removePlaylistItem(req(`/api/playlists/${playlistId}/items/${postId}`, user, 'DELETE'), env, { id: playlistId, postId });

assert.deepEqual(await (await add(publicPlaylist.id, 'p-public')).json(), { success: true, playlist_id: publicPlaylist.id, post_id: 'p-public' });
await add(publicPlaylist.id, 'p-public');
await delays(5);
await add(publicPlaylist.id, 'p-friends');
await delays(5);
await add(privatePlaylist.id, 'p-private');
await add(privatePlaylist.id, 'p-other');
await assert.rejects(add(publicPlaylist.id, 'missing'), { status: 404, code: 'not_found' });
await assert.rejects(add(publicPlaylist.id, 'p-scheduled'), { status: 404, code: 'not_found' });
await assert.rejects(add(publicPlaylist.id, 'p-public', 'visitor'), { status: 403, code: 'not_owner' });
await assert.rejects(add('missing', 'p-public'), { status: 404, code: 'not_found' });
assert.equal(db.prepare('SELECT COUNT(*) AS total FROM playlist_items WHERE playlist_id = ?').get(publicPlaylist.id).total, 2, 'adding the same post twice is idempotent');

ownerLists = (await (await api.listPlaylists(req('/api/playlists?post_id=p-public', 'owner'), env)).json()).playlists;
assert.equal(ownerLists.find((item) => item.id === publicPlaylist.id).has_post, true);
assert.equal(ownerLists.find((item) => item.id === privatePlaylist.id).has_post, false);
assert.equal(ownerLists.find((item) => item.id === publicPlaylist.id).item_count, 2);
const publicSummary = ownerLists.find((item) => item.id === publicPlaylist.id);
assert.ok(publicSummary.cover_url.includes('post/owner/friends.jpg'), 'owner sees the newest item as the cover');
const privateSummary = ownerLists.find((item) => item.id === privatePlaylist.id);
assert.equal(privateSummary.item_count, 2);

const ownerDetail = await (await api.getPlaylist(req('/api/playlists/' + publicPlaylist.id, 'owner'), env, { id: publicPlaylist.id })).json();
assert.deepEqual(ownerDetail.items.map((item) => item.id), ['p-friends', 'p-public']);
assert.equal(ownerDetail.playlist.item_count, 2);
assert.equal(ownerDetail.playlist.cover_url.includes('post/owner/friends.jpg'), true);

const visitorDetail = await (await api.getPlaylist(req('/api/playlists/' + publicPlaylist.id, 'visitor'), env, { id: publicPlaylist.id })).json();
assert.deepEqual(visitorDetail.items.map((item) => item.id), ['p-public'], 'public playlist hides posts that the viewer cannot see');
assert.equal(visitorDetail.playlist.item_count, 1, 'public playlist count matches visible items');
assert.equal(visitorDetail.playlist.cover_url.includes('post/owner/public.jpg'), true, 'public playlist cover does not leak a restricted post');
await assert.rejects(api.getPlaylist(req('/api/playlists/' + privatePlaylist.id, 'visitor'), env, { id: privatePlaylist.id }), { status: 404, code: 'not_found' });
const privateDetail = await (await api.getPlaylist(req('/api/playlists/' + privatePlaylist.id, 'owner'), env, { id: privatePlaylist.id })).json();
assert.deepEqual(privateDetail.items.map((item) => item.id).sort(), ['p-other', 'p-private']);
assert.equal(privateDetail.playlist.is_private, true);
await assert.rejects(api.getPlaylist(req('/api/playlists/missing', 'owner'), env, { id: 'missing' }), { status: 404, code: 'not_found' });
await assert.rejects(api.getPlaylist(req('/api/playlists/' + publicPlaylist.id, null), env, { id: publicPlaylist.id }), { status: 401 });

await assert.rejects(api.updatePlaylist(req('/api/playlists/' + publicPlaylist.id, 'visitor', 'PATCH', { name: 'Hijacked' }), env, { id: publicPlaylist.id }), { status: 403, code: 'not_owner' });
await assert.rejects(api.updatePlaylist(req('/api/playlists/' + publicPlaylist.id, 'owner', 'PATCH', { name: '' }), env, { id: publicPlaylist.id }), { status: 400, code: 'invalid_name' });
await assert.rejects(api.updatePlaylist(req('/api/playlists/missing', 'owner', 'PATCH', { name: 'Missing' }), env, { id: 'missing' }), { status: 404, code: 'not_found' });
const updated = await (await api.updatePlaylist(req('/api/playlists/' + publicPlaylist.id, 'owner', 'PATCH', {
  name: 'Best picks', description: 'Updated', is_private: true,
}), env, { id: publicPlaylist.id })).json();
assert.equal(updated.playlist.name, 'Best picks');
assert.equal(updated.playlist.description, 'Updated');
assert.equal(updated.playlist.is_private, true);
assert.equal(updated.playlist.item_count, 2);
assert.equal(updated.playlist.cover_url.includes('post/owner/friends.jpg'), true);
await assert.rejects(api.getPlaylist(req('/api/playlists/' + publicPlaylist.id, 'visitor'), env, { id: publicPlaylist.id }), { status: 404, code: 'not_found' }, 'a playlist made private disappears from other users');

await assert.rejects(remove(publicPlaylist.id, 'p-friends', 'visitor'), { status: 403, code: 'not_owner' });
await assert.rejects(remove('missing', 'p-public'), { status: 404, code: 'not_found' });
assert.deepEqual(await (await remove(publicPlaylist.id, 'p-friends')).json(), { success: true });
let detailAfterRemove = await (await api.getPlaylist(req('/api/playlists/' + publicPlaylist.id, 'owner'), env, { id: publicPlaylist.id })).json();
assert.deepEqual(detailAfterRemove.items.map((item) => item.id), ['p-public']);
assert.equal(detailAfterRemove.playlist.item_count, 1);
assert.equal(detailAfterRemove.playlist.cover_url.includes('post/owner/public.jpg'), true);

await assert.rejects(api.deletePlaylist(req('/api/playlists/' + publicPlaylist.id, 'visitor', 'DELETE'), env, { id: publicPlaylist.id }), { status: 403, code: 'not_owner' });
await assert.rejects(api.deletePlaylist(req('/api/playlists/missing', 'owner', 'DELETE'), env, { id: 'missing' }), { status: 404, code: 'not_found' });
assert.deepEqual(await (await api.deletePlaylist(req('/api/playlists/' + publicPlaylist.id, 'owner', 'DELETE'), env, { id: publicPlaylist.id })).json(), { success: true });
await assert.rejects(api.getPlaylist(req('/api/playlists/' + publicPlaylist.id, 'owner'), env, { id: publicPlaylist.id }), { status: 404, code: 'not_found' });
assert.equal(db.prepare('SELECT COUNT(*) AS total FROM playlist_items WHERE playlist_id = ?').get(publicPlaylist.id).total, 0, 'deleting a playlist removes its item rows');
console.log('playlist worker tests passed');
