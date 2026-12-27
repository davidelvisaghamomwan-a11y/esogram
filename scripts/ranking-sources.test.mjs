import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { getRankingProfile, rankHomeRows, rankReels } from '../worker/src/ranking.js';
import {
  buildTasteVector,
  collaborativeCandidateIds,
  collaborativePostScores,
  rankTasteNeighbors,
} from '../worker/src/reel-intelligence.js';

const source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
function extract(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `missing worker section: ${start}`);
  return source.slice(from, to);
}

test('multi-source candidates add followed, trending and similar-viewer reels beyond the newest 1000', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
    db.exec(`
      ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0;
      ALTER TABLE users ADD COLUMN is_ai INTEGER DEFAULT 0;
      ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
      ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE posts ADD COLUMN allow_downloads INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE posts ADD COLUMN video_volume REAL DEFAULT 1;
      ALTER TABLE posts ADD COLUMN music_volume REAL DEFAULT 1;
      ALTER TABLE posts ADD COLUMN editor_data TEXT;
      CREATE TABLE IF NOT EXISTS user_mutes (muter_id TEXT, muted_id TEXT, mute_posts INTEGER);
      CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT, blocked_id TEXT);
      CREATE TABLE IF NOT EXISTS suggested_dismissals (user_id TEXT, dismissed_id TEXT, created_at TEXT);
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
      return { rankedSurfaceRows };
    `)(assert, getRankingProfile, rankHomeRows, rankReels, async () => {}, buildTasteVector, rankTasteNeighbors, collaborativeCandidateIds, collaborativePostScores);

    const recent = new Date(Date.now() - 3600000).toISOString();
    const old = new Date(Date.now() - 10 * 86400000).toISOString();
    const insertUser = db.prepare('INSERT INTO users (id, username, is_private, created_at) VALUES (?,?,0,?)');
    for (const id of ['alice', 'nina', 'followedCreator', 'trendCreator', 'otherCreator', 'fillerCreator']) insertUser.run(id, id, old);
    // Alice and Nina share dance taste; Nina also likes food, so similarity stays high.
    const insertTopic = db.prepare('INSERT INTO ranking_topics (user_id, topic, score, updated_at) VALUES (?,?,?,?)');
    insertTopic.run('alice', 'dance', 4, recent);
    insertTopic.run('nina', 'dance', 5, recent);
    insertTopic.run('nina', 'food', 1, recent);
    db.prepare('INSERT INTO follows (follower_id, following_id, created_at) VALUES (?,?,?)').run('alice', 'followedCreator', old);

    const insertPost = db.prepare(`INSERT INTO posts (id, user_id, media_type, image_key, caption, tags, created_at, duration_ms, moderation_status, audience, hide_from_feed)
      VALUES (?,?,'video',?,?,?,?,20000,'approved','EVERYONE',0)`);
    db.exec('BEGIN');
    for (let i = 0; i < 1000; i += 1) insertPost.run(`recent-${i}`, 'fillerCreator', `filler-${i}`, 'quiet landscape', 'nature', recent);
    insertPost.run('followedOld', 'followedCreator', 'followed-key', 'dance routine', 'dance', old);
    insertPost.run('trendingOld', 'trendCreator', 'trend-key', 'landscape', 'nature', old);
    insertPost.run('neighborOld', 'otherCreator', 'neighbor-key', 'dance', 'dance', old);
    db.exec('COMMIT');

    db.prepare(`INSERT INTO content_rank_stats (post_id, impressions, completions, quick_skips, rewinds, likes, comments, saves, shares, watch_seconds, updated_at)
      VALUES ('trendingOld', 100, 80, 0, 10, 30, 5, 10, 10, 1500, ?)`).run(recent);
    const insertSignal = db.prepare(`INSERT INTO ranking_signals (id, user_id, post_id, creator_id, signal, value, topics_json, created_at)
      VALUES (?,?,?,?,?,?,?,?)`);
    insertSignal.run('sig-like', 'nina', 'neighborOld', 'otherCreator', 'like', 1, '["dance"]', recent);
    insertSignal.run('sig-save', 'nina', 'neighborOld', 'otherCreator', 'save', 1, '["dance"]', recent);

    const result = await routes.rankedSurfaceRows(env, { id: 'alice' }, 'reels', 0, 1100);
    const ids = result.rows.map((row) => row.id);
    assert.equal(new Set(ids).size, 1003, 'Newest 1000 plus one followed, one trending and one similar-viewer reel');
    for (const extra of ['followedOld', 'trendingOld', 'neighborOld']) {
      assert.ok(ids.includes(extra), `${extra} is sourced beyond the newest 1000`);
    }
    assert.equal(ids.filter((id) => id.startsWith('recent-')).length, 1000);
    // Blocked users are still excluded from extra sources.
    db.prepare('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES (?,?)').run('alice', 'otherCreator');
    const afterBlock = await routes.rankedSurfaceRows(env, { id: 'alice' }, 'reels', 0, 1100);
    const blockedIds = afterBlock.rows.map((row) => row.id);
    assert.equal(blockedIds.includes('neighborOld'), false, 'Blocked creator reels never enter the candidate pool');
    assert.ok(blockedIds.includes('followedOld') && blockedIds.includes('trendingOld'));
  } finally { db.close(); }
});
