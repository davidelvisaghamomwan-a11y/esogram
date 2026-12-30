import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { getRankingProfile, rankHomeRows, rankReels, recordRankingSignal } from '../worker/src/ranking.js';
import { buildTasteVector, collaborativeCandidateIds, collaborativePostScores, rankTasteNeighbors } from '../worker/src/reel-intelligence.js';
import { createRankingWatch } from '../lib/rankingWatch.ts';

const source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
function extract(start, end) {
  return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
}

test('both feed queries find an older favorite past page one of the inventory and respect visibility', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
    db.exec(`
      ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0;
      ALTER TABLE users ADD COLUMN is_ai INTEGER DEFAULT 0;
      ALTER TABLE posts ADD COLUMN audience TEXT DEFAULT 'EVERYONE';
      ALTER TABLE posts ADD COLUMN video_volume REAL DEFAULT 1;
      ALTER TABLE posts ADD COLUMN music_volume REAL DEFAULT 1;
      ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER DEFAULT 0;
      ALTER TABLE posts ADD COLUMN allow_downloads INTEGER DEFAULT 0;
      ALTER TABLE posts ADD COLUMN editor_data TEXT;
      CREATE TABLE IF NOT EXISTS user_mutes (muter_id TEXT, muted_id TEXT, mute_posts INTEGER);
      CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT, blocked_id TEXT);
      CREATE TABLE IF NOT EXISTS message_requests (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, from_id TEXT NOT NULL, to_id TEXT NOT NULL, text TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, decided_at TEXT, UNIQUE(thread_id, to_id));
    `);
    const env = { DB: {
      prepare(sql) {
        let args = [];
        return {
          bind(...values) { assert.ok(values.length <= 100, 'D1 bind limit'); args = values; return this; },
          run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
          all() { return { results: db.prepare(sql).all(...args) }; },
          first() { return db.prepare(sql).get(...args) ?? null; },
        };
      },
      batch(statements) {
        db.exec('BEGIN');
        try { const result = statements.map((statement) => statement.run()); db.exec('COMMIT'); return result; }
        catch (error) { db.exec('ROLLBACK'); throw error; }
      },
    } };
    const routes = new Function('assert', 'getRankingProfile', 'rankHomeRows', 'rankReels', 'recordRankingSignal', 'buildTasteVector', 'rankTasteNeighbors', 'collaborativeCandidateIds', 'collaborativePostScores', `
      ${extract('async function one(', '/* Schema (idempotent')}
      ${extract('const POST_COLUMNS', 'async function canViewPrivateAccount')}
      ${extract('const COMMENT_AUTHORS', '/**\n * The one read path')}
      ${extract('const REEL_SELECT', 'function mapReel')}
      ${extract('async function getTasteNeighbors(', '/** Collaborative score per candidate')}
      ${extract('async function similarUsersForPosts(', '// Score the full eligible inventory')}
      ${extract('async function rankedSurfaceRows', 'async function rankingSignal')}
      ${extract('async function likePost(', '/** POST or DELETE /api/comments')}
      ${extract('async function savePost(', 'async function listSavedPosts')}
      ${extract('async function sendMessage(', 'async function createThread')}
      const requireUser = async (request) => ({ id: request.headers.get('x-test-user') });
      const assertCanViewPost = async (env, postId, userId) => {
        const post = await one(env, \`SELECT p.user_id \${VISIBLE_POSTS} AND p.id = ?\`, ...visiblePostParams(userId), postId);
        assert.ok(post, 'test post should be visible');
        return post;
      };
      const ensureThreadMember = async () => {};
      const ensureThreadUnblocked = async () => {};
      const json = (body, status = 200) => Response.json(body, { status });
      const now = () => '2026-12-24T00:00:00.000Z';
      const notify = async () => {};
      const sha256Hex = async (value) => Buffer.from(value).toString('hex');
      return { rankedSurfaceRows, likePost, savePost, sendMessage };
    `)(assert, getRankingProfile, rankHomeRows, rankReels, recordRankingSignal, buildTasteVector, rankTasteNeighbors, collaborativeCandidateIds, collaborativePostScores);
    const user = db.prepare('INSERT INTO users (id,username,is_private,created_at) VALUES (?,?,?,?)');
    const post = db.prepare('INSERT INTO posts (id,user_id,media_type,image_key,caption,tags,created_at,duration_ms) VALUES (?,?,\'video\',?,?,?,?,?)');
    const newer = '2026-12-24T00:00:00.000Z';
    const older = '2026-12-01T00:00:00.000Z';
    for (const id of ['alice', 'bob', 'style', 'sports', 'other', 'private', 'muted']) user.run(id, id, id === 'private' ? 1 : 0, older);
    for (let i = 0; i < 260; i++) post.run(`recent-${i}`, 'other', 'fixture', 'A quiet landscape', 'nature', newer, 20000);
    post.run('style-old', 'style', 'fixture', 'outfit lookbook', 'fashion', older, 20000);
    post.run('sports-old', 'sports', 'fixture', 'football soccer', 'football', older, 20000);
    post.run('hidden-private', 'private', 'fixture', 'fashion', 'fashion', newer, 20000);
    post.run('hidden-muted', 'muted', 'fixture', 'fashion', 'fashion', newer, 20000);
    db.exec("INSERT INTO user_mutes VALUES ('alice','muted',1),('bob','muted',1)");
    const request = (id, body) => new Request('https://local.test', {
      method: 'POST', headers: { 'x-test-user': id }, body: JSON.stringify(body),
    });
    db.exec(`INSERT INTO threads (id, created_at) VALUES ('test-thread', '2026-12-24');
      INSERT INTO thread_members (thread_id, user_id) VALUES ('test-thread', 'alice'), ('test-thread', 'bob');`);
    for (const [id, favorite] of [['alice', 'style-old'], ['bob', 'sports-old']]) {
      await recordRankingSignal(env, id, { signal: 'impression', postId: favorite });
      await recordRankingSignal(env, id, { signal: 'watch', postId: favorite, seconds: 18, percent: 0.9 });
      await routes.likePost(request(id, { liked: true }), env, { id: favorite });
      await routes.likePost(request(id, { liked: true }), env, { id: favorite });
      await routes.savePost(request(id, { saved: true }), env, { id: favorite });
      const message = { body: `https://esogram.com/reel/${favorite}`, shared_post: { id: favorite, kind: 'reel' }, client_message_id: 'share_fixture' };
      assert.equal((await routes.sendMessage(request(id, message), env, { id: 'test-thread' })).status, 201);
      assert.equal((await routes.sendMessage(request(id, message), env, { id: 'test-thread' })).status, 200);
    }
    assert.equal(db.prepare("SELECT COUNT(*) AS total FROM ranking_signals WHERE user_id='alice' AND signal='like'").get().total, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS total FROM ranking_signals WHERE user_id='alice' AND signal='save'").get().total, 1);
    assert.equal(db.prepare("SELECT value FROM ranking_signals WHERE user_id='alice' AND signal='watch'").get().value, 18);
    assert.equal(db.prepare("SELECT shares FROM content_rank_stats WHERE post_id='style-old'").get().shares, 1);
    for (const surface of ['home', 'reels']) {
      const pageA = await routes.rankedSurfaceRows(env, { id: 'alice' }, surface, 0, 5);
      const pageB = await routes.rankedSurfaceRows(env, { id: 'bob' }, surface, 0, 5);
      assert.notEqual(pageA.rows[0].id, 'style-old', 'a seen favorite goes below unseen posts');
      assert.notEqual(pageB.rows[0].id, 'sports-old', 'a seen favorite goes below unseen posts');
      assert.equal(pageA.more, true);
      const laterA = await routes.rankedSurfaceRows(env, { id: 'alice' }, surface, 5, 300);
      const allIds = [...pageA.rows, ...laterA.rows].map((row) => row.id);
      assert.equal(new Set(allIds).size, 262);
      assert.ok(!allIds.some((id) => id.startsWith('hidden')));
      if (surface === 'home') assert.equal(allIds.at(-1), 'style-old', 'the seen favorite settles at the bottom of Home');
      assert.equal(laterA.more, false);
    }
  } finally { db.close(); }
});

test('watch samples count advancing playback and ignore time paused, scrubbed, or backgrounded', () => {
  const watch = createRankingWatch();
  watch.sample(0, 10, 1, 0, true);
  watch.sample(0.25, 10, 1, 250, true);
  watch.sample(8, 10, 1, 500, true); // Scrub.
  watch.sample(8.25, 10, 1, 750, true);
  watch.sample(8.25, 10, 1, 1000, false);
  watch.sample(8.5, 10, 1, 10000, true); // First sample after pause.
  watch.sample(8.75, 10, 1, 10250, true);
  const result = watch.result();
  assert.equal(result.signal, 'skip');
  assert.equal(result.seconds, 0.75);
  assert.ok(Math.abs(result.percent - 0.075) < 1e-9);
  assert.equal(result.rewatched, false);
});
