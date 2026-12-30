import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Runs the real Worker archive delete, poster and DM handlers against SQLite.
let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
// Replace every imported symbol with a stub so this inline Worker copy stays in
// sync when index.js adds or removes imports.
const importNames = new Set();
source = source.replace(/^import \{([^}]+)\} from '.*?';\r?\n/gm, (_line, names) => {
  for (const part of names.split(',')) {
    const name = part.trim().split(/\s+as\s+/).pop();
    if (/^[A-Za-z_$][\w$]*$/.test(name)) importNames.add(name);
  }
  return '';
});
const arrayStubs = new Set(['OPEN_LUT_SOURCES', 'AR_ENGINE_FILES', 'AR_EFFECTS', 'AR_EFFECT_CATEGORIES',
  'AI_CHARACTER_SCHEMA', 'AUTO_MUSIC_SCHEMA', 'INTEREST_CATEGORIES']);
const routeStubs = new Set(['d1AdminRoutes', 'r2AdminRoutes', 'aiCharacterRoutes']);
const stubs = [...importNames].map((name) => arrayStubs.has(name)
  ? `const ${name}=[];`
  : routeStubs.has(name) ? `const ${name}=()=>[];` : `const ${name}=()=>undefined;`).join('');
source = `${stubs}\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request, env) {
  const id = request.headers.get('x-test-user');
  return id ? one(env, 'SELECT * FROM users WHERE id = ?', id) : null;
}
` + source.slice(end);
source += '\nexport { deleteStory, deleteStoryArchive, setStoryPoster, listStoryArchive, threadMessages };\n';
const handlers = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, is_private INTEGER, deactivated_at TEXT, deletion_requested_at TEXT, avatar_key TEXT, is_verified INTEGER, is_ai INTEGER DEFAULT 0, email TEXT);
  CREATE TABLE platform_moderators (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, user_id TEXT, added_by TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE stories (id TEXT PRIMARY KEY, user_id TEXT, audience TEXT, media_key TEXT, media_type TEXT, created_at TEXT, expires_at TEXT, moderation_status TEXT, poster_key TEXT, duration INTEGER, background_color TEXT, stickers TEXT, text_layers TEXT, drawings TEXT, caption TEXT, save_to_archive INTEGER DEFAULT 1, is_highlighted INTEGER DEFAULT 0, highlight_id TEXT);
  CREATE TABLE story_archive (story_id TEXT PRIMARY KEY, user_id TEXT, media_key TEXT, created_at TEXT, archived_at TEXT, is_archived INTEGER DEFAULT 1);
  CREATE TABLE story_highlights (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, cover_key TEXT, created_at TEXT);
  CREATE TABLE story_highlight_items (highlight_id TEXT, story_id TEXT, created_at TEXT, PRIMARY KEY(highlight_id, story_id));
  CREATE TABLE story_mentions (story_id TEXT, user_id TEXT, PRIMARY KEY(story_id, user_id));
  CREATE TABLE story_views (story_id TEXT, viewer_id TEXT, seen_at TEXT, PRIMARY KEY(story_id, viewer_id));
  CREATE TABLE story_reactions (id TEXT PRIMARY KEY, story_id TEXT, user_id TEXT, emoji TEXT, created_at TEXT);
  CREATE TABLE story_poll_votes (story_id TEXT, user_id TEXT, option_index INTEGER, created_at TEXT, PRIMARY KEY(story_id, user_id));
  CREATE TABLE story_question_answers (id TEXT PRIMARY KEY, story_id TEXT, user_id TEXT, answer TEXT, created_at TEXT);
  CREATE TABLE story_reply_ai (message_id TEXT PRIMARY KEY, story_id TEXT, character_id TEXT, reply_message_id TEXT, status TEXT, created_at TEXT, completed_at TEXT);
  CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, actor_id TEXT, type TEXT, post_id TEXT, story_id TEXT, thread_id TEXT, moderation_reason TEXT, moderation_content_type TEXT, created_at TEXT, read_at TEXT);
  CREATE TABLE moderation_audit (id TEXT PRIMARY KEY, moderator_id TEXT, target_user_id TEXT, action TEXT, reason TEXT, created_at TEXT);
  CREATE TABLE threads (id TEXT PRIMARY KEY, created_at TEXT);
  CREATE TABLE thread_members (thread_id TEXT, user_id TEXT);
  CREATE TABLE messages (id TEXT PRIMARY KEY, thread_id TEXT, sender_id TEXT, body TEXT, media_key TEXT, created_at TEXT, kind TEXT, duration_ms INTEGER, story_id TEXT, story_action TEXT, story_highlight_id TEXT, story_thumb_key TEXT);
  CREATE TABLE message_reads (message_id TEXT, user_id TEXT, read_at TEXT, PRIMARY KEY(message_id, user_id));
  CREATE TABLE message_deletions (message_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(message_id, user_id));
  CREATE TABLE user_settings (user_id TEXT, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY (user_id, key));
  CREATE TABLE posts (id TEXT PRIMARY KEY, image_key TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, original_key TEXT, deleted_at TEXT);
  CREATE TABLE post_media (post_id TEXT, image_key TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT);
  CREATE TABLE ai_character_posts (id TEXT PRIMARY KEY, media_key TEXT, media_keys TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT);
  CREATE TABLE ai_character_scheduled_posts (id TEXT PRIMARY KEY, media_key TEXT, media_keys TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT);
  CREATE TABLE ai_characters (id TEXT PRIMARY KEY, avatar_key TEXT);
  CREATE TABLE ads (id TEXT PRIMARY KEY, media_key TEXT, advertiser_avatar_key TEXT);

  INSERT INTO users VALUES
    ('owner', 'maya', 'Maya', 0, NULL, NULL, 'profile/owner/avatar.jpg', 1, 0, 'owner@test'),
    ('friend', 'friend', 'Friend', 0, NULL, NULL, 'profile/friend/avatar.jpg', 0, 0, 'friend@test'),
    ('other', 'other', 'Other', 0, NULL, NULL, NULL, 0, 0, 'other@test'),
    ('mod', 'moduser', 'Mod', 0, NULL, NULL, NULL, 1, 0, 'mod@test');
  INSERT INTO platform_moderators VALUES ('pm-1', 'mod@test', 'mod', 'admin', '2026-12-01T00:00:00.000Z');

  INSERT INTO stories (id, user_id, audience, media_key, media_type, created_at, expires_at, moderation_status, poster_key, duration, background_color, stickers, text_layers, drawings, caption, save_to_archive, is_highlighted, highlight_id) VALUES
    ('vid-arch', 'owner', 'EVERYONE', 'story/owner/vid.mp4', 'VIDEO', '2026-12-19T10:00:00.000Z', '2026-12-20T10:00:00.000Z', 'approved', 'story/owner/vid.jpg', 7, '#000', '[]', '[]', '[]', 'Archived clip', 1, 1, 'hl-1'),
    ('vid-fail', 'owner', 'EVERYONE', 'story/owner/fail.mp4', 'VIDEO', '2026-12-19T11:00:00.000Z', '2026-12-20T11:00:00.000Z', 'approved', NULL, 4, '#000', '[]', '[]', '[]', 'Retry clip', 1, 1, 'hl-2'),
    ('vid-all-a', 'owner', 'EVERYONE', 'story/owner/all-a.mp4', 'VIDEO', '2026-12-18T10:00:00.000Z', '2026-12-19T10:00:00.000Z', 'approved', 'story/owner/all-a.jpg', 5, '#000', '[]', '[]', '[]', 'All A', 1, 0, NULL),
    ('vid-all-b', 'owner', 'EVERYONE', 'story/owner/all-b.jpg', 'IMAGE', '2026-12-18T11:00:00.000Z', '2026-12-19T11:00:00.000Z', 'approved', NULL, 5, '#000', '[]', '[]', '[]', 'All B', 1, 0, NULL),
    ('vid-active', 'owner', 'EVERYONE', 'story/owner/active.mp4', 'VIDEO', '2026-12-21T10:00:00.000Z', '2099-01-01T00:00:00.000Z', 'approved', 'story/owner/active.jpg', 5, '#000', '[]', '[]', '[]', 'Still live', 1, 0, NULL),
    ('friend-pic', 'friend', 'EVERYONE', 'story/friend/pic.jpg', 'IMAGE', '2026-12-19T10:00:00.000Z', '2026-12-20T10:00:00.000Z', 'approved', NULL, 5, '#000', '[]', '[]', '[]', 'Friend old', 1, 0, NULL);

  INSERT INTO story_archive VALUES
    ('vid-arch', 'owner', 'story/owner/vid.mp4', '2026-12-19T10:00:00.000Z', '2026-12-20T10:00:00.000Z', 1),
    ('vid-fail', 'owner', 'story/owner/fail.mp4', '2026-12-19T11:00:00.000Z', '2026-12-20T11:00:00.000Z', 1),
    ('vid-all-a', 'owner', 'story/owner/all-a.mp4', '2026-12-18T10:00:00.000Z', '2026-12-19T10:00:00.000Z', 1),
    ('vid-all-b', 'owner', 'story/owner/all-b.jpg', '2026-12-18T11:00:00.000Z', '2026-12-19T11:00:00.000Z', 1);

  INSERT INTO story_highlights VALUES
    ('hl-1', 'owner', 'Travel', 'story/owner/vid.jpg', '2026-12-19T10:00:00.000Z'),
    ('hl-2', 'owner', 'Retry', NULL, '2026-12-19T11:00:00.000Z');
  INSERT INTO story_highlight_items VALUES
    ('hl-1', 'vid-arch', '2026-12-19T10:00:00.000Z'),
    ('hl-2', 'vid-fail', '2026-12-19T11:00:00.000Z');

  INSERT INTO story_views VALUES ('vid-arch', 'friend', '2026-12-19T10:05:00.000Z'), ('vid-fail', 'friend', '2026-12-19T11:05:00.000Z');
  INSERT INTO story_reactions VALUES ('r1', 'vid-arch', 'friend', '❤️', '2026-12-19T10:06:00.000Z');
  INSERT INTO story_poll_votes VALUES ('vid-arch', 'friend', 0, '2026-12-19T10:06:00.000Z');
  INSERT INTO story_question_answers VALUES ('q1', 'vid-arch', 'friend', 'Nice', '2026-12-19T10:07:00.000Z');
  INSERT INTO story_mentions VALUES ('vid-arch', 'friend');
  INSERT INTO story_reply_ai VALUES ('m1', 'vid-arch', 'owner', NULL, 'done', '2026-12-19T10:08:00.000Z', NULL);
  INSERT INTO notifications (id, user_id, actor_id, type, post_id, story_id, thread_id, created_at, read_at) VALUES ('n1', 'owner', 'friend', 'story_reply', NULL, 'vid-arch', 't1', '2026-12-19T10:08:00.000Z', NULL);

  INSERT INTO threads VALUES ('t1', '2026-12-19T10:08:00.000Z');
  INSERT INTO thread_members VALUES ('t1', 'owner'), ('t1', 'friend');
  INSERT INTO messages VALUES ('m1', 't1', 'friend', 'Archived clip looks great', NULL, '2026-12-19T10:08:00.000Z', 'story_reply', 0, 'vid-arch', 'reply', NULL, 'story/owner/vid.jpg');
