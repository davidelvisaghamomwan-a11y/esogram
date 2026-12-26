const assert = require('node:assert/strict');
const { Buffer } = require('node:buffer');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

const workerSource = readFileSync('worker/src/index.js', 'utf8');
const schemaSql = readFileSync('worker/schema.sql', 'utf8');
const profilePinsTs = readFileSync('lib/profilePins.ts', 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'esogram-pins-'));
const dbFile = join(dir, 'pins.sqlite');

function loadWorker(stamp = '1') {
  let source = `const AI_CHARACTER_SCHEMA = [];\n` + workerSource.replace(/^import .*?;\n/gm, '');
  const start = source.indexOf('async function currentUser(request, env) {');
  const end = source.indexOf('\nasync function requireUser(request, env)', start);
  assert.ok(start >= 0 && end > start);
  source = source.slice(0, start)
    + `async function currentUser(request) {\n  const id = request.headers.get('x-test-user');\n  return id ? { id } : null;\n}\n`
    + source.slice(end, source.indexOf('const ROUTES'))
    + `\nexport { getUserPosts, setPostPinned, updatePostPrivacy, deletePost, saveSetting };\n// ${stamp}\n`;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

function openDb(file = dbFile, seed = true) {
  const db = new DatabaseSync(file);
  if (seed) {
    db.exec(schemaSql);
    const migrations = workerSource.matchAll(/(?:'(ALTER TABLE (?:posts|users|post_tags) ADD COLUMN [^']+)'|"(ALTER TABLE (?:posts|users|post_tags) ADD COLUMN [^"]+)")/g);
    for (const match of migrations) {
      const sql = match[1] ?? match[2];
      const [, table, column] = sql.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/);
      if (!db.prepare(`PRAGMA table_info(${table})`).all().some((entry) => entry.name === column)) db.exec(sql);
    }
    db.exec('ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0');
    const ensureColumn = (table, column, definition) => {
      if (!db.prepare(`PRAGMA table_info(${table})`).all().some((entry) => entry.name === column)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      }
    };
    ensureColumn('stories', 'poster_key', 'TEXT');
    ensureColumn('messages', 'story_thumb_key', 'TEXT');
    ensureColumn('ai_character_posts', 'thumb_keys', 'TEXT');
    ensureColumn('ai_character_posts', 'preview_keys', 'TEXT');
    ensureColumn('ads', 'media_key', 'TEXT');
    ensureColumn('ads', 'advertiser_avatar_key', 'TEXT');
    db.exec(`
      CREATE TABLE IF NOT EXISTS post_media (post_id TEXT, position INTEGER, image_key TEXT, media_type TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT);
      CREATE TABLE IF NOT EXISTS user_settings (user_id TEXT, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY (user_id, key));
      CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, reason TEXT, block_and_unfollow INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, PRIMARY KEY (blocker_id, blocked_id));
    `);
    db.exec(`
      INSERT INTO users (id, username, email, is_private, created_at)
        VALUES ('owner', 'creator', 'creator@example.test', 0, '2026-01-01'),
               ('fan', 'visitor', 'visitor@example.test', 0, '2026-01-01');
      INSERT INTO posts (id, user_id, image_key, thumb_key, media_type, post_kind, duration_ms, created_at, deleted_at, moderation_status) VALUES
        ('p1', 'owner', 'p1.jpg', 'p1-thumb.jpg', 'image', 'photo', NULL, '2026-01-01T00:00:00.000Z', NULL, 'approved'),
        ('p2', 'owner', 'p2.jpg', 'p2-thumb.jpg', 'image', 'photo', NULL, '2026-01-02T00:00:00.000Z', NULL, 'approved'),
        ('p3', 'owner', 'p3.jpg', 'p3-thumb.jpg', 'image', 'photo', NULL, '2026-01-03T00:00:00.000Z', NULL, 'approved'),
        ('p4', 'owner', 'p4.jpg', 'p4-thumb.jpg', 'image', 'photo', NULL, '2026-01-04T00:00:00.000Z', NULL, 'approved'),
        ('r1', 'owner', 'r1.jpg', 'r1-thumb.jpg', 'video', 'reel', 5000, '2026-01-01T00:00:00.000Z', NULL, 'approved'),
        ('r2', 'owner', 'r2.jpg', 'r2-thumb.jpg', 'video', 'reel', 5000, '2026-01-02T00:00:00.000Z', NULL, 'approved');
    `);
  }
  return db;
}

function makeEnv(db) {
  return {
    FILES: { delete: async () => {} },
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              first: async () => db.prepare(sql).get(...args),
              all: async () => ({ results: db.prepare(sql).all(...args) }),
              run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
            };
          },
        };
      },
    },
  };
}

