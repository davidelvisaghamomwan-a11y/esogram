import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  ensureRankingSchemaStrict,
  recordRankingSignal,
  getRankingProfile,
  rankHomeRows,
  rankReels,
  scoreCandidate,
  diversifyRankingOrder,
} from '../worker/src/ranking.js';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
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
      try { const result = statements.map((statement) => statement.run()); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  },
};
await ensureRankingSchemaStrict(env);

const NOW = '2026-12-26T12:00:00.000Z';
const insertUser = db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?,?,?,?)');
for (const id of ['u1', 'creatorA', 'creatorB', 'creatorC', 'creatorD']) insertUser.run(id, id, id, NOW);
const insertPost = db.prepare(`INSERT INTO posts
  (id, user_id, image_key, media_type, caption, tags, audio_track_id, audio_title, audio_artist, created_at)
  VALUES (?,?,?,?,?,?,?,?,?,?)`);
function addPost(id, creator, { caption = 'dance routine', tags = 'dance,choreography', audio = 'sound-1', type = 'video', createdAt = NOW } = {}) {
  insertPost.run(id, creator, `key-${id}`, type, caption, tags, audio, `Title ${audio}`, `Artist ${audio}`, createdAt);
  return { id, user_id: creator, caption, tags, audio_track_id: audio, audio_title: `Title ${audio}`, audio_artist: `Artist ${audio}`, media_type: type, created_at: createdAt, like_count: 10, view_count: 100 };
}
for (let i = 0; i < 6; i += 1) addPost(`p${i}`, i % 2 ? 'creatorB' : 'creatorA', { audio: `sound-${i % 3}` });

// Behavior first: high-intent actions per view, weighted share > save > comment > like.
const base = {
  id: 'base', user_id: 'creatorA', caption: 'dance routine', tags: 'dance,choreography',
  media_type: 'video', duration_ms: 10000, created_at: NOW, view_count: 1000, like_count: 10,
  audio_track_id: 'sound-1', stats: { impressions: 1000, completions: 500, quick_skips: 0, rewinds: 0, watch_seconds: 5000, shares: 0, saves: 0, comments: 0, likes: 0 },
};
const emptyProfile = { topicScores: {}, hashtagScores: {}, soundScores: {}, creatorScores: {}, blockedTopicSet: new Set(), blockedCreatorSet: new Set() };
const withAction = (stats) => scoreCandidate({ ...base, stats: { ...base.stats, ...stats } }, emptyProfile, { now: NOW, surface: 'reels' }).score;
const shareScore = withAction({ shares: 20 });
const saveScore = withAction({ saves: 20 });
const commentScore = withAction({ comments: 20 });
const likeScore = withAction({ likes: 20 });
assert.ok(shareScore > saveScore && saveScore > commentScore && commentScore > likeScore, `share > save > comment > like: ${[shareScore, saveScore, commentScore, likeScore]}`);
const highIntent = scoreCandidate({ ...base, stats: { ...base.stats, completions: 900, shares: 30, saves: 20, comments: 10, likes: 50 } }, emptyProfile, { now: NOW, surface: 'reels' });
const skipped = scoreCandidate({ ...base, stats: { ...base.stats, completions: 100, quick_skips: 600, shares: 0, saves: 0, comments: 0, likes: 0 } }, emptyProfile, { now: NOW, surface: 'reels' });
assert.ok(highIntent.score > skipped.score, 'Completion and high-intent actions must beat fast skips');
assert.ok(highIntent.breakdown.parts.watch + highIntent.breakdown.parts.engagement > highIntent.breakdown.parts.interest, 'Behavior must carry more weight than metadata');

// Recording behavior: 85% completion, loop counts, fast skips and shares stats.
await recordRankingSignal(env, 'u1', { postId: 'p0', signal: 'watch', seconds: 9, percent: 0.85, loops: 2, rewatched: true }, NOW);
await recordRankingSignal(env, 'u1', { postId: 'p1', signal: 'watch', seconds: 8, percent: 0.8 }, NOW);
await recordRankingSignal(env, 'u1', { postId: 'p2', signal: 'skip', seconds: 1, percent: 0.05 }, NOW);
await recordRankingSignal(env, 'u1', { postId: 'p0', signal: 'share' }, NOW);
const p0Stats = db.prepare("SELECT * FROM content_rank_stats WHERE post_id = 'p0'").get();
assert.equal(p0Stats.completions, 1, '85% completion counts as complete');
assert.equal(p0Stats.rewinds, 2, 'Two loops count as two rewinds');
assert.equal(p0Stats.shares, 1, 'Share signal increments share stats');
assert.equal(db.prepare("SELECT completions FROM content_rank_stats WHERE post_id = 'p1'").get().completions, 0, '80% is not full completion');
assert.equal(db.prepare("SELECT quick_skips FROM content_rank_stats WHERE post_id = 'p2'").get().quick_skips, 1, 'Fast skip is recorded');
assert.ok(db.prepare("SELECT score FROM ranking_sounds WHERE user_id = 'u1' AND sound_id = 'sound-1'").get().score > 0, 'Sound affinity is learned');
assert.ok(db.prepare("SELECT score FROM ranking_hashtags WHERE user_id = 'u1' AND hashtag = 'dance'").get().score > 0, 'Hashtag affinity is learned');

