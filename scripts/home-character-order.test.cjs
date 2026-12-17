const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('lib/homeCharacterFeed.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', js)(mod, mod.exports);
const { mergeHomeCharacterPosts } = mod.exports;

const human = (id, date) => ({ id, createdAt: date, author: { id, username: id } });
const ai = (id, date, character = 'character') => ({ id, created_at: date, character_id: character, media_url: 'image' });
const authors = { character: { id: 'character', handle: 'nova' }, blocked: { id: 'blocked', handle: 'blocked' } };
const latest = '2026-12-17T12:00:00Z', yesterday = '2026-12-16T12:00:00Z', older = '2026-12-15T12:00:00Z';
const rows = [human('human', yesterday), human('another', older)];
const ids = list => list.map(item => item.post.id);

assert.deepEqual(ids(mergeHomeCharacterPosts(rows, [ai('new', latest), ai('old', older)], authors, new Set())), ['new', 'human', 'another', 'old']);
assert.deepEqual(ids(mergeHomeCharacterPosts(rows, [], authors, new Set())), ['human', 'another']);
assert.deepEqual(ids(mergeHomeCharacterPosts([], [ai('new', latest)], authors, new Set())), ['new']);

const mirrored = { ...human('new', latest), author: { id: 'character', username: 'nova', isAi: true } };
assert.deepEqual(ids(mergeHomeCharacterPosts([rows[0], mirrored], [ai('new', latest)], authors, new Set(['human', 'new']))), ['new', 'human']);
assert.deepEqual(ids(mergeHomeCharacterPosts(rows, [ai('hidden', latest)], authors, new Set(['hidden']))), ['human', 'another']);
assert.deepEqual(ids(mergeHomeCharacterPosts([human('ranked', older), human('promoted', latest)], [ai('new', yesterday)], authors, new Set())), ['new', 'ranked', 'promoted'], 'preserve the server order of non-AI posts');
assert.deepEqual(ids(mergeHomeCharacterPosts(rows, [ai('bad-date', 'invalid')], authors, new Set())), ['human', 'another', 'bad-date']);
assert.equal(mergeHomeCharacterPosts([], Array.from({ length: 12 }, (_, i) => ai(`a${i}`, latest)), authors, new Set()).length, 12);

// Verify that the actual API-row mapper preserves the Worker AI flag, so a
// mirrored character post can be ordered even before the directory returns.
const feedFile = ts.createSourceFile('feed.ts', fs.readFileSync('lib/feed.ts', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const mapperNode = feedFile.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'feedPostFromRow');
assert.ok(mapperNode);
const mapperJs = ts.transpileModule(mapperNode.getText(feedFile).replace(/^export /, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2020 },
}).outputText;
const mapPost = new Function('mediaUrl', 'splitTags', 'mapComment', `${mapperJs}; return feedPostFromRow;`)(value => value, () => [], () => ({}));
const apiRow = { id: 'new', user_id: 'character', username: 'nova', image_key: 'image', is_ai: 1, created_at: latest };
const mapped = mapPost(apiRow);
assert.equal(mapped.author.isAi, true);
assert.equal(mapPost({ ...apiRow, is_ai: 0 }).author.isAi, false);
assert.deepEqual(ids(mergeHomeCharacterPosts([rows[0], mapped], [], {}, new Set())), ['new', 'human']);
assert.deepEqual(mapPost({ ...apiRow, media_type: 'text', image_key: '' }).media, [], 'saved text posts have no broken image');

// Run the screen's actual eligibility callback so alternate feed views and
// blocked accounts cannot be bypassed by the separate character endpoint.
const source = fs.readFileSync('app/(tabs)/home.jsx', 'utf8');
const file = ts.createSourceFile('home.jsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
let callback, contentPredicate;
function find(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'feedItems') callback = node.initializer.arguments[0].getText(file);
  if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'hasAiContent') contentPredicate = node.initializer.getText(file);
  ts.forEachChild(node, find);
}
find(file);
assert.ok(callback);
assert.ok(contentPredicate);
const hasAiContent = new Function(`return (${contentPredicate});`)();
assert.equal(hasAiContent({ body: 'A new update' }), true);
assert.equal(hasAiContent({ media_url: 'photo' }), true);
assert.equal(hasAiContent({ body: '  ' }), false);
function screen(view, followingList = []) {
  const vars = {
    aiPosts: [ai('new', latest), ai('blocked-post', latest, 'blocked')], aiAuthors: authors,
    feedPosts: rows, posts: rows, hiddenPostIds: [], pendingDeleteIds: [], blockedUsers: ['blocked'],
    mutedPosts: new Set(), goneAccounts: {}, publicStatuses: {}, feedView: view, me: 'me',
    followingList, followerList: [], favoriteAccounts: [], mergeHomeCharacterPosts,
  };
  return new Function(...Object.keys(vars), `return (${callback})();`)(...Object.values(vars));
}
assert.deepEqual(ids(screen('forYou')), ['new', 'human', 'another']);
assert.deepEqual(ids(screen('following')), ['human', 'another']);
assert.deepEqual(ids(screen('following', ['nova'])), ['new', 'human', 'another']);
console.log('Home character posts: recency, duplicate suppression, views and blocks passed');