`);

const DB = {
  async batch(statements) {
    const results = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  },
  prepare(sql) {
    let params = [];
    return {
      bind(...values) { params = values; return this; },
      async first() { return db.prepare(sql).get(...params) ?? null; },
      async all() { return { results: db.prepare(sql).all(...params) }; },
      async run() { const result = db.prepare(sql).run(...params); return { meta: { changes: Number(result.changes) } }; },
    };
  },
};

const files = new Map([
  ['story/owner/vid.mp4', 'video'],
  ['story/owner/vid.jpg', 'poster'],
  ['story/owner/fail.mp4', 'video'],
  ['story/owner/all-a.mp4', 'video'],
  ['story/owner/all-a.jpg', 'poster'],
  ['story/owner/all-b.jpg', 'image'],
  ['story/owner/active.mp4', 'video'],
  ['story/owner/active.jpg', 'poster'],
  ['story/friend/pic.jpg', 'image'],
]);
const deletedKeys = [];
let failDeleteKey = null;
const env = {
  DB,
  FILES: {
    async head(key) { return files.has(key) ? { key } : null; },
    async get(key) { return files.has(key) ? { body: files.get(key) } : null; },
    async put(key, body) { files.set(key, body); },
    async delete(key) {
      if (failDeleteKey && key === failDeleteKey) throw new Error('R2 temporarily unavailable');
      deletedKeys.push(key);
      files.delete(key);
    },
  },
};
const request = (id, method = 'GET', body, path = '/api/me/story-archive') => new Request(`https://local.test${path}`, {
  method,
  headers: { ...(id ? { 'x-test-user': id } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
});
const data = (response) => response.json();
const count = (sql, ...params) => db.prepare(sql).get(...params).count;

