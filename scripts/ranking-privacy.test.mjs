import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Load the Worker HTTP handlers with a test currentUser shim.
let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
const handlers = ['rankingSignal', 'rankingInterests', 'rankingReset', 'rankingExplain', 'explore', 'discoverExplore', 'listReels', 'suggestedPeople', 'purgeAccount'];
source = source.slice(0, start)
  + `async function currentUser(request) { const id = request.headers.get('x-test-user'); return id ? { id } : null; }\n`
  + source.slice(end, source.indexOf('const ROUTES'))
  + `\nexport { ${handlers.join(', ')} };\n`;
const rankingUrl = new URL('../worker/src/ranking.js', import.meta.url).href;
const intelligenceUrl = new URL('../worker/src/reel-intelligence.js', import.meta.url).href;
source = `import { ensureRankingSchema, recordRankingSignal, getRankingProfile, resetRankingPreferences, removeRankingTopic, deleteRankingUserData, rankHomeRows, rankReels, rankExploreRows, rankSuggestedPeople, scoreCandidate, topicsFromPost, isCarouselPost, saveOnboarding, saveLocale, rankColdStartHome, rankColdStartReels, rankColdStartExplore, INTEREST_CATEGORIES, normalizeInterests, rowMatchesLocation, detectLanguage } from '${rankingUrl}';\nimport { buildTasteVector, rankTasteNeighbors, collaborativeCandidateIds, collaborativePostScores } from '${intelligenceUrl}';\n` + 'const AI_CHARACTER_SCHEMA=[];\n' + source;
const mod = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const { rankingSignal, rankingInterests, rankingReset, rankingExplain, explore, discoverExplore, listReels, suggestedPeople, purgeAccount } = mod;

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
  ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE posts ADD COLUMN allow_downloads INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE posts ADD COLUMN video_volume REAL;
  ALTER TABLE posts ADD COLUMN music_volume REAL;
  ALTER TABLE posts ADD COLUMN editor_data TEXT;
  ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE IF NOT EXISTS suggested_dismissals (user_id TEXT, dismissed_id TEXT, created_at TEXT);
  CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT, blocked_id TEXT);
  CREATE TABLE IF NOT EXISTS user_mutes (muter_id TEXT, muted_id TEXT, mute_posts INTEGER);
  CREATE TABLE IF NOT EXISTS post_media (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, position INTEGER NOT NULL, image_key TEXT NOT NULL, media_type TEXT NOT NULL DEFAULT 'image', poster_key TEXT, thumb_key TEXT, preview_key TEXT, created_at TEXT NOT NULL);
`);
const env = {
  FILES: { async delete() {} },
  DB: {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
        async first() { return db.prepare(sql).get(...args) ?? null; },
      };
    },
    async batch(statements) {
      db.exec('BEGIN');
      try { const result = statements.map((statement) => statement.run()); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  },
};
const NOW = '2026-12-22T12:00:00.000Z';
db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?,?,?,?)').run('uA', 'alice', 'Alice', NOW);
db.prepare('INSERT INTO users (id, username, display_name, created_at, is_private) VALUES (?,?,?,?,1)').run('uB', 'bob', 'Bob', NOW);
db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?,?,?,?)').run('uC', 'carol', 'Carol', NOW);
const insertPost = db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, post_kind, caption, tags, created_at, audience) VALUES (?,?,?,?,?,?,?,?,?)`);
insertPost.run('pA', 'uA', 'key-a', 'video', 'reel', 'travel mountain sunset', 'travel,mountain', NOW, 'EVERYONE');
insertPost.run('pB', 'uB', 'key-b', 'image', '', 'private finance secret', 'finance,secret', NOW, 'EVERYONE');
insertPost.run('pC', 'uC', 'key-c', 'image', '', 'fashion outfit style', 'fashion,style', NOW, 'EVERYONE');

