import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + "async function currentUser(request, env) { return one(env, 'SELECT * FROM users WHERE id=?', request.headers.get('x-test-user')); }\n" + source.slice(end);
source = 'const AI_CHARACTER_SCHEMA=[],aiCharacterRoutes=()=>[],createSubscriptionCheckout=()=>{},createSubscriptionPortal=()=>{},getSubscriptionStatus=()=>{},subscriptionReturn=()=>{},createCoinCheckout=()=>{},createAdvertiserCheckout=()=>{},handleStripeWebhook=()=>{},checkoutReturn=()=>{},checkoutCancel=()=>{},createCreatorPayoutOnboarding=()=>{},creatorPayoutStatus=()=>{},creatorPayoutReturn=()=>{};\n' + source;
source += '\nexport { SCHEMA, moderationAiQueue, listMyContentAppeals, createAiModerationAppeal, reviewAiModerationItem };';
const api = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const db = new DatabaseSync(':memory:');
for (const sql of api.SCHEMA) db.exec(sql);
db.exec("ALTER TABLE posts ADD COLUMN moderation_status TEXT DEFAULT 'approved'; ALTER TABLE stories ADD COLUMN moderation_status TEXT DEFAULT 'approved'");
db.exec(`
  INSERT INTO users (id,username,email,created_at) VALUES ('owner','owner','owner@example.invalid','2026-01-01'), ('other','other','other@example.invalid','2026-01-01'), ('mod','mod','mod@example.invalid','2026-01-01');
  INSERT INTO platform_moderators (id,email,added_by,created_at) VALUES ('mod-row','mod@example.invalid','mod','2026-01-01');
  INSERT INTO ai_moderation_items (id,user_id,content_type,content_id,media_key,media_type,status,category,provider,created_at)
    VALUES ('old','owner','post','post','key','image','rejected','test','fixture','2026-01-01'),
           ('new','owner','story','story','key','image','blocked','test','fixture','2026-01-02');
  INSERT INTO posts (id,user_id,image_key,moderation_status,created_at) VALUES ('post','owner','key','blocked','2026-01-01');
  INSERT INTO stories (id,user_id,media_key,moderation_status,created_at,expires_at)
    VALUES ('story','owner','key','blocked','2026-01-02','2099-01-01');
`);
const DB = {
  prepare(sql) {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      first() { return db.prepare(sql).get(...args); },
      all() { return { results: db.prepare(sql).all(...args) }; },
      run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
    };
  },
  batch(statements) {
    db.exec('BEGIN');
    try { const results = statements.map((statement) => statement.run()); db.exec('COMMIT'); return results; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
};
const env = { DB };
const call = (handler, user, id, body, method = body ? 'POST' : 'GET') =>
  api[handler](new Request('https://local.test', {
    method, headers: user ? { 'x-test-user': user } : {}, body: body ? JSON.stringify(body) : undefined,
  }), env, { id });
const list = async (user) => (await (await call('listMyContentAppeals', user)).json()).items;
const submit = (user, id) => call('createAiModerationAppeal', user, id, { reason: 'Please review this decision.' });
const decide = (user, id, action) => call('reviewAiModerationItem', user, id, { action }, 'PATCH');
await assert.rejects(() => list(null), { status: 401 });
assert.deepEqual(await list('other'), []);
await assert.rejects(() => submit('other', 'old'), { status: 404 });
await assert.rejects(() => decide('owner', 'old', 'approve'), { status: 403 });
const first = await submit('owner', 'old');
assert.equal(first.status, 201);
const { appeal } = await first.json();
const retry = await submit('owner', 'old');
assert.equal(retry.status, 200);
assert.deepEqual((await retry.json()).appeal, appeal);
assert.equal((await list('owner')).find((item) => item.id === 'old').appeal_status, 'open');
assert.equal(db.prepare("SELECT moderation_status FROM posts WHERE id='post'").get().moderation_status, 'blocked');
const queue = await (await call('moderationAiQueue', 'mod')).json();
assert.equal(queue.items[0].id, 'old');
await decide('mod', 'old', 'approve');
assert.equal((await list('owner')).find((item) => item.id === 'old').appeal_status, 'accepted');
assert.equal(db.prepare("SELECT moderation_status FROM posts WHERE id='post'").get().moderation_status, 'approved');
await assert.rejects(() => decide('mod', 'old', 'reject'), { status: 409 });
await submit('owner', 'new');
await decide('mod', 'new', 'reject');
assert.equal((await list('owner')).find((item) => item.id === 'new').appeal_status, 'denied');
assert.equal(db.prepare("SELECT moderation_status FROM stories WHERE id='story'").get().moderation_status, 'blocked');
assert.deepEqual(db.prepare("SELECT type FROM notifications WHERE user_id='owner' ORDER BY type").all().map((row) => row.type), [],
  'appeal decisions do not create notifications under the rigid whitelist');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM moderation_audit').get().n, 2);
console.log('Content appeal ownership, retry, review, restoration and whitelist checks passed');
