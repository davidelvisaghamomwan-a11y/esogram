import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Run the actual story handlers against SQLite with synthetic identities. Only
// authentication and unrelated provider imports are replaced in this harness.
let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
source = source.replace(/^import .*?;\n/gm, '');
source = `const AI_CHARACTER_SCHEMA=[],AUTO_MUSIC_SCHEMA=[],aiCharacterRoutes=()=>[],d1AdminRoutes=()=>[],r2AdminRoutes=()=>[],OPEN_LUT_SOURCES={},AR_ENGINE_FILES={},AR_EFFECTS=[],AR_EFFECT_CATEGORIES=[],arEffectManifest=()=>null,arEffectThumbnailSvg=()=>'',ensureAiCharacterPhotoColumns=()=>{},liveAiMediaKeys=()=>[],publishDueAiCharacterPosts=async()=>{},runAiCharacterSocialActivity=async()=>{},syncConnectedAiCharacters=async()=>{},refreshAiCharacterStories=async()=>{},purgePreCutoffAiHighlights=async()=>{},syncDueAiCharacterHighlights=async()=>{},queueAiCommentReply=async()=>{},bindAiFollowAdmin=()=>{},ensurePostAudio=async()=>{},pruneAutoMusic=async()=>{},readAutoMusicDismissal=async()=>null,recommendAutoMusic=async()=>({tracks:[]}),saveAutoMusicDismissal=async()=>{},hasReusableEdits=()=>false,parseReusableEditorTemplate=()=>null,sanitizeHiddenWords=(value)=>Array.isArray(value)?value:[],containsHiddenWord=()=>false,combineModerationDecisions=()=>({recommendedAction:'allow',category:'none',severity:'none',confidence:1,detected:false,explanation:'',signals:[],provider:'local'}),createCommentModerationPipeline=()=>({screenText:async()=>({decision:'clean',category:'safe',score:0}),screen:(f)=>f}),screenCommentText=async()=>({decision:'clean',category:'safe',score:0}),moderationCategoryLabel=()=>'',deleteRankingUserData=async()=>{},buildTasteVector=()=>({}),collaborativeCandidateIds=()=>[],collaborativePostScores=()=>({}),fallbackReelIntelligence=()=>({}),parseReelIntelligenceResponse=()=>({}),rankTasteNeighbors=()=>[],buildReelIntelligencePrompt=()=>'',createAdRewardSession=()=>{},getAdRewardSession=()=>{},cancelAdRewardSession=()=>{},adMobRewardSsv=()=>{},getAdminAiCreditBudget=()=>{};const createCoinCheckout=()=>{},createAdvertiserCheckout=()=>{},createSubscriptionCheckout=()=>{},createSubscriptionPortal=()=>{},getSubscriptionStatus=()=>{},subscriptionReturn=()=>{},handleStripeWebhook=()=>{},checkoutReturn=()=>{},checkoutCancel=()=>{},createCreatorPayoutOnboarding=()=>{},creatorPayoutStatus=()=>{},creatorPayoutReturn=()=>{},scanMediaWithSightengine=()=>{},classifySightengineResult=()=>{};const ensureRankingSchema=async()=>{},recordRankingSignal=async()=>{},getRankingProfile=async()=>({topics:[],blockedTopics:[],blockedCreators:[],topicScores:{},creatorScores:{},blockedTopicSet:new Set(),blockedCreatorSet:new Set(),onboarding:null,coldStart:false}),resetRankingPreferences=async()=>({}),removeRankingTopic=async()=>({}),rankHomeRows=()=>({rows:[],next:null,debug:[]}),rankReels=()=>({rows:[],next:null,debug:[]}),rankExploreRows=()=>[],rankSuggestedPeople=()=>[],scoreCandidate=()=>({score:0,breakdown:{}}),topicsFromPost=()=>[],isCarouselPost=()=>false,saveOnboarding=async()=>({}),saveLocale=async()=>({}),rankColdStartHome=()=>({rows:[],next:null,debug:[]}),rankColdStartReels=()=>({rows:[],next:null,debug:[]}),rankColdStartExplore=()=>[],INTEREST_CATEGORIES=[],normalizeInterests=()=>[],rowMatchesLocation=()=>false,detectLanguage=()=>'';\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request, env) {
  const id = request.headers.get('x-test-user');
  return id ? one(env, 'SELECT * FROM users WHERE id = ?', id) : null;
}\n` + source.slice(end);
source += '\nexport { home, storyFeed, storyById, storiesByUser, serveMedia, markStorySeen, storyViewers, reactStory, storyReply, threadMessages, markThreadRead, reshareArchivedStory, storyPollVote, storyQuestionAnswer, storySlider, setStoryAudienceMember, createStory, listHighlights, listStoryArchive, listRequestedStoryArchive, archiveExpiredStories, createHighlight, getHighlight, updateHighlight, deleteHighlight };\n';
const handlers = await import(`data:text/javascript;base64,${Buffer.from(('import { COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue, characterCount, hashtagPattern, mentionsIn } from ' + JSON.stringify(new URL('../lib/textLimits.js', import.meta.url).href) + ';\n') + source).toString('base64')}`);
const nowIso = new Date().toISOString();
const laterIso = new Date(Date.now() + 86_400_000).toISOString();
const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, is_private INTEGER, deactivated_at TEXT, deletion_requested_at TEXT, avatar_key TEXT, is_verified INTEGER);
  CREATE TABLE stories (id TEXT PRIMARY KEY, user_id TEXT, audience TEXT, media_key TEXT, media_type TEXT, created_at TEXT, expires_at TEXT, moderation_status TEXT, poster_key TEXT, duration INTEGER, filter_id TEXT, filter_intensity REAL, photo_scale REAL, photo_x REAL, photo_y REAL, video_volume REAL DEFAULT 1, music_volume REAL DEFAULT 1, music_muted INTEGER DEFAULT 0, music_track_id TEXT, music_start_at REAL, music_duration REAL, music_title TEXT, music_artist TEXT, music_cover_url TEXT, background_color TEXT, stickers TEXT, text_layers TEXT, drawings TEXT, link_url TEXT, caption TEXT, save_to_archive INTEGER DEFAULT 1, is_highlighted INTEGER DEFAULT 0, highlight_id TEXT, shared_story_id TEXT, allow_reshare INTEGER DEFAULT 0);
  CREATE TABLE story_mentions (story_id TEXT, user_id TEXT, PRIMARY KEY(story_id, user_id));
  CREATE TABLE story_archive (story_id TEXT PRIMARY KEY, user_id TEXT, media_key TEXT, created_at TEXT, archived_at TEXT, is_archived INTEGER);
  CREATE TABLE story_highlights (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, cover_key TEXT, created_at TEXT, paused INTEGER NOT NULL DEFAULT 0, source_position INTEGER, instagram_highlight_id TEXT, instagram_username TEXT, source TEXT, last_synced_at TEXT);
  CREATE TABLE story_highlight_items (highlight_id TEXT, story_id TEXT, created_at TEXT, instagram_item_id TEXT, source_date TEXT, source_position INTEGER, status TEXT);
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
  CREATE TABLE messages (id TEXT PRIMARY KEY, thread_id TEXT, sender_id TEXT, body TEXT, media_key TEXT, created_at TEXT, kind TEXT, duration_ms INTEGER, story_id TEXT, story_action TEXT, story_highlight_id TEXT, story_thumb_key TEXT);
  CREATE TABLE message_reads (message_id TEXT, user_id TEXT, read_at TEXT, PRIMARY KEY(message_id,user_id));
  CREATE TABLE private_message_reads (message_id TEXT, user_id TEXT, PRIMARY KEY(message_id,user_id));
  CREATE TABLE message_deletions (message_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (message_id, user_id));
  CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, actor_id TEXT, type TEXT, post_id TEXT, created_at TEXT, thread_id TEXT, read_at TEXT);
  CREATE TABLE push_tokens (user_id TEXT, token TEXT, session_id TEXT);
  CREATE TABLE auth_sessions (id TEXT, revoked_at TEXT, last_active_at TEXT);
  CREATE TABLE message_requests (id TEXT PRIMARY KEY, thread_id TEXT, from_id TEXT, to_id TEXT, text TEXT, status TEXT, created_at TEXT, UNIQUE(thread_id, to_id));
  INSERT INTO users VALUES ('owner', 'owner', 0, NULL, NULL, NULL, 1), ('friend', 'friend', 0, NULL, NULL, NULL, 0), ('other', 'other', 0, NULL, NULL, NULL, 0);
  INSERT INTO stories (id, user_id, audience, media_key, media_type, created_at, expires_at, moderation_status) VALUES ('close', 'owner', 'CLOSE_FRIENDS', 'story/owner/one.jpg', 'IMAGE', '${nowIso}', '${laterIso}', 'approved');
  INSERT INTO story_highlights (id, user_id, title, cover_key, created_at) VALUES ('highlight', 'owner', 'Friends', 'story/owner/one.jpg', '2026-01-01');
  INSERT INTO story_highlight_items (highlight_id, story_id, created_at) VALUES ('highlight', 'close', '2026-01-01');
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
const data = async (response) => response.json();
assert.deepEqual((await data(await handlers.home(request('other'), env))).stories, []);
const [homeStory] = (await data(await handlers.home(request('friend'), env))).stories;
assert.equal(homeStory.audience, 'CLOSE_FRIENDS');
assert.equal(homeStory.visibility_verified, true);
assert.equal(homeStory.is_verified, 1);
assert.equal((await data(await handlers.storyFeed(request('other'), env))).stories.length, 0);
assert.equal((await data(await handlers.listHighlights(request('other'), env, { userId: 'owner' }))).highlights.length, 0);
assert.deepEqual((await data(await handlers.listHighlights(request('friend'), env, { userId: 'owner' }))).highlights[0].story_ids, ['close']);
assert.equal((await data(await handlers.storyFeed(request('friend'), env))).stories[0].visibility_verified, true);
assert.equal((await data(await handlers.storiesByUser(request('other'), env, { username: 'owner' }))).length, 0);
assert.equal((await handlers.serveMedia(request('other'), env, { key: 'story/owner/one.jpg' })).status, 404);
assert.equal((await handlers.serveMedia(request('friend'), env, { key: 'story/owner/one.jpg' })).status, 200);
await handlers.markStorySeen(request('owner', 'POST'), env, { id: 'close' });
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM story_views').get().count, 0);
await handlers.markStorySeen(request('friend', 'POST'), env, { id: 'close' });
await handlers.markStorySeen(request('friend', 'POST'), env, { id: 'close' });
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM story_views').get().count, 1);
await assert.rejects(() => handlers.storyViewers(request('friend'), env, { id: 'close' }), (error) => error.status === 403);
// A reply must use a private two-person thread, never an existing group.
db.exec("INSERT INTO threads VALUES ('group', '2026-01-01'); INSERT INTO thread_members VALUES ('group','owner'),('group','friend'),('group','other')");
const reply = await data(await handlers.storyReply(request('friend', 'POST', { text: 'Lovely!' }), env, { id: 'close' }));
assert.notEqual(reply.thread_id, 'group');
const replyRows = await data(await handlers.threadMessages(request('owner'), env, { id: reply.thread_id }));
assert.equal(replyRows[0].kind, 'story_reply');
assert.equal(replyRows[0].story_id, 'close');
assert.equal(replyRows[0].body, 'Lovely!');
await assert.rejects(() => handlers.threadMessages(request('other'), env, { id: reply.thread_id }), (error) => error.status === 403);
await assert.rejects(() => handlers.markThreadRead(request('other', 'POST', { messageIds: [replyRows[0].id] }), env, { id: reply.thread_id }), (error) => error.status === 403);
await handlers.markThreadRead(request('owner', 'POST', { messageIds: [replyRows[0].id] }), env, { id: reply.thread_id });
assert.equal((await data(await handlers.threadMessages(request('friend'), env, { id: reply.thread_id })))[0].seen, true);
db.exec("INSERT INTO user_settings VALUES ('owner','readReceipts','false','2026-01-01')");
assert.equal((await data(await handlers.threadMessages(request('friend'), env, { id: reply.thread_id })))[0].seen, false);
const nextReply = await data(await handlers.storyReply(request('friend', 'POST', { text: 'Another reply' }), env, { id: 'close' }));
const unread = (await data(await handlers.threadMessages(request('owner'), env, { id: nextReply.thread_id }))).find((row) => row.body === 'Another reply');
await handlers.markThreadRead(request('owner', 'POST', { messageIds: [unread.id] }), env, { id: nextReply.thread_id });
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM message_reads WHERE message_id=?').get(unread.id).count, 0);
for (const fn of [handlers.markStorySeen, handlers.reactStory, handlers.storyReply, handlers.storyPollVote, handlers.storyQuestionAnswer, handlers.storySlider]) {
  await assert.rejects(() => fn(request('other', 'POST', { text: 'test', optionIndex: 0 }), env, { id: 'close' }), (error) => error.status === 404);
}
await handlers.setStoryAudienceMember(request('owner', 'DELETE'), env, { list: 'close-friends', username: 'friend' }, false);
assert.equal((await data(await handlers.storyFeed(request('friend'), env))).stories.length, 0);
assert.equal((await handlers.serveMedia(request('friend'), env, { key: 'story/owner/one.jpg' })).status, 404);
assert.equal((await data(await handlers.storyFeed(request('owner'), env))).stories.length, 1);
await assert.rejects(() => handlers.setStoryAudienceMember(request('owner', 'POST'), env, { list: 'close-friends', username: 'friend' }, true), (error) => error.status === 403);
db.exec("INSERT INTO follows VALUES ('owner', 'friend')");
await handlers.setStoryAudienceMember(request('owner', 'POST'), env, { list: 'close-friends', username: 'friend' }, true);
assert.equal((await data(await handlers.storyFeed(request('friend'), env))).stories.length, 1);
await handlers.setStoryAudienceMember(request('owner', 'POST'), env, { list: 'hidden', username: 'friend' }, true);
assert.equal((await data(await handlers.storyFeed(request('friend'), env))).stories.length, 0);
await handlers.setStoryAudienceMember(request('owner', 'DELETE'), env, { list: 'hidden', username: 'friend' }, false);
assert.equal((await data(await handlers.storyFeed(request('friend'), env))).stories.length, 1);
const drawing = [{ color: '#fff', points: [{ x: 1, y: 2 }] }];
const locationSticker = { id: 'location-1', type: 'location', locationId: 'park', name: 'Central Park', address: 'New York', latitude: 40.78, longitude: -73.96, x: 0.31, y: 0.42, scale: 1.4, style: 'gradient' };
const created = await data(await handlers.createStory(request('owner', 'POST', { media_type: 'TEXT', caption: 'Hello', drawings: drawing, stickers: [locationSticker] }), env));
assert.deepEqual(created.story.stickers, [locationSticker]);
const storedStory = db.prepare('SELECT stickers, created_at, expires_at FROM stories WHERE id = ?').get(created.id);
assert.deepEqual(JSON.parse(storedStory.stickers), [locationSticker]);
assert.equal(new Date(storedStory.expires_at).getTime() - new Date(storedStory.created_at).getTime(), 86400000);
assert.deepEqual(JSON.parse(db.prepare('SELECT drawings FROM stories WHERE id = ?').get(created.id).drawings), drawing);
await assert.rejects(() => handlers.createStory(request('owner', 'POST', { media_type: 'TEXT', caption: 'Hello', drawings: ['x'.repeat(500001)] }), env), (error) => error.status === 413);
await assert.rejects(() => handlers.createStory(request('owner', 'POST', {
  media_type: 'TEXT', text_layers: [{ text: '👨‍👩‍👧‍👦'.repeat(2201) }],
}), env), { code: 'story_text_too_long' });
await assert.rejects(() => handlers.createStory(request('owner', 'POST', {
  media_type: 'TEXT', text_layers: [{ text: Array.from({ length: 20 }, (_, index) => `@user${index}`).join(' ') }],
  stickers: [{ type: 'mention', username: 'extra' }],
}), env), { code: 'too_many_mentions' });
const framed = await data(await handlers.createStory(request('owner', 'POST', {
  media_type: 'IMAGE', media_key: 'story/owner/framed.jpg', photo_scale: 1.8, photo_x: 0.2, photo_y: -0.3, duration: 15,
  text_layers: [{ id: 'moved', text: 'Story text', x: 0.3, y: 0.6, color: '#FF3040', size: 38, font: 'italic', background: true, alignment: 'right', animated: true }],
  music: { trackId: 'audio-track', title: 'Fixture audio', startAt: 4, duration: 15 },
}), env));
assert.equal(framed.story.photo_scale, 1.8);
assert.equal(framed.story.photo_x, 0.2);
assert.equal(framed.story.photo_y, -0.3);
const framedInFeed = (await data(await handlers.storyFeed(request('owner'), env))).stories.find((story) => story.id === framed.id);
assert.equal(framedInFeed.photo_scale, 1.8);
assert.equal(framedInFeed.photo_x, 0.2);
assert.equal(framedInFeed.photo_y, -0.3);
assert.equal(framedInFeed.text_layers[0].x, 0.3);
assert.deepEqual(framedInFeed.text_layers[0], { id: 'moved', text: 'Story text', x: 0.3, y: 0.6, color: '#FF3040', size: 38, font: 'italic', background: true, alignment: 'right', animated: true });
assert.equal(framedInFeed.music.trackId, 'audio-track');
assert.equal(framedInFeed.music.startAt, 4);
assert.equal(framedInFeed.music.duration, 15, 'photo story keeps the selected music clip length');
assert.equal(framedInFeed.duration, 15, 'photo story holds for the selected music clip');
assert.equal(created.story.photo_scale, null);
db.exec(`UPDATE stories SET expires_at = '2000-01-01', poster_key = 'story/owner/poster.jpg' WHERE id = 'close'`);
const highlightParams = { userId: 'owner', id: 'highlight' };
assert.ok(!(await data(await handlers.storyFeed(request('friend'), env))).stories.some((story) => story.id === 'close'));
assert.deepEqual((await data(await handlers.getHighlight(request('friend'), env, highlightParams))).stories.map((story) => story.id), ['close']);
await assert.rejects(() => handlers.getHighlight(request('other'), env, highlightParams), (error) => error.status === 404);
for (const key of ['story/owner/one.jpg', 'story/owner/poster.jpg']) {
  assert.equal((await handlers.serveMedia(request('friend'), env, { key })).status, 200);
  assert.equal((await handlers.serveMedia(request('other'), env, { key })).status, 404);
}
const archive = await data(await handlers.listStoryArchive(request('owner'), env));
assert.deepEqual(archive.stories.map((story) => story.id), ['close']);
await handlers.archiveExpiredStories(env);
await handlers.archiveExpiredStories(env);
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM story_archive WHERE story_id=?').get('close').count, 1);
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM stories WHERE id=?').get('close').count, 1, 'highlights retain their canonical story');
const wrongArchive = new Request('https://local.test/api/archive?userId=owner', { headers: { 'x-test-user': 'friend' } });
await assert.rejects(() => handlers.listRequestedStoryArchive(wrongArchive, env), (error) => error.status === 403);
assert.deepEqual((await data(await handlers.listStoryArchive(request('friend'), env))).stories, []);
await assert.rejects(() => handlers.listStoryArchive(request(null), env), (error) => error.status === 401);
const expiredReply = await data(await handlers.threadMessages(request('owner'), env, { id: reply.thread_id }));
assert.equal(expiredReply[0].story_id, null);
assert.equal(expiredReply[0].story_thumbnail, null);
await assert.rejects(() => handlers.reshareArchivedStory(request('friend', 'POST'), env, { id: 'close' }), (error) => error.status === 404);
db.exec("UPDATE stories SET shared_story_id='somebody-elses-story' WHERE id='close'");
await assert.rejects(() => handlers.reshareArchivedStory(request('owner', 'POST'), env, { id: 'close' }), (error) => error.status === 403);
db.exec("UPDATE stories SET shared_story_id=NULL WHERE id='close'");
const reshared = await data(await handlers.reshareArchivedStory(request('owner', 'POST'), env, { id: 'close' }));
const newStory = db.prepare('SELECT * FROM stories WHERE id=?').get(reshared.id);
assert.equal(newStory.audience, 'CLOSE_FRIENDS');
assert.ok(newStory.expires_at > new Date().toISOString());
assert.notEqual(newStory.media_key, 'story/owner/one.jpg');
assert.ok(copiedFiles.includes(newStory.media_key));
assert.equal((await data(await handlers.storyFeed(request('other'), env))).stories.some((story) => story.id === reshared.id), false);
await assert.rejects(() => handlers.createHighlight(request('other', 'POST', { title: 'Oops', storyIds: ['close'] }), env), (error) => error.status === 400);
await assert.rejects(() => handlers.createHighlight(request('owner', 'POST', { title: 'Oops', storyIds: ['close'], coverKey: 'post/other/cover.jpg' }), env), (error) => error.status === 400);
const saved = await data(await handlers.createHighlight(request('owner', 'POST', { title: 'New', storyIds: [created.id, 'close'] }), env));
await assert.rejects(() => handlers.updateHighlight(request('owner', 'PATCH', { title: 'Bad', storyIds: [created.id], coverStoryId: 'close' }), env, saved), (error) => error.status === 400);
assert.equal(db.prepare('SELECT title FROM story_highlights WHERE id=?').get(saved.id).title, 'New');
await handlers.updateHighlight(request('owner', 'PATCH', { title: 'Edited', storyIds: ['close', framed.id], coverStoryId: framed.id }), env, saved);
assert.equal(db.prepare('SELECT cover_key FROM story_highlights WHERE id=?').get(saved.id).cover_key, 'story/owner/framed.jpg');
assert.equal(db.prepare('SELECT is_highlighted FROM stories WHERE id=?').get(created.id).is_highlighted, 0);
assert.equal(db.prepare('SELECT is_highlighted FROM stories WHERE id=?').get('close').is_highlighted, 1);
await handlers.updateHighlight(request('owner', 'PATCH', { title: 'New', storyIds: [created.id, 'close'] }), env, saved);
await assert.rejects(() => handlers.updateHighlight(request('friend', 'PATCH', { title: 'Renamed' }), env, saved), (error) => error.status === 404);
await handlers.updateHighlight(request('owner', 'PATCH', { title: 'Renamed' }), env, saved);
const mixed = await data(await handlers.getHighlight(request('other'), env, { userId: 'owner', id: saved.id }));
assert.equal(mixed.title, 'Renamed');
assert.deepEqual(mixed.stories.map((story) => story.id), [created.id]);
await assert.rejects(() => handlers.deleteHighlight(request('friend', 'DELETE'), env, saved), (error) => error.status === 404);
await handlers.deleteHighlight(request('owner', 'DELETE'), env, highlightParams);
assert.equal((await handlers.serveMedia(request('friend'), env, { key: 'story/owner/one.jpg' })).status, 200);
await handlers.deleteHighlight(request('owner', 'DELETE'), env, saved);
assert.equal((await handlers.serveMedia(request('friend'), env, { key: 'story/owner/one.jpg' })).status, 404);
assert.equal((await handlers.serveMedia(request('owner'), env, { key: 'story/owner/one.jpg' })).status, 200);
db.exec("UPDATE stories SET save_to_archive = 0 WHERE id = 'close'");
assert.deepEqual((await data(await handlers.listStoryArchive(request('owner'), env))).stories, []);
assert.equal((await handlers.serveMedia(request('owner'), env, { key: 'story/owner/one.jpg' })).status, 404);
console.log('Story worker privacy and highlight lifecycle checks passed');