const req = (path, user, method = 'GET', body) => new Request(`https://local.test${path}`, {
  method,
  headers: { ...(user ? { 'x-test-user': user } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

// Onboarding picks are private interest history too.
const saveRes = await mod.rankingSignal(req('/api/ranking/signal', 'uA', 'POST', { postId: 'pA', signal: 'profile_tap' }), env);
assert.equal(saveRes.status, 200);
const saved = await saveRes.json();
assert.equal(saved.ok, true);
assert.equal('topics' in saved, false, 'Signal response must not echo learned topics');
assert.equal(JSON.stringify(saved).includes('travel'), false);

// A private post cannot be used as a signal oracle or leak its topics.
let hiddenStatus = 0;
let hiddenMessage = '';
try {
  await rankingSignal(req('/api/ranking/signal', 'uA', 'POST', { postId: 'pB', signal: 'profile_tap' }), env);
} catch (error) {
  hiddenStatus = error.status;
  hiddenMessage = error.message;
}
assert.equal(hiddenStatus, 404, 'Private post signal must be rejected');
assert.equal(hiddenMessage.includes('finance'), false, 'Private post topics must not leak');

// Another user sees none of uA's interests or topics.
const bInterests = await (await rankingInterests(req('/api/ranking/interests', 'uB'), env)).json();
assert.deepEqual(bInterests.topics, []);
assert.deepEqual(bInterests.blockedTopics, []);
const bExplain = await (await rankingExplain(req('/api/ranking/explain/pB', 'uB'), env, { id: 'pB' })).json();
assert.equal(JSON.stringify(bExplain).includes('travel'), false);

// No ranking metadata or private topics appear in normal post/reel/explore responses.
const reels = await (await listReels(req('/api/reels?limit=5', 'uA'), env)).json();
assert.ok(Array.isArray(reels.reels));
assert.equal(reels.reels.some((item) => 'ranking' in item), false, 'Reels must not include ranking metadata');
assert.equal(JSON.stringify(reels).includes('matchedTopics'), false, 'Reels must not include matched private topics');
assert.equal(JSON.stringify(reels).includes('breakdown'), false, 'Reels must not include ranking score breakdowns');
const explored = await (await explore(req('/api/explore?limit=5', 'uA'), env)).json();
assert.equal(explored.some((item) => 'ranking' in item), false, 'Explore must not include ranking metadata');
assert.equal(JSON.stringify(explored).includes('matchedTopics'), false, 'Explore must not include matched private topics');
const tagExplore = await (await discoverExplore(req('/api/discover/explore?tag=travel', 'uA'), env)).json();
assert.equal(tagExplore.posts.some((item) => 'ranking' in item), false, 'Tag explore must not include ranking metadata');
const suggested = await (await suggestedPeople(req('/api/suggested?limit=10', 'uB'), env)).json();
assert.equal(suggested.users.some((item) => 'ranking' in item), false, 'Suggested people must not include ranking metadata');
assert.equal(JSON.stringify(suggested).includes('matchedTopics'), false, 'Suggestions must not include matched private topics');

// Reset deletes every stored interest record for that user only.
const beforeReset = db.prepare(`SELECT
  (SELECT COUNT(*) FROM ranking_signals WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_topics WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_creators WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_blocked_topics WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_blocked_creators WHERE user_id = 'uA') AS total`).get().total;
assert.ok(beforeReset > 0, 'Test setup must store interest history');
// Seed onboarding and locale to prove reset clears them too.
db.prepare(`INSERT OR REPLACE INTO ranking_onboarding (user_id, interests_json, country, city, language, skipped, onboarding_done_at, created_at, updated_at) VALUES ('uA','["travel","food","fashion"]','NG','Lagos','en',0,?,?,?)`).run(NOW, NOW, NOW);
db.prepare(`INSERT OR REPLACE INTO ranking_onboarding (user_id, interests_json, country, city, language, skipped, onboarding_done_at, created_at, updated_at) VALUES ('uB','["music","art","tech"]','GB','London','en',0,?,?,?)`).run(NOW, NOW, NOW);
const resetRes = await rankingReset(req('/api/ranking/reset', 'uA', 'POST', {}), env);
assert.equal(resetRes.status, 200);
const afterA = db.prepare(`SELECT
  (SELECT COUNT(*) FROM ranking_signals WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_topics WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_creators WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_blocked_topics WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_blocked_creators WHERE user_id = 'uA') +
  (SELECT COUNT(*) FROM ranking_onboarding WHERE user_id = 'uA') AS total`).get().total;
assert.equal(afterA, 0, 'Reset deletes all stored interest history');
const bOnboarding = db.prepare("SELECT COUNT(*) AS total FROM ranking_onboarding WHERE user_id = 'uB'").get().total;
assert.equal(bOnboarding, 1, 'Reset must not touch another user');

// Account deletion purge clears every ranking table for the deleted user.
await rankingSignal(req('/api/ranking/signal', 'uB', 'POST', { postId: 'pC', signal: 'photo_dwell' }), env);
db.prepare(`INSERT OR REPLACE INTO ranking_onboarding (user_id, interests_json, country, city, language, skipped, onboarding_done_at, created_at, updated_at) VALUES ('uB','["music","art","tech"]','GB','London','en',0,?,?,?)`).run(NOW, NOW, NOW);
db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, created_at, moderation_status) VALUES ('pBdelete', 'uB', 'post/uB/x.mp4', 'video', ?, 'approved')`).run(NOW);
db.prepare(`INSERT INTO reel_intelligence (post_id, status, topics_json, updated_at) VALUES ('pBdelete', 'ready', '["music"]', ?)`).run(NOW);
await purgeAccount(env, 'uB');
assert.equal(db.prepare("SELECT COUNT(*) AS total FROM reel_intelligence WHERE post_id='pBdelete'").get().total, 0, 'Account purge deletes AI rows for its posts');
const afterPurge = db.prepare(`SELECT
  (SELECT COUNT(*) FROM ranking_signals WHERE user_id = 'uB') +
  (SELECT COUNT(*) FROM ranking_topics WHERE user_id = 'uB') +
  (SELECT COUNT(*) FROM ranking_creators WHERE user_id = 'uB') +
  (SELECT COUNT(*) FROM ranking_blocked_topics WHERE user_id = 'uB') +
  (SELECT COUNT(*) FROM ranking_blocked_creators WHERE user_id = 'uB') +
  (SELECT COUNT(*) FROM ranking_preferences WHERE user_id = 'uB') +
  (SELECT COUNT(*) FROM ranking_onboarding WHERE user_id = 'uB') AS total`).get().total;
assert.equal(afterPurge, 0, 'Account purge deletes all stored interest history');

console.log('Ranking privacy checks passed: private signals, no API leakage, full reset and purge cleanup.');
