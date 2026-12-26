import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  ensureRankingSchemaStrict,
  recordRankingSignal,
  getRankingProfile,
  resetRankingPreferences,
  rankHomeRows,
  rankReels,
  rankExploreRows,
  scoreCandidate,
  audienceWave,
  topicsFromPost,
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

const NOW = '2026-12-22T12:00:00.000Z';
const insertPost = db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, tags, created_at) VALUES (?,?,?,?,?,?,?)`);
const insertUser = db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?,?,?,?)');
for (const [id, name] of [['uA', 'account_a'], ['uB', 'account_b'], ['cFashion', 'fashion_house'], ['cComedy', 'comedy_club'], ['cFootball', 'football_fan'], ['cSmall', 'small_dancer'], ['cOther', 'other_creator'], ['cFashion2', 'style_two']]) {
  insertUser.run(id, name, name, NOW);
}

const posts = [];
let index = 0;
function addPost(id, creator, caption, tags, type = 'image', mediaKeys = null) {
  index += 1;
  const createdAt = new Date(new Date(NOW).getTime() - index * 60000).toISOString();
  insertPost.run(id, creator, `key-${id}`, type, caption, tags, createdAt);
  const row = { id, user_id: creator, username: creator, caption, tags, media_type: type, created_at: createdAt, like_count: 10, view_count: 100, media_keys: mediaKeys };
  posts.push(row);
  return row;
}
for (let i = 0; i < 10; i += 1) addPost(`fashion${i}`, i % 2 ? 'cFashion2' : 'cFashion', 'fashion outfit style lookbook', 'fashion,style,outfit', i % 3 === 0 ? 'video' : 'image');
for (let i = 0; i < 10; i += 1) addPost(`comedy${i}`, 'cComedy', 'comedy funny joke standup laugh', 'comedy,funny,joke', i % 2 ? 'video' : 'image');
for (let i = 0; i < 10; i += 1) addPost(`football${i}`, 'cFootball', 'football soccer match goal stadium', 'football,soccer,goal', 'video');
for (let i = 0; i < 4; i += 1) addPost(`small${i}`, 'cSmall', 'dance choreography dancer routine', 'dance,choreography', 'video');
for (let i = 0; i < 3; i += 1) addPost(`other${i}`, 'cOther', 'travel mountain sunset trip', 'travel,mountain,sunset');
for (let i = 0; i < 2; i += 1) addPost(`carousel${i}`, 'cFashion2', 'fashion carousel lookbook', 'fashion,style', 'image', '["a","b"]');

// --- Account A: watch and save only fashion reels (10 signals) ---
for (let i = 0; i < 10; i += 1) {
  await recordRankingSignal(env, 'uA', { postId: `fashion${i}`, signal: 'watch', seconds: 14, percent: 1, rewatched: true }, NOW);
  await recordRankingSignal(env, 'uA', { postId: `fashion${i}`, signal: 'save' }, NOW);
}
// --- Account B: watch and finish only comedy reels ---
for (let i = 0; i < 10; i += 1) {
  await recordRankingSignal(env, 'uB', { postId: `comedy${i}`, signal: 'watch', seconds: 12, percent: 1 }, NOW);
  await recordRankingSignal(env, 'uB', { postId: `comedy${i}`, signal: 'like' }, NOW);
}

const profileA = await getRankingProfile(env, 'uA');
const profileB = await getRankingProfile(env, 'uB');
assert.equal(profileA.topics[0].topic, 'fashion', 'Account A top topic must be fashion');
assert.ok(profileB.topics.some((item) => item.topic === 'fashion') === false, 'Account B must not learn fashion');
assert.ok(profileB.topics.some((item) => item.topic === 'comedy'), 'Account B must learn comedy');

const candidates = posts.map((row) => ({
  ...row,
  is_following: ['cFashion', 'cComedy', 'cFootball', 'cSmall'].includes(row.user_id),
}));
const feedA = rankHomeRows(candidates, profileA, { limit: 12, now: NOW });
const feedB = rankHomeRows(candidates, profileB, { limit: 12, now: NOW });
const fashionMajorityA = feedA.rows.filter((row) => topicsFromPost(row).includes('fashion')).length;
const comedyMajorityB = feedB.rows.filter((row) => topicsFromPost(row).includes('comedy')).length;
assert.ok(fashionMajorityA > 6, `Account A feed should be fashion majority, got ${fashionMajorityA}/12`);
// Account B has one comedy creator, so diversity keeps comedy out of adjacent
// slots and comedy tops the feed without exceeding half the rows.
assert.ok(comedyMajorityB >= 6, `Account B feed should be comedy-led, got ${comedyMajorityB}/12`);
assert.ok(comedyMajorityB > feedB.rows.filter((row) => topicsFromPost(row).includes('fashion')).length, 'Comedy must outrank fashion for Account B');
assert.ok(feedA.rows.some((row) => row.feed_source === 'suggested'), 'Feed must mix suggested non-followed posts');
assert.equal(feedA.rows.filter((row) => row.feed_source === 'suggested').length >= 3, true, 'Suggested share should be near 40%');

// Diversity: no back-to-back posts from one creator or sound.
for (const feed of [feedA, feedB]) {
  for (let i = 1; i < feed.rows.length; i += 1) {
    assert.notEqual(feed.rows[i].user_id, feed.rows[i - 1].user_id, `Back-to-back creator rows at ${i}`);
    const sound = feed.rows[i].audio_track_id;
    if (sound) assert.notEqual(sound, feed.rows[i - 1].audio_track_id, `Back-to-back sound rows at ${i}`);
  }
}

const exploreA = rankExploreRows(candidates.filter((row) => row.user_id !== 'cFashion'), profileA, { limit: 12, now: NOW });
const exploreFashionA = exploreA.filter((row) => topicsFromPost(row).includes('fashion')).length;
assert.ok(exploreFashionA > 5, `Account A explore should be fashion majority, got ${exploreFashionA}/12`);
assert.ok(exploreA.some((row) => row.ranking.explorePath === 'new-topic'), 'Explore must test some new topics');
const exploreB = rankExploreRows(candidates.filter((row) => row.id !== 'comedy0'), profileB, { limit: 12, now: NOW });
assert.ok(exploreB.filter((row) => topicsFromPost(row).includes('comedy')).length > exploreB.filter((row) => topicsFromPost(row).includes('fashion')).length, 'Account B explore must prefer comedy over fashion');

// --- A taps Not interested on fashion: reduction must show on the very next ranking call ---
await recordRankingSignal(env, 'uA', { postId: 'fashion0', signal: 'not_interested' }, NOW);
const profileANow = await getRankingProfile(env, 'uA');
assert.ok(profileANow.blockedTopics.includes('fashion'), 'Fashion must be blocked immediately');
const feedAAfter = rankHomeRows(candidates, profileANow, { limit: 12, now: NOW });
const fashionAfter = feedAAfter.rows.filter((row) => topicsFromPost(row).includes('fashion')).length;
assert.equal(fashionAfter, 0, 'Not interested fashion must remove fashion posts immediately');
assert.ok(feedAAfter.rows.length > 0, 'Feed still has other content after Not interested');

// --- Small creator reel wave test ---
const smallReel = { ...posts.find((row) => row.id === 'small0'), is_following: false, stats: { impressions: 8, completions: 0, quick_skips: 0, shares: 0 } };
const smallTest = audienceWave(smallReel.stats);
assert.equal(smallTest.wave, 'test', 'A new small creator reel starts with a small audience test');
const goodWave = audienceWave({ impressions: 100, completions: 70, quick_skips: 5, shares: 4, saves: 5 });
assert.equal(goodWave.wave, 'expand', 'High finish and share must expand the audience');
const badWave = audienceWave({ impressions: 100, completions: 15, quick_skips: 70, shares: 0, saves: 0 });
assert.equal(badWave.wave, 'stop', 'Fast skips must stop the push');

const highSmall = { ...smallReel, id: 'smallHigh', stats: { impressions: 30, completions: 26, quick_skips: 1, shares: 2, saves: 2 } };
const lowSkip = { ...posts.find((row) => row.id === 'other0'), id: 'otherBad', stats: { impressions: 100, completions: 20, quick_skips: 70, shares: 0, saves: 0 } };
const reelsRanked = rankReels([lowSkip, highSmall, { ...posts.find((row) => row.id === 'other1'), stats: {} }], profileA, { limit: 3, now: NOW });
assert.equal(reelsRanked.rows[0].id, 'smallHigh', 'High-finish small creator reel must rank first');
assert.equal(reelsRanked.rows[0].ranking.audienceWave.wave, 'test');
assert.ok(reelsRanked.rows.find((row) => row.id === 'otherBad').ranking.audienceWave.wave === 'stop', 'Fast-skip reel must be stopped');

// --- Score breakdown proof and reset ---
const topPost = { ...posts.find((row) => row.id === 'fashion1'), is_following: true, stats: { impressions: 100, completions: 72, quick_skips: 4, shares: 5, saves: 8, comments: 4, likes: 30, rewinds: 10 } };
const explained = scoreCandidate(topPost, profileA, { now: NOW });
const partsSum = Object.values(explained.breakdown.parts).reduce((sum, value) => sum + value, 0);
assert.ok(Math.abs(partsSum - (explained.score + Object.values(explained.breakdown.penalties).reduce((a, b) => a + b, 0))) < 0.002, 'Breakdown must add up to the score');
console.log('\nScore breakdown proof (Account A, top fashion reel):');
console.log(JSON.stringify({ id: topPost.id, score: explained.score, breakdown: explained.breakdown }, null, 2));
console.log('\nFeed proof:', JSON.stringify({
  accountA: { fashion: fashionMajorityA, total: feedA.rows.length, top: feedA.rows.slice(0, 5).map((row) => ({ id: row.id, score: row.ranking.score, mix: row.ranking.mix })) },
  accountB: { comedy: comedyMajorityB, total: feedB.rows.length },
  afterNotInterestedFashion: fashionAfter,
  smallCreator: reelsRanked.rows.map((row) => ({ id: row.id, score: row.ranking.score, wave: row.ranking.audienceWave.wave })),
}, null, 2));

await resetRankingPreferences(env, 'uA');
const resetProfile = await getRankingProfile(env, 'uA');
assert.equal(resetProfile.topics.length, 0, 'Reset must delete interest history');
assert.equal(resetProfile.blockedTopics.length, 0, 'Reset must delete blocked topics');
assert.ok(resetProfile.resetAt, 'Reset must record its time');
console.log('\nAll ranking algorithm tests passed.');