// 1. Archive list shows only expired saved stories, newest first.
const archive = await data(await handlers.listStoryArchive(request('owner'), env));
assert.deepEqual(archive.stories.map((story) => story.id).sort(), ['vid-all-a', 'vid-all-b', 'vid-arch', 'vid-fail']);
assert.ok(archive.stories.find((story) => story.id === 'vid-arch').thumbnail_url.includes('/media/story/owner/vid.jpg'));

// 2. Only the owner can delete: a different account gets 403 and nothing is touched.
await assert.rejects(() => handlers.deleteStory(request('friend', 'DELETE'), env, { id: 'vid-arch' }), (error) => error.status === 403);
await assert.rejects(() => handlers.deleteStory(request(null, 'DELETE'), env, { id: 'vid-arch' }), (error) => error.status === 401);
assert.equal(count("SELECT COUNT(*) AS count FROM stories WHERE id='vid-arch'"), 1);
assert.equal(deletedKeys.length, 0);

// 3. Server-side poster backfill route: owner only, key must exist under story/<owner>/.
await assert.rejects(
  () => handlers.setStoryPoster(request('owner', 'POST', { poster_key: 'story/owner/not-uploaded.jpg' }), env, { id: 'vid-fail' }),
  (error) => error.status === 400 && error.code === 'invalid_poster'
);
files.set('story/owner/fail-poster.jpg', 'poster-bytes');
await assert.rejects(
  () => handlers.setStoryPoster(request('friend', 'POST', { poster_key: 'story/owner/fail-poster.jpg' }), env, { id: 'vid-fail' }),
  (error) => error.status === 403
);
const backfilled = await data(await handlers.setStoryPoster(request('owner', 'POST', { poster_key: 'story/owner/fail-poster.jpg' }), env, { id: 'vid-fail' }));
assert.equal(backfilled.ok, true);
assert.equal(db.prepare("SELECT poster_key FROM stories WHERE id='vid-fail'").get().poster_key, 'story/owner/fail-poster.jpg');

