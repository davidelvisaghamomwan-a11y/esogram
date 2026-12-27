/**
 * Targeted check for the Comments sheet: pagination, persistent comment likes
 * and the one pinned comment per post.
 *
 * Runs the Worker handlers on an in-memory D1 database and checks the client
 * wiring for the sheet (scroll, load more, like count, pin menu).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
source = `import { queueAiCommentReply } from ${JSON.stringify(new URL('../worker/src/ai-comments.js', import.meta.url).href)};\nimport { screenCommentText, combineModerationDecisions, createCommentModerationPipeline, containsHiddenWord, sanitizeHiddenWords, moderationCategoryLabel } from ${JSON.stringify(new URL('../worker/src/comment-moderation.js', import.meta.url).href)};\nimport { recordRankingSignal } from ${JSON.stringify(new URL('../worker/src/ranking.js', import.meta.url).href)};\nconst AI_CHARACTER_SCHEMA = [];\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start)
  + "async function currentUser(request, env) { const id = request.headers.get('x-test-user'); return id ? await one(env, 'SELECT * FROM users WHERE id = ?', id) : null; }\n"
  + source.slice(end, source.indexOf('const ROUTES'));
source += '\nexport { listComments, likeComment, pinComment, deleteComment, commentsFor, addComment };\n';
const api = await import(`data:text/javascript;base64,${Buffer.from(('import { COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue, characterCount, hashtagPattern, mentionsIn } from ' + JSON.stringify(new URL('../lib/textLimits.js', import.meta.url).href) + ';\n') + source).toString('base64')}`);

function makeEnv(db) {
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
      async put() {}, async get() { return null; }, async delete() {}, async head() { return false; },
    },
  };
}

function openDb() {
  const db = new DatabaseSync(':memory:');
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

const request = (user, url) => new Request(url, { headers: user ? { 'x-test-user': user } : {} });

const db = openDb();
const env = makeEnv(db);
const base = Date.parse('2026-01-01T00:00:00.000Z');
const iso = (minutes) => new Date(base + minutes * 60000).toISOString();
db.prepare(`INSERT INTO users (id, username, display_name, created_at) VALUES
  ('owner', 'owner', 'Owner', ?), ('viewer', 'viewer', 'Viewer', ?), ('liker', 'liker', 'Liker', ?)`).run(iso(0), iso(0), iso(0));
db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, audience, moderation_status, deleted_at)
  VALUES ('p1', 'owner', 'post/owner/p1.jpg', 'image', 'Post', ?, 'EVERYONE', 'approved', NULL)`).run(iso(0));
// 40 top-level comments plus one reply, oldest first in time.
const insert = db.prepare('INSERT INTO comments (id, post_id, user_id, body, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?)');
for (let i = 1; i <= 40; i += 1) {
  insert.run(`c${String(i).padStart(2, '0')}`, 'p1', i % 2 ? 'owner' : 'viewer', `Comment ${i}`, null, iso(i));
}
insert.run('r1', 'p1', 'liker', 'Reply to comment 20', 'c20', iso(41));

/* 1. Pagination reaches the oldest comment and never duplicates a row. */
{
  const seen = [];
  let cursor = null;
  let pages = 0;
  while (true) {
    const query = `https://local.test/api/posts/p1/comments?limit=10${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const res = await api.listComments(request('viewer', query), env, { id: 'p1' });
    const page = await res.json();
    pages += 1;
    seen.push(...page.comments.map((row) => row.id));
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
    assert.ok(pages < 20, 'pagination ends');
  }
  assert.equal(seen.length, 41);
  assert.equal(new Set(seen).size, 41, 'no duplicate comment across pages');
  assert.ok(seen.includes('c01') && seen.includes('c40') && seen.includes('r1'));
}

/* 2. Like/unlike is one per user, persists across viewers and reopens. */
{
  const likeOnce = async (user) => (await api.likeComment(
    new Request('https://local.test/api/comments/c10/like', {
      method: 'POST',
      headers: { 'x-test-user': user, 'content-type': 'application/json' },
      body: JSON.stringify({ liked: true }),
    }),
    env,
    { id: 'c10' }
  )).json();
  const first = await likeOnce('liker');
  assert.deepEqual([first.liked, first.like_count], [true, 1]);
  const repeat = await likeOnce('liker');
  assert.deepEqual([repeat.liked, repeat.like_count], [true, 1], 'repeat like does not double-count');
  for (const viewer of ['viewer', 'liker']) {
    const rows = await (await api.listComments(
      request(viewer, 'https://local.test/api/posts/p1/comments?limit=10'), env, { id: 'p1' }
    )).json();
    const row = rows.comments.find((item) => item.id === 'c10');
    // c10 is on the first page (oldest 40 with limit 10 -> c01..c10).
    assert.ok(row, 'c10 is on the first page');
    assert.equal(row.like_count, 1);
    assert.equal(row.liked_by_me, viewer === 'liker', 'liked state follows the signed-in user');
  }
  const unlike = await (await api.likeComment(
    new Request('https://local.test/api/comments/c10/like', {
      method: 'POST',
      headers: { 'x-test-user': 'liker', 'content-type': 'application/json' },
      body: JSON.stringify({ liked: false }),
    }),
    env,
    { id: 'c10' }
  )).json();
  assert.deepEqual([unlike.liked, unlike.like_count], [false, 0]);
}

/* 3. Owner pins one comment; another pin replaces it; viewer sees it first. */
{
  const pin = (user, id, method = 'POST') => api.pinComment(
    new Request(`https://local.test/api/comments/${id}/pin`, {
      method,
      headers: { 'x-test-user': user },
    }),
    env,
    { id }
  );
  assert.equal((await pin('owner', 'c20')).status, 200);
  const firstPage = async (user) => (await (await api.listComments(
    request(user, 'https://local.test/api/posts/p1/comments?limit=10'), env, { id: 'p1' }
  )).json()).comments;
  const viewerPage = await firstPage('viewer');
  assert.equal(viewerPage[0].id, 'c20', 'viewer sees the pinned comment first');
  assert.equal(viewerPage[0].pinned, true);
  assert.equal(viewerPage.filter((row) => row.id === 'c20').length, 1, 'pinned comment is not duplicated');

  // A non-owner cannot pin, and replies cannot be pinned.
  await assert.rejects(() => pin('viewer', 'c21'), { status: 403 });
  await assert.rejects(() => pin('owner', 'r1'), { status: 400 });

  // Pinning another comment replaces the previous pin automatically.
  assert.equal((await pin('owner', 'c25')).status, 200);
  const all = await (await api.listComments(request('viewer', 'https://local.test/api/posts/p1/comments'), env, { id: 'p1' })).json();
  assert.deepEqual(all.filter((row) => row.pinned).map((row) => row.id), ['c25']);
  assert.equal((await firstPage('viewer'))[0].id, 'c25');

  // Unpin returns the comment to normal order and clears the pin.
  assert.equal((await pin('owner', 'c25', 'DELETE')).status, 200);
  const afterUnpin = await firstPage('viewer');
  assert.equal(afterUnpin[0].id, 'c01');
  assert.ok(afterUnpin.every((row) => !row.pinned));

  // Deleting the pinned comment removes the pin.
  await pin('owner', 'c30');
  await api.deleteComment(new Request('https://local.test/api/comments/c30', {
    method: 'DELETE',
    headers: { 'x-test-user': 'owner' },
  }), env, { id: 'c30' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM comment_pins WHERE post_id = ?').get('p1').n, 0);
  assert.ok((await firstPage('viewer')).every((row) => !row.pinned));
}

/* 4. Client wiring and count formatting. */
{
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const sheet = read('components/CommentSheet.tsx');
  assert.ok(sheet.includes('paged: true'), 'Comments sheet pages the thread');
  assert.ok(sheet.includes('onEndReached'), 'sheet loads more near the bottom');
  assert.ok(sheet.includes('style={styles.list}') && sheet.includes('contentContainerStyle={styles.listContent}'), 'list scroll is not blocked by a flex content container');
  assert.ok(sheet.includes('nestedScrollEnabled'), 'list scroll stays independent of the sheet gesture');
  assert.ok(sheet.includes("label={menuFor.pinned ? 'Unpin comment' : 'Pin comment'}") && sheet.includes('isPostOwner && !menuFor.parentId'), 'owner-only Pin/Unpin in the comment menu');
  assert.ok(sheet.includes("GestureDetector gesture={dismissGesture}"), 'handle/header carry the sheet drag gesture');
  assert.ok(sheet.includes('sheetExpanded'), 'dragging the header expands the sheet');

  const row = read('components/comments/CommentRow.tsx');
  assert.ok(row.includes('Pinned by creator'), 'pinned label is shown');
  assert.ok(row.includes('commentLikeCount(comment) > 0'), 'like count hides at zero');
  assert.ok(row.includes('formatLikeCount(commentLikeCount(comment))'), 'large counts use compact format');

  const store = read('store/commentStore.ts');
  assert.ok(store.includes('mergeServerComments'), 'server rows merge into the shared store');
  assert.ok(store.includes('pinCommentRequest'), 'pin persists to the Worker');
  assert.ok(store.includes('drainCommentLike'), 'fast taps sync one final like state');

  const apiClient = read('lib/commentApi.ts');
  assert.ok(apiClient.includes('fetchCommentPage') && apiClient.includes('pinCommentRequest') && apiClient.includes('liked_by_me'));

  const mockJs = ts.transpileModule(read('lib/mockComments.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', mockJs)(() => { throw new Error('no imports expected'); }, module, module.exports);
  assert.equal(module.exports.formatLikeCount(12), '12');
  assert.equal(module.exports.formatLikeCount(1234), '1.2K');
  assert.equal(module.exports.formatLikeCount(1000), '1K');
  assert.equal(module.exports.formatLikeCount(3400000), '3.4M');
}

console.log('Comments sheet checks passed (pagination, like/unlike persistence, pin/unpin, viewer first)');