// Metadata affinity: same content with a watched sound/hashtag ranks higher.
for (let i = 0; i < 4; i += 1) {
  await recordRankingSignal(env, 'u1', { postId: 'p0', signal: 'save' }, NOW);
}
const learned = await getRankingProfile(env, 'u1', NOW);
assert.ok(learned.soundScores['sound-1'] > 0, 'Profile exposes learned sound scores');
assert.ok(learned.hashtagScores.dance > 0, 'Profile exposes learned hashtag scores');
const sameSound = scoreCandidate({ ...base, created_at: NOW }, { ...learned, topicScores: {}, hashtagScores: {}, creatorScores: {} }, { now: NOW, surface: 'reels' });
const otherSound = scoreCandidate({ ...base, id: 'other', audio_track_id: 'sound-unknown', created_at: NOW }, { ...learned, topicScores: {}, hashtagScores: {}, creatorScores: {} }, { now: NOW, surface: 'reels' });
assert.ok(sameSound.score > otherSound.score, 'Watched sound gets an affinity boost');
const sameTag = scoreCandidate({ ...base, created_at: NOW }, { ...learned, topicScores: {}, soundScores: {}, creatorScores: {} }, { now: NOW, surface: 'reels' });
const otherTag = scoreCandidate({ ...base, id: 'other', tags: 'travel,mountain', caption: 'mountain trip', created_at: NOW }, { ...learned, topicScores: {}, hashtagScores: {}, soundScores: {}, creatorScores: {} }, { now: NOW, surface: 'reels' });
assert.ok(sameTag.score > otherTag.score, 'Watched hashtag gets an affinity boost');

// No direct follower-count boost.
const lowFollowers = scoreCandidate({ ...base, follower_count: 10 }, emptyProfile, { now: NOW, surface: 'home' });
const highFollowers = scoreCandidate({ ...base, follower_count: 5000000 }, emptyProfile, { now: NOW, surface: 'home' });
assert.equal(lowFollowers.score, highFollowers.score, 'Follower count must not change the score');

// Fresh low-view video gets a cold-start test boost; old or high-view does not.
const freshLow = scoreCandidate({ ...base, id: 'fresh', view_count: 40, created_at: '2026-12-26T11:00:00.000Z', stats: {} }, emptyProfile, { now: NOW, surface: 'reels' });
const oldHigh = scoreCandidate({ ...base, id: 'old', view_count: 50000, created_at: '2026-12-01T12:00:00.000Z', stats: {} }, emptyProfile, { now: NOW, surface: 'reels' });
assert.equal(freshLow.breakdown.coldStartTest, true);
assert.equal(oldHigh.breakdown.coldStartTest, false);
assert.ok(freshLow.score > oldHigh.score, 'Fresh low-view video gets a test boost');
assert.ok(freshLow.breakdown.normalized.coldStartTest === true, 'Cold-start flag is visible in breakdown');

// Diversity: no back-to-back creator or sound; Reels caps one creator at 2 per 6.
const rows = [
  { id: 'a1', user_id: 'creatorA', audio_track_id: 's1', created_at: NOW, media_type: 'video', caption: 'dance', tags: 'dance', view_count: 100 },
  { id: 'a2', user_id: 'creatorA', audio_track_id: 's2', created_at: NOW, media_type: 'video', caption: 'dance', tags: 'dance', view_count: 100 },
  { id: 'a3', user_id: 'creatorB', audio_track_id: 's1', created_at: NOW, media_type: 'video', caption: 'dance', tags: 'dance', view_count: 100 },
  { id: 'a4', user_id: 'creatorC', audio_track_id: 's3', created_at: NOW, media_type: 'video', caption: 'dance', tags: 'dance', view_count: 100 },
  { id: 'a5', user_id: 'creatorA', audio_track_id: 's4', created_at: NOW, media_type: 'video', caption: 'dance', tags: 'dance', view_count: 100 },
  { id: 'a6', user_id: 'creatorD', audio_track_id: 's1', created_at: NOW, media_type: 'video', caption: 'dance', tags: 'dance', view_count: 100 },
];
const diverse = diversifyRankingOrder(rows);
for (let i = 1; i < diverse.length; i += 1) {
  assert.notEqual(diverse[i].user_id, diverse[i - 1].user_id, 'No back-to-back creator');
  assert.notEqual(diverse[i].audio_track_id, diverse[i - 1].audio_track_id, 'No back-to-back sound');
}
const homeOrdered = rankHomeRows(rows, emptyProfile, { scoreOrder: true, limit: 6, now: NOW }).rows;
for (let i = 1; i < homeOrdered.length; i += 1) {
  assert.notEqual(homeOrdered[i].user_id, homeOrdered[i - 1].user_id, 'Home diversity: no back-to-back creator');
  assert.notEqual(homeOrdered[i].audio_track_id, homeOrdered[i - 1].audio_track_id, 'Home diversity: no back-to-back sound');
}
const reelsRows = [];
for (let i = 0; i < 8; i += 1) {
  reelsRows.push({ ...rows[i % rows.length], id: `capA${i}`, user_id: 'creatorA', audio_track_id: `capSound${i}` });
}
for (const creator of ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']) {
  reelsRows.push({ ...rows[3], id: `cap${creator}`, user_id: `creator${creator}`, audio_track_id: `cap${creator}` });
}
const reelsOrdered = rankReels(reelsRows, emptyProfile, { limit: 10, now: NOW }).rows;
for (let start = 0; start + 6 <= reelsOrdered.length; start += 1) {
  const window = reelsOrdered.slice(start, start + 6);
  assert.ok(window.filter((row) => row.user_id === 'creatorA').length <= 2, 'Reels cap one creator to 2 per 6');
}
assert.ok(reelsOrdered.length >= 6, 'Reels diversity keeps a full page');
for (let i = 1; i < reelsOrdered.length; i += 1) {
  assert.notEqual(reelsOrdered[i].audio_track_id, reelsOrdered[i - 1].audio_track_id, 'Reels diversity: no back-to-back sound');
}

console.log('For You ranking checks passed: behavior weights, loops/completion, sound/hashtag affinity, no follower boost, cold-start test, diversity');
