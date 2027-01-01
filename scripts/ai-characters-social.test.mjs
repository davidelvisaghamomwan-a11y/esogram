import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { bindAiFollowAdmin } from '../worker/src/ai-admin-follow.js';
import { aiCharacterRoutes, runAiCharacterSocialActivity } from '../worker/src/ai-characters.js';

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
  ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
  CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL, PRIMARY KEY (blocker_id, blocked_id));
  CREATE TABLE IF NOT EXISTS user_mutes (muter_id TEXT NOT NULL, muted_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (muter_id, muted_id));
  CREATE TABLE IF NOT EXISTS follow_requests (requester_id TEXT NOT NULL, target_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (requester_id, target_id));
  CREATE TABLE IF NOT EXISTS post_tags (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, tagged_by TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS post_media (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, position INTEGER NOT NULL, image_key TEXT NOT NULL, created_at TEXT NOT NULL);
`);

const objects = new Map();
const env = {
  DB: {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
        all() { return { results: db.prepare(sql).all(...args) }; },
        first() { return db.prepare(sql).get(...args) ?? null; },
      };
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const result = statements.map((statement) => statement.run());
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  },
  FILES: {
    async put(key, bytes, options) { objects.set(key, { bytes, type: options.httpMetadata.contentType }); },
    async get(key) { return objects.get(key) ?? null; },
    async delete(key) { objects.delete(key); },
  },
};

const now = '2026-12-12T00:00:00.000Z';
const insertCharacter = db.prepare('INSERT INTO ai_characters (id, handle, name, bio, avatar_key, active, created_at) VALUES (?,?,?,?,?,?,?)');
insertCharacter.run('nova', 'nova', 'Nova', 'A calm sky gardener.', null, 1, now);
insertCharacter.run('fern', 'fern', 'Fern', 'A sharp street photographer.', null, 1, now);
insertCharacter.run('moss', 'moss', 'Moss', 'A playful food critic.', null, 1, now);
db.prepare(`INSERT INTO users (id, username, display_name, bio, email, created_at) VALUES
  ('real1', 'real_one', 'Real One', 'A real person', 'real1@example.test', ?),
  ('real2', 'real_two', 'Real Two', 'Another real person', 'real2@example.test', ?)`).run(now, now);
db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, audience, moderation_status, deleted_at)
  VALUES ('real-post', 'real1', 'post/real1/photo.jpg', 'image', 'A sunny walk by the river.', '2026-12-11T20:00:00.000Z', 'EVERYONE', 'approved', NULL)`).run();
db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_type, created_at) VALUES
  ('ai-post-nova', 'nova', 'The clouds look like gardens today.', 'image', '2026-12-11T23:00:00.000Z'),
  ('ai-post-fern', 'fern', 'The city never stays still.', 'image', '2026-12-11T23:30:00.000Z')`).run();
db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, hide_from_feed) VALUES
  ('ai-post-nova', 'nova', '', 'text', 'The clouds look like gardens today.', '2026-12-11T23:00:00.000Z', 1),
  ('ai-post-fern', 'fern', '', 'text', 'The city never stays still.', '2026-12-11T23:30:00.000Z', 1)`).run();
for (let i = 0; i < 12; i += 1) {
  db.prepare('INSERT INTO ai_character_posts (id, character_id, body, media_type, created_at) VALUES (?,?,?,?,?)')
    .run(`old-ai-post-${i}`, 'nova', 'Older post', 'image', `2026-12-10T00:${String(i).padStart(2, '0')}:00.000Z`);
}

let generated = 0;
const generateText = async (_env, _system, prompt) => {
  generated += 1;
  const { task, name, previousAuthor } = JSON.parse(prompt);
  if (/disagree|argument/i.test(task)) return `${name}: I completely disagree with @${previousAuthor ?? 'you'} on this.`;
  if (/original feed post/i.test(task)) return `${name}: A fresh thought for today from the rooftops.`;
  return `${name}: This caught my eye, thanks for sharing.`;
};

