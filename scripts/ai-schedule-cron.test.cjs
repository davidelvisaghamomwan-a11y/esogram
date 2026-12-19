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
function handler(setup, archive, publish, social) {
  return new Function('ensureSchema', 'archiveExpiredStories', 'publishDueAiCharacterPosts', 'runAiCharacterSocialActivity', 'openaiText', `return ({ ${method} }).scheduled;`)(setup, archive, publish, social, () => {});
}
test('the five-minute cron runs every job even if one fails', async () => {
  assert.match(fs.readFileSync('worker/wrangler.toml', 'utf8'), /crons\s*=\s*\["\*\/5 \* \* \* \*"\]/);
  for (const failed of ['none', 'archive', 'character', 'social']) {
    const calls = [];
    const run = handler(async () => calls.push('schema'), async () => { calls.push('archive'); if (failed === 'archive') throw Error('archive failed'); },
      async () => { calls.push('character'); if (failed === 'character') throw Error('character failed'); },
      async () => { calls.push('social'); if (failed === 'social') throw Error('social failed'); });
    if (failed === 'none') await run({}, {});
    else await assert.rejects(() => run({}, {}), new RegExp(`${failed} failed`));
    assert.deepEqual(calls, ['schema', 'archive', 'character', 'social']);
  }
});
