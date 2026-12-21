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
function handler(setup, archive, publish, social, sync, stories, purge, highlights) {
  return new Function('ensureSchema', 'archiveExpiredStories', 'publishDueAiCharacterPosts', 'runAiCharacterSocialActivity', 'syncConnectedAiCharacters', 'refreshAiCharacterStories', 'openaiText', 'HttpError', 'ADMIN_EMAIL', 'purgePreCutoffAiHighlights', 'syncDueAiCharacterHighlights', `return ({ ${method} }).scheduled;`)(setup, archive, publish, social, sync, stories, () => {}, class HttpError extends Error {}, 'admin-fixture@example.test', purge, highlights);
}
test('the five-minute cron runs every job even if one fails', async () => {
  assert.match(fs.readFileSync('worker/wrangler.toml', 'utf8'), /crons\s*=\s*\["\*\/5 \* \* \* \*"\]/);
  const jobs = {
    archive: 'archiveExpiredStories',
    character: 'publishDueAiCharacterPosts',
    social: 'runAiCharacterSocialActivity',
    sync: 'syncConnectedAiCharacters',
    stories: 'refreshAiCharacterStories',
    highlights: 'syncDueAiCharacterHighlights',
  };
  for (const failed of ['none', ...Object.keys(jobs)]) {
    const calls = [];
    const job = (name) => async () => { calls.push(name); if (failed === name) throw Error(`${failed} failed`); };
    const run = handler(job('schema'), job('archive'), job('character'), job('social'), job('sync'), job('stories'), async () => {}, job('highlights'));
    if (failed === 'none') await run({}, {});
    else await assert.rejects(() => run({}, {}), new RegExp(`${failed} failed`));
    assert.deepEqual(calls, ['schema', 'archive', 'character', 'social', 'sync', 'stories', 'highlights']);
  }
});
