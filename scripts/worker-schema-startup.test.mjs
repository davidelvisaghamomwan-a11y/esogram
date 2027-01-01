import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as ai from '../worker/src/ai-characters.js';

import { ensurePostAudio } from '../worker/src/post-audio.js';
import { AUTO_MUSIC_SCHEMA } from '../worker/src/auto-music.js';
globalThis.__schemaTestAi = { ...ai, ensurePostAudio, AUTO_MUSIC_SCHEMA };
const stub = `const { AI_CHARACTER_SCHEMA, aiCharacterRoutes, ensureAiCharacterPhotoColumns, ensurePostAudio, AUTO_MUSIC_SCHEMA } = globalThis.__schemaTestAi;
const d1AdminRoutes=()=>[], r2AdminRoutes=()=>[];
const ensureRankingSchema=async()=>{}, recordRankingSignal=async()=>{}, getRankingProfile=async()=>({topics:[],blockedTopics:[],blockedCreators:[],topicScores:{},creatorScores:{},blockedTopicSet:new Set(),blockedCreatorSet:new Set(),onboarding:null,coldStart:false}), resetRankingPreferences=async()=>({}), removeRankingTopic=async()=>({}), rankHomeRows=()=>({rows:[],next:null,debug:[]}), rankReels=()=>({rows:[],next:null,debug:[]}), rankExploreRows=()=>[], rankSuggestedPeople=()=>[], scoreCandidate=()=>({score:0,breakdown:{}}), topicsFromPost=()=>[], isCarouselPost=()=>false, saveOnboarding=async()=>({}), saveLocale=async()=>({}), rankColdStartHome=()=>({rows:[],next:null,debug:[]}), rankColdStartReels=()=>({rows:[],next:null,debug:[]}), rankColdStartExplore=()=>[], INTEREST_CATEGORIES=[], normalizeInterests=()=>[], rowMatchesLocation=()=>false, detectLanguage=()=>'';
const createAdRewardSession=()=>{}, getAdRewardSession=()=>{}, cancelAdRewardSession=()=>{}, adMobRewardSsv=()=>{}, getAdminAiCreditBudget=()=>{};
const createCoinCheckout=()=>{}, createAdvertiserCheckout=()=>{}, createSubscriptionCheckout=()=>{}, createSubscriptionPortal=()=>{}, getSubscriptionStatus=()=>{}, subscriptionReturn=()=>{}, handleStripeWebhook=()=>{}, checkoutReturn=()=>{}, checkoutCancel=()=>{}, createCreatorPayoutOnboarding=()=>{}, creatorPayoutStatus=()=>{}, creatorPayoutReturn=()=>{}, scanMediaWithSightengine=()=>{}, classifySightengineResult=()=>{};\n`;
async function moduleFor(code, name) {
  const source = stub + code.replace(/^import .*?;\n/gm, '') + '\nexport { ensureSchema };\n';
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${name}`);
}
const updated = readFileSync('worker/src/index.js', 'utf8');
function database({ failPragma = false, failAiOnce = false } = {}) {
  const db = new DatabaseSync(':memory:');
  const calls = { schemaBatches: 0, alterAdds: 0, pragmaBatches: 0 };
  let failAi = failAiOnce;
  function prepare(sql) {
    let args = [];
    return {
      sql,
      bind(...values) { args = values; return this; },
      async run() {
        if (/^ALTER TABLE .* ADD COLUMN/i.test(sql)) calls.alterAdds++;
        if (failAi && sql.includes('ALTER TABLE ai_characters ADD COLUMN avatar_key')) {
          failAi = false;
          throw new Error('synthetic AI migration failure');
        }
        const result = db.prepare(sql).run(...args);
        return { meta: { changes: Number(result.changes) } };
      },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
    };
  }
  return {
    db, calls, setFailPragma(value) { failPragma = value; },
    DB: { prepare, async batch(statements) {
      if (statements[0]?.sql.startsWith('CREATE TABLE IF NOT EXISTS ai_characters')) calls.schemaBatches++;
      if (statements[0]?.sql.startsWith('PRAGMA table_info')) {
        calls.pragmaBatches++;
        if (failPragma) throw new Error('synthetic PRAGMA failure');
        return Promise.all(statements.map((stmt) => stmt.all()));
      }
      const result = [];
      for (const stmt of statements) result.push(await stmt.run());
      return result;
    } },
  };
}
function schema(db) {
  return db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all();
}
const baseline = database({ failPragma: true });
const previous = await moduleFor(updated, 'baseline');
await previous.ensureSchema(baseline);
const fresh = database();
const current = await moduleFor(updated, 'fresh');
await current.ensureSchema(fresh);
assert.deepEqual(schema(fresh.db), schema(baseline.db), 'fresh databases retain the original tables, columns and indexes');
assert.ok(fresh.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auto_music_cache'").get());
assert.ok(fresh.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auto_music_dismissals'").get());
fresh.db.exec("INSERT INTO users (id, username, created_at) VALUES ('u', 'person', '2026-01-01')");
fresh.calls.alterAdds = 0;
fresh.setFailPragma(true);
await (await moduleFor(updated, 'fallback-cold')).ensureSchema(fresh);
assert.ok(fresh.calls.alterAdds > 60, 'the fallback still runs every migration');
fresh.setFailPragma(false);
const cold = await moduleFor(updated, 'cold');
fresh.calls.alterAdds = 0;
await Promise.all([cold.ensureSchema(fresh), cold.ensureSchema(fresh), cold.ensureSchema(fresh)]);
assert.equal(fresh.calls.schemaBatches, 3, 'simultaneous cold requests run one initialization');
assert.equal(fresh.calls.alterAdds, 0, 'a current schema should perform no redundant column additions');
assert.equal(fresh.db.prepare('SELECT username FROM users WHERE id=?').get('u').username, 'person');
async function legacyDatabase(name) {
  const fixture = database();
  await (await moduleFor(updated, `seed-${name}`)).ensureSchema(fixture);
  fixture.db.exec(`DROP INDEX IF EXISTS idx_posts_preview_key;
    ALTER TABLE ai_characters DROP COLUMN instagram_checked_at;
    ALTER TABLE stories DROP COLUMN photo_x;
    ALTER TABLE posts DROP COLUMN preview_key;
    ALTER TABLE users ADD COLUMN password_hash TEXT;
    INSERT INTO users (id, username, created_at, password_hash) VALUES ('legacy', 'legacy-user', '2020-01-01', 'obsolete');
    CREATE TABLE password_resets (id TEXT); CREATE TABLE sessions (id TEXT); CREATE TABLE link_attempts (id TEXT);`);
  return fixture;
}
const legacyOriginal = await legacyDatabase('original');
const legacyUpdated = await legacyDatabase('updated');
legacyOriginal.setFailPragma(true);
await (await moduleFor(updated, 'upgrade-original')).ensureSchema(legacyOriginal);
await (await moduleFor(updated, 'upgrade-updated')).ensureSchema(legacyUpdated);
assert.deepEqual(schema(legacyUpdated.db), schema(legacyOriginal.db), 'legacy upgrades preserve the original migration contract');
assert.equal(legacyUpdated.db.prepare('SELECT username FROM users WHERE id=?').get('legacy').username, 'legacy-user');
// Older deployments have a comments table without the moderation columns.
// The base schema must not create indexes on those columns before the ALTERs.
const legacyComments = database();
await (await moduleFor(updated, 'seed-comments')).ensureSchema(legacyComments);
legacyComments.db.exec(`DROP INDEX IF EXISTS idx_comments_moderation_status;
  DROP INDEX IF EXISTS idx_comments_post_status;
  ALTER TABLE comments DROP COLUMN moderation_status;
  ALTER TABLE comments DROP COLUMN moderation_category;
  ALTER TABLE comments DROP COLUMN moderation_severity;
  ALTER TABLE comments DROP COLUMN moderation_confidence;
  ALTER TABLE comments DROP COLUMN moderation_provider;
  ALTER TABLE comments DROP COLUMN moderation_reason;
  ALTER TABLE comments DROP COLUMN moderation_updated_at;`);
await (await moduleFor(updated, 'upgrade-comments')).ensureSchema(legacyComments);
const commentColumns = new Set(legacyComments.db.prepare('PRAGMA table_info(comments)').all().map((column) => column.name));
for (const column of ['moderation_status', 'moderation_category', 'moderation_severity', 'moderation_confidence', 'moderation_provider', 'moderation_reason', 'moderation_updated_at']) {
  assert.ok(commentColumns.has(column), 'legacy comments gain ' + column);
}
for (const index of ['idx_comments_moderation_status', 'idx_comments_post_status']) {
  assert.ok(legacyComments.db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name=?").get(index), 'legacy comments gain ' + index);
}
const fallback = database({ failPragma: true });
const noPragma = await moduleFor(updated, 'fallback');
await noPragma.ensureSchema(fallback);
assert.deepEqual(schema(fallback.db), schema(baseline.db), 'failed introspection falls back to all migrations');
// Force fallback so the injected ALTER failure still exercises retry.
const retry = database({ failAiOnce: true, failPragma: true });
const retryModule = await moduleFor(updated, 'retry');
await assert.rejects(retryModule.ensureSchema(retry), /synthetic AI migration failure/);
await retryModule.ensureSchema(retry);
assert.deepEqual(schema(retry.db), schema(baseline.db), 'failed initialization can be retried');
console.log('Worker schema startup, concurrency, fallback and migration checks passed');
