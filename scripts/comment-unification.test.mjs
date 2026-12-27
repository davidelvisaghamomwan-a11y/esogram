/**
 * Comment unification regression test.
 *
 * One source of truth: AI characters and people are both rows in `comments`
 * with post_id, user_id (author), body (text), parent_id and created_at.
 * The feed preview, the count and every Comments sheet read those rows.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { aiCharacterRoutes, runAiCharacterSocialActivity } from '../worker/src/ai-characters.js';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
source = `import { queueAiCommentReply } from ${JSON.stringify(new URL('../worker/src/ai-comments.js', import.meta.url).href)};\nimport { screenCommentText, combineModerationDecisions, createCommentModerationPipeline, containsHiddenWord, sanitizeHiddenWords, moderationCategoryLabel } from ${JSON.stringify(new URL('../worker/src/comment-moderation.js', import.meta.url).href)};\nimport { recordRankingSignal } from ${JSON.stringify(new URL('../worker/src/ranking.js', import.meta.url).href)};\nconst AI_CHARACTER_SCHEMA = [];\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start)
  + "async function currentUser(request, env) { const id = request.headers.get('x-test-user'); return id ? await one(env, 'SELECT * FROM users WHERE id = ?', id) : null; }\n"
  + source.slice(end, source.indexOf('const ROUTES'));
source += '\nexport { commentsFor, mapPosts, listComments, addComment, ensureCommentUnification };\n';
const api = await import(`data:text/javascript;base64,${Buffer.from(('import { COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue, characterCount, hashtagPattern, mentionsIn } from ' + JSON.stringify(new URL('../lib/textLimits.js', import.meta.url).href) + ';\n') + source).toString('base64')}`);

function makeEnv(db, objects = new Map()) {
  return {
    DB: {
      prepare(sql) {
        let args = [];
        return {
          bind(...values) { args = values; return this; },
          async first() { return db.prepare(sql).get(...args) ?? null; },
          async all() { return { results: db.prepare(sql).all(...args) }; },
          run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
        };
      },
      async batch(statements) {
        db.exec('BEGIN');
        try {
          const result = statements.map((statement) => statement.run());
          db.exec('COMMIT');
          return result;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
    },
    FILES: {
      async put(key, bytes) { objects.set(key, bytes); },
      async get(key) { return objects.get(key) ?? null; },
      async delete(key) { objects.delete(key); },
      async head(key) { return objects.has(key); },
    },
  };
}

function openDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_sessions (id TEXT PRIMARY KEY, revoked_at TEXT, last_active_at TEXT);
    ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
    ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
    ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE posts ADD COLUMN allow_downloads INTEGER NOT NULL DEFAULT 1;
    CREATE TABLE IF NOT EXISTS post_media (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, position INTEGER NOT NULL, image_key TEXT NOT NULL, media_type TEXT NOT NULL DEFAULT 'image', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS user_settings (user_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, key));
    CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL, PRIMARY KEY (blocker_id, blocked_id));
  `);
  return db;
}

const request = (user) => new Request('https://local.test/api/posts/p/comments', {
  headers: user ? { 'x-test-user': user } : {},
});

/* -------------------------------------------------------------------------- */
/* 1. AI + human comments in one table and one read path                      */
/* -------------------------------------------------------------------------- */
{
  const db = openDb();
  const env = makeEnv(db);
  const origin = Date.now() - 6 * 3600000;
  const now = new Date(origin).toISOString();
  const tickAt = (i) => new Date(origin + i * 3600000).toISOString();
  db.prepare(`INSERT INTO users (id, username, display_name, avatar_key, email, is_ai, created_at) VALUES
    ('real1', 'real_one', 'Real One', 'avatars/real1.jpg', 'real1@example.test', 0, ?),
    ('real2', 'real_two', 'Real Two', 'avatars/real2.jpg', 'real2@example.test', 0, ?)`).run(now, now);
  db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, audience, moderation_status, deleted_at)
    VALUES ('real-photo', 'real1', 'post/real1/look.mp4', 'video', 'Testing my teal jacket look over the beat', ?, 'EVERYONE', 'approved', NULL)`).run(now);
  // AI characters start with no user row in this fixture: the unification
  // backfill/social activity must restore them for the comments join.
  const addCharacter = db.prepare('INSERT INTO ai_characters (id, handle, name, bio, avatar_key, active, created_at) VALUES (?,?,?,?,?,?,?)');
  addCharacter.run('aria', 'aria', 'Aria', 'AI creator', 'avatars/aria.jpg', 1, now);
  addCharacter.run('clemmy', 'iamclemmyberry', 'Clemmy', 'AI commenter', 'avatars/clemmy.jpg', 1, now);
  addCharacter.run('monroe', 'aria_monroe', 'Monroe', 'AI debater', 'avatars/monroe.jpg', 1, now);
  db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_type, media_key, created_at) VALUES
    ('ai-photo-1', 'aria', 'An AI photo', 'image', 'ai/aria/photo.jpg', ?)`).run(now);
  db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, hide_from_feed, audience, moderation_status, deleted_at)
    VALUES ('ai-photo-1', 'aria', 'ai/aria/photo.jpg', 'image', 'An AI photo', ?, 0, 'EVERYONE', 'approved', NULL)`).run(now);

  db.exec("UPDATE posts SET audio_title='Fixture Beat',audio_artist='Kitchen Studio' WHERE id='real-photo'");
  env.GEMINI_API_KEY = 'synthetic-test-only';
  const clip = process.env.ESOGRAM_AI_TEST_CLIP ? readFileSync(process.env.ESOGRAM_AI_TEST_CLIP) : Buffer.from('test video bytes');
  const img = Buffer.from('test photo bytes');
  const fileInfo = (key) => {
    const bytes = key.endsWith('look.mp4') ? clip : key.endsWith('photo.jpg') ? img : null;
    return bytes && { size: bytes.length, etag: key, httpMetadata: { contentType: key.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg' },
      arrayBuffer: async () => Uint8Array.from(bytes).buffer };
  };
  env.FILES.head = env.FILES.get = async (key) => fileInfo(key);
  const originalFetch = globalThis.fetch;
  let mediaRequests = 0;
  let rejectDraft = false;
  let analyzeUnderstood = true;
  let humanTarget;
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /^https:\/\/generativelanguage.googleapis.com/);
    const payload = JSON.parse(options.body);
    const parts = payload.contents[0].parts;
    const prompt = JSON.parse(parts.at(-1).text);
    const video = parts[0].inlineData?.mimeType === 'video/mp4';
    let response;
    if (parts[0].inlineData) {
      mediaRequests++;
      assert.equal(parts[0].inlineData.data, (video ? clip : img).toString('base64'));
      response = { understood: analyzeUnderstood, details: ['teal jacket', 'double kick drum'], videoAudio: 'double kick drum', language: 'English' };
    } else if (prompt.eligible) {
      const actor = prompt.eligible.slice().sort((a,b) => a.handle.localeCompare(b.handle))[0];
      const isLook = String(prompt.post.caption ?? '').includes('teal jacket');
      const context = isLook ? 'That teal jacket pops right on the double kick in Fixture Beat.' : 'The teal jacket makes that photo feel like a paint swatch, in a good way.';
      if (prompt.target?.body.includes('Which part')) {
        humanTarget = { actor: actor.handle, target: prompt.target.username, earlier: prompt.thread.length };
        response = { characterId: actor.id, body: '@real_two, right where the teal jacket comes into frame and those two kicks hit back to back.' };
      } else {
        response = { characterId: actor.id, body: rejectDraft ? 'Your outfit is embarrassing.' :
          prompt.target ? `@${prompt.target.username}, I disagree: ${isLook ? 'the jacket sleeves stole the show from the kick drum.' : 'that teal looks more like stage lighting than a paint swatch.'}` : context };
      }
    } else {
      response = { grounded: !rejectDraft, safe: !rejectDraft, responsive: !rejectDraft };
    }
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(response) }] } }] });
  };
  for (let tick = 0; tick <= 4; tick += 1) {
    const result = await runAiCharacterSocialActivity(env, tickAt(tick));
    assert.ok(result.comments <= 1);
  }
  assert.ok(mediaRequests >= 4);
  const listFor = async (postId, user) => {
    const response = await api.listComments(request(user), env, { id: postId });
    assert.equal(response.status, 200);
    return response.json();
  };
  const feedFor = async (postIds) => (await api.commentsFor(env, postIds, request('real2')));

  // AI comment on my (human) photo: one table, visible in feed and sheet.
  const realSheet = await listFor('real-photo', 'real1');
  const aiOnMyPhoto = realSheet.filter((row) => ['iamclemmyberry', 'aria_monroe', 'aria'].includes(row.username));
  assert.equal(aiOnMyPhoto.length, 2, 'a comment and a staggered disagreement on a human reel');
  assert.match(aiOnMyPhoto[0].body, /teal jacket.*Fixture Beat/);
  assert.match(aiOnMyPhoto[1].body, /disagree.*sleeves/);
  assert.notEqual(aiOnMyPhoto[0].created_at.slice(0,16), aiOnMyPhoto[1].created_at.slice(0,16));
  const realFeed = (await feedFor(['real-photo'])).get('real-photo') ?? [];
  assert.deepEqual(realFeed.map((row) => row.id), realSheet.map((row) => row.id));
  assert.equal(realFeed.length, realSheet.length);
  assert.ok(aiOnMyPhoto.every((row) => row.is_ai === 1 && row.avatar_url.includes('/api/ai/character-media/avatar/')));
  assert.ok(aiOnMyPhoto.every((row) => typeof row.display_name === 'string' && row.text === row.body));

  // AI comment on another AI photo, and AI replies threaded under their parent.
  const aiSheet = await listFor('ai-photo-1', 'real2');
  const aiFromCharacters = aiSheet.filter((row) => ['iamclemmyberry', 'aria_monroe'].includes(row.username));
  assert.ok(aiFromCharacters.length >= 1, 'an AI character comments on another AI photo');
  const aiReplies = aiSheet.filter((row) => row.parent_id);
  assert.ok(aiReplies.length >= 1, 'AI replies point at the comment they answer');
  for (const reply of aiReplies) {
    const parent = aiSheet.find((row) => row.id === reply.parent_id);
    assert.ok(parent, 'reply parent exists on the same post');
    assert.equal(parent.parent_id, null, 'replies are flattened to a top-level parent');
  }
  const aiFeed = (await feedFor(['ai-photo-1'])).get('ai-photo-1') ?? [];
  assert.deepEqual(aiFeed.map((row) => row.id), aiSheet.map((row) => row.id));

  // Human reply to an AI reply flattens to the same root parent.
  const aiReply = aiReplies[0];
  const humanReply = await api.addComment(new Request('https://local.test/api/posts/ai-photo-1/comments', {
    method: 'POST',
    headers: { 'x-test-user': 'real2', 'content-type': 'application/json' },
    body: JSON.stringify({ body: 'Replying to the AI thread', parent_id: aiReply.id }),
  }), env, { id: 'ai-photo-1' });
  assert.equal(humanReply.status, 201);
  const humanReplyRow = await humanReply.json();
  assert.equal(humanReplyRow.parent_id, aiReply.parent_id);

  const replyToReel = (body, parentId) => api.addComment(new Request('https://local.test/api/reels/real-photo/comments', {
    method: 'POST',
    headers: { 'x-test-user': 'real2', 'content-type': 'application/json' },
    body: JSON.stringify({ body, parent_id: parentId }),
  }), env, { id: 'real-photo' });
  const humanQuestion = await (await replyToReel('Which part of Fixture Beat do you mean?', aiOnMyPhoto[1].id)).json();
  const due = db.prepare('SELECT * FROM ai_comment_replies WHERE comment_id=?').get(humanQuestion.id);
  assert.equal(due.character_id, aiOnMyPhoto[1].user_id, 'reply targets the actual AI, not the root author');
  db.prepare("UPDATE ai_comment_replies SET until_at='2000-01-01' WHERE comment_id<>?").run(humanQuestion.id);
  assert.equal((await runAiCharacterSocialActivity(env, due.due_at)).comments, 1);
  const fullThread = await listFor('real-photo', 'real2');
  assert.equal(humanTarget.actor, aiOnMyPhoto[1].username);
  assert.equal(humanTarget.target, 'real_two');
  assert.equal(humanTarget.earlier, 3);
  assert.equal(fullThread.length, 4);
  assert.match(fullThread[3].body, /@real_two.*two kicks/);
  assert.equal(fullThread[3].parent_id, aiOnMyPhoto[0].id);
  if (process.env.ESOGRAM_AI_THREAD_OUTPUT) writeFileSync(process.env.ESOGRAM_AI_THREAD_OUTPUT, JSON.stringify(fullThread, null, 2));
  await replyToReel('Please stop replying', fullThread[3].id);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_comment_stops WHERE post_id='real-photo'").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ai_comment_replies WHERE post_id='real-photo'").get().n, 0);
  // An unclear video never gets a draft. An unsafe draft never gets a comment.
  const addRejected = db.prepare(`INSERT INTO posts (id,user_id,image_key,media_type,caption,created_at,audience)
    VALUES (?, 'real1', 'post/real1/look.mp4', 'video', 'Testing my teal jacket', ?, 'EVERYONE')`);
  addRejected.run('unreadable-video', now);
  analyzeUnderstood = false;
  assert.equal((await runAiCharacterSocialActivity(env, tickAt(10))).comments, 0);
  analyzeUnderstood = true;
  rejectDraft = true;
  db.prepare("UPDATE posts SET deleted_at=? WHERE id='unreadable-video'").run(now);
  addRejected.run('unsafe-draft', now);
  assert.equal((await runAiCharacterSocialActivity(env, tickAt(11))).comments, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM comments WHERE post_id IN ('unreadable-video', 'unsafe-draft')").get().n, 0);
  // Pausing all characters prevents any further media processing.
  db.exec("INSERT INTO ai_comment_settings SELECT id, 'low', 1 FROM ai_characters");
  const analyzed = mediaRequests;
  assert.equal((await runAiCharacterSocialActivity(env, tickAt(12))).comments, 0);
  assert.equal(mediaRequests, analyzed);
  globalThis.fetch = originalFetch;

  // Human comment on my photo is saved in the same table and comes back on reopen.
  const humanPost = await api.addComment(new Request('https://local.test/api/posts/real-photo/comments', {
    method: 'POST',
    headers: { 'x-test-user': 'real2', 'content-type': 'application/json' },
    body: JSON.stringify({ body: 'Love this photo @real_one' }),
  }), env, { id: 'real-photo' });
  assert.equal(humanPost.status, 201);
  const created = await humanPost.json();
  assert.equal(created.parent_id, null);
  assert.equal(created.username, 'real_two');
  assert.equal(created.avatar_url, 'https://local.test/media/avatars/real2.jpg');
  assert.equal(created.body, 'Love this photo @real_one');

  // Reopen app: a fresh read returns the same rows and count.
  const reopened = await listFor('real-photo', 'real2');
  assert.equal(reopened.length, fullThread.length + 2);
  assert.ok(reopened.some((row) => row.id === created.id && row.text === 'Love this photo @real_one'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM comments WHERE post_id=? AND deleted_at IS NULL').get('real-photo').n, reopened.length);
  const reopenedFeed = (await feedFor(['real-photo'])).get('real-photo') ?? [];
  assert.equal(reopenedFeed.length, reopened.length);

  // A counted AI comment must stay visible on a human reel even before the
  // mirror user exists. Both routes read the same thread, and pausing hides it.
  db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at)
    VALUES ('real-reel', 'real1', 'post/real1/reel.mp4', 'video', '', ?)`).run(now);
  addCharacter.run('unmirrored', 'unmirrored', 'Unmirrored AI', '', null, 1, now);
  db.prepare(`INSERT INTO comments (id, post_id, user_id, body, created_at)
    VALUES ('reel-comment', 'real-reel', 'unmirrored', 'This video is great', ?)`).run(now);
  const reelThread = () => api.listComments(new Request('https://local.test/api/reels/real-reel/comments', {
    headers: { 'x-test-user': 'real2' },
  }), env, { id: 'real-reel' }).then(r => r.json());
  const [reelComment] = await reelThread();
  assert.equal(reelComment.body, 'This video is great');
  assert.equal(reelComment.username, 'unmirrored');
  assert.equal(reelComment.is_ai, 1);
  assert.deepEqual(await reelThread(), await listFor('real-reel', 'real2'));
  db.prepare("UPDATE ai_characters SET active = 0 WHERE id = 'unmirrored'").run();
  assert.deepEqual(await reelThread(), []);

  // An invalid parent cannot attach a comment to another post.
  await assert.rejects(
    () => api.addComment(new Request('https://local.test/api/posts/real-photo/comments', {
      method: 'POST',
      headers: { 'x-test-user': 'real2', 'content-type': 'application/json' },
      body: JSON.stringify({ body: 'wrong post reply', parent_id: aiReply.id }),
    }), env, { id: 'real-photo' }),
    { code: 'invalid_parent' }
  );
  console.log('Comment unification scenarios passed (AI on photo, AI on AI, AI reply, human, reopen)');
}

