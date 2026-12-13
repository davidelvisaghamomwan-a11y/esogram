const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, mocks) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((name) => {
    if (!(name in mocks)) throw new Error(`Unexpected import ${name}`);
    return mocks[name];
  }, module, module.exports);
  return module.exports;
}
const data = load('lib/notificationData.ts', { './profileData': { DEMO_REELS: [], DEMO_USERS: {}, DEMO_POSTS: [], DEMO_HIGHLIGHTS: [] } });
const routes = load('utils/notificationDeepLink.ts', { './deepLink': { APP_DOMAIN: 'https://esogram.app', parseDeepLink: () => null } });
const row = data.notificationFromRow({ id: 'n', type: 'tag', post_id: 'post/with space', post_thumbnail: 'https://media.test/photo', actor: { username: 'emma', avatar_url: 'https://media.test/avatar' }, created_at: '2026-01-01' });
assert.equal(row.actor, 'emma');
assert.equal(data.actorAvatar(row), 'https://media.test/avatar');
assert.equal(row.thumbnail, 'https://media.test/photo');
assert.equal(row.text, 'tagged you in a post');
assert.equal(routes.routeForNotification(row), '/tag-approval?postId=post%2Fwith%20space');
assert.equal(routes.routeForPushData({ type: 'tag', postId: 'post/with space' }), '/tag-approval?postId=post%2Fwith%20space');
assert.equal(routes.routeForPushData({ type: 'tag' }), '/tag-approval');
assert.equal(routes.routeForPushData({ type: 'like', postId: '123' }), '/post/123');
console.log('Tag notification mapping and routing checks passed');
