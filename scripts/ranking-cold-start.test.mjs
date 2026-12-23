import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  ensureRankingSchemaStrict,
  saveOnboarding,
  getRankingProfile,
  recordRankingSignal,
  resetRankingPreferences,
  rankColdStartHome,
  rankColdStartReels,
  rankColdStartExplore,
  scoreCandidate,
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
const insertUser = db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?,?,?,?)');
const insertPost = db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, tags, created_at) VALUES (?,?,?,?,?,?,?)`);
for (const [id, name] of [['uNew', 'fresh_account'], ['uSkip', 'skip_account'], ['cDance', 'dance_creator'], ['cComedy', 'comedy_creator'], ['cFashion', 'fashion_creator'], ['cLocal', 'lagos_italy_creator'], ['cLocal2', 'naija_italia_creator'], ['cTrend', 'trend_creator']]) {
  insertUser.run(id, name, name, NOW);
}

const rows = [];
let clock = 0;
function addRow(id, creator, caption, tags, location = '', country = '', language = 'en') {
  clock += 1;
  const createdAt = new Date(new Date(NOW).getTime() - clock * 60000).toISOString();
  insertPost.run(id, creator, `key-${id}`, id.startsWith('reel') ? 'video' : 'image', caption, tags, createdAt);
  rows.push({ id, user_id: creator, username: creator, caption, tags, location_name: location, country, language, media_type: id.startsWith('reel') ? 'video' : 'image', created_at: createdAt, like_count: 40 + (clock % 30), view_count: 400 + clock * 7, is_following: false, is_own: false });
}
for (let i = 0; i < 8; i += 1) addRow(`reelDance${i}`, i % 2 ? 'cDance' : 'cFashion', 'dance choreography dancer routine', 'dance,choreography', '', '', 'en');
for (let i = 0; i < 8; i += 1) addRow(`reelComedy${i}`, 'cComedy', 'comedy funny joke laugh', 'comedy,funny', '', '', 'en');
for (let i = 0; i < 8; i += 1) addRow(`reelFashion${i}`, 'cFashion', 'fashion style outfit lookbook', 'fashion,style,outfit', '', '', 'en');
for (let i = 0; i < 6; i += 1) addRow(`reelLocal${i}`, i % 2 ? 'cLocal2' : 'cLocal', i % 2 ? 'cucina italiana ricetta bella' : 'lagos market food naija', i % 2 ? 'food,italian' : 'food,lagos', i % 2 ? 'Milan, Italy' : 'Lagos, Nigeria', i % 2 ? 'IT' : 'NG', i % 2 ? 'it' : 'en');
for (let i = 0; i < 6; i += 1) addRow(`reelTrend${i}`, 'cTrend', 'travel mountain sunset trip', 'travel,mountain,sunset', '', '', 'en');
// Extra interest rows for Feed.
for (let i = 0; i < 6; i += 1) addRow(`feedDance${i}`, 'cDance', 'dance choreography routine', 'dance,choreography', '', '', 'en');
for (let i = 0; i < 6; i += 1) addRow(`feedComedy${i}`, 'cComedy', 'comedy funny standup joke', 'comedy,funny', '', '', 'en');
for (let i = 0; i < 6; i += 1) addRow(`feedFashion${i}`, 'cFashion', 'fashion outfit style', 'fashion,style', '', '', 'en');

// Onboarding requires at least 3 interests; Skip is allowed.
await assert.rejects(() => saveOnboarding(env, 'uNew', { interests: ['fashion', 'dance'] }, NOW), /min_interests/);
await saveOnboarding(env, 'uNew', { interests: ['fashion', 'dance', 'comedy'], country: 'NG', city: 'Lagos', language: 'en' }, NOW);
const profile = await getRankingProfile(env, 'uNew', NOW);
assert.equal(profile.coldStart, true, 'Fresh account must start in cold-start mode');
assert.deepEqual(profile.onboarding.interests, ['fashion', 'dance', 'comedy']);
assert.equal(profile.onboarding.country, 'NG');

// First Feed mix: 40% interest trending, 30% country/language, 20% viral, 10% new topic.
const feed = rankColdStartHome(rows, profile, { limit: 10, offset: 0, now: NOW });
assert.equal(feed.rows.length, 10, 'First feed must never be empty');
assert.ok(feed.rows.every((row) => row.feed_source === 'suggested'), 'First feed labels every row Suggested');
const buckets = feed.rows.map((row) => row.ranking.bucket);
assert.equal(buckets.filter((b) => b === 'interest').length, 4, '40% interest trending');
assert.equal(buckets.filter((b) => b === 'local').length, 3, '30% location/language popular');
assert.equal(buckets.filter((b) => b === 'viral').length, 2, '20% global viral quality');
assert.equal(buckets.filter((b) => b === 'fresh').length, 1, '10% new topic discovery');
const feedTopics = feed.rows.flatMap((row) => topicsFromPost(row));
assert.ok(['fashion', 'dance', 'comedy'].every((topic) => feedTopics.includes(topic)), 'Feed covers chosen interests');
assert.ok(feed.rows.some((row) => /nigeria|lagos|italy|milan/i.test(row.location_name ?? '')), 'Feed includes country/location content');
for (let i = 1; i < feed.rows.length; i += 1) {
  assert.notEqual(feed.rows[i].user_id, feed.rows[i - 1].user_id, 'No creator repeats in consecutive rows');
}

// Skipped onboarding account still gets a full trending feed.
await saveOnboarding(env, 'uSkip', { skipped: true, language: 'en' }, NOW);
const skipProfile = await getRankingProfile(env, 'uSkip', NOW);
assert.equal(skipProfile.coldStart, true);
const skipFeed = rankColdStartHome(rows.slice(0, 8), skipProfile, { limit: 8, offset: 0, now: NOW });
assert.equal(skipFeed.rows.length, 8, 'Skip account still gets a full feed');
assert.ok(skipFeed.rows.every((row) => row.feed_source === 'suggested'));
const chronological = [...rows.slice(0, 8)].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((row) => row.id);
assert.notDeepEqual(skipFeed.rows.map((row) => row.id), chronological, 'Feed is not chronological');

// Explore for a new account: interest tiles plus trending in country/language.
const explore = rankColdStartExplore(rows, profile, { limit: 12, now: NOW });
assert.equal(explore.length, 12, 'Explore is never empty for a new account');
assert.ok(explore.some((row) => row.ranking.label === 'Interest'), 'Explore has interest tiles');
assert.ok(explore.some((row) => row.ranking.label === 'Trending in your area'), 'Explore has country trending');
assert.ok(explore.some((row) => /nigeria|lagos|italy|milan/i.test(row.location_name ?? '')), 'Explore includes local content');

// First 10 reels vary interests, location and trending.
const reels = rankColdStartReels(rows, profile, { limit: 10, offset: 0, page: 1, now: NOW });
assert.equal(reels.rows.length, 10);
const firstTenText = reels.rows.map((row) => `${row.caption} ${row.tags} ${row.location_name ?? ''}`.toLowerCase()).join(' | ');
assert.ok(firstTenText.includes('dance') && firstTenText.includes('comedy') && firstTenText.includes('fashion'), 'First 10 reels vary chosen interests');
assert.ok(/lagos|milan|nigeria|italy/.test(firstTenText), 'First 10 reels include location content');
assert.ok(reels.rows.some((row) => row.ranking.bucket === 'viral'), 'First 10 reels include trending content');
for (let i = 1; i < reels.rows.length; i += 1) assert.notEqual(reels.rows[i].user_id, reels.rows[i - 1].user_id);

// Live session adjustment from reel 11: finish/save dance, fast-skip comedy.
for (let i = 0; i < 4; i += 1) {
  await recordRankingSignal(env, 'uNew', { postId: `reelDance${i}`, signal: 'watch', seconds: 15, percent: 1, rewatched: true }, NOW);
  await recordRankingSignal(env, 'uNew', { postId: `reelDance${i}`, signal: 'save' }, NOW);
  await recordRankingSignal(env, 'uNew', { postId: `reelComedy${i}`, signal: 'skip', seconds: 1, percent: 0.05 }, NOW);
}
const liveProfile = await getRankingProfile(env, 'uNew', NOW);
assert.equal(liveProfile.coldStart, true, 'Still cold start before 50 signals');
const adapted = rankColdStartReels(rows, liveProfile, { limit: 8, offset: 10, page: 3, now: NOW });
assert.ok(adapted.rows.every((row) => row.ranking.sessionAdapted), 'Reel 11+ uses live session ranking');
const adaptedDance = adapted.rows.filter((row) => topicsFromPost(row).includes('dance')).length;
const adaptedComedy = adapted.rows.filter((row) => topicsFromPost(row).includes('comedy')).length;
assert.ok(adaptedDance > adaptedComedy, `Dance must rise and comedy fall after signals, got dance ${adaptedDance}, comedy ${adaptedComedy}`);
assert.ok(topicsFromPost(adapted.rows[0]).includes('dance'), 'Top adapted reel is dance');
assert.ok(liveProfile.topicScores.comedy < liveProfile.topicScores.dance, 'Dance topic score must exceed comedy');

// Language boost: matching app language scores higher than a non-matching caption.
const basePost = { id: 'lang1', user_id: 'cDance', caption: 'dance choreography routine', tags: 'dance', media_type: 'video', created_at: NOW, like_count: 10, view_count: 100 };
const english = { ...basePost, language: 'en' };
const italian = { ...basePost, language: 'it' };
const scoredEn = scoreCandidate(english, { ...profile, language: 'en' }, { now: NOW });
const scoredIt = scoreCandidate(italian, { ...profile, language: 'en' }, { now: NOW });
assert.equal(scoredEn.breakdown.languageMatch, true);
assert.equal(scoredIt.breakdown.languageMatch, false);
assert.ok(scoredEn.score > scoredIt.score, 'Same language content gets a ranking boost');

// After 50 signals the full personal algorithm takes over.
await saveOnboarding(env, 'uSkip', { skipped: true }, NOW);
for (let i = 0; i < 50; i += 1) {
  await recordRankingSignal(env, 'uSkip', { postId: `reelFashion${i % 8}`, signal: 'like' }, NOW);
}
const learned = await getRankingProfile(env, 'uSkip', NOW);
assert.equal(learned.coldStart, false, '50 signals switch to full personal algorithm');
// After 24 hours cold start also ends.
db.prepare("UPDATE ranking_onboarding SET onboarding_done_at = '2026-12-20T00:00:00.000Z' WHERE user_id = 'uNew'").run();
await resetRankingPreferences(env, 'uNew');
const oldProfile = await getRankingProfile(env, 'uNew', NOW);
assert.equal(oldProfile.coldStart, false, '24 hours switch to full personal algorithm');
assert.equal(oldProfile.onboarding, null, 'Reset clears selected interests and locale');
assert.equal(oldProfile.topics.length, 0, 'Reset clears learned and selected topics');
assert.equal(oldProfile.interestPicks.length, 0, 'Reset clears selected interests');
const resetRows = db.prepare(`SELECT
  (SELECT COUNT(*) FROM ranking_signals WHERE user_id = 'uNew') +
  (SELECT COUNT(*) FROM ranking_topics WHERE user_id = 'uNew') +
  (SELECT COUNT(*) FROM ranking_creators WHERE user_id = 'uNew') +
  (SELECT COUNT(*) FROM ranking_blocked_topics WHERE user_id = 'uNew') +
  (SELECT COUNT(*) FROM ranking_blocked_creators WHERE user_id = 'uNew') +
  (SELECT COUNT(*) FROM ranking_onboarding WHERE user_id = 'uNew') AS total`).get();
assert.equal(resetRows.total, 0, 'Reset deletes all stored interest history');

console.log('\nCold start proof:', JSON.stringify({
  feedMix: buckets,
  feedRows: feed.rows.map((row) => ({ id: row.id, bucket: row.ranking.bucket, source: row.feed_source })),
  skippedFeedRows: skipFeed.rows.length,
  exploreLabels: explore.map((row) => row.ranking.label),
  firstTenReels: reels.rows.map((row) => ({ id: row.id, bucket: row.ranking.bucket })),
  adaptedReels: adapted.rows.map((row) => ({ id: row.id, topics: topicsFromPost(row).slice(0, 3), score: row.ranking.score })),
  language: { en: scoredEn.score, it: scoredIt.score, boosted: scoredEn.breakdown.languageMatch },
}, null, 2));
console.log('\nAll cold-start ranking tests passed.');
