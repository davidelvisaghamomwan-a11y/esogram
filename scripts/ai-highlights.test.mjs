import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { aiCharacterRoutes } from '../worker/src/ai-characters.js';
import {
  HIGHLIGHT_CHECK_INTERVAL_MS, HIGHLIGHT_MIN_STORY_DATE, adminHighlightsPayload,
  normalizeInstagramHighlights, purgePreCutoffAiHighlights, syncAiCharacterHighlights,
  syncDueAiCharacterHighlights,
} from '../worker/src/ai-highlights.js';

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const completeSchema = new DatabaseSync(':memory:');
completeSchema.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
assert.ok(completeSchema.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ai_highlight_blocklist'").get(), 'blocklist table exists');
const highlightColumns = completeSchema.prepare("PRAGMA table_info(story_highlight_items)").all().map((column) => column.name);
for (const name of ['instagram_item_id', 'source_date', 'source_position', 'status']) assert.ok(highlightColumns.includes(name), `story_highlight_items has ${name}`);

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec(`
  ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
  ALTER TABLE stories ADD COLUMN media_type TEXT NOT NULL DEFAULT 'IMAGE';
  ALTER TABLE stories ADD COLUMN poster_key TEXT;
  ALTER TABLE stories ADD COLUMN duration INTEGER NOT NULL DEFAULT 5;
  ALTER TABLE stories ADD COLUMN background_color TEXT NOT NULL DEFAULT '#000000';
  ALTER TABLE stories ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE';
  ALTER TABLE stories ADD COLUMN stickers TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE stories ADD COLUMN text_layers TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE stories ADD COLUMN drawings TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE stories ADD COLUMN caption TEXT;
  ALTER TABLE stories ADD COLUMN is_highlighted INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE stories ADD COLUMN highlight_id TEXT;
  ALTER TABLE stories ADD COLUMN video_volume REAL NOT NULL DEFAULT 1;
  ALTER TABLE stories ADD COLUMN music_volume REAL NOT NULL DEFAULT 1;
`);

const objects = new Map();
const env = {
  APIFY_TOKEN: 'test-token',
  SERPAPI_API_KEY: 'test-key',
  DB: {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
        all() { return { results: db.prepare(sql).all(...args) }; },
        first() { return db.prepare(sql).get(...args) ?? null; },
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
    async put(key, bytes, options) { objects.set(key, { bytes, type: options?.httpMetadata?.contentType }); },
    async get(key) { return objects.get(key) ?? null; },
    async delete(key) { objects.delete(key); },
  },
};

const NOW = '2026-12-12T00:00:00.000Z';
const plus = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();
const JPEG = Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]);
const MP4 = Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]);

let highlightRows = [];
let failNextApify = false;
const calls = { highlights: 0 };
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url);
  if (href.startsWith('https://api.apify.com/')) {
    calls.highlights += 1;
    if (failNextApify) { failNextApify = false; return new Response('provider down', { status: 500 }); }
    return Response.json(highlightRows);
  }
  if (href.startsWith('https://serpapi.com/search.json')) {
    const profile = new URL(href).searchParams.get('profile_id');
    return Response.json({ profile_results: { username: profile, full_name: 'Aurora', bio: 'Sky watch', is_private: false, posts: [] }, serpapi_pagination: {} });
  }
  if (href.endsWith('.mp4')) return new Response(MP4, { headers: { 'content-type': 'video/mp4' } });
  if (/\.(jpg|jpeg|png|webp)/i.test(href)) return new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } });
  return new Response('not found', { status: 404 });
};

const storyRow = ({ highlightId, title, cover, itemId, date, mediaType = 'image', image, video, position = 1, trayPosition = 1, caption = '' }) => ({
  recordType: 'story', highlightId, highlightTitle: title, highlightCoverUrl: cover,
  trayPosition, position, mediaId: itemId, mediaType,
  imageUrl: mediaType === 'video' ? undefined : image ?? `https://cdn.test/${itemId}.jpg`,
  videoUrl: mediaType === 'video' ? video ?? `https://cdn.test/${itemId}.mp4` : undefined,
  thumbnailUrl: mediaType === 'video' ? `https://cdn.test/${itemId}-thumb.jpg` : image ?? `https://cdn.test/${itemId}.jpg`,
  ...(date ? { takenAt: date } : {}), caption,
});