// 4. Storage failure keeps the rows and reports failure; retry then deletes everything.
failDeleteKey = 'story/owner/fail.mp4';
await assert.rejects(() => handlers.deleteStory(request('owner', 'DELETE'), env, { id: 'vid-fail' }), /R2 temporarily unavailable/);
assert.equal(count("SELECT COUNT(*) AS count FROM stories WHERE id='vid-fail'"), 1, 'story row stays when R2 delete fails');
assert.equal(count("SELECT COUNT(*) AS count FROM story_archive WHERE story_id='vid-fail'"), 1, 'archive row stays when R2 delete fails');
assert.equal(count("SELECT COUNT(*) AS count FROM story_views WHERE story_id='vid-fail'"), 1, 'views stay when R2 delete fails');
assert.equal(count("SELECT COUNT(*) AS count FROM story_highlights WHERE id='hl-2'"), 1, 'highlight stays when R2 delete fails');
failDeleteKey = null;
const deletedFail = await data(await handlers.deleteStory(request('owner', 'DELETE'), env, { id: 'vid-fail' }));
assert.equal(deletedFail.deleted, true);
assert.equal(files.has('story/owner/fail.mp4'), false);
assert.equal(files.has('story/owner/fail-poster.jpg'), false);
assert.equal(count("SELECT COUNT(*) AS count FROM stories WHERE id='vid-fail'"), 0);
assert.equal(count("SELECT COUNT(*) AS count FROM story_highlights WHERE id='hl-2'"), 0, 'empty highlight is removed');