function request(who, path, method = 'GET', body) {
  return new Request(`https://local.test${path}`, {
    method,
    headers: { 'x-test-user': who, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

(async () => {
  let db = openDb();
  let env = makeEnv(db);
  let api = await loadWorker('first');
  const grid = async (viewer, tab = 'posts') => {
    const response = await api.getUserPosts(
      request(viewer, `/api/users/creator/posts?tab=${tab}`),
      env,
      { username: 'creator' }
    );
    return response.json();
  };
  const pin = (who, id, pinned) =>
    api.setPostPinned(request(who, `/api/posts/${id}/pin`, 'POST', { pinned }), env, { id });

  // Newest first before any pin.
  assert.deepEqual((await grid('owner')).items.map((item) => item.id), ['p4', 'p3', 'p2', 'p1']);
  assert.ok((await grid('owner')).items.every((item) => item.pinned === false && item.pinnedAt === null));

  // Pin a photo and a reel. Both tabs keep pinned first.
  const pinPhoto = await (await pin('owner', 'p2', true)).json();
  assert.equal(pinPhoto.pinned, true);
  assert.ok(pinPhoto.pinned_at);
  const pinReel = await (await pin('owner', 'r1', true)).json();
  assert.equal(pinReel.pinned, true);
  let photos = await grid('owner');
  assert.deepEqual(photos.items.map((item) => item.id), ['p2', 'p4', 'p3', 'p1']);
  assert.equal(photos.items[0].pinned, true);
  let reels = await grid('owner', 'reels');
  assert.deepEqual(reels.items.map((item) => item.id), ['r1', 'r2']);
  assert.equal(reels.items[0].pinned, true);

  // Two devices may request the last slot at the same time.
  const concurrent = await Promise.allSettled([pin('owner', 'p3', true), pin('owner', 'p4', true)]);
  assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1, 'only one request may take the final pin slot');
  const rejected = concurrent.find((result) => result.status === 'rejected');
  assert.equal(rejected.reason.code, 'pin_limit');
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS total FROM posts WHERE user_id='owner' AND pinned_at IS NOT NULL").get().total), 3);
  const winner = concurrent[0].status === 'fulfilled' ? 'p3' : 'p4';
  await pin('owner', winner, false);
  const samePost = await Promise.all([pin('owner', 'p3', true), pin('owner', 'p3', true)]);
  const sameResults = await Promise.all(samePost.map((response) => response.json()));
  assert.equal(sameResults[0].pinned_at, sameResults[1].pinned_at, 'concurrent retries on one post are idempotent');
  await pin('owner', 'p3', false);

  // Pin order: the most recently pinned post comes first.
  await pin('owner', 'p3', true);
  photos = await grid('owner');
  assert.deepEqual(photos.items.map((item) => item.id), ['p3', 'p2', 'p4', 'p1']);
  assert.ok(photos.items[0].pinnedAt > photos.items[1].pinnedAt);

  // Visitors see the same pinned order and badge, but cannot pin or unpin.
  const visitorPhotos = await grid('fan');
  assert.deepEqual(visitorPhotos.items.map((item) => item.id), ['p3', 'p2', 'p4', 'p1']);
  assert.deepEqual(visitorPhotos.items.slice(0, 2).map((item) => item.pinned), [true, true]);
  const visitorReels = await grid('fan', 'reels');
  assert.deepEqual(visitorReels.items.map((item) => item.id), ['r1', 'r2']);
  assert.equal(visitorReels.items[0].pinned, true);
  await assert.rejects(
    pin('fan', 'p1', true),
    (error) => error.status === 403 && error.code === 'forbidden'
  );

  // The 4th pin is refused and does not replace an existing pin.
  await assert.rejects(
    pin('owner', 'p1', true),
    (error) => error.status === 409 && error.code === 'pin_limit' && /Unpin one first/.test(error.message)
  );
  assert.deepEqual((await grid('owner')).items.map((item) => item.id), ['p3', 'p2', 'p4', 'p1']);
  assert.deepEqual((await grid('owner', 'reels')).items.map((item) => item.id), ['r1', 'r2']);

  // Unpin returns the post to its normal chronological position.
  const unpin = await (await pin('owner', 'p3', false)).json();
  assert.deepEqual(unpin, { pinned: false, pinned_at: null });
  photos = await grid('owner');
  assert.deepEqual(photos.items.map((item) => item.id), ['p2', 'p4', 'p3', 'p1']);
  assert.deepEqual(photos.items.slice(1).map((item) => item.pinned), [false, false, false]);

  // A freed slot can be used; the new pin goes to the top.
  await pin('owner', 'p1', true);
  assert.deepEqual((await grid('owner')).items.map((item) => item.id), ['p1', 'p2', 'p4', 'p3']);

  // Cursor pages follow pinned order and skip no rows, even with limit=1.
  const seen = [];
  let cursor = null;
  do {
    const query = `?tab=posts&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const page = await (await api.getUserPosts(request('owner', `/api/users/creator/posts${query}`), env, { username: 'creator' })).json();
    seen.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(seen, ['p1', 'p2', 'p4', 'p3'], 'pinned-first cursor pages return every photo once');

  // Restart persistence: close the database, reopen it and load a fresh Worker.
  db.close();
  db = openDb(dbFile, false);
  env = makeEnv(db);
  api = await loadWorker('restarted');
  const afterRestart = await grid('owner');
  assert.deepEqual(afterRestart.items.map((item) => item.id), ['p1', 'p2', 'p4', 'p3']);
  assert.deepEqual(afterRestart.items.slice(0, 2).map((item) => item.pinned), [true, true]);
  const reelsAfterRestart = await grid('owner', 'reels');
  assert.deepEqual(reelsAfterRestart.items.map((item) => item.id), ['r1', 'r2']);
  assert.equal(reelsAfterRestart.items[0].pinned, true);

  // A private post leaves the pinned list. Only public posts can be pinned.
  const privacyResponse = await api.updatePostPrivacy(
    request('owner', '/api/posts/p2/privacy', 'PATCH', { audience: 'ONLY_ME' }),
    env,
    { id: 'p2' }
  );
  assert.equal(privacyResponse.status, 200);
  photos = await grid('owner');
  assert.equal(photos.items.find((item) => item.id === 'p2').pinned, false);
  assert.deepEqual(photos.items.map((item) => item.id), ['p1', 'p4', 'p3', 'p2']);
  assert.ok(!(await grid('fan')).items.some((item) => item.id === 'p2'), 'visitors do not see the private post');
  await assert.rejects(
    pin('owner', 'p2', true),
    (error) => error.status === 400 && error.code === 'private_post'
  );

  // A deleted pinned post leaves the grid and frees its pin slot.
  const deleted = await api.deletePost(request('owner', '/api/posts/r1', 'DELETE'), env, { id: 'r1' });
  assert.equal(deleted.status, 200);
  reels = await grid('owner', 'reels');
  assert.deepEqual(reels.items.map((item) => item.id), ['r2']);
  assert.equal(reels.items[0].pinned, false);
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS total FROM posts WHERE user_id='owner' AND pinned_at IS NOT NULL").get().total), 1);

  // Making the account private removes the remaining profile pin.
  const privateResponse = await api.saveSetting(
    request('owner', '/api/settings/privateAccount', 'PATCH', { value: true }),
    env,
    { key: 'privateAccount' }
  );
  assert.equal(privateResponse.status, 200);
  photos = await grid('owner');
  assert.ok(photos.items.every((item) => item.pinned === false));
  await assert.rejects(
    pin('owner', 'p4', true),
    (error) => error.status === 400 && error.code === 'private_account'
  );

  // Client ordering helper: newest pin first, unpin restores chronology.
  const js = ts.transpileModule(profilePinsTs, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'module', js)(mod.exports, mod);
  const { orderProfileItems, MAX_PROFILE_PINS } = mod.exports;
  assert.equal(MAX_PROFILE_PINS, 3);
  const items = [
    { id: 'old', createdAt: '2026-01-01', pinned: false },
    { id: 'new', createdAt: '2026-01-04', pinned: false },
    { id: 'pin-old', createdAt: '2026-01-02', pinned: true, pinnedAt: '2026-02-01T00:00:00.000Z' },
    { id: 'pin-new', createdAt: '2026-01-03', pinned: true, pinnedAt: '2026-02-02T00:00:00.000Z' },
  ];
  assert.deepEqual(orderProfileItems(items).map((item) => item.id), ['pin-new', 'pin-old', 'new', 'old']);
  assert.deepEqual(orderProfileItems(items, { old: true }, ['old']).map((item) => item.id), ['old', 'pin-new', 'pin-old', 'new']);
  assert.deepEqual(orderProfileItems(items, { 'pin-old': false }).map((item) => item.id), ['pin-new', 'new', 'pin-old', 'old']);

  console.log('Profile pin checks passed: photo/reel pin, order, 4th blocked, visitor, unpin, restart, private and deleted posts.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* temp folder cleanup */ }
});