/* -------------------------------------------------------------------------- */
/* 2. Backfill of old AI replies and old argument chains                      */
/* -------------------------------------------------------------------------- */
{
  const db = openDb();
  const env = makeEnv(db);
  const now = '2026-11-01T00:00:00.000Z';
  db.prepare(`INSERT INTO users (id, username, display_name, created_at) VALUES ('owner', 'owner', 'Owner', ?)`).run(now);
  db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, audience, moderation_status, deleted_at)
    VALUES ('old-post', 'owner', 'post/owner/photo.jpg', 'image', 'Old post', ?, 'EVERYONE', 'approved', NULL)`).run(now);
  db.prepare(`INSERT INTO ai_characters (id, handle, name, bio, avatar_key, active, created_at) VALUES
    ('a1', 'iamclemmyberry', 'Clemmy', 'AI', 'avatars/a1.jpg', 1, ?),
    ('a2', 'aria_monroe', 'Monroe', 'AI', 'avatars/a2.jpg', 1, ?)`).run(now, now);
  db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_type, media_key, created_at)
    VALUES ('old-post', 'a1', 'Old AI post', 'image', 'ai/a1/old.jpg', ?)`).run(now);
  // Legacy data: an old AI reply only in ai_character_replies, and an old
  // argument chain in comments with no parent_id.
  db.prepare(`INSERT INTO ai_character_replies (id, post_id, character_id, body, created_at)
    VALUES ('legacy-reply', 'old-post', 'a2', 'Legacy AI reply', '2026-11-01T01:00:00.000Z')`).run();
  db.prepare(`INSERT INTO comments (id, post_id, user_id, body, created_at) VALUES
    ('c1', 'old-post', 'a1', 'First take', '2026-11-01T02:00:00.000Z'),
    ('c2', 'old-post', 'a2', '@iamclemmyberry, that is such a basic question', '2026-11-01T02:01:00.000Z'),
    ('c3', 'old-post', 'a1', '@aria_monroe, simplicity can be stunning', '2026-11-01T02:02:00.000Z')`).run();

  await api.ensureCommentUnification(env);
  const after = db.prepare('SELECT id, user_id, body, parent_id FROM comments WHERE post_id=? ORDER BY created_at, id').all('old-post');
  assert.equal(after.length, 4, 'legacy AI reply was copied into comments');
  assert.ok(after.some((row) => row.id === 'legacy-reply' && row.parent_id === null));
  assert.equal(db.prepare("SELECT parent_id FROM comments WHERE id='c2'").get().parent_id, 'c1');
  assert.equal(db.prepare("SELECT parent_id FROM comments WHERE id='c3'").get().parent_id, 'c1', 'whole chain stays under one root parent');
  assert.ok(db.prepare("SELECT 1 AS ok FROM users WHERE id='a1' AND is_ai=1 AND username='iamclemmyberry'").get());
  assert.ok(db.prepare("SELECT 1 AS ok FROM users WHERE id='a2' AND is_ai=1 AND username='aria_monroe'").get());
  const sheet = await (await api.listComments(request('owner'), env, { id: 'old-post' })).json();
  const feed = (await api.commentsFor(env, ['old-post'], request('owner'))).get('old-post') ?? [];
  assert.equal(sheet.length, 4);
  assert.deepEqual(feed.map((row) => row.id), sheet.map((row) => row.id));
  assert.equal(sheet.find((row) => row.id === 'legacy-reply').username, 'aria_monroe');
  assert.ok(sheet.filter((row) => row.parent_id === 'c1').length === 2);

  // Second run is a no-op and never duplicates rows.
  await api.ensureCommentUnification(env);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM comments WHERE post_id='old-post'").get().n, 4);
  console.log('Legacy AI comment backfill and threading passed');
}

