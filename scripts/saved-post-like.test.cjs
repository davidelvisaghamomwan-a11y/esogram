const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const source = fs.readFileSync('store/feedStore.ts', 'utf8');
const file = ts.createSourceFile('feedStore.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
let callback;
function find(node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(file) === 'toggleLike') callback = node.initializer.getText(file);
  ts.forEachChild(node, find);
}
find(file);
assert.ok(callback);
const js = ts.transpileModule(`const toggle = ${callback};`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
async function check(fail) {
  let state = { likedIds: {}, posts: [{ id: 'text', likedByMe: true, likes: 5 }] };
  const sent = [];
  const profile = { posts: [], likedPosts: {} };
  const set = change => { state = { ...state, ...(typeof change === 'function' ? change(state) : change) }; };
  const get = () => state;
  const toggle = new Function('set', 'get', 'guardRestrictedAction', 'useProfileStore', 'isFeedApiConfigured', 'setPostLiked', `${js}; return toggle;`)(
    set, get, () => true, { getState: () => profile }, true,
    async (id, liked) => { sent.push([id, liked]); if (fail) throw Error('offline'); }
  );
  toggle('text');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, [['text', false]], 'a server-liked saved post can be unliked');
  assert.equal(state.likedIds.text, fail);
  assert.equal(state.posts[0].likedByMe, fail);
  assert.equal(state.posts[0].likes, fail ? 5 : 4);
}
(async () => { await check(false); await check(true); console.log('Saved post unlike and rollback passed'); })().catch(error => { console.error(error); process.exitCode = 1; });
