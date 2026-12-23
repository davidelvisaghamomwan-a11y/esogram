import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Run the real Poll sticker handlers against an in-memory D1 database.
const workerSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
let source = `const AI_CHARACTER_SCHEMA = [];\nconst characterCount = (value) => Array.from(String(value)).length;\nconst COMMENT_LIMIT = 2200;\nconst hashtagPattern = /#[a-z]+/g;\nconst mentionsIn = () => [];\nconst captionIssue = () => null;\n` + workerSource.replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start)
  + `async function currentUser(request, env) {\n  const id = request.headers.get('x-test-user');\n  return id ? env.__db.prepare('SELECT * FROM users WHERE id = ?').get(id) ?? null : null;\n}\n`
  + source.slice(end, source.indexOf('const ROUTES'))
  + '\nexport { getPostPoll, votePostPoll };\n';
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
  INSERT INTO users (id, username, email, is_private, created_at) VALUES
    ('owner', 'creator', 'creator@example.test', 0, '2026-01-01'),
    ('friend', 'friend', 'friend@example.test', 0, '2026-01-01'),
    ('stranger', 'stranger', 'stranger@example.test', 0, '2026-01-01');
  INSERT INTO follows (follower_id, following_id, created_at) VALUES
    ('owner', 'friend', '2026-01-02'), ('friend', 'owner', '2026-01-02');