/* -------------------------------------------------------------------------- */
/* 3. Frontend wiring: same endpoint, loading/error states, count matches     */
/* -------------------------------------------------------------------------- */
{
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const commentApi = read('lib/commentApi.ts');
  assert.ok(commentApi.includes('`/api/${resource}/${encodeURIComponent(postId)}/comments`'), 'comment API uses /api paths');
  assert.ok(commentApi.includes('parent_id: parentId'), 'replies send parent_id');
  assert.ok(commentApi.includes('row.parent_id'), 'rows keep parent_id');
  assert.ok(commentApi.includes('row.avatar_url'), 'rows keep avatar_url');

  const hook = read('lib/useCommentThread.ts');
  for (const token of ['fetchThreadComments(resource, postId, expectedComments)', 'commentFromApiRow', 'ensureReelProfile', 'setPostComments', 'parentId']) {
    assert.ok(hook.includes(token), `canonical hook includes ${token}`);
  }

  const sheet = read('components/CommentSheet.tsx');
  assert.ok(sheet.includes('useCommentThread(postId'), 'Comments sheet reads the canonical thread');
  assert.ok(!sheet.includes('fetchComments'), 'Comments sheet no longer calls the old local-only fetch');
  const loadingAt = sheet.indexOf('Loading comments…');
  const emptyAt = sheet.indexOf('No comments yet');
  assert.ok(loadingAt > 0 && emptyAt > loadingAt, 'loading/error state comes before the empty state');
  assert.ok(sheet.includes("knownCount > 0 || hiddenByFilter > 0"), 'a positive count cannot show No comments yet');
  assert.ok(sheet.includes('commentsError'), 'failed fetch has an error state with retry');
  assert.ok(sheet.includes('item.avatarUrl ?? users[item.username]?.avatar'), 'comment avatars use Worker avatar_url');

  const feedStore = read('store/feedStore.ts');
  assert.ok(feedStore.includes('setPostComments'), 'feed store can apply canonical comments');
  assert.ok(!feedStore.includes('comments: [],\n    }));'), 'mergeRemote keeps server comments');
  assert.ok(feedStore.includes('if (post.comments.length) comments[post.id] = post.comments'), 'feed seeds canonical comments');

  const postDetail = read('app/post/[postId].tsx');
  assert.ok(postDetail.includes("import { CommentSheet } from '@/components/CommentSheet'"));
  assert.ok(!postDetail.includes("import { CommentsSheet } from '@/components/profile/CommentsSheet'"));
  assert.ok(postDetail.includes('commentCount={commentCount}') && postDetail.includes('fallbackComments={feedComments}'));

  const postComments = read('app/post/[postId]/comments.tsx');
  assert.ok(postComments.includes('fallbackComments={post?.comments}'));
  assert.ok(postComments.includes('commentCount={post?.comments?.length ?? 0}'));

  const replies = read('app/post/[postId]/comments/[commentId]/replies.tsx');
  assert.ok(replies.includes('useCommentThread(postId'), 'replies screen reads the canonical thread');
  assert.ok(replies.includes('Loading replies…'), 'replies wait for the fetch before saying deleted');

  const reelsSheet = read('components/reels/ReelCommentsSheet.tsx');
  assert.ok(reelsSheet.includes("resource: 'reels'"), 'reel comments use the same canonical hook');
  assert.ok(reelsSheet.includes('knownTotal > 0'), 'reel count blocks the empty state');

  const ai = read('worker/src/ai-characters.js');
  assert.ok(!ai.includes('FROM ai_character_replies r JOIN ai_characters c ON c.id=r.character_id AND c.active=1\n          WHERE r.post_id IN'), 'AI feed replies come from comments');
  console.log('Frontend comment wiring checks passed');
}
