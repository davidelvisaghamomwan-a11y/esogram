import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request) { const id = request.headers.get('x-test-user'); return id ? { id } : null; }\n` + source.slice(end, source.indexOf('const ROUTES')) + '\nexport { suggestedPeople };\n';
source = 'const AI_CHARACTER_SCHEMA=[];\n' + source;
const rankingUrl = new URL('../worker/src/ranking.js', import.meta.url).href;
source = `import { getRankingProfile, rankSuggestedPeople, topicsFromPost } from '${rankingUrl}';\n` + source;
const { suggestedPeople } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0;
  CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT);
  CREATE TABLE suggested_dismissals (user_id TEXT, dismissed_id TEXT, created_at TEXT);
  INSERT INTO users (id, username, created_at) VALUES
    ('viewer','viewer','2026-01-01'), ('followed','followed','2026-01-02'),
    ('requested','requested','2026-01-03'), ('blocked','blocked','2026-01-04'),
    ('dismissed','dismissed','2026-01-05'), ('eligible','eligible','2026-01-06'),
    ('follower','follower','2026-01-07');
  INSERT INTO follows (follower_id, following_id, created_at) VALUES
    ('viewer','followed','2026-01-01'), ('follower','viewer','2026-01-02');
  INSERT INTO follow_requests (requester_id, target_id, created_at) VALUES ('viewer','requested','2026-01-01');
  INSERT INTO user_blocks VALUES ('blocked','viewer');
  INSERT INTO suggested_dismissals VALUES ('viewer','dismissed','2026-01-01');
`);
const env = { DB: { prepare(sql) { return { bind(...args) { return { all: async () => ({ results: db.prepare(sql).all(...args) }) }; } }; } } };
const response = await suggestedPeople(new Request('https://local.test/api/suggested?limit=20', { headers: { 'x-test-user': 'viewer' } }), env);
const payload = await response.json();
assert.deepEqual(payload.users.map((row) => row.username), ['follower', 'eligible']);
assert.equal(payload.users[0].followsYou, true, 'people who follow the viewer are suggested with Follow back');
console.log('Suggested account exclusion SQL checks passed');