`);
const pollData = (stickerId, options = ['Handmade pasta', 'Neapolitan pizza']) => JSON.stringify({
  stickers: [
    { id: 'other', kind: 'Emoji', label: 'Fire', emoji: '🔥' },
    { id: stickerId, kind: 'Poll', label: 'Dinner?', meta: { question: 'Dinner?', options } },
  ],
});
const insertPost = db.prepare('INSERT INTO posts (id, user_id, image_key, media_type, created_at, moderation_status, audience, deleted_at, editor_data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
insertPost.run('public-poll', 'owner', 'public.jpg', 'image', '2026-01-10', 'approved', 'EVERYONE', null, pollData('poll-a'));
insertPost.run('friends-poll', 'owner', 'friends.jpg', 'image', '2026-01-09', 'approved', 'FRIENDS', null, pollData('poll-b'));
insertPost.run('private-poll', 'owner', 'private.jpg', 'image', '2026-01-08', 'approved', 'ONLY_ME', null, pollData('poll-c'));
insertPost.run('deleted-poll', 'owner', 'deleted.jpg', 'image', '2026-01-07', 'approved', 'EVERYONE', '2026-01-08', pollData('poll-d'));
insertPost.run('bad-poll', 'owner', 'bad.jpg', 'image', '2026-01-06', 'approved', 'EVERYONE', null, pollData('poll-e', ['Only one']));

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
  headers: { ...(user ? { 'x-test-user': user } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
  body: body !== undefined ? JSON.stringify(body) : undefined,
});
const get = async (postId, stickerId, viewer) =>
  (await api.getPostPoll(req(`/api/posts/${postId}/polls/${stickerId}`, viewer), env, { id: postId, stickerId })).json();
const vote = async (postId, stickerId, viewer, body) =>
  (await api.votePostPoll(req(`/api/posts/${postId}/polls/${stickerId}`, viewer, 'POST', body), env, { id: postId, stickerId })).json();

assert.deepEqual(await get('public-poll', 'poll-a', null), { votes: [], my_option: null });
assert.deepEqual(await get('public-poll', 'poll-a', 'friend'), { votes: [], my_option: null });
await assert.rejects(api.getPostPoll(req('/api/posts/public-poll/polls/other', 'friend'), env, { id: 'public-poll', stickerId: 'other' }), { status: 404, code: 'poll_unavailable' });
await assert.rejects(api.getPostPoll(req('/api/posts/public-poll/polls/missing', 'friend'), env, { id: 'public-poll', stickerId: 'missing' }), { status: 404, code: 'poll_unavailable' });
await assert.rejects(api.getPostPoll(req('/api/posts/bad-poll/polls/poll-e', 'friend'), env, { id: 'bad-poll', stickerId: 'poll-e' }), { status: 404, code: 'poll_unavailable' });

await assert.rejects(api.votePostPoll(req('/api/posts/public-poll/polls/poll-a', null, 'POST', { option_index: 0 }), env, { id: 'public-poll', stickerId: 'poll-a' }), { status: 401, code: 'unauthorized' });
for (const body of [{}, { option_index: null }, { option_index: '' }, { option_index: true }, { option_index: 2 }, { option_index: -1 }, { option_index: 1.5 }, { option_index: 'nope' }]) {
  await assert.rejects(api.votePostPoll(req('/api/posts/public-poll/polls/poll-a', 'friend', 'POST', body), env, { id: 'public-poll', stickerId: 'poll-a' }), { status: 400, code: 'invalid_option' });
}
await assert.rejects(api.votePostPoll(req('/api/posts/public-poll/polls/missing', 'friend', 'POST', { option_index: 0 }), env, { id: 'public-poll', stickerId: 'missing' }), { status: 404, code: 'poll_unavailable' });

assert.deepEqual(await vote('public-poll', 'poll-a', 'friend', { option_index: 0 }), { votes: [{ option: 0, total: 1 }], my_option: 0 });
assert.deepEqual(await get('public-poll', 'poll-a', 'friend'), { votes: [{ option: 0, total: 1 }], my_option: 0 });
assert.deepEqual(await get('public-poll', 'poll-a', null), { votes: [{ option: 0, total: 1 }], my_option: null }, 'guests see tallies without a personal vote');
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM post_poll_votes WHERE post_id = ? AND sticker_id = ?').get('public-poll', 'poll-a').count, 1);

assert.deepEqual(await vote('public-poll', 'poll-a', 'friend', { optionIndex: 1 }), { votes: [{ option: 1, total: 1 }], my_option: 1 }, 'a new vote replaces the old one');
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM post_poll_votes WHERE post_id = ? AND sticker_id = ?').get('public-poll', 'poll-a').count, 1);
assert.deepEqual(await vote('public-poll', 'poll-a', 'owner', { option: 0 }), { votes: [{ option: 0, total: 1 }, { option: 1, total: 1 }], my_option: 0 });

await assert.rejects(api.getPostPoll(req('/api/posts/private-poll/polls/poll-c', 'stranger'), env, { id: 'private-poll', stickerId: 'poll-c' }), { status: 404, code: 'post_unavailable' });
await assert.rejects(api.getPostPoll(req('/api/posts/private-poll/polls/poll-c', null), env, { id: 'private-poll', stickerId: 'poll-c' }), { status: 404, code: 'post_unavailable' });
assert.deepEqual(await get('private-poll', 'poll-c', 'owner'), { votes: [], my_option: null });
await assert.rejects(api.votePostPoll(req('/api/posts/private-poll/polls/poll-c', 'stranger', 'POST', { option_index: 1 }), env, { id: 'private-poll', stickerId: 'poll-c' }), { status: 404, code: 'post_unavailable' });
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM post_poll_votes WHERE post_id = ?').get('private-poll').count, 0);

await assert.rejects(api.getPostPoll(req('/api/posts/friends-poll/polls/poll-b', 'stranger'), env, { id: 'friends-poll', stickerId: 'poll-b' }), { status: 404, code: 'post_unavailable' });
assert.deepEqual(await vote('friends-poll', 'poll-b', 'friend', { option_index: 1 }), { votes: [{ option: 1, total: 1 }], my_option: 1 });
await assert.rejects(api.getPostPoll(req('/api/posts/deleted-poll/polls/poll-d', 'owner'), env, { id: 'deleted-poll', stickerId: 'poll-d' }), { status: 404, code: 'post_unavailable' });

console.log('post poll worker tests passed');
