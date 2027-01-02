import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Run the actual story handlers against SQLite with synthetic identities. Only
// authentication and unrelated provider imports are replaced in this harness.
let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
source = source.replace(/^import .*?;\n/gm, '');
source = `const AI_CHARACTER_SCHEMA=[],aiCharacterRoutes=()=>[],ensureAiCharacterPhotoColumns=()=>{};const createCoinCheckout=()=>{},createAdvertiserCheckout=()=>{},createSubscriptionCheckout=()=>{},createSubscriptionPortal=()=>{},getSubscriptionStatus=()=>{},subscriptionReturn=()=>{},handleStripeWebhook=()=>{},checkoutReturn=()=>{},checkoutCancel=()=>{},createCreatorPayoutOnboarding=()=>{},creatorPayoutStatus=()=>{},creatorPayoutReturn=()=>{},scanMediaWithSightengine=()=>{},classifySightengineResult=()=>{};\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request, env) {
  const id = request.headers.get('x-test-user');
  return id ? one(env, 'SELECT * FROM users WHERE id = ?', id) : null;
}\n` + source.slice(end);
source = source.replace(/async function notify\(request, env, userId, actorId, type, postId = null, extra = \{\}\) \{[\s\S]*?\n\}/, 'async function notify() {}');
source += '\nexport { ROUTES, createThread, sendMessage, home, storyFeed, storiesByUser, serveMedia, markStorySeen, storyViewers, reactStory, storyReply, threadMessages, markThreadRead, reshareArchivedStory, storyPollVote, storyQuestionAnswer, storySlider, setStoryAudienceMember, createStory, listHighlights, listStoryArchive, listRequestedStoryArchive, archiveExpiredStories, createHighlight, getHighlight, updateHighlight, deleteHighlight };\n';
const handlers = await import(`data:text/javascript;base64,${Buffer.from(('import { COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue, characterCount, hashtagPattern, mentionsIn } from ' + JSON.stringify(new URL('../lib/textLimits.js', import.meta.url).href) + ';\n') + source).toString('base64')}`);
const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, is_private INTEGER, deactivated_at TEXT, deletion_requested_at TEXT, avatar_key TEXT, is_verified INTEGER);
  CREATE TABLE stories (id TEXT PRIMARY KEY, user_id TEXT, audience TEXT, media_key TEXT, media_type TEXT, created_at TEXT, expires_at TEXT, moderation_status TEXT, poster_key TEXT, duration INTEGER, filter_id TEXT, filter_intensity REAL, photo_scale REAL, photo_x REAL, photo_y REAL, video_volume REAL DEFAULT 1, music_volume REAL DEFAULT 1, music_muted INTEGER DEFAULT 0, music_from_database INTEGER NOT NULL DEFAULT 0, music_track_id TEXT, music_start_at REAL, music_duration REAL, music_title TEXT, music_artist TEXT, music_cover_url TEXT, background_color TEXT, stickers TEXT, text_layers TEXT, drawings TEXT, link_url TEXT, caption TEXT, save_to_archive INTEGER DEFAULT 1, is_highlighted INTEGER DEFAULT 0, highlight_id TEXT, shared_story_id TEXT, allow_reshare INTEGER DEFAULT 0);
  CREATE TABLE story_mentions (story_id TEXT, user_id TEXT, PRIMARY KEY(story_id, user_id));
  CREATE TABLE story_archive (story_id TEXT PRIMARY KEY, user_id TEXT, media_key TEXT, created_at TEXT, archived_at TEXT, is_archived INTEGER);
  CREATE TABLE story_highlights (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, cover_key TEXT, created_at TEXT);
  CREATE TABLE story_highlight_items (highlight_id TEXT, story_id TEXT, created_at TEXT);
  CREATE TABLE follows (follower_id TEXT, following_id TEXT);
  CREATE TABLE user_settings (user_id TEXT, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY(user_id, key));
  CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT);
  CREATE TABLE user_mutes (muter_id TEXT, muted_id TEXT, mute_posts INTEGER);
  CREATE TABLE story_views (story_id TEXT, viewer_id TEXT, seen_at TEXT, PRIMARY KEY(story_id, viewer_id));
  CREATE TABLE story_reactions (id TEXT, story_id TEXT, user_id TEXT, emoji TEXT, created_at TEXT);
  CREATE TABLE story_poll_votes (story_id TEXT, user_id TEXT, option_index INTEGER, created_at TEXT, PRIMARY KEY(story_id, user_id));
  CREATE TABLE story_question_answers (id TEXT, story_id TEXT, user_id TEXT, answer TEXT, created_at TEXT);
  CREATE TABLE threads (id TEXT PRIMARY KEY, created_at TEXT);
  CREATE TABLE thread_members (thread_id TEXT, user_id TEXT);
  CREATE TABLE messages (id TEXT PRIMARY KEY, thread_id TEXT, sender_id TEXT, body TEXT, media_key TEXT, created_at TEXT, kind TEXT, duration_ms INTEGER, story_id TEXT);
  CREATE TABLE message_reads (message_id TEXT, user_id TEXT, read_at TEXT, PRIMARY KEY(message_id,user_id));
  CREATE TABLE private_message_reads (message_id TEXT, user_id TEXT, PRIMARY KEY(message_id,user_id));
  CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, actor_id TEXT, type TEXT, post_id TEXT, created_at TEXT, thread_id TEXT, read_at TEXT);
  CREATE TABLE push_tokens (user_id TEXT, token TEXT, session_id TEXT);
  CREATE TABLE auth_sessions (id TEXT, revoked_at TEXT, last_active_at TEXT);
  CREATE TABLE message_requests (id TEXT PRIMARY KEY, thread_id TEXT, from_id TEXT, to_id TEXT, text TEXT, status TEXT, created_at TEXT, UNIQUE(thread_id, to_id));
  INSERT INTO users VALUES ('owner', 'owner', 0, NULL, NULL, NULL, 1), ('friend', 'friend', 0, NULL, NULL, NULL, 0), ('other', 'other', 0, NULL, NULL, NULL, 0);
  INSERT INTO stories (id, user_id, audience, media_key, media_type, created_at, expires_at, moderation_status) VALUES ('close', 'owner', 'CLOSE_FRIENDS', 'story/owner/one.jpg', 'IMAGE', '2026-01-01', '2099-01-01', 'approved');
  INSERT INTO story_highlights VALUES ('highlight', 'owner', 'Friends', 'story/owner/one.jpg', '2026-01-01');
  INSERT INTO story_highlight_items VALUES ('highlight', 'close', '2026-01-01');
  INSERT INTO user_settings VALUES ('owner', 'closeFriends', '["friend"]', '2026-01-01');
