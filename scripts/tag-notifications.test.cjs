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

// A tag is outside the rigid whitelist and never reaches the notification list.
assert.equal(data.notificationFromRow({
  id: 'n', type: 'tag', post_id: 'post/with space', post_thumbnail: 'https://media.test/photo',
  actor: { username: 'emma', avatar_url: 'https://media.test/avatar' }, created_at: '2026-01-01',
}), null);

const row = data.notificationFromRow({
  id: 'n2', type: 'comment_reply', post_id: 'post/with space', comment_id: 'reply/1',
  actor: { username: 'emma', avatar_url: 'https://media.test/avatar' }, created_at: '2026-01-01',
});
assert.equal(row.actor, 'emma');
assert.equal(data.actorAvatar(row), 'https://media.test/avatar');
assert.equal(row.commentId, 'reply/1');
assert.equal(row.text, 'replied to your comment');
assert.equal(routes.routeForNotification(row), '/post/post/with space/comments?commentId=reply%2F1');
assert.equal(routes.routeForPushData({ type: 'comment_reply', screen: 'comments', id: '123', commentId: 'reply/1' }),
  '/post/123/comments?commentId=reply%2F1');
assert.equal(routes.routeForPushData({ type: 'like', postId: '123' }), '/post/123');
console.log('Whitelist notification mapping and routing checks passed');
