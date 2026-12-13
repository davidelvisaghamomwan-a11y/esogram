const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const source = readFileSync('worker/src/index.js', 'utf8');
const db = new DatabaseSync(':memory:');
for (const [sql] of source.matchAll(/`CREATE (?:TABLE|INDEX) IF NOT EXISTS (?:live_|idx_live_)[^`]+`/g)) db.exec(sql.slice(1, -1));
db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, avatar_key TEXT); INSERT INTO users VALUES ('host','host',NULL),('viewer','viewer',NULL); INSERT INTO live_sessions (id, stream_uid, owner_id, title, status, created_at) VALUES ('live','stream','host','Broadcast','live','2026-12-12T00:00:00.000Z');");
const one = async (_env, sql, ...args) => db.prepare(sql).get(...args);
const all = async (_env, sql, ...args) => db.prepare(sql).all(...args);
const run = async (_env, sql, ...args) => db.prepare(sql).run(...args);
class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const requireUser = async (request) => { const id = request.headers.get('x-user'); return { id, username: id }; };
const env = { DB: {
  prepare: (sql) => ({ bind: (...args) => () => db.prepare(sql).run(...args) }),
  batch: async (statements) => {
    db.exec('BEGIN');
    try { for (const statement of statements) statement(); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  },
} };
let disabled = 0;
const createHandlers = new Function('one','all','run','HttpError','requireUser','canViewPrivateAccount','now','json','streamApi',
  source.slice(source.indexOf('async function accessibleLiveSession'), source.indexOf('async function requireLiveModerator')) +
  '\nreturn { getLiveActivities, updateLiveActivities, endLiveSession, getLiveSummary, joinLiveSession, leaveLiveSession };');
const handlers = createHandlers(one, all, run, HttpError, requireUser, async () => true,
  () => '2026-12-12T00:01:00.000Z', (body) => body, async () => { disabled += 1; });
const call = (endpoint, who, body) => handlers[endpoint](new Request('https://example.test/live', {
  method: body ? 'POST' : 'GET', headers: { 'x-user': who }, ...(body ? { body: JSON.stringify(body) } : {}),
}), env, { id: 'live' });

(async () => {
  const update = (who, body) => call('updateLiveActivities', who, body);
  const asked = await update('viewer', { action: 'question', text: 'Where are you?' });
  const id = asked.questions[0].id;
  await assert.rejects(update('viewer', { action: 'answer', id, text: 'Outside' }), { status: 403 });
  assert.equal((await update('host', { action: 'answer', id, text: 'Outside' })).questions[0].answer, 'Outside');
  await assert.rejects(update('viewer', { action: 'trivia', text: 'Pick one', options: ['A', 'B'], correct: 1 }), { status: 403 });
  const { trivia } = await update('host', { action: 'trivia', text: 'Pick one', options: ['A', 'B'], correct: 1 });
  assert.equal((await call('getLiveActivities', 'viewer')).trivia.correct, null);
  assert.equal((await update('viewer', { action: 'vote', id: trivia.id, choice: 1 })).trivia.correct, 1);
  const voteAgain = await update('viewer', { action: 'vote', id: trivia.id, choice: 0 });
  assert.equal(voteAgain.trivia.choice, 1);
  assert.equal(voteAgain.trivia.tallies[0].count, 1);

  await call('joinLiveSession', 'viewer');
  assert.equal((await call('leaveLiveSession', 'viewer')).viewer_count, 0);
  const ended = await call('endLiveSession', 'host');
  assert.equal(ended.summary.viewers_count, 1);
  assert.equal(ended.summary.comments_count, 0);
  assert.equal(ended.summary.duration_seconds, 60);
  assert.equal((await call('endLiveSession', 'host')).summary.id, ended.summary.id);
  assert.equal(disabled, 1);
  await assert.rejects(call('getLiveSummary', 'viewer'), { status: 404 });
  assert.equal((await call('getLiveSummary', 'host')).summary.id, ended.summary.id);
  console.log('Live Q&A, trivia, presence and report checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