`);
const DB = {
  batch(statements) { return Promise.all(statements.map((statement) => statement.run())); },
  prepare(sql) {
    let params = [];
    return {
      bind(...values) { params = values; return this; },
      async first() { return db.prepare(sql).get(...params) ?? null; },
      async all() {
        // This fixture has no posts; execute the Home story query against SQLite.
        if (sql.includes('FROM posts p JOIN users u')) return { results: [] };
        return { results: db.prepare(sql).all(...params) };
      },
      async run() { const result = db.prepare(sql).run(...params); return { meta: { changes: Number(result.changes) } }; },
    };
  },
};
const copiedFiles = [];
const FILES = { head: async () => ({}), get: async () => ({ body: 'image', httpEtag: 'test', writeHttpMetadata: () => {} }), put: async (key) => { copiedFiles.push(key); }, delete: async () => {} };
const env = { DB, FILES };
const request = (id, method = 'GET', body) => new Request('https://local.test/api/stories/feed', {
  method, headers: { ...(id ? { 'x-test-user': id } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

db.exec("ALTER TABLE users ADD COLUMN display_name TEXT; ALTER TABLE users ADD COLUMN bio TEXT; ALTER TABLE users ADD COLUMN is_ai INTEGER DEFAULT 0");
db.exec("INSERT INTO follows (follower_id, following_id) VALUES ('friend','owner')");
let raceBlock = false;
FILES.head = async () => {
  if (raceBlock) { raceBlock = false; db.exec("INSERT INTO user_blocks VALUES ('friend','owner')"); }
  return { httpMetadata: { contentType: 'image/jpeg' } };
};
const thread = await (await handlers.createThread(request('owner', 'POST', { user_id: 'friend' }), env)).json();
const send = () => handlers.sendMessage(request('owner', 'POST', { kind: 'photo', media_key: 'message/owner/one.jpg' }), env, { id: thread.id });
assert.equal((await send()).status, 201);
for (const [blocker, blocked] of [['owner','friend'], ['friend','owner']]) {
  db.prepare('INSERT INTO user_blocks VALUES (?,?)').run(blocker, blocked);
  await assert.rejects(() => handlers.createThread(request('owner', 'POST', { user_id: 'friend' }), env), { status: 403 });
  await assert.rejects(send, { status: 403 });
  db.exec('DELETE FROM user_blocks');
}
raceBlock = true;
await assert.rejects(send, { status: 403 });
assert.equal(db.prepare('SELECT count(*) AS count FROM messages WHERE thread_id=?').get(thread.id).count, 1, 'a block during upload validation must stop insertion');
const capability = handlers.ROUTES.find(([method, pattern]) => method === 'GET' && pattern.test('/api/stories/privacy-capabilities'))[2];
assert.equal((await (await capability(request('owner'), env)).json()).photo_position, true);
db.exec('ALTER TABLE stories DROP COLUMN photo_x');
assert.equal((await (await capability(request('owner'), env)).json()).photo_position, false);
console.log('Story message block and capabilities checks passed');