// 5. Rigid single delete removes R2 video + poster and every dependent record.
const deleted = await data(await handlers.deleteStory(request('owner', 'DELETE'), env, { id: 'vid-arch' }));
assert.equal(deleted.deleted, true);
assert.equal(deleted.media_deleted, true);
assert.equal(files.has('story/owner/vid.mp4'), false, 'video file is deleted from storage');
assert.equal(files.has('story/owner/vid.jpg'), false, 'thumbnail file is deleted from storage');
assert.deepEqual(deletedKeys.filter((key) => key.startsWith('story/owner/vid.')).sort(), ['story/owner/vid.jpg', 'story/owner/vid.mp4']);
for (const [table, column] of [
  ['stories', 'id'], ['story_archive', 'story_id'], ['story_highlight_items', 'story_id'], ['story_views', 'story_id'],
  ['story_reactions', 'story_id'], ['story_poll_votes', 'story_id'], ['story_question_answers', 'story_id'],
  ['story_mentions', 'story_id'], ['story_reply_ai', 'story_id'], ['notifications', 'story_id'],
]) {
  assert.equal(count(`SELECT COUNT(*) AS count FROM ${table} WHERE ${column}='vid-arch'`), 0, `${table} row is gone`);
}
assert.equal(count("SELECT COUNT(*) AS count FROM story_highlights WHERE id='hl-1'"), 0, 'highlight that held only this story is gone');
assert.equal(count("SELECT COUNT(*) AS count FROM messages WHERE id='m1'"), 1, 'DM message row stays readable');
const dmAfterDelete = await data(await handlers.threadMessages(request('owner'), env, { id: 't1' }));
const storyMessage = dmAfterDelete.find((message) => message.id === 'm1');
assert.equal(storyMessage.body, 'Archived clip looks great');
assert.equal(storyMessage.story_unavailable, true, 'DM story thumbnail becomes Story unavailable');
assert.equal(storyMessage.story_id, null);
assert.equal(storyMessage.story_thumbnail, null, 'deleted thumbnail is no longer sent as a broken image URL');
assert.equal((await data(await handlers.listStoryArchive(request('owner'), env))).stories.some((story) => story.id === 'vid-arch'), false, 'deleted story never comes back in archive');

// 6. Delete all archive: removes every expired saved story for the owner only, keeps active and other accounts.
const deletedAll = await data(await handlers.deleteStoryArchive(request('owner', 'DELETE'), env));
assert.equal(deletedAll.deleted, 2);
assert.deepEqual([...deletedAll.ids].sort(), ['vid-all-a', 'vid-all-b']);
assert.equal(files.has('story/owner/all-a.mp4'), false);
assert.equal(files.has('story/owner/all-a.jpg'), false);
assert.equal(files.has('story/owner/all-b.jpg'), false);
assert.equal(count("SELECT COUNT(*) AS count FROM stories WHERE id='vid-active'"), 1, 'active story is not part of the archive delete');
assert.equal(count("SELECT COUNT(*) AS count FROM stories WHERE id='friend-pic'"), 1, 'another owner story is untouched');
assert.equal((await data(await handlers.listStoryArchive(request('owner'), env))).stories.length, 0);
await assert.rejects(() => handlers.deleteStoryArchive(request(null, 'DELETE'), env), (error) => error.status === 401);