const baseRows = () => [
  storyRow({ highlightId: 'hl-2025', title: 'Old 2025', cover: 'https://cdn.test/cover-2025.jpg', itemId: 'old-1', date: '2025-12-31T23:00:00.000Z' }),
  storyRow({ highlightId: 'hl-2026', title: 'New 2026', cover: 'https://cdn.test/cover-2026.jpg', itemId: 'new-1', date: '2026-10-02T10:00:00.000Z', caption: 'October story' }),
  storyRow({ highlightId: 'hl-2026', title: 'New 2026', cover: 'https://cdn.test/cover-2026.jpg', itemId: 'new-2', date: '2026-11-05T10:00:00.000Z', mediaType: 'video', position: 2 }),
  storyRow({ highlightId: 'hl-mixed', title: 'Mixed', cover: 'https://cdn.test/cover-mixed.jpg', itemId: 'mixed-old', date: '2025-06-01T10:00:00.000Z' }),
  storyRow({ highlightId: 'hl-mixed', title: 'Mixed', cover: 'https://cdn.test/cover-mixed.jpg', itemId: 'mixed-1', date: '2026-10-10T10:00:00.000Z', position: 2 }),
  storyRow({ highlightId: 'hl-mixed', title: 'Mixed', cover: 'https://cdn.test/cover-mixed.jpg', itemId: 'mixed-2', date: '2026-11-11T10:00:00.000Z', position: 3 }),
  storyRow({ highlightId: 'hl-unknown', title: 'No date', cover: 'https://cdn.test/cover-unknown.jpg', itemId: 'unknown-1' }),
];

// Parser supports both flat rows and nested highlight items.
const nested = normalizeInstagramHighlights([
  { highlightId: 'nested-1', title: 'Nested', highlightCoverUrl: 'https://cdn.test/nested.jpg', items: [
    { id: 'nested-item', mediaType: 'image', imageUrl: 'https://cdn.test/nested-item.jpg', takenAt: '2026-10-03T00:00:00.000Z' },
  ] },
]);
assert.equal(nested.length, 1);
assert.equal(nested[0].items[0].instagramItemId, 'nested-item');
assert.equal(nested[0].items[0].sourceDate, '2026-10-03T00:00:00.000Z');

assert.equal(HIGHLIGHT_MIN_STORY_DATE, '2026-10-01T00:00:00.000Z');
assert.equal(HIGHLIGHT_CHECK_INTERVAL_MS, 10 * 60 * 60 * 1000);

db.prepare(`INSERT INTO ai_characters (id, handle, name, bio, created_at, active, instagram_username)
  VALUES (?, ?, ?, ?, ?, 1, ?)`).run('char-a', 'aurora', 'Aurora', 'Sky watch', NOW, 'aurora.test');
db.prepare(`INSERT INTO users (id, username, display_name, bio, is_ai, role, created_at)
  VALUES (?, ?, ?, ?, 1, 'user', ?)`).run('char-a', 'aurora', 'Aurora', 'Sky watch', NOW);

