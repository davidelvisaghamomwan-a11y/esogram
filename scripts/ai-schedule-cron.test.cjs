const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync('worker/src/index.js', 'utf8');
const file = ts.createSourceFile('index.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
let method;
function find(node) {
  if (ts.isMethodDeclaration(node) && node.name.getText(file) === 'scheduled') method = node.getText(file);
  ts.forEachChild(node, find);
}
find(file);
assert.ok(method);

// Every free identifier the scheduled method reads must be stubbed.
const JOB_NAMES = [
  'ensureSchema',
  'purgeExpiredAccountRequests',
  'purgePreCutoffAiHighlights',
  'archiveExpiredStories',
  'pruneExpiredStories',
  'pruneOrphanAiHighlightCovers',
  'publishDueScheduledPosts',
  'pruneAutoMusic',
  'publishDueAiCharacterPosts',
  'runAiCharacterSocialActivity',
  'syncConnectedAiCharacters',
  'refreshAiCharacterStories',
  'syncDueAiCharacterHighlights',
  'backfillReelIntelligence',
];
const CONSTANTS = ['ADMIN_EMAIL', 'HttpError'];
class HttpError extends Error {}

function handler(stubs) {
  const all = [...JOB_NAMES, ...CONSTANTS];
  return new Function(...all, `return ({ ${method} }).scheduled;`)(...all.map((name) => stubs[name]));
}

test('the five-minute cron runs every job even if one fails', async () => {
  assert.match(fs.readFileSync('worker/wrangler.toml', 'utf8'), /crons\s*=\s*\["\*\/5 \* \* \* \*"\]/);
  const calls = [];
  const stub = (name) => async () => { calls.push(name); };
  const stubs = Object.fromEntries([...JOB_NAMES, ...CONSTANTS].map((name) => [name, name === 'ADMIN_EMAIL' ? 'admin-fixture@example.test' : name === 'HttpError' ? HttpError : stub(name)]));
  const run = handler(stubs);
  await run({}, {});
  assert.deepEqual(calls, JOB_NAMES);
  // purgePreCutoffAiHighlights is best effort (`.catch(() => {})`) in the cron.
  for (const failed of JOB_NAMES.filter((name) => name !== 'purgePreCutoffAiHighlights')) {
    const failing = Object.fromEntries([...JOB_NAMES, ...CONSTANTS].map((name) => [
      name,
      name === failed ? (async () => { throw Error(`${failed} failed`); }) : stub(name),
    ]));
    await assert.rejects(() => handler(failing)({}, {}), new RegExp(`${failed} failed`));
  }
});