// 6b. A platform moderator removes another account's story with a reason, notification and audit.
await assert.rejects(
  () => handlers.deleteStory(request('mod', 'DELETE', {}, '/api/stories/friend-pic'), env, { id: 'friend-pic' }),
  (error) => error.status === 400 && error.code === 'invalid_reason'
);
const staffDeleted = await data(await handlers.deleteStory(request('mod', 'DELETE', { reason: 'Community guidelines' }, '/api/stories/friend-pic'), env, { id: 'friend-pic' }));
assert.equal(staffDeleted.deleted, true);
assert.equal(files.has('story/friend/pic.jpg'), false, 'staff removal deletes the story media');
assert.equal(count("SELECT COUNT(*) AS count FROM stories WHERE id='friend-pic'"), 0);
const staffNotice = db.prepare("SELECT * FROM notifications WHERE user_id='friend' AND type='moderation_removed'").get();
assert.equal(staffNotice.actor_id, 'mod');
assert.equal(staffNotice.moderation_reason, 'Community guidelines');
assert.equal(staffNotice.moderation_content_type, 'story');
const staffAudit = db.prepare("SELECT * FROM moderation_audit WHERE target_user_id='friend' AND action='story_deleted'").get();
assert.equal(staffAudit.moderator_id, 'mod');
assert.match(staffAudit.reason, /Community guidelines/);

// 6c. A story that shares its R2 key with an AI post must not delete that post cover.
const sharedKey = 'story/owner/shared-cover.jpg';
files.set(sharedKey, 'image');
db.prepare(`INSERT INTO stories (id, user_id, audience, media_key, media_type, created_at, expires_at, moderation_status, poster_key, duration, background_color, stickers, text_layers, drawings, caption, save_to_archive, is_highlighted, highlight_id)
  VALUES ('shared-story', 'owner', 'EVERYONE', ?, 'IMAGE', '2026-12-29T00:00:00.000Z', '2026-12-30T00:00:00.000Z', 'approved', NULL, 5, '#000', '[]', '[]', '[]', NULL, 0, 0, NULL)`).run(sharedKey);
db.prepare("INSERT INTO ai_character_posts (id, media_key, media_keys) VALUES ('ai-shared-post', ?, ?)").run(sharedKey, JSON.stringify([sharedKey]));
const sharedDeleted = await data(await handlers.deleteStory(request('owner', 'DELETE'), env, { id: 'shared-story' }));
assert.equal(sharedDeleted.deleted, true);
assert.equal(count("SELECT COUNT(*) AS count FROM stories WHERE id='shared-story'"), 0);
assert.equal(files.has(sharedKey), true, 'shared AI post cover stays in R2');

// 7. Static checks: upload generates a poster frame and server accepts poster_key.
const storyStore = readFileSync(new URL('../store/storyStore.ts', import.meta.url), 'utf8');
const uploads = readFileSync(new URL('../lib/uploads.ts', import.meta.url), 'utf8');
assert.ok(storyStore.includes('createPosterFrame({'), 'publishStory generates a video poster at upload');
assert.ok(storyStore.includes('poster_key: posterKey'), 'publishStory sends poster_key with the story');
assert.ok(uploads.includes('Math.min(1000, Math.max(500'), 'poster frame is taken between 0.5 and 1 second');
assert.ok(source.includes("invalid_poster"), 'server validates poster uploads');
assert.ok(source.includes('deleteStoryArchive]'), 'delete-all archive route is registered');
assert.ok(source.includes('setStoryPoster]'), 'poster backfill route is registered');

console.log('Story archive rigid delete, storage, highlight, DM and poster backfill checks passed');