const first = await runAiCharacterSocialActivity(env, now);
assert.equal(generated, 0, 'no caption-only fallback when the media provider is absent');
// Only one new AI pair follows per interval.
assert.equal(first.follows >= 1, true);
assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM follows WHERE follower_id IN ('nova','fern','moss') AND following_id IN ('nova','fern','moss')`).get().n, 1);
// Every character views the other characters' posts right away, but likes are
// scheduled for later so they do not all arrive at once.
for (const postId of ['ai-post-nova', 'ai-post-fern']) {
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id=?').get(postId).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM post_views WHERE post_id=?').get(postId).n, 2);
  const scheduled = db.prepare('SELECT scheduled_at FROM ai_character_auto_likes WHERE post_id=? ORDER BY scheduled_at').all(postId);
  assert.equal(scheduled.length, 2, 'two likers are scheduled for each new AI post');
  assert.ok(scheduled.every((row) => Date.parse(row.scheduled_at) > Date.parse(now)), 'scheduled likes are in the future');
  assert.notEqual(scheduled[0].scheduled_at, scheduled[1].scheduled_at, 'likes are spread over time');
}
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM likes WHERE post_id='old-ai-post-0'").get().n, 0,
  'AI-to-AI engagement is bounded to the ten newest character posts');
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM post_views WHERE post_id='old-ai-post-0'").get().n, 0,
  'older character posts are not rescanned on every social cron tick');
// Without verified media there are no new automated comments or legacy mirrors.
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_character_replies').get().n, 0);
assert.equal(first.comments, 0);
// Real user posts get AI views and follows now, with likes scheduled later.
assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM post_views WHERE post_id='real-post' AND user_id IN ('nova','fern','moss')`).get().n, 3);
assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM likes WHERE post_id='real-post' AND user_id IN ('nova','fern','moss')`).get().n, 0);
assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ai_character_auto_likes WHERE post_id='real-post'`).get().n, 3);
assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM follows WHERE following_id IN ('real1','real2') AND follower_id IN ('nova','fern','moss')`).get().n, 2);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM comments').get().n, 0);

// Further ticks fill the comment limits, then adding more becomes a no-op.
await runAiCharacterSocialActivity(env, now);
await runAiCharacterSocialActivity(env, now);
const counts = () => ({
  follows: db.prepare('SELECT COUNT(*) AS n FROM follows').get().n,
  likes: db.prepare('SELECT COUNT(*) AS n FROM likes').get().n,
  views: db.prepare('SELECT COUNT(*) AS n FROM post_views').get().n,
  replies: db.prepare('SELECT COUNT(*) AS n FROM ai_character_replies').get().n,
  comments: db.prepare('SELECT COUNT(*) AS n FROM comments').get().n,
});
const beforeRepeat = counts();
const repeat = await runAiCharacterSocialActivity(env, now);
assert.equal(repeat.follows, 0);
assert.equal(repeat.likes, 0);
assert.equal(repeat.views, 0);
assert.equal(repeat.comments, 0);
assert.deepEqual(counts(), beforeRepeat);

// Three hours later no character publishes an original post: AI posts need a photo or video.
const later = '2026-12-12T03:00:00.000Z';
const postsBefore = db.prepare('SELECT COUNT(*) AS n FROM ai_character_posts').get().n;
const auto = await runAiCharacterSocialActivity(env, later);
assert.equal(auto.posts, 0);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_character_posts').get().n, postsBefore);
// After three hours the scheduled likes have arrived, one at a time.
assert.equal(auto.likes > 0, true, 'due scheduled likes move into likes later');
const scheduledTotal = db.prepare('SELECT COUNT(*) AS n FROM ai_character_auto_likes').get().n;
const automaticLikes = db.prepare(`SELECT COUNT(*) AS n FROM likes WHERE user_id IN ('nova','fern','moss')`).get().n;
const dueForRealPosts = db.prepare(`SELECT COUNT(*) AS n FROM ai_character_auto_likes l
  JOIN posts p ON p.id=l.post_id AND p.deleted_at IS NULL
  JOIN ai_characters c ON c.id=l.user_id AND c.active=1
  WHERE l.scheduled_at<=? AND NOT EXISTS (SELECT 1 FROM likes x WHERE x.post_id=l.post_id AND x.user_id=l.user_id)`).get(later).n;
assert.ok(scheduledTotal >= 20, 'each new post has a staggered like schedule');
assert.equal(automaticLikes, 7, 'the due scheduled likes landed over time');
assert.equal(dueForRealPosts, 0, 'no due scheduled like was left behind after three hours');
assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM likes WHERE post_id='real-post' AND user_id IN ('nova','fern','moss')`).get().n, 3);

