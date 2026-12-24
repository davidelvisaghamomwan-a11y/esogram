import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
const section = (start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from);
  return source.slice(from, to);
};
class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const one = async (env, sql, ...args) => env.db.prepare(sql).get(...args) ?? null;
const all = async (env, sql, ...args) => env.db.prepare(sql).all(...args);
const run = async (env, sql, ...args) => env.db.prepare(sql).run(...args);
const isStaffAccount = new Function('one', 'normalizedEmail', 'ADMIN_EMAIL',
  `${section('async function isStaffAccount(', '/**\n * Gives staff')} return isStaffAccount;`)(
  one, value => String(value ?? '').trim().toLowerCase(), 'admin@example.test');
const permanentlyDeletePostMedia = new Function('one', 'all', 'run', 'now', 'HttpError',
  `${section('async function permanentlyDeletePostMedia(', '\nasync function deletePost(')} return permanentlyDeletePostMedia;`)(one, all, run, () => 'now', HttpError);
const moderationRemovalNotice = new Function('HttpError',
  `${section('async function moderationRemovalNotice(', '\nasync function deletePost(')} return moderationRemovalNotice;`)(HttpError);
const deleteReel = new Function('requireUser', 'one', 'run', 'isStaffAccount', 'permanentlyDeletePostMedia', 'moderationRemovalNotice', 'inBackground', 'sendPush', 'HttpError', 'json', 'now',
  `${section('async function deleteReel(', '\nasync function reportReel(')} return deleteReel;`)(
  async (request) => request.user, one, run, isStaffAccount, permanentlyDeletePostMedia, moderationRemovalNotice, () => {}, async () => {}, HttpError,
  data => data, () => 'now');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE posts (id TEXT PRIMARY KEY, user_id TEXT, media_type TEXT, image_key TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, original_key TEXT, deleted_at TEXT);
    CREATE TABLE post_media (post_id TEXT, image_key TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT);
    CREATE TABLE ai_character_posts (id TEXT, media_key TEXT, media_keys TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT);
    CREATE TABLE ai_character_scheduled_posts (id TEXT, media_key TEXT, media_keys TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT);
    CREATE TABLE stories (media_key TEXT, poster_key TEXT); CREATE TABLE story_archive (media_key TEXT);
    CREATE TABLE story_highlights (cover_key TEXT); CREATE TABLE messages (media_key TEXT, story_thumb_key TEXT);
    CREATE TABLE users (avatar_key TEXT); CREATE TABLE ai_characters (avatar_key TEXT);
    CREATE TABLE ads (media_key TEXT, advertiser_avatar_key TEXT);
    CREATE TABLE platform_moderators (id TEXT, email TEXT COLLATE NOCASE);
    CREATE TABLE moderation_audit (id TEXT, moderator_id TEXT, target_user_id TEXT, action TEXT, reason TEXT, created_at TEXT);
    CREATE TABLE likes (post_id TEXT); CREATE TABLE saves (post_id TEXT); CREATE TABLE comments (post_id TEXT);
    CREATE TABLE notifications (id TEXT, user_id TEXT, actor_id TEXT, type TEXT, post_id TEXT, moderation_reason TEXT, moderation_content_type TEXT, created_at TEXT); CREATE TABLE ai_moderation_items (content_type TEXT, content_id TEXT);
    CREATE TABLE platform_reports (content_type TEXT, content_id TEXT); CREATE TABLE ai_character_replies (post_id TEXT);
    INSERT INTO platform_moderators VALUES ('mod', 'mod@example.test');
    INSERT INTO posts VALUES ('reel', 'owner', 'video', 'video', 'poster', 'thumb', 'preview', 'low', 'original', NULL);
    INSERT INTO post_media VALUES ('reel', 'slide', NULL, NULL, NULL);
    INSERT INTO posts VALUES ('photo', 'owner', 'image', 'photo', NULL, NULL, NULL, NULL, NULL, NULL);
  `);
  const removed = [];
  const DB = {
    prepare(sql) { return { bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      db.exec('BEGIN');
      try { const results = statements.map(statement => ({ meta: { changes: Number(db.prepare(statement.sql).run(...statement.args).changes) } })); db.exec('COMMIT'); return results; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  return { db, DB, removed, FILES: { async delete(keys) { removed.push(...keys); } } };
}
const call = (env, id, user, reason = 'Violates the community rules') => deleteReel({ user, json: async () => ({ reason }) }, env, { id });
const owner = { id: 'owner', email: 'owner@example.test' };
const admin = { id: 'admin', email: ' ADMIN@example.test ' };
const moderator = { id: 'mod', email: 'mod@example.test' };
const stranger = { id: 'stranger', email: 'stranger@example.test' };
for (const user of [owner, admin, moderator]) {
  const env = fixture();
  assert.equal((await call(env, 'reel', user)).deleted, true);
  assert.equal(env.db.prepare('SELECT id FROM posts WHERE id=?').get('reel'), undefined);
  assert.deepEqual(env.removed.sort(), ['low', 'original', 'poster', 'preview', 'slide', 'thumb', 'video']);
  const audit = env.db.prepare('SELECT moderator_id, target_user_id, action FROM moderation_audit').all();
  assert.equal(audit.length, user === owner ? 0 : 1);
  if (audit.length) assert.deepEqual({ ...audit[0] }, { moderator_id: user.id, target_user_id: 'owner', action: 'reel_deleted' });
  if (audit.length) assert.equal(env.db.prepare('SELECT reason FROM moderation_audit').get().reason, 'Removed reel reel: Violates the community rules');
  const notices = env.db.prepare('SELECT user_id, type, moderation_reason, moderation_content_type, post_id FROM notifications').all();
  assert.equal(notices.length, user === owner ? 0 : 1);
  if (notices.length) assert.deepEqual({ ...notices[0] }, { user_id: 'owner', type: 'moderation_removed', moderation_reason: 'Violates the community rules', moderation_content_type: 'reel', post_id: null });
}
{
  const env = fixture();
  await assert.rejects(call(env, 'reel', moderator, '  '), { status: 400, code: 'invalid_reason' });
  assert.equal(env.db.prepare('SELECT deleted_at FROM posts WHERE id=?').get('reel').deleted_at, null);
  assert.deepEqual(env.removed, []);
}
{
  const env = fixture();
  env.db.exec(`
    INSERT INTO ai_character_posts VALUES ('reel', 'video', '["video","extra"]', 'poster', 'ai-thumb', 'ai-preview', 'low', '["ai-thumb-2"]', '["ai-preview-2"]');
    INSERT INTO posts VALUES ('other', 'other', 'image', 'other-image', NULL, 'low', NULL, NULL, NULL, NULL);
    INSERT INTO post_media VALUES ('other', 'poster', NULL, NULL, NULL);
    INSERT INTO ai_character_posts VALUES ('other-ai', 'other-ai-image', '["slide"]', NULL, NULL, NULL, NULL, NULL, NULL);
    INSERT INTO ai_character_scheduled_posts VALUES ('scheduled', 'other', NULL, NULL, NULL, NULL, NULL, '["ai-thumb-2"]', NULL);
    INSERT INTO stories VALUES ('story', 'preview');
  `);
  assert.equal((await call(env, 'reel', moderator)).deleted, true);
  assert.deepEqual(env.removed.sort(), ['ai-preview', 'ai-preview-2', 'ai-thumb', 'extra', 'original', 'thumb', 'video']);
}
{
  const env = fixture();
  env.db.exec('DROP TABLE post_media');
  const originalError = console.error;
  console.error = () => {};
  try { await assert.rejects(call(env, 'reel', moderator), { status: 503 }); } finally { console.error = originalError; }
  assert.equal(env.db.prepare('SELECT deleted_at FROM posts WHERE id=?').get('reel').deleted_at, 'now');
  assert.deepEqual(env.removed, [], 'a failed ownership lookup must not delete potentially shared media');
}
{
  const env = fixture();
  await assert.rejects(call(env, 'reel', stranger), { status: 404 });
  await assert.rejects(call(env, 'photo', moderator), { status: 404 });
  assert.equal(env.db.prepare('SELECT deleted_at FROM posts WHERE id=?').get('reel').deleted_at, null);
  assert.deepEqual(env.removed, []);
}
{
  const env = fixture();
  env.FILES.delete = async () => { throw new Error('R2 unavailable'); };
  const originalError = console.error;
  console.error = () => {};
  try { await assert.rejects(call(env, 'reel', moderator), { status: 503 }); } finally { console.error = originalError; }
  assert.equal(env.db.prepare('SELECT deleted_at FROM posts WHERE id=?').get('reel').deleted_at, 'now');
  assert.equal(env.db.prepare('SELECT count(*) AS n FROM moderation_audit').get().n, 0);
  env.FILES.delete = async keys => env.removed.push(...keys);
  assert.equal((await call(env, 'reel', moderator)).deleted, true);
}
{
  const env = fixture();
  const batch = env.DB.batch;
  env.DB.batch = async () => { throw new Error('database unavailable'); };
  const originalError = console.error;
  console.error = () => {};
  try { await assert.rejects(call(env, 'reel', moderator), { status: 503 }); } finally { console.error = originalError; }
  assert.equal(env.db.prepare('SELECT deleted_at FROM posts WHERE id=?').get('reel').deleted_at, 'now');
  assert.equal(env.db.prepare('SELECT count(*) AS n FROM notifications').get().n, 0);
  env.DB.batch = batch;
  assert.equal((await call(env, 'reel', moderator)).deleted, true);
  assert.equal(env.db.prepare('SELECT count(*) AS n FROM notifications').get().n, 1, 'retry writes one durable notice');
}
{
  const env = fixture();
  const results = await Promise.allSettled([call(env, 'reel', moderator), call(env, 'reel', moderator)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(env.db.prepare('SELECT count(*) AS n FROM notifications').get().n, 1, 'concurrent deletion sends one notice');
  assert.equal(env.db.prepare('SELECT count(*) AS n FROM moderation_audit').get().n, 1);
}
console.log('Reel owner, staff, authorization and cleanup retry checks passed');
