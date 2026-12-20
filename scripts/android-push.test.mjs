import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import ts from 'typescript';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const source = read('worker/src/index.js')
  .replace('async function requestClaims(request, env) {', 'async function realRequestClaims(request, env) {')
  .replace('async function requireClaims(request, env) {', 'async function realRequireClaims(request, env) {');
const claimFixture = `async function requestClaims(request) {
  const sub = request.headers.get('x-test-user');
  return sub ? { sub } : null;
}
const requireClaims = requestClaims;`;
// Keep the real handlers, WaitUntil, migrations, D1 statements and FCM
// serialization. Supply synthetic Firebase identities and a cached OAuth
// credential so this test cannot send a real push.
const fixtures = `\n${claimFixture}\n
export { ensureSchema, hashSessionToken, sendMessage, likePost, markThreadRead, listThreads, storyReply,
  notifications, notify, savePushToken, revokeCurrentAuthSession, requestContexts, createPost, updatePost, addComment };
export function useTestFcmAccessToken() {
  fcmAccessToken = { value: 'test', expires: Date.now() + 3600000 };
}
`;
const srcUrl = new URL('../worker/src/', import.meta.url);
const combined = source.replace(/from '([.][^']+)'/g, (_, path) => `from '${new URL(path, srcUrl)}'`) + fixtures;
const worker = await import(`data:text/javascript;base64,${Buffer.from(combined).toString('base64')}`);
const routeJs = ts.transpileModule(read('utils/notificationDeepLink.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const routeExports = {};
new Function('require', 'exports', routeJs)(() => ({ parseDeepLink: () => null }), routeExports);

function localDb(db) {
  return {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first() { return db.prepare(sql).get(...args) ?? null; },
        all() { return { results: db.prepare(sql).all(...args) }; },
        async run() {
          const stmt = db.prepare(sql);
          return stmt.columns().length ? { results: stmt.all(...args) } : { meta: { changes: Number(stmt.run(...args).changes) } };
        },
      };
    },
    async batch(statements) {
      db.exec('BEGIN');
      try { const result = []; for (const statement of statements) result.push(await statement.run()); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
}

test('Android push: authenticated device, message and like payloads, read sync, token rotation and logout', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const env = { DB: localDb(db), FCM_SERVICE_ACCOUNT_JSON: '{"project_id":"test-project"}' };
  await worker.ensureSchema(env);
  db.exec(`
    INSERT INTO users (id,username,firebase_uid,created_at) VALUES
      ('a','alice','a','2026-01-01'),('b','bob','b','2026-01-01');
    INSERT INTO posts (id,user_id,image_key,created_at) VALUES ('post','a','post/a/test','2026-01-01');
    INSERT INTO threads (id,created_at) VALUES ('chat','2026-01-01');
    INSERT INTO thread_members (thread_id,user_id) VALUES ('chat','a'),('chat','b');
  `);
  for (const [id, owner, token] of [['phone-a', 'a', 'session-a'], ['phone-b', 'b', 'session-b'], ['other-a', 'a', 'session-other']]) {
    db.prepare(`INSERT INTO auth_sessions
      (id,user_id,token_hash,device_name,platform,client,system,created_at,last_active_at)
      VALUES (?,?,?,'fixture','phone','fixture','Android',datetime('now'),datetime('now'))`)
      .run(id, owner, await worker.hashSessionToken(token));
  }
  worker.useTestFcmAccessToken();
  const deliveries = [];
  const waits = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://fcm.googleapis.com/v1/projects/test-project/messages:send');
    assert.equal(init.headers.authorization, 'Bearer test');
    deliveries.push(JSON.parse(init.body).message);
    return Response.json({ name: 'projects/test-project/messages/fixture' });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const call = (handler, user, { session, body, method = body ? 'POST' : 'GET', params } = {}) => {
    const request = new Request('https://esogram.test/api/fixture', {
      method, headers: { 'x-test-user': user, ...(session && { 'x-esogram-session': session }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    worker.requestContexts.set(request, { waitUntil: (promise) => waits.push(promise) });
    return worker[handler](request, env, params);
  };
  const register = (user, session, token) => call('savePushToken', user, { session, body: { token, platform: 'android' } });
  await assert.rejects(register('b', 'session-a', 'device'), { status: 401 });
  await register('a', 'session-a', 'old-token');
  await register('a', 'session-a', 'rotated-token');
  await register('a', 'session-other', 'separate-phone');
  assert.deepEqual(db.prepare('SELECT token FROM push_tokens ORDER BY token').all().map((row) => row.token),
    ['rotated-token', 'separate-phone']);

  const message = await (await call('sendMessage', 'b', { body: { body: 'Hello' }, params: { id: 'chat' } })).json();
  await call('likePost', 'b', { body: { liked: true }, params: { id: 'post' } });
  await Promise.all(waits.splice(0));
  assert.equal(deliveries.length, 4);
  for (const [type, path, channel] of [['message', '/direct/t/chat', 'messages'], ['like', '/post/post', 'default']]) {
    const matching = deliveries.filter(({ data }) => data.type === type);
    assert.deepEqual(matching.map(({ token }) => token).sort(), ['rotated-token', 'separate-phone']);
    for (const { android, data, notification } of matching) {
      assert.equal(routeExports.routeForPushData(data), path);
      assert.equal(android.notification.channelId, channel);
      assert.equal(android.priority, 'high');
      assert.equal(data.recipientUid, 'a');
      assert.ok(notification.body && data.eventId);
      assert.ok(Object.values(data).every((value) => typeof value === 'string'));
    }
  }
  const unread = async () => (await (await call('listThreads', 'a')).json())[0].unread_count;
  assert.equal(await unread(), 1);
  db.exec(`INSERT INTO user_settings (user_id,key,value,updated_at) VALUES ('a','readReceipts','false',datetime('now'))`);
  await call('markThreadRead', 'a', { params: { id: 'chat' }, body: { messageIds: [message.id] } });
  assert.equal(await unread(), 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM message_reads').get().total, 0);
  const activity = await (await call('notifications', 'a')).json();
  const readMessage = activity.find(({ type }) => type === 'message');
  assert.equal(readMessage.thread_id, 'chat');
  assert.ok(readMessage.read_at);
  assert.equal(activity.find(({ type }) => type === 'like').read_at, null);

  // Switching users on one install moves the same token; logging out deletes
  // the current session's token and leaves the other phone's row intact.
  await register('b', 'session-b', 'rotated-token');
  assert.equal(db.prepare('SELECT user_id FROM push_tokens WHERE token=?').get('rotated-token').user_id, 'b');
  await call('revokeCurrentAuthSession', 'b', { method: 'DELETE', session: 'session-b' });
  assert.deepEqual(db.prepare('SELECT token FROM push_tokens').all().map((row) => row.token), ['separate-phone']);
  assert.equal(routeExports.routeForPushData({ type: 'follow', screen: 'profile', id: 'bob' }), '/profile/bob');
  assert.equal(routeExports.routeForPushData({ type: 'story_reply', screen: 'chat', id: 'chat' }), '/direct/t/chat');
  const invalids = [
    ['👋'.repeat(2001), 'Use up to 2,000 characters'],
    ['#one #two #three #four #five #six', 'You can use up to 5 hashtags'],
    [Array.from({ length: 21 }, (_, i) => `@user${i}`).join(' '), 'You can use up to 20 mentions'],
  ];
  for (const [caption, message] of invalids) {
    await assert.rejects(call('createPost', 'a', { body: { caption } }), { status: 400, message });
    await assert.rejects(call('updatePost', 'a', { method: 'PATCH', params: { id: 'post' }, body: { caption } }), { status: 400, message });
  }
  const valid = '👋'.repeat(2000);
  await call('updatePost', 'a', { method: 'PATCH', params: { id: 'post' }, body: { caption: valid } });
  assert.equal(db.prepare("SELECT caption FROM posts WHERE id='post'").get().caption, valid);
  await assert.rejects(call('addComment', 'b', { params: { id: 'post' }, body: { body: '👋'.repeat(2201) } }), { status: 400, code: 'comment_too_long' });

});