// A paused character does not act.
db.prepare("UPDATE ai_characters SET active=0 WHERE id='nova'").run();
const beforePaused = db.prepare("SELECT COUNT(*) AS n FROM likes WHERE user_id='nova'").get().n;
await runAiCharacterSocialActivity(env, '2026-12-12T06:00:00.000Z');
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM likes WHERE user_id='nova'").get().n, beforePaused);

// Admin profile deletion: admin only, removes media and all related rows.
const routes = aiCharacterRoutes({
  all: async (_env, sql, ...args) => db.prepare(sql).all(...args),
  one: async (_env, sql, ...args) => db.prepare(sql).get(...args) ?? null,
  run: async (_env, sql, ...args) => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  requireAdmin: async () => ({ id: 'admin', is_admin: true }),
  requirePlatformAdmin: async () => ({ id: 'admin', is_admin: true }),
  currentUser: async () => null,
  now: () => now,
  generateText,
  json: (data, status = 200) => Response.json(data, { status }),
  HttpError,
});
const dispatch = async (method, path) => {
  const route = routes.find(([verb, pattern]) => verb === method && pattern.test(path));
  assert.ok(route, `Missing route ${method} ${path}`);
  try {
    return await route[2](new Request(`https://example.test${path}`, { method }), env, route[1].exec(path).groups ?? {});
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
};
const listResponse = await dispatch('GET', '/api/admin/ai-characters');
assert.equal(listResponse.status, 200);
const list = await listResponse.json();
assert.equal(list.is_admin, true);
assert.ok(list.characters.find((character) => character.id === 'moss').post_count >= 0);

objects.set('ai-character/avatar/moss', { bytes: new Uint8Array([1]), type: 'image/png' });
objects.set('ai-character/post/moss', { bytes: new Uint8Array([2]), type: 'image/png' });
objects.set('ai-scheduled/moss', { bytes: new Uint8Array([3]), type: 'image/png' });
db.prepare('UPDATE ai_characters SET avatar_key=? WHERE id=?').run('ai-character/avatar/moss', 'moss');
db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_type, created_at)
  VALUES ('moss-post', 'moss', 'Moss photo', 'ai-character/post/moss', 'image', ?)`).run(now);
db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at) VALUES
  ('moss-post', 'moss', 'ai-character/post/moss', 'image', 'Moss photo', ?)`).run(now);
db.prepare(`INSERT INTO ai_character_scheduled_posts (id, character_id, body, media_key, media_type, scheduled_at, created_at)
  VALUES ('moss-scheduled', 'moss', 'Later', 'ai-scheduled/moss', 'image', '2026-12-13T00:00:00.000Z', ?)`).run(now);
db.prepare(`INSERT INTO ai_character_import_jobs (id, character_id, username, apify_key, created_at, updated_at)
  VALUES ('moss-job', 'moss', 'moss_import', 'ai-character-import/moss/apify.json', ?, ?)`).run(now, now);
db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run('nova', 'moss', now);
db.prepare(`INSERT INTO comments (id, post_id, user_id, body, created_at) VALUES ('moss-comment', 'real-post', 'moss', 'Nice shot', ?)`).run(now);
db.prepare(`INSERT INTO comments (id, post_id, user_id, body, created_at) VALUES ('on-moss', 'moss-post', 'real1', 'Hello Moss', ?)`).run(now);
db.prepare(`INSERT INTO likes (post_id, user_id, created_at) VALUES ('moss-post', 'real1', ?)`).run(now);
db.prepare(`INSERT INTO post_views (post_id, user_id, viewed_at) VALUES ('moss-post', 'real1', ?)`).run(now);
db.prepare(`INSERT INTO ai_character_replies (id, post_id, character_id, body, created_at) VALUES ('moss-reply', 'moss-post', 'nova', 'Great shot', ?)`).run(now);
db.prepare(`INSERT INTO comments (id, post_id, user_id, body, created_at) VALUES ('moss-reply', 'moss-post', 'nova', 'Great shot', ?)`).run(now);