let currentNow = NOW;
const routes = aiCharacterRoutes({
  requireAdmin: async () => ({ id: 'admin-1', is_admin: true }),
  requirePlatformAdmin: async () => ({ id: 'admin-1', is_admin: true }),
  currentUser: async () => null,
  all: async (e, sql, ...args) => e.DB.prepare(sql).bind(...args).all().results,
  one: async (e, sql, ...args) => e.DB.prepare(sql).bind(...args).first(),
  run: async (e, sql, ...args) => e.DB.prepare(sql).bind(...args).run(),
  json: (data, status = 200) => Response.json(data, { status }),
  HttpError,
  now: () => currentNow,
  generateText: async () => '',
  generateImage: async () => '',
});
async function callRoute(method, path, body) {
  for (const [routeMethod, pattern, handler] of routes) {
    if (routeMethod !== method) continue;
    const match = pattern.exec(path);
    if (!match) continue;
    const request = new Request(`https://example.test${path}`, {
      method, headers: { 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    try { return await handler(request, env, match.groups ?? {}); }
    catch (error) {
      if (error instanceof HttpError) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
      throw error;
    }
  }
  throw new Error(`No route for ${method} ${path}`);
}

const character = { id: 'char-a', handle: 'aurora', name: 'Aurora', bio: 'Sky watch', active: 1, instagram_username: 'aurora.test' };

// 1. First fetch: 2025 highlight absent, 2026 appears, mixed keeps 2026 only,
// unknown date is held and hidden.
highlightRows = baseRows();
const first = await syncAiCharacterHighlights(env, character, NOW, HttpError);
assert.equal(first.ok, true);
assert.equal(first.newItems, 4);
assert.equal(first.heldItems, 1);
assert.equal(first.skippedOldItems, 2);
const highlights = db.prepare('SELECT * FROM story_highlights WHERE user_id=? ORDER BY source_position').all('char-a');
assert.equal(highlights.some((row) => row.instagram_highlight_id === 'hl-2025'), false, 'all-2025 highlight is absent');
const hl2026 = db.prepare("SELECT * FROM story_highlights WHERE user_id=? AND instagram_highlight_id='hl-2026'").get('char-a');
assert.ok(hl2026);
assert.equal(hl2026.title, 'New 2026');
assert.ok(hl2026.cover_key, 'cover saved');
const items2026 = db.prepare(`SELECT hi.*, s.created_at AS story_created, s.expires_at, s.media_type, s.audience, s.caption
  FROM story_highlight_items hi JOIN stories s ON s.id=hi.story_id WHERE hi.highlight_id=? ORDER BY hi.source_position`).all(hl2026.id);
assert.deepEqual(items2026.map((item) => item.instagram_item_id), ['new-1', 'new-2']);
assert.deepEqual(items2026.map((item) => item.source_date), ['2026-10-02T10:00:00.000Z', '2026-11-05T10:00:00.000Z']);
assert.equal(items2026[0].story_created, '2026-10-02T10:00:00.000Z', 'original story date saved, not fetch date');
assert.equal(items2026[1].media_type, 'VIDEO');
assert.equal(items2026[0].caption, null, 'AI highlight stories never copy Instagram captions');
assert.equal(items2026[0].audience, 'EVERYONE');
assert.ok(items2026.every((item) => item.expires_at <= NOW), 'highlight items do not show as active stories');
const hlMixed = db.prepare("SELECT * FROM story_highlights WHERE user_id=? AND instagram_highlight_id='hl-mixed'").get('char-a');
const mixedItems = db.prepare('SELECT * FROM story_highlight_items WHERE highlight_id=? ORDER BY source_position').all(hlMixed.id);
assert.deepEqual(mixedItems.map((item) => item.instagram_item_id), ['mixed-1', 'mixed-2'], 'mixed highlight keeps only 2026+ items');
assert.equal(hlMixed.title, 'Mixed');
const hlUnknown = db.prepare("SELECT * FROM story_highlights WHERE user_id=? AND instagram_highlight_id='hl-unknown'").get('char-a');
const unknownItem = db.prepare('SELECT hi.*, s.audience FROM story_highlight_items hi JOIN stories s ON s.id=hi.story_id WHERE hi.highlight_id=?').get(hlUnknown.id);
assert.equal(unknownItem.status, 'held');
assert.equal(unknownItem.source_date, null);
assert.equal(unknownItem.audience, 'HIDE', 'unknown date is never published');

// Check timestamps: last check = NOW, next = NOW + 10 hours, new count = 4.
const checked = db.prepare('SELECT * FROM ai_characters WHERE id=?').get('char-a');
assert.equal(checked.instagram_highlights_checked_at, NOW);
assert.equal(checked.instagram_highlights_next_at, plus(NOW, 10 * 60 * 60 * 1000));
assert.equal(checked.instagram_highlights_last_status, 'ok');
assert.equal(checked.instagram_highlights_last_new, 4);

// Admin payload: grouped data contains A character with preview items and Unknown date.
const folderPayload = await adminHighlightsPayload(new Request('https://example.test/api/admin/ai-characters/highlights'), env);
assert.equal(folderPayload.characters[0].name.slice(0, 1).toUpperCase(), 'A');
assert.equal(folderPayload.characters[0].last_new, 4);
const adminUnknown = folderPayload.characters[0].highlights.find((row) => row.title === 'No date');
assert.equal(adminUnknown.status, 'Unknown date');
assert.equal(adminUnknown.items[0].date_label, 'Unknown date');
assert.equal(adminUnknown.items[0].status, 'Unknown date');
const admin2026 = folderPayload.characters[0].highlights.find((row) => row.title === 'New 2026');
assert.equal(admin2026.item_count, 2);
assert.equal(admin2026.oldest_label, '2026-10-02');
assert.equal(admin2026.newest_label, '2026-11-05');
assert.ok(admin2026.items.every((item) => item.thumbnail_url && item.thumbnail_url.includes('/media/ai-character/highlights/')));

// 2. Re-fetch adds new 2026 items, removes missing Instagram items, no duplicates.
highlightRows = [
  ...baseRows(),
  storyRow({ highlightId: 'hl-2026', title: 'New 2026', cover: 'https://cdn.test/cover-2026.jpg', itemId: 'new-3', date: '2026-11-20T10:00:00.000Z', position: 3 }),
  storyRow({ highlightId: 'hl-new', title: 'Fresh highlight', cover: 'https://cdn.test/cover-new.jpg', itemId: 'fresh-1', date: '2026-11-25T10:00:00.000Z', trayPosition: 4 }),
].filter((row) => row.mediaId !== 'mixed-2');
const NOW2 = plus(NOW, 60 * 60 * 1000);
const second = await syncAiCharacterHighlights(env, character, NOW2, HttpError);
assert.equal(second.ok, true);
assert.equal(second.newItems, 2);
assert.equal(second.removedItems, 1);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlights WHERE user_id=? AND instagram_highlight_id='hl-new'").get('char-a').n, 1);
const third = await syncAiCharacterHighlights(env, character, plus(NOW2, 60 * 60 * 1000), HttpError);
assert.equal(third.newItems, 0, 'second check adds no duplicates');
const all2026 = db.prepare('SELECT instagram_item_id FROM story_highlight_items WHERE highlight_id=?').all(hl2026.id).map((row) => row.instagram_item_id);
assert.equal(new Set(all2026).size, all2026.length, 'no duplicate item IDs');
assert.deepEqual([...all2026].sort(), ['new-1', 'new-2', 'new-3']);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM story_highlight_items WHERE highlight_id=?').get(hlMixed.id).n, 1, 'removed Instagram item is removed');
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlights WHERE instagram_highlight_id='hl-2025'").get().n, 0);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM stories WHERE user_id=?').get('char-a').n, 6, '3 + 1 + 1 held + 1 fresh stories');

// 3. Paused character is skipped.
db.prepare('UPDATE ai_characters SET active=0 WHERE id=?').run('char-a');
const pausedDue = await syncDueAiCharacterHighlights(env, NOW2);
assert.equal(pausedDue.checked, 0);
const pausedResult = await syncAiCharacterHighlights(env, { ...character, active: 0 }, NOW2, HttpError);
assert.equal(pausedResult.skipped, true);
assert.equal(pausedResult.reason, 'paused');
db.prepare('UPDATE ai_characters SET active=1 WHERE id=?').run('char-a');

// 4. Manual "Check now" resets the 10-hour timer and records new count.
currentNow = plus(NOW2, 2 * 60 * 60 * 1000);
const checkResponse = await callRoute('POST', '/api/admin/ai-characters/char-a/highlights/check', {});
const checkBody = await checkResponse.json();
assert.equal(checkResponse.status, 200);
assert.equal(checkBody.ok, true);
assert.equal(checkBody.nextCheckAt, plus(currentNow, 10 * 60 * 60 * 1000));
const afterManual = db.prepare('SELECT * FROM ai_characters WHERE id=?').get('char-a');
assert.equal(afterManual.instagram_highlights_checked_at, currentNow);
assert.equal(afterManual.instagram_highlights_next_at, plus(currentNow, 10 * 60 * 60 * 1000));

// 5. Admin routes: list, pause, delete item (blocklist), delete highlight (blocklist).
const listResponse = await callRoute('GET', '/api/admin/ai-characters/highlights');
const listBody = await listResponse.json();
assert.equal(listResponse.status, 200);
const adminChar = listBody.characters.find((row) => row.id === 'char-a');
assert.equal(adminChar.highlights.length, 4);
const fresh = adminChar.highlights.find((row) => row.title === 'Fresh highlight');
assert.ok(fresh);
const pauseResponse = await callRoute('PATCH', `/api/admin/ai-characters/highlights/${fresh.id}`, { paused: true });
assert.equal(pauseResponse.status, 200);
assert.equal(db.prepare('SELECT paused FROM story_highlights WHERE id=?').get(fresh.id).paused, 1);
const itemToDelete = adminChar.highlights.find((row) => row.title === 'New 2026').items.find((item) => item.instagram_item_id === 'new-1');
const deleteItem = await callRoute('DELETE', `/api/admin/ai-characters/highlights/${hl2026.id}/items/${encodeURIComponent(itemToDelete.story_id)}`);
assert.equal(deleteItem.status, 200);
assert.ok(db.prepare("SELECT 1 AS ok FROM ai_highlight_blocklist WHERE character_id='char-a' AND instagram_highlight_id='hl-2026' AND instagram_item_id='new-1'").get());
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlight_items WHERE highlight_id=? AND instagram_item_id='new-1'").get(hl2026.id).n, 0);
const deleteHighlight = await callRoute('DELETE', `/api/admin/ai-characters/highlights/${fresh.id}`);
assert.equal(deleteHighlight.status, 200);
assert.ok(db.prepare("SELECT 1 AS ok FROM ai_highlight_blocklist WHERE character_id='char-a' AND instagram_highlight_id='hl-new' AND instagram_item_id=''").get());
// Re-fetch: deleted item and deleted highlight never return.
currentNow = plus(currentNow, 60 * 1000);
const refetch = await callRoute('POST', '/api/admin/ai-characters/char-a/highlights/check', {});
const refetchBody = await refetch.json();
assert.equal(refetch.status, 200);
assert.equal(refetchBody.newItems, 0, 'admin-deleted item/highlight are not re-added');
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlights WHERE instagram_highlight_id='hl-new'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlight_items WHERE instagram_item_id='new-1'").get().n, 0);

// 6. Failure: error logged, backoff retry scheduled, next successful 10h check still runs.
failNextApify = true;
const failed = await callRoute('POST', '/api/admin/ai-characters/char-a/highlights/check', {});
const failedBody = await failed.json();
assert.equal(failed.status, 502);
assert.match(failedBody.error.message, /500/);
const afterFail = db.prepare('SELECT * FROM ai_characters WHERE id=?').get('char-a');
assert.equal(afterFail.instagram_highlights_last_status, 'failed');
assert.match(afterFail.instagram_highlights_last_error, /500/);
assert.equal(afterFail.instagram_highlights_fail_count, 1);
assert.equal(afterFail.instagram_highlights_last_new, 0);
assert.ok(afterFail.instagram_highlights_next_at > afterFail.instagram_highlights_checked_at);
assert.ok(afterFail.instagram_highlights_next_at < plus(afterFail.instagram_highlights_checked_at, 10 * 60 * 60 * 1000), 'failed check retries with backoff');
currentNow = plus(afterFail.instagram_highlights_next_at, 1000);
const recovered = await callRoute('POST', '/api/admin/ai-characters/char-a/highlights/check', {});
const recoveredBody = await recovered.json();
assert.equal(recovered.status, 200);
assert.equal(recoveredBody.ok, true);
assert.equal(recoveredBody.nextCheckAt, plus(currentNow, 10 * 60 * 60 * 1000));
const afterRecover = db.prepare('SELECT * FROM ai_characters WHERE id=?').get('char-a');
assert.equal(afterRecover.instagram_highlights_last_status, 'ok');
assert.equal(afterRecover.instagram_highlights_fail_count, 0);
assert.equal(afterRecover.instagram_highlights_last_error, null);

// 7. Staggered periodic job: only one due character per tick.
db.prepare('UPDATE ai_characters SET instagram_highlights_next_at=? WHERE id=?').run(currentNow, 'char-a');
db.prepare(`INSERT INTO ai_characters (id, handle, name, bio, created_at, active, instagram_username, instagram_highlights_next_at)
  VALUES ('char-b','bea','Bea','Second',?,1,'bea.test',?)`).run(NOW, plus(currentNow, 60 * 60 * 1000));
const due = await syncDueAiCharacterHighlights(env, currentNow);
assert.equal(due.checked, 1, 'one due character per tick staggers provider calls');
assert.equal(due.results[0].characterId, 'char-a');

// 8. Existing Esogram highlights with pre-2026 items are cleaned; empty highlight deleted.
const insertLegacyStory = db.prepare(`INSERT INTO stories
  (id, user_id, media_key, created_at, expires_at, media_type, audience, save_to_archive, is_highlighted, highlight_id)
  VALUES (?, 'char-a', ?, ?, ?, 'IMAGE', 'EVERYONE', 0, 1, ?)`);
const insertLegacyItem = db.prepare(`INSERT INTO story_highlight_items
  (highlight_id, story_id, created_at, source_date, source_position, status) VALUES (?, ?, ?, ?, ?, 'active')`);
db.prepare(`INSERT INTO story_highlights (id, user_id, title, created_at, source_position)
  VALUES ('legacy-empty','char-a','Legacy old',?,10)`).run(NOW);
insertLegacyStory.run('legacy-story-1', 'ai-character/legacy1.jpg', '2025-05-01T00:00:00.000Z', '2025-05-02T00:00:00.000Z', 'legacy-empty');
insertLegacyItem.run('legacy-empty', 'legacy-story-1', NOW, '2025-05-01T00:00:00.000Z', 1);
db.prepare(`INSERT INTO story_highlights (id, user_id, title, created_at, source_position)
  VALUES ('legacy-mixed','char-a','Legacy mixed',?,11)`).run(NOW);
insertLegacyStory.run('legacy-story-old', 'ai-character/legacy-old.jpg', '2025-04-01T00:00:00.000Z', '2025-04-02T00:00:00.000Z', 'legacy-mixed');
insertLegacyItem.run('legacy-mixed', 'legacy-story-old', NOW, '2025-04-01T00:00:00.000Z', 1);
insertLegacyStory.run('legacy-story-new', 'ai-character/legacy-new.jpg', '2026-10-15T00:00:00.000Z', '2026-10-16T00:00:00.000Z', 'legacy-mixed');
insertLegacyItem.run('legacy-mixed', 'legacy-story-new', NOW, '2026-10-15T00:00:00.000Z', 2);
const purged = await purgePreCutoffAiHighlights(env, plus(currentNow, 5000));
assert.equal(purged.removed, 2);
assert.equal(purged.deletedHighlights, 1);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlights WHERE id='legacy-empty'").get().n, 0, 'empty highlight deleted');
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM stories WHERE id='legacy-story-1'").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlights WHERE id='legacy-mixed'").get().n, 1, 'mixed legacy highlight stays');
assert.deepEqual(db.prepare("SELECT story_id FROM story_highlight_items WHERE highlight_id='legacy-mixed'").all().map((row) => row.story_id), ['legacy-story-new']);
const afterPurge = db.prepare('SELECT instagram_highlights_removed_pre2026 FROM ai_characters WHERE id=?').get('char-a');
assert.ok(afterPurge.instagram_highlights_removed_pre2026 >= 2, 'removed count is stored and reported');
const report = await adminHighlightsPayload(new Request('https://example.test/api/admin/ai-characters/highlights'), env);
assert.ok(report.removed_pre_2026 >= 2);
assert.equal(report.characters.find((row) => row.id === 'char-a').highlights.some((row) => row.title === 'Legacy mixed' && row.item_count === 1), true);

// 9. New/activated character fetches highlights immediately without a manual button.
highlightRows = [
  storyRow({ highlightId: 'bea-hl', title: 'Bea 2026', cover: 'https://cdn.test/bea-cover.jpg', itemId: 'bea-1', date: '2026-11-30T00:00:00.000Z' }),
];
const connectResponse = await callRoute('POST', '/api/admin/ai-characters/char-b/instagram', {
  profileUrl: 'https://instagram.com/bea.test', ownershipConfirmed: true,
});
assert.equal(connectResponse.status, 200);
const beaHighlight = db.prepare("SELECT * FROM story_highlights WHERE user_id='char-b' AND instagram_highlight_id='bea-hl'").get();
assert.ok(beaHighlight, 'connected character auto-fetched highlights immediately');
const beaRow = db.prepare("SELECT * FROM ai_characters WHERE id='char-b'").get();
assert.equal(beaRow.instagram_highlights_checked_at, currentNow);
assert.equal(beaRow.instagram_highlights_next_at, plus(currentNow, HIGHLIGHT_CHECK_INTERVAL_MS));

// Activation of a new character also triggers the first fetch.
db.prepare(`INSERT INTO ai_characters (id, handle, name, bio, created_at, active, instagram_username)
  VALUES ('char-c','cora','Cora','Third',?,0,'cora.test')`).run(NOW);
const activateResponse = await callRoute('PATCH', '/api/admin/ai-characters/char-c', { active: true });
assert.equal(activateResponse.status, 200);
const cora = db.prepare("SELECT * FROM ai_characters WHERE id='char-c'").get();
assert.equal(cora.instagram_highlights_checked_at, currentNow);
assert.equal(cora.instagram_highlights_next_at, plus(currentNow, HIGHLIGHT_CHECK_INTERVAL_MS));
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_highlights WHERE user_id='char-c' AND instagram_highlight_id='bea-hl'").get().n, 1);
assert.equal(calls.highlights > 0, true);

globalThis.fetch = originalFetch;
console.log('Instagram highlights date rule, admin routes, scheduling and cleanup tests passed');
