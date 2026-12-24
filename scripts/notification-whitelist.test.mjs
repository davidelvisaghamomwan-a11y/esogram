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
const fixtures = `\n${claimFixture}\n\nexport { ensureSchema, initializeSchema, addComment, likeComment, likePost, setFollow, createPost,
  notifications, notify, deletePost, deleteReel, requestContexts };\nexport function useTestFcmAccessToken() {
  fcmAccessToken = { value: 'test', expires: Date.now() + 3600000 };
}\n`;
const srcUrl = new URL('../worker/src/', import.meta.url);
const combined = source.replace(/from '([.][^']+)'/g, (_, path) => `from '${new URL(path, srcUrl)}'`) + fixtures;
const worker = await import(`data:text/javascript;base64,${Buffer.from(combined).toString('base64')}`);

function loadTs(file, mocks = {}) {
  const js = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((name) => {
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected import ${name}`);
  }, module, module.exports);
  return module.exports;
}
const notificationData = loadTs('lib/notificationData.ts');
const deepLinks = loadTs('utils/notificationDeepLink.ts', {
  './deepLink': { APP_DOMAIN: 'https://esogram.app', parseDeepLink: () => null },
});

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

test('Rigid notification whitelist: matrix, no self/duplicate notifications, push payloads, cleanup and deep links', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const env = {
    DB: localDb(db),
    FCM_SERVICE_ACCOUNT_JSON: '{"project_id":"test-project"}',
    FILES: { head: async () => ({}), get: async () => ({ body: 'x' }), put: async () => {}, delete: async () => {} },
  };
  await worker.ensureSchema(env);
  db.exec(`
    INSERT INTO users (id,username,display_name,firebase_uid,avatar_key,created_at) VALUES
      ('a','alice','Alice','uid-a','avatar/a.jpg','2026-01-01'),
      ('b','bob','Bob','uid-b','avatar/b.jpg','2026-01-01'),
      ('c','carol','Carol','uid-c','avatar/c.jpg','2026-01-01');
    INSERT INTO posts (id,user_id,image_key,media_type,caption,created_at) VALUES
      ('post-a','a','post/a/photo.jpg','image','Alice photo','2026-01-02'),
      ('post-b','b','post/b/photo.jpg','image','Bob photo','2026-01-02');
    INSERT INTO threads (id,created_at) VALUES ('thread-ab','2026-01-02');
    INSERT INTO thread_members (thread_id,user_id) VALUES ('thread-ab','a'),('thread-ab','b');
    INSERT INTO push_tokens (user_id,token,platform,created_at) VALUES ('a','device-token-a','android','2026-01-02');
  `);
  worker.useTestFcmAccessToken();
  const deliveries = [];
  const waits = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://fcm.googleapis.com/v1/projects/test-project/messages:send');
    deliveries.push(JSON.parse(init.body).message);
    return Response.json({ name: 'projects/test-project/messages/fixture' });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const makeRequest = (user, { body, method = body ? 'POST' : 'GET' } = {}) =>
    new Request('https://esogram.test/api/fixture', {
      method,
      headers: { 'x-test-user': user },
      ...(body && { body: JSON.stringify(body) }),
    });
  const call = (handler, user, { session, body, method = body ? 'POST' : 'GET', params } = {}) => {
    const request = makeRequest(user, { body, method });
    worker.requestContexts.set(request, { waitUntil: (promise) => waits.push(promise) });
    return worker[handler](request, env, params);
  };
  const flush = async () => { await Promise.all(waits.splice(0)); };
  const rowsFor = (user) => db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at, id').all(user);
  const deliveriesOf = (type) => deliveries.filter(({ data }) => data.type === type);
  const assertNoNewPush = (count, message) => {
    assert.equal(deliveries.length, count, message);
  };

  // 1. B posts a new photo with a tag and a caption mention of A: A gets nothing.
  const created = await (await call('createPost', 'b', {
    body: { image_key: 'post/b/photo.jpg', caption: 'New post @alice', tagged_users: [{ username: 'alice', x: 0.4, y: 0.5 }] },
  })).json();
  assert.ok(created.id);
  await flush();
  assert.equal(rowsFor('a').length, 0, 'B posting (even with tag and caption mention) does not notify A');
  assert.equal(deliveries.length, 0, 'no push for B posting');

  // 2. A comments on B's post: B gets the comment notification; A gets nothing.
  const aOnB = await (await call('addComment', 'a', { params: { id: 'post-b' }, body: { body: 'A comment on B' } })).json();
  await flush();
  assert.equal(rowsFor('a').length, 0, 'A is not notified for A own comment on B post');
  assert.equal(rowsFor('b').filter((row) => row.type === 'comment').length, 1, 'B gets one comment notification');
  assert.equal(rowsFor('b')[0].comment_id, aOnB.id);

  // 3. C comments normally on B's post: only B is notified, never A.
  const cOnB = await (await call('addComment', 'c', { params: { id: 'post-b' }, body: { body: 'C normal comment on B' } })).json();
  await flush();
  assert.equal(rowsFor('a').length, 0, 'C comment on B post does not notify A');
  assert.equal(rowsFor('b').filter((row) => row.type === 'comment').length, 2, 'B gets one notification per comment on B post');
  assert.equal(deliveries.length, 0, 'no push to A for C comment on B post');

  // 4. C replies directly to A's comment on B's post: A gets one comment_reply.
  const reply = await (await call('addComment', 'c', {
    params: { id: 'post-b' }, body: { body: 'C reply to A', parent_id: aOnB.id },
  })).json();
  await flush();
  const aReplies = rowsFor('a').filter((row) => row.type === 'comment_reply');
  assert.equal(aReplies.length, 1, 'A gets one comment_reply');
  assert.equal(aReplies[0].actor_id, 'c');
  assert.equal(aReplies[0].post_id, 'post-b');
  assert.equal(aReplies[0].comment_id, reply.id);
  const replyPush = deliveriesOf('comment_reply');
  assert.equal(replyPush.length, 1, 'A gets one comment_reply push');
  assert.equal(replyPush[0].data.screen, 'comments');
  assert.equal(replyPush[0].data.id, 'post-b');
  assert.equal(replyPush[0].data.commentId, reply.id);
  assert.equal(deepLinks.routeForPushData(replyPush[0].data), `/post/post-b/comments?commentId=${reply.id}`);
  assert.match(replyPush[0].notification.body, /replied to your comment/);
  assert.equal(rowsFor('b').filter((row) => row.type === 'comment').length, 3, 'B still gets the comment notification');

  // 5. B comments on A's own post: A gets one comment notification with its comment id.
  const bOnA = await (await call('addComment', 'b', { params: { id: 'post-a' }, body: { body: 'B on A post' } })).json();
  await flush();
  const aComments = rowsFor('a').filter((row) => row.type === 'comment');
  assert.equal(aComments.length, 1, 'A gets one comment notification');
  assert.equal(aComments[0].actor_id, 'b');
  assert.equal(aComments[0].post_id, 'post-a');
  assert.equal(aComments[0].comment_id, bOnA.id);
  const commentPush = deliveriesOf('comment');
  assert.equal(commentPush.length, 1);
  assert.equal(commentPush[0].data.screen, 'comments');
  assert.equal(commentPush[0].data.commentId, bOnA.id);
  assert.equal(deepLinks.routeForPushData(commentPush[0].data), `/post/post-a/comments?commentId=${bOnA.id}`);
  assert.match(commentPush[0].notification.body, /commented on your post/);

  // 6. B likes A's post twice: one notification and one push.
  const pushCountBeforeLike = deliveries.length;
  await call('likePost', 'b', { params: { id: 'post-a' }, body: { liked: true } });
  await call('likePost', 'b', { params: { id: 'post-a' }, body: { liked: true } });
  await flush();
  assert.equal(rowsFor('a').filter((row) => row.type === 'like').length, 1, 'repeat like makes no duplicate');
  const likePush = deliveriesOf('like');
  assert.equal(likePush.length, 1);
  assert.equal(deliveries.length, pushCountBeforeLike + 1);
  assert.equal(deepLinks.routeForPushData(likePush[0].data), '/post/post-a');
  assert.match(likePush[0].notification.body, /liked your post/);

  // 7. C likes A's comment on B's post twice: one comment_like notification and push.
  const pushCountBeforeCommentLike = deliveries.length;
  await call('likeComment', 'c', { params: { id: aOnB.id }, body: { liked: true } });
  await call('likeComment', 'c', { params: { id: aOnB.id }, body: { liked: true } });
  await flush();
  const aCommentLikes = rowsFor('a').filter((row) => row.type === 'comment_like');
  assert.equal(aCommentLikes.length, 1, 'repeat comment like makes no duplicate');
  assert.equal(aCommentLikes[0].actor_id, 'c');
  assert.equal(aCommentLikes[0].post_id, 'post-b');
  assert.equal(aCommentLikes[0].comment_id, aOnB.id);
  const commentLikePush = deliveriesOf('comment_like');
  assert.equal(commentLikePush.length, 1);
  assert.equal(deliveries.length, pushCountBeforeCommentLike + 1);
  assert.equal(commentLikePush[0].data.commentId, aOnB.id);
  assert.equal(deepLinks.routeForPushData(commentLikePush[0].data), `/post/post-b/comments?commentId=${aOnB.id}`);
  assert.match(commentLikePush[0].notification.body, /liked your comment/);

  // 8. C follows A twice: one follow notification and push.
  const pushCountBeforeFollow = deliveries.length;
  await call('setFollow', 'c', { params: { id: 'a' }, body: { following: true } });
  await call('setFollow', 'c', { params: { id: 'a' }, body: { following: true } });
  await flush();
  const follows = rowsFor('a').filter((row) => row.type === 'follow');
  assert.equal(follows.length, 1, 'repeat follow makes no duplicate');
  assert.equal(follows[0].actor_id, 'c');
  const followPush = deliveriesOf('follow');
  assert.equal(followPush.length, 1);
  assert.equal(deliveries.length, pushCountBeforeFollow + 1);
  assert.equal(deepLinks.routeForPushData(followPush[0].data), '/profile/carol');
  assert.match(followPush[0].notification.body, /started following you/);

  // 9. Self actions never notify, including own post and own comment.
  const pushCountBeforeSelf = deliveries.length;
  const aOwnComment = await (await call('addComment', 'a', { params: { id: 'post-a' }, body: { body: 'A own comment' } })).json();
  await call('likePost', 'a', { params: { id: 'post-a' }, body: { liked: true } });
  await call('likeComment', 'a', { params: { id: aOwnComment.id }, body: { liked: true } });
  await flush();
  assert.equal(deliveries.length, pushCountBeforeSelf, 'self actions send no push');
  assert.equal(rowsFor('a').filter((row) => row.actor_id === 'a').length, 0, 'self actions create no notification');

  // 10. A like on the post owner's own comment is not a comment_like action.
  const beforeOwnerCommentLike = rowsFor('a').length;
  await call('likeComment', 'b', { params: { id: aOwnComment.id }, body: { liked: true } });
  await flush();
  assert.equal(rowsFor('a').length, beforeOwnerCommentLike, 'like on post owner comment does not notify separately');
  assert.equal(deliveriesOf('comment_like').length, 1, 'no extra comment_like push');

  // 11. Reply to the post owner's own comment is one comment notification, not two.
  const beforeOwnerReply = rowsFor('a').length;
  const bReplyOwner = await (await call('addComment', 'b', {
    params: { id: 'post-a' }, body: { body: 'B reply to A own comment', parent_id: aOwnComment.id },
  })).json();
  await flush();
  const newAfterOwnerReply = rowsFor('a').slice(beforeOwnerReply);
  assert.equal(newAfterOwnerReply.length, 1, 'one action gives exactly one notification');
  assert.equal(newAfterOwnerReply[0].type, 'comment');
  assert.equal(newAfterOwnerReply[0].comment_id, bReplyOwner.id);
  assert.equal(rowsFor('a').filter((row) => row.type === 'comment_reply').length, 1, 'no duplicate comment_reply for post owner');

  // 12. Central guard: disallowed types never add a row or push.
  const rowsBeforeBlocked = rowsFor('a').length;
  const pushesBeforeBlocked = deliveries.length;
  for (const type of ['tag', 'caption_mention', 'comment_mention', 'story_mention', 'follow_request', 'follow_accepted', 'ai_moderation', 'appeal_approved', 'appeal_rejected', 'live_invite', 'live_guest_accepted', 'note_reply', 'suggested', 'live']) {
    const request = makeRequest('a');
    worker.requestContexts.set(request, { waitUntil: (promise) => waits.push(promise) });
    await worker.notify(request, env, 'a', 'b', type, 'post-a', { target: 'comments' });
  }
  const selfRequest = makeRequest('a');
  await worker.notify(selfRequest, env, 'a', 'a', 'like', 'post-a');
  await flush();
  assert.equal(rowsFor('a').length, rowsBeforeBlocked, 'disallowed types and self notify create no rows');
  assert.equal(deliveries.length, pushesBeforeBlocked, 'disallowed types and self notify send no push');

  // 13. DM notification remains unchanged.
  const beforeDmRows = rowsFor('a').length;
  const beforeDmPush = deliveries.length;
  const dmRequest = makeRequest('a');
  worker.requestContexts.set(dmRequest, { waitUntil: (promise) => waits.push(promise) });
  await worker.notify(dmRequest, env, 'a', 'b', 'message', null, { threadId: 'thread-ab' });
  await flush();
  assert.equal(rowsFor('a').length, beforeDmRows + 1, 'DM notification row is kept');
  assert.equal(rowsFor('a').at(-1).type, 'message');
  const dmPush = deliveries.slice(beforeDmPush);
  assert.equal(dmPush.length, 1, 'DM push is sent');
  assert.equal(dmPush[0].data.screen, 'chat');
  assert.equal(deepLinks.routeForPushData(dmPush[0].data), '/direct/t/thread-ab');

  // 14. API list only returns allowed whitelist rows with comment_id.
  const listed = await (await call('notifications', 'a')).json();
  assert.ok(listed.every((row) => ['like', 'like_reel', 'reel_like', 'comment', 'comment_reply', 'comment_like', 'follow', 'message', 'message_request_accepted', 'story_like', 'story_reply'].includes(row.type)));
  const listedReply = listed.find((row) => row.type === 'comment_reply');
  assert.equal(listedReply.comment_id, reply.id);
  const listedComment = listed.find((row) => row.type === 'comment' && row.comment_id === bOnA.id);
  assert.ok(listedComment);
  const listedLike = listed.find((row) => row.type === 'comment_like');
  assert.equal(listedLike.comment_id, aOnB.id);

  // 15. Existing notifications not matching the whitelist are deleted; old comment ids are backfilled.
  // Give the target comment a unique timestamp so the nearest-match test does
  // not depend on random UUID ordering when several comments share a second.
  const bCommentCreated = '2001-01-01T00:00:00.000Z';
  db.prepare('UPDATE comments SET created_at=? WHERE id=?').run(bCommentCreated, bOnA.id);
  db.prepare(`INSERT INTO notifications (id,user_id,actor_id,type,post_id,created_at) VALUES
    ('legacy-tag','a','b','tag','post-a','2026-01-01'),
    ('legacy-caption','a','b','caption_mention','post-a','2026-01-01'),
    ('legacy-story','a','b','story_mention','post-a','2026-01-01'),
    ('legacy-request','a','b','follow_request',NULL,'2026-01-01'),
    ('legacy-accepted','a','b','follow_accepted',NULL,'2026-01-01'),
    ('legacy-moderation','a','b','ai_moderation','post-a','2026-01-01'),
    ('legacy-appeal','a','b','appeal_approved',NULL,'2026-01-01'),
    ('legacy-live','a','b','live_invite','live-1','2026-01-01'),
    ('legacy-note','a','b','note_reply',NULL,'2026-01-01'),
    ('legacy-suggested','a','b','suggested',NULL,'2026-01-01'),
    ('legacy-comment','a','b','comment','post-a','2026-01-01')`).run();
  db.prepare('UPDATE notifications SET created_at=? WHERE id=?').run(bCommentCreated, 'legacy-comment');
  // These legacy rows were stored before the one-time cleanup marker existed.
  db.prepare("DELETE FROM notification_migration_markers WHERE name='notification_whitelist_v1'").run();
  await worker.initializeSchema(env);
  const afterCleanup = rowsFor('a');
  for (const id of ['legacy-tag', 'legacy-caption', 'legacy-story', 'legacy-request', 'legacy-accepted', 'legacy-moderation', 'legacy-appeal', 'legacy-live', 'legacy-note', 'legacy-suggested']) {
    assert.equal(afterCleanup.some((row) => row.id === id), false, `${id} is deleted by cleanup`);
  }
  const backfilled = afterCleanup.find((row) => row.id === 'legacy-comment');
  assert.ok(backfilled, 'whitelisted old comment row is kept');
  assert.equal(backfilled.comment_id, bOnA.id, 'old comment notification gets its comment id');
  assert.ok(afterCleanup.some((row) => row.type === 'message'), 'DM rows survive cleanup');

  // 16. Client model and deep links keep only whitelist rows and open the highlighted comment.
  const commentRow = notificationData.notificationFromRow({
    id: 'n1', type: 'comment_reply', post_id: 'post-b', comment_id: 'reply/1',
    actor: { username: 'carol', avatar_url: 'https://media.test/carol.jpg' }, created_at: '2026-01-02',
  });
  assert.equal(commentRow.kind, 'comment_reply');
  assert.equal(commentRow.commentId, 'reply/1');
  assert.equal(commentRow.text, 'replied to your comment');
  assert.equal(deepLinks.routeForNotification(commentRow), '/post/post-b/comments?commentId=reply%2F1');
  assert.equal(notificationData.notificationFromRow({
    id: 'n2', type: 'comment_like', post_id: 'post-b', comment_id: 'c1', created_at: '2026-01-02',
  }).kind, 'comment_like');
  for (const type of ['tag', 'story_mention', 'caption_mention', 'comment_mention', 'follow_request', 'follow_accepted', 'ai_moderation', 'appeal_approved', 'live_invite', 'note_reply', 'suggested']) {
    assert.equal(notificationData.notificationFromRow({ id: `bad-${type}`, type, created_at: '2026-01-02' }), null, `${type} is not shown`);
  }
  assert.equal(notificationData.notificationFromRow({ id: 'n3', type: 'message', thread_id: 't1', created_at: '2026-01-02' }).kind, 'dm');
  assert.equal(deepLinks.routeForPushData({ type: 'comment_reply', screen: 'comments', id: 'post-b', commentId: 'reply 1' }),
    '/post/post-b/comments?commentId=reply%201');
  assert.equal(deepLinks.routeForPushData({ type: 'comment_like', screen: 'post', id: 'post-b', commentId: 'c1' }),
    '/post/post-b/comments?commentId=c1');
  assert.equal(deepLinks.routeForPushData({ type: 'comment', target: 'comments', postId: 'post-a', commentId: 'c2' }),
    '/post/post-a/comments?commentId=c2');
  assert.equal(deepLinks.routeForPushData({ type: 'like', screen: 'post', id: 'post-a' }), '/post/post-a');
  assert.equal(deepLinks.routeForPushData({ type: 'follow', screen: 'profile', id: 'carol' }), '/profile/carol');
  assert.equal(deepLinks.routeForPushData({ type: 'message', screen: 'chat', id: 'thread-ab' }), '/direct/t/thread-ab');

  // 17. Settings screen keeps exactly the five activity toggles and keeps DM separate.
  const settingsUi = read('app/settings/notifications.tsx');
  for (const title of ['title="Likes"', 'title="Comments"', 'title="Replies to comments"', 'title="Likes on comments"', 'title="New followers"']) {
    assert.ok(settingsUi.includes(title), `${title} toggle exists`);
  }
  for (const removed of ['title="Follow requests"', 'title="Story"', 'title="Live"', 'title="Suggested for you"']) {
    assert.equal(settingsUi.includes(removed), false, `${removed} toggle is removed`);
  }
  assert.ok(settingsUi.includes('title="Direct messages"'), 'DM toggle stays unchanged');

  // Staff removals carry the reason in a durable Activity row and a generic push.
  db.exec(`UPDATE users SET email='moderator@example.test' WHERE id='b';
    INSERT INTO platform_moderators (id,email,user_id,added_by,created_at) VALUES ('mod','moderator@example.test','b','c','2026-01-01');
    INSERT INTO posts (id,user_id,image_key,media_type,created_at) VALUES
      ('remove-photo','a','post/a/remove.jpg','image','2026-01-02'),
      ('remove-reel','a','post/a/remove.mp4','video','2026-01-02'),
      ('remove-own','a','post/a/own.jpg','image','2026-01-02');`);
  await assert.rejects(call('deletePost', 'b', { method: 'DELETE', params: { id: 'remove-photo' }, body: {} }), { status: 400, code: 'invalid_reason' });
  assert.ok(db.prepare('SELECT id FROM posts WHERE id=?').get('remove-photo'));
  for (const [handler, id] of [['deletePost', 'remove-photo'], ['deleteReel', 'remove-reel']]) {
    const result = await call(handler, 'b', { method: 'DELETE', params: { id }, body: { reason: 'Violates our community rules' } });
    assert.equal((await result.json()).deleted, true);
  }
  await flush();
  const notices = (await (await call('notifications', 'a')).json()).filter(row => row.type === 'moderation_removed');
  assert.equal(notices.length, 2);
  assert.deepEqual(notices.map(row => row.moderation_content_type).sort(), ['post', 'reel']);
  for (const notice of notices) {
    assert.equal(notice.moderation_reason, 'Violates our community rules');
    assert.equal(notice.post_id, null, 'notice must not link to the deleted post');
    const mapped = notificationData.notificationFromRow(notice);
    assert.equal(mapped.detail, 'Violates our community rules');
    assert.equal(mapped.actor, undefined);
    assert.equal(deepLinks.routeForNotification(mapped), '/notifications');
  }
  assert.equal(deliveriesOf('moderation_removed').length, 2);
  assert.equal(deepLinks.routeForPushData(deliveriesOf('moderation_removed')[0].data), '/notifications');
  await call('deletePost', 'a', { method: 'DELETE', params: { id: 'remove-own' } });
  assert.equal(rowsFor('a').filter(row => row.type === 'moderation_removed').length, 2, 'own deletion sends no moderation notice');
  db.prepare("DELETE FROM notification_migration_markers WHERE name='notification_whitelist_v1'").run();
  await worker.initializeSchema(env);
  assert.equal(rowsFor('a').filter(row => row.type === 'moderation_removed').length, 2, 'legacy cleanup retains removal notices');
  db.prepare("UPDATE notifications SET actor_id='deleted-staff' WHERE type='moderation_removed'").run();
  assert.equal((await (await call('notifications', 'a')).json()).filter(row => row.type === 'moderation_removed').length, 2, 'notices survive moderator account removal');
});