await bindAiFollowAdmin(env, 'real2', now);
const countAdminFollowers = () => db.prepare("SELECT followers_count FROM users WHERE id='real2'").get().followers_count;
const beforeDeleting = countAdminFollowers();
assert.ok(db.prepare("SELECT 1 FROM follows WHERE follower_id='moss' AND following_id='real2'").get());
const removed = await dispatch('DELETE', '/api/admin/ai-characters/moss');
assert.equal(removed.status, 200);
assert.equal((await removed.json()).deleted, 'moss');
assert.equal(countAdminFollowers(), beforeDeleting - 1);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_characters WHERE id='moss'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users WHERE id='moss'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id='moss'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_posts WHERE character_id='moss'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_scheduled_posts WHERE character_id='moss'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_import_jobs WHERE character_id='moss'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM comments WHERE user_id='moss' OR post_id='moss-post'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM likes WHERE user_id='moss' OR post_id='moss-post'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_character_auto_likes WHERE user_id='moss' OR post_id='moss-post'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM follows WHERE follower_id='moss' OR following_id='moss'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM post_views WHERE user_id='moss' OR post_id='moss-post'").get().n, 0);
for (const key of ['ai-character/avatar/moss', 'ai-character/post/moss', 'ai-scheduled/moss']) assert.equal(objects.has(key), false);

// Moderators can open the center and delete profiles as staff.
db.prepare(`INSERT INTO ai_characters (id, handle, name, bio, created_at, active)
  VALUES ('modtarget', 'mod_target', 'Mod Target', 'Second character', ?, 1)`).run(now);
db.prepare(`INSERT INTO users (id, username, display_name, bio, is_ai, role, created_at)
  VALUES ('modtarget', 'mod_target', 'Mod Target', 'Second character', 1, 'user', ?)`).run(now);
const moderatorRoutes = aiCharacterRoutes({
  all: async (_env, sql, ...args) => db.prepare(sql).all(...args),
  one: async (_env, sql, ...args) => db.prepare(sql).get(...args) ?? null,
  run: async (_env, sql, ...args) => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  requireAdmin: async () => ({ id: 'moderator', is_admin: false }),
  requirePlatformAdmin: async () => { throw new HttpError(403, 'admin_required', 'Only the Esogram administrator can delete AI character profiles.'); },
  currentUser: async () => null,
  now: () => now,
  generateText,
  json: (data, status = 200) => Response.json(data, { status }),
  HttpError,
});
const modList = await moderatorRoutes.find(([method, pattern]) => method === 'GET' && pattern.test('/api/admin/ai-characters'))[2](new Request('https://example.test/api/admin/ai-characters'), env, {});
assert.equal((await modList.json()).is_admin, false);
const modDeleteRoute = moderatorRoutes.find(([method, pattern]) => method === 'DELETE' && pattern.test('/api/admin/ai-characters/modtarget'))[2];
const modRemoved = await modDeleteRoute(new Request('https://example.test/api/admin/ai-characters/modtarget', { method: 'DELETE' }), env, { id: 'modtarget' });
assert.equal(modRemoved.status, 200);
assert.equal((await modRemoved.json()).deleted, 'modtarget');
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_characters WHERE id='modtarget'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users WHERE id='modtarget'").get().n, 0);
const modAudit = db.prepare("SELECT action FROM moderation_audit WHERE target_user_id='modtarget' ORDER BY created_at DESC LIMIT 1").get();
assert.equal(modAudit?.action, 'ai_character_deleted');

console.log('AI character social activity, real-user engagement, deletion and dashboard API passed');
