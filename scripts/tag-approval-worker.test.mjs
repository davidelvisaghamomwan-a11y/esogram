import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { AI_CHARACTER_SCHEMA as CHARACTER_SCHEMA, aiCharacterRoutes as characterRoutes, publishDueAiCharacterPosts } from '../worker/src/ai-characters.js';
import { RANKING_TABLES } from '../worker/src/ranking.js';

let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + "async function currentUser(request, env) { return one(env, 'SELECT * FROM users WHERE id=?', request.headers.get('x-test-user')); }\n" + source.slice(end);
const rankingUrl = JSON.stringify(new URL('../worker/src/ranking.js', import.meta.url).href);
source = `import { ensureRankingSchema, recordRankingSignal, getRankingProfile, resetRankingPreferences, removeRankingTopic, deleteRankingUserData, rankHomeRows, rankReels, rankExploreRows, rankSuggestedPeople, scoreCandidate, topicsFromPost, isCarouselPost, saveOnboarding, saveLocale, rankColdStartExplore, INTEREST_CATEGORIES, normalizeInterests, rowMatchesLocation, detectLanguage } from ${rankingUrl};\n` + 'const AI_CHARACTER_SCHEMA=[],aiCharacterRoutes=()=>[],d1AdminRoutes=()=>[],r2AdminRoutes=()=>[],AUTO_MUSIC_SCHEMA=[],queueAiCommentReply=async()=>{},sanitizeHiddenWords=(value)=>Array.isArray(value)?value:[],containsHiddenWord=()=>false,combineModerationDecisions=()=>({recommendedAction:"allow",category:"none",severity:"none",confidence:1,detected:false,explanation:"",signals:[],provider:"local"}),createCommentModerationPipeline=()=>({screenText:async()=>({decision:"clean",category:"safe",score:0}),screen:f=>f}),screenCommentText=async()=>({decision:"clean",category:"safe",score:0}),moderationCategoryLabel=()=>"",bindAiFollowAdmin=()=>{},ensurePostAudio=async()=>{},ensureAiCharacterPhotoColumns=async()=>{},publishDueAiCharacterPosts=async()=>{},runAiCharacterSocialActivity=async()=>{},syncConnectedAiCharacters=async()=>{},refreshAiCharacterStories=async()=>{},purgePreCutoffAiHighlights=async()=>{},syncDueAiCharacterHighlights=async()=>{},pruneAutoMusic=async()=>{},readAutoMusicDismissal=async()=>null,recommendAutoMusic=async()=>({tracks:[]}),saveAutoMusicDismissal=async()=>{},hasReusableEdits=()=>false,parseReusableEditorTemplate=()=>null,scanMediaWithSightengine=async()=>null,classifySightengineResult=()=>({decision:"clean",category:"safe",score:0}),createSubscriptionCheckout=()=>{},createSubscriptionPortal=()=>{},getSubscriptionStatus=()=>{},subscriptionReturn=()=>{},createCoinCheckout=()=>{},createAdvertiserCheckout=()=>{},handleStripeWebhook=()=>{},checkoutReturn=()=>{},checkoutCancel=()=>{},createCreatorPayoutOnboarding=()=>{},creatorPayoutStatus=()=>{},creatorPayoutReturn=()=>{},buildTasteVector=()=>({}),collaborativeCandidateIds=()=>[],collaborativePostScores=()=>({}),fallbackReelIntelligence=()=>({}),parseReelIntelligenceResponse=()=>({}),rankTasteNeighbors=()=>[],buildReelIntelligencePrompt=()=>"",OPEN_LUT_SOURCES={},AR_ENGINE_FILES={},AR_EFFECTS=[],AR_EFFECT_CATEGORIES=[],arEffectManifest=()=>null,arEffectThumbnailSvg=()=>"",createCreatorPayoutOnboardingReal=()=>{};\n' + source;
source += '\nexport { ROUTES, SCHEMA, tagSettings, saveSetting, createPost, updatePost, home, hashtagSuggestions, hashtagFeed, followHashtag, muteHashtag, followedHashtags, searchLocations, nearbyLocations, getLocation, locationPosts, createLocation, savedPlace, followedPlace, createStory, storyById, reshareStory, threadMessages, checkStoryMention, checkTagPermission, addPostTag, myPendingTags, decidePendingTags, listPostTags, taggedPosts, notifications, likePost, savePost, listSavedPosts, addComment, listComments, serveMedia };';
const api = await import(`data:text/javascript;base64,${Buffer.from(('import { COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue, characterCount, hashtagPattern, mentionsIn } from ' + JSON.stringify(new URL('../lib/textLimits.js', import.meta.url).href) + ';\n') + source).toString('base64')}`);
for (const method of ['GET', 'POST', 'DELETE']) {
  const route = api.ROUTES.find(([verb, pattern]) => verb === method && pattern.test('/api/locations/loc/follow'));
  assert.equal(route?.[2], api.followedPlace);
}
const db = new DatabaseSync(':memory:');
for (const sql of api.SCHEMA) db.exec(sql);
for (const sql of CHARACTER_SCHEMA) db.exec(sql);
for (const sql of RANKING_TABLES) db.exec(sql);
for (const statement of [
  'ALTER TABLE users ADD COLUMN is_ai INTEGER DEFAULT 0', "ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user'", 'ALTER TABLE users ADD COLUMN deactivated_at TEXT', 'ALTER TABLE users ADD COLUMN deletion_requested_at TEXT', 'ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0',
  "ALTER TABLE posts ADD COLUMN moderation_status TEXT DEFAULT 'approved'", 'ALTER TABLE posts ADD COLUMN location_id TEXT', 'ALTER TABLE posts ADD COLUMN thumb_key TEXT', 'ALTER TABLE posts ADD COLUMN preview_key TEXT', 'ALTER TABLE posts ADD COLUMN original_key TEXT',
  "ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE'", 'ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE posts ADD COLUMN allow_downloads INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE posts ADD COLUMN allow_comments INTEGER NOT NULL DEFAULT 1', 'ALTER TABLE posts ADD COLUMN title TEXT', 'ALTER TABLE posts ADD COLUMN link_url TEXT', 'ALTER TABLE posts ADD COLUMN linked_post_id TEXT',
  'ALTER TABLE posts ADD COLUMN scheduled_at TEXT', "ALTER TABLE posts ADD COLUMN schedule_status TEXT NOT NULL DEFAULT 'published'", 'ALTER TABLE posts ADD COLUMN scheduled_moderation_status TEXT',
  'ALTER TABLE posts ADD COLUMN allow_reuse INTEGER NOT NULL DEFAULT 0', "ALTER TABLE posts ADD COLUMN content_disclosure TEXT NOT NULL DEFAULT 'none'",
  'ALTER TABLE posts ADD COLUMN ai_generated INTEGER NOT NULL DEFAULT 0', 'ALTER TABLE posts ADD COLUMN subscriber_preview_seconds REAL NOT NULL DEFAULT 0',
  'ALTER TABLE posts ADD COLUMN music_muted INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE posts ADD COLUMN audio_start_at REAL NOT NULL DEFAULT 0', 'ALTER TABLE posts ADD COLUMN audio_duration REAL',
  'ALTER TABLE posts ADD COLUMN editor_data TEXT', 'ALTER TABLE posts ADD COLUMN low_key TEXT', "ALTER TABLE posts ADD COLUMN post_kind TEXT DEFAULT ''",
  'ALTER TABLE post_tags ADD COLUMN tag_time REAL NOT NULL DEFAULT 0', 'ALTER TABLE post_tags ADD COLUMN tag_track TEXT',
  'ALTER TABLE posts ADD COLUMN mime_type TEXT', 'ALTER TABLE posts ADD COLUMN original_bytes INTEGER', 'ALTER TABLE posts ADD COLUMN optimized_bytes INTEGER',
  'ALTER TABLE posts ADD COLUMN original_width INTEGER', 'ALTER TABLE posts ADD COLUMN original_height INTEGER', 'ALTER TABLE posts ADD COLUMN optimized_width INTEGER',
  'ALTER TABLE posts ADD COLUMN optimized_height INTEGER', 'ALTER TABLE posts ADD COLUMN duration_ms INTEGER', 'ALTER TABLE posts ADD COLUMN frame_rate REAL',
  'ALTER TABLE posts ADD COLUMN compression_format TEXT', 'ALTER TABLE posts ADD COLUMN quality TEXT', 'ALTER TABLE posts ADD COLUMN upload_status TEXT',
  "ALTER TABLE messages ADD COLUMN kind TEXT DEFAULT 'text'", 'ALTER TABLE messages ADD COLUMN duration_ms INTEGER DEFAULT 0', 'ALTER TABLE messages ADD COLUMN story_id TEXT', 'ALTER TABLE messages ADD COLUMN story_action TEXT', 'ALTER TABLE messages ADD COLUMN story_highlight_id TEXT', 'ALTER TABLE messages ADD COLUMN story_thumb_key TEXT', 'ALTER TABLE notifications ADD COLUMN story_id TEXT', 'ALTER TABLE notifications ADD COLUMN thread_id TEXT', 'ALTER TABLE push_tokens ADD COLUMN session_id TEXT',
  "ALTER TABLE stories ADD COLUMN media_type TEXT DEFAULT 'IMAGE'", 'ALTER TABLE stories ADD COLUMN poster_key TEXT', 'ALTER TABLE stories ADD COLUMN duration INTEGER', 'ALTER TABLE stories ADD COLUMN filter_id TEXT',
  'ALTER TABLE stories ADD COLUMN filter_intensity REAL', 'ALTER TABLE stories ADD COLUMN music_track_id TEXT', 'ALTER TABLE stories ADD COLUMN music_start_at REAL', 'ALTER TABLE stories ADD COLUMN music_duration REAL', 'ALTER TABLE stories ADD COLUMN music_title TEXT', 'ALTER TABLE stories ADD COLUMN music_artist TEXT', 'ALTER TABLE stories ADD COLUMN music_cover_url TEXT',
  'ALTER TABLE stories ADD COLUMN background_color TEXT', "ALTER TABLE stories ADD COLUMN audience TEXT DEFAULT 'EVERYONE'", 'ALTER TABLE stories ADD COLUMN stickers TEXT', 'ALTER TABLE stories ADD COLUMN text_layers TEXT', 'ALTER TABLE stories ADD COLUMN drawings TEXT', 'ALTER TABLE stories ADD COLUMN link_url TEXT', 'ALTER TABLE stories ADD COLUMN caption TEXT',
  "ALTER TABLE stories ADD COLUMN moderation_status TEXT DEFAULT 'approved'", 'ALTER TABLE stories ADD COLUMN save_to_archive INTEGER DEFAULT 1', 'ALTER TABLE stories ADD COLUMN photo_scale REAL', 'ALTER TABLE stories ADD COLUMN photo_x REAL', 'ALTER TABLE stories ADD COLUMN photo_y REAL', 'ALTER TABLE stories ADD COLUMN is_highlighted INTEGER DEFAULT 0', 'ALTER TABLE stories ADD COLUMN highlight_id TEXT',
  'ALTER TABLE stories ADD COLUMN video_volume REAL DEFAULT 1', 'ALTER TABLE stories ADD COLUMN music_volume REAL DEFAULT 1', 'ALTER TABLE stories ADD COLUMN music_muted INTEGER DEFAULT 0', 'ALTER TABLE stories ADD COLUMN music_from_database INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE story_highlights ADD COLUMN paused INTEGER NOT NULL DEFAULT 0', 'ALTER TABLE story_highlights ADD COLUMN source_position INTEGER',
  'ALTER TABLE story_highlights ADD COLUMN instagram_highlight_id TEXT', 'ALTER TABLE story_highlights ADD COLUMN instagram_username TEXT',
  'ALTER TABLE story_highlights ADD COLUMN source TEXT', 'ALTER TABLE story_highlights ADD COLUMN last_synced_at TEXT',
  'ALTER TABLE story_highlight_items ADD COLUMN instagram_item_id TEXT', 'ALTER TABLE story_highlight_items ADD COLUMN source_date TEXT',
  'ALTER TABLE story_highlight_items ADD COLUMN source_position INTEGER', 'ALTER TABLE story_highlight_items ADD COLUMN status TEXT',
]) db.exec(statement);
db.exec(`
  INSERT INTO users (id,username,created_at) VALUES ('owner','poster','2026-01-01'), ('target','target','2026-01-01'), ('other','other','2026-01-01');
  INSERT INTO posts (id,user_id,image_key,created_at) VALUES ('one','owner','post/owner/one','2026-01-01'), ('two','owner','post/owner/two','2026-01-02');
`);
const DB = {
  prepare(sql) { let args = []; return { bind(...values) { args = values; return this; }, first() { return db.prepare(sql).get(...args); }, all() { return { results: db.prepare(sql).all(...args) }; }, run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; } }; },
  batch(statements) { db.exec('BEGIN'); try { const result = statements.map((statement) => statement.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } },
};
const env = { DB, FILES: { head: async () => ({}), get: async () => ({ body: 'image', httpEtag: 'test', httpMetadata: { contentType: 'image/jpeg' }, writeHttpMetadata: headers => headers.set('content-type', 'image/jpeg') }), put: async () => {}, delete: async () => {} } };
const request = (id, method = 'GET', body) => new Request('https://local.test', { method, headers: id ? { 'x-test-user': id } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
const call = (name, user, params = {}, body, method = body ? 'POST' : 'GET') => api[name](request(user, method, body), env, params);
const settings = (value) => call('tagSettings', 'target', {}, value, 'PUT');
const get = async (name, user, params) => (await (await call(name, user, params)).json());
const tag = async (post) => (await (await call('addPostTag', 'owner', { id: post }, { username: 'target', x: 0.2, y: 0.8 })).json());
assert.deepEqual(await get('tagSettings', 'target', {}), { whoCanTagYou: 'everyone', requireTagApproval: true, manuallyApproveTags: true });
await assert.rejects(() => call('myPendingTags', null), { status: 401 });
const first = await tag('one');
assert.equal(first.status, 'pending');
assert.equal((await get('myPendingTags', 'target', {})).items.length, 1);
assert.equal((await get('myPendingTags', 'other', {})).items.length, 0);
assert.deepEqual(await get('listPostTags', 'other', { id: 'one' }), []);
await assert.rejects(() => call('decidePendingTags', 'other', {}, { tagIds: [first.id], status: 'approved' }), { status: 409 });
assert.equal((await get('notifications', 'target', {})).length, 0, 'a tag creates no notification');
await call('decidePendingTags', 'target', {}, { tagIds: [first.id], status: 'approved' });
assert.equal((await get('listPostTags', 'other', { id: 'one' }))[0].username, 'target');
assert.equal((await get('taggedPosts', 'other', { username: 'target' })).length, 1);
await settings({ whoCanTagYou: 'noOne', requireTagApproval: false, manuallyApproveTags: false });
assert.equal((await get('taggedPosts', 'other', { username: 'target' })).length, 0);
await assert.rejects(() => tag('two'), { status: 403 });
await settings({ whoCanTagYou: 'following', requireTagApproval: true, manuallyApproveTags: true });
await assert.rejects(() => tag('two'), { status: 403 });
db.exec("INSERT INTO follows (follower_id,following_id,created_at) VALUES ('target','owner','2026-01-01')");
const second = await tag('two');
assert.equal(second.status, 'pending');
await assert.rejects(() => call('decidePendingTags', 'target', {}, { tagIds: [second.id, 'unknown'], status: 'declined' }), { status: 409 });
assert.equal((await get('myPendingTags', 'target', {})).items.length, 1);
await call('decidePendingTags', 'target', {}, { tagIds: [second.id], status: 'declined' });
assert.deepEqual(await get('listPostTags', 'owner', { id: 'two' }), []);
assert.equal((await get('notifications', 'target', {})).filter((item) => item.post_id === 'two').length, 0);
await settings({ whoCanTagYou: 'everyone', requireTagApproval: false, manuallyApproveTags: false });
assert.equal((await tag('two')).status, 'approved');
const approvedFromNotification = await api.myPendingTags(new Request('https://local.test/api/tags/pending?postId=two', { headers: { 'x-test-user': 'target' } }), env);
assert.equal((await approvedFromNotification.json()).items[0].status, 'approved');
assert.equal((await get('myPendingTags', 'target', {})).items.length, 0);
await assert.rejects(() => settings({ whoCanTagYou: 'everyone', requireTagApproval: false, manuallyApproveTags: true }), { status: 400 });

// Legacy clients can still change their privacy setting after a new-client save.
await call('saveSetting', 'target', { key: 'tagsFrom' }, { value: 'off' }, 'PATCH');
assert.equal((await get('tagSettings', 'target', {})).whoCanTagYou, 'noOne');
await call('saveSetting', 'target', { key: 'manualTagReview' }, { value: true }, 'PATCH');
assert.equal((await get('tagSettings', 'target', {})).requireTagApproval, true);
await assert.rejects(() => call('createPost', 'owner', {}, { image_key:'post/owner/new', tagged_users:[{ username:'target' }] }), { status:403 });
assert.equal(db.prepare("SELECT count(*) AS count FROM posts WHERE image_key='post/owner/new'").get().count, 0);
await settings({ whoCanTagYou: 'everyone', requireTagApproval: true, manuallyApproveTags: true });
const created = await (await call('createPost', 'owner', {}, { image_key:'post/owner/new', caption:'A new post', tagged_users:[{ username:'target', x:0.2, y:0.4 }, { username:'other', x:0.6, y:0.7 }] })).json();
assert.ok(created.id);
assert.equal((await get('myPendingTags', 'target', {})).items.some((item) => item.postId === created.id), true);
assert.equal((await get('myPendingTags', 'other', {})).items.some((item) => item.postId === created.id), true);
assert.equal((await get('listPostTags', null, { id:created.id })).length, 0);
assert.equal(db.prepare('SELECT count(*) AS count FROM notifications WHERE post_id=? AND type=?').get(created.id, 'tag').count, 0, 'new post tags create no notifications');

// Story mentions obey mention privacy, stay separate from tagged posts, and are delivered atomically.
await settings({ whoCanTagYou: 'noOne', requireTagApproval: true, manuallyApproveTags: true });
await call('saveSetting', 'target', { key: 'mentionsFrom' }, { value: 'off' }, 'PATCH');
const storyInput = { media_type: 'IMAGE', media_key: 'story/owner/one.jpg', allow_reshare: true, stickers: [{ id:'mention', type:'mention', username:'target', x:0.5, y:0.5 }] };
await assert.rejects(() => call('createStory', 'owner', {}, storyInput), { status:403 });
assert.equal(db.prepare('SELECT count(*) AS count FROM stories').get().count, 0);
await call('saveSetting', 'target', { key: 'mentionsFrom' }, { value: 'everyone' }, 'PATCH');
const story = await (await call('createStory', 'owner', {}, storyInput)).json();
assert.ok(story.id);
assert.equal(db.prepare('SELECT count(*) AS count FROM story_mentions WHERE story_id=? AND user_id=?').get(story.id, 'target').count, 1);
assert.equal(db.prepare('SELECT count(*) AS count FROM notifications WHERE story_id=? AND type=?').get(story.id, 'story_mention').count, 0, 'story mentions create no notification');
const dm = db.prepare('SELECT thread_id FROM messages WHERE story_id=?').get(story.id);
const delivered = await get('threadMessages', 'target', { id:dm.thread_id });
assert.equal(delivered[0].story_id, story.id);
assert.equal(delivered[0].story_thumbnail, 'https://local.test/media/story/owner/one.jpg');
assert.equal((await get('storyById', 'target', { id:story.id })).id, story.id);
assert.equal((await get('storyById', 'target', { id:story.id })).can_reshare, true);
await assert.rejects(() => call('reshareStory', 'other', { id:story.id }, {}), { status:403 });
const reshared = await (await call('reshareStory', 'target', { id:story.id }, {})).json();
assert.equal((await get('storyById', 'target', { id:reshared.id })).original_username, 'poster');
await call('saveSetting', 'owner', { key: 'hideStoryFrom' }, { value: ['other'] }, 'PATCH');
await assert.rejects(() => call('storyById', 'other', { id:reshared.id }), { status:404 });
await call('saveSetting', 'owner', { key: 'storyAllowSharing' }, { value: false }, 'PATCH');
await assert.rejects(() => call('reshareStory', 'target', { id:story.id }, {}), { status:403 });
db.prepare('UPDATE stories SET expires_at=? WHERE id=?').run('2020-01-01', story.id);
assert.equal((await get('threadMessages', 'target', { id:dm.thread_id }))[0].story_id, null);
await assert.rejects(() => call('storyById', 'target', { id:story.id }), { status:404 });
await assert.rejects(() => call('storyById', 'target', { id:reshared.id }), { status:404 });

const tagsCaption = 'Road trip #Travel #travel #Lagos';
const taggedPost = await (await call('createPost', 'owner', {}, { image_key:'post/owner/tags', caption:tagsCaption })).json();
assert.equal(db.prepare('SELECT tags FROM posts WHERE id=?').get(taggedPost.id).tags, 'travel,lagos');
const feed = await get('hashtagFeed', 'target', { tag:'TrAvEl' });
assert.equal(feed.count, 1);
assert.equal(feed.posts[0].id, taggedPost.id);
await call('followHashtag', 'target', { tag:'travel' }, {}, 'POST');
await call('followHashtag', 'target', { tag:'lagos' }, {}, 'POST');
assert.equal((await get('hashtagFeed', 'target', { tag:'travel' })).following, true);
await call('followHashtag', 'target', { tag:'travel' }, undefined, 'DELETE');
assert.equal((await get('hashtagFeed', 'target', { tag:'travel' })).following, false);
assert.equal((await get('hashtagFeed', 'target', { tag:'lagos' })).following, true);
const suggestions = await (await api.hashtagSuggestions(new Request('https://local.test/api/hashtags/suggestions?q=trav', { headers:{'x-test-user':'target'} }),env)).json();
assert.equal(suggestions.hashtags[0].name, 'travel');
await call('followHashtag', 'target', { tag:'travel' }, {}, 'POST');
db.exec("INSERT INTO posts (id,user_id,image_key,caption,tags,created_at) VALUES ('other-travel','other','post/other/travel','Travel','travel','2026-01-01')");
const homeRequest = (cursor) => new Request(`https://local.test/api/home?view=for_you&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { headers:{'x-test-user':'target'} });
const homeFirst = await (await api.home(homeRequest(),env)).json();
assert.equal(homeFirst.posts.length, 1);
assert.equal(homeFirst.posts[0].id, taggedPost.id);
assert.equal(homeFirst.posts[0].source, 'followingUser');
const homeSecond = await (await api.home(homeRequest(homeFirst.next_cursor),env)).json();
assert.equal(homeSecond.posts.length, 1);
assert.equal(homeSecond.posts[0].id, 'other-travel');
assert.equal(homeSecond.posts[0].source, 'suggested');
assert.ok(!homeSecond.posts.some((post) => homeFirst.posts.some((before) => before.id === post.id)));
await call('muteHashtag', 'target', { tag:'travel' }, {}, 'POST');
const mutedFeed = await get('hashtagFeed', 'target', { tag:'travel' });
assert.equal(mutedFeed.muted, true);
assert.equal(mutedFeed.posts.length, 2);
assert.equal((await get('followedHashtags', 'target', {})).items.find((item) => item.name === 'travel').isMuted, true);
await call('muteHashtag', 'target', { tag:'travel' }, undefined, 'DELETE');
const excessive = Array.from({ length:31 }, (_, i) => `#tag${i}`).join(' ');
await assert.rejects(() => call('createPost', 'owner', {}, { image_key:'post/owner/toomany', caption:excessive }), { status:400 });
await assert.rejects(() => call('updatePost', 'owner', { id:taggedPost.id }, { caption:excessive }, 'PATCH'), { status:400 });
assert.equal(db.prepare('SELECT caption FROM posts WHERE id=?').get(taggedPost.id).caption, tagsCaption);
const mentionedPost = await (await call('createPost', 'owner', {}, { image_key:'post/owner/mention', caption:'Thanks @target and @TARGET and @missing' })).json();
assert.equal(db.prepare("SELECT count(*) AS count FROM notifications WHERE post_id=? AND type='caption_mention'").get(mentionedPost.id).count, 0, 'caption mentions create no notification');
await call('saveSetting', 'target', { key:'mentionsFrom' }, { value:'off' }, 'PATCH');
await assert.rejects(() => call('createPost', 'owner', {}, { image_key:'post/owner/forbidden', caption:'Hello @target' }), { status:403 });
assert.equal(db.prepare("SELECT count(*) AS count FROM posts WHERE image_key='post/owner/forbidden'").get().count, 0);
db.exec("INSERT INTO user_blocks (blocker_id,blocked_id,created_at) VALUES ('target','owner','2026-01-01')");
const afterBlock = await get('hashtagFeed', 'target', { tag:'travel' });
assert.equal(afterBlock.count, 1);
assert.equal(afterBlock.posts[0].id, 'other-travel');
// Locations use the same D1 post transaction, respect privacy, and preserve saved state.
db.exec("DELETE FROM user_blocks; INSERT INTO locations (id,name,address,city,country,lat,lng,created_at) VALUES ('loc','Coffee Place','10 Main St','Lagos','Nigeria',6.4,3.4,'2026-01-01')");
const located = await (await call('createPost','owner',{}, { image_key:'post/owner/located', caption:'Coffee', location_id:'loc' })).json();
assert.equal(located.location_id, 'loc');
assert.equal(located.location_name, 'Coffee Place');
await assert.rejects(() => call('createPost','owner',{}, {image_key:'post/owner/bad-place',location_id:'missing'}), {status:400});
assert.equal(db.prepare("SELECT count(*) AS n FROM posts WHERE image_key='post/owner/bad-place'").get().n, 0);
const found = await (await api.searchLocations(new Request('https://local.test/api/locations/search?q=Coffee',{headers:{'x-test-user':'target'}}),env)).json();
assert.equal(found[0].id,'loc');
assert.equal(found[0].postsCount,1);
assert.equal((await get('locationPosts','target',{id:'loc'}))[0].id,located.id);
const locatedNext = await (await call('createPost','owner',{}, { image_key:'post/owner/located2', caption:'Coffee two', location_id:'loc' })).json();
assert.ok(locatedNext.id);
db.prepare('INSERT INTO likes (post_id,user_id,created_at) VALUES (?,?,?)').run(located.id,'other','2026-01-01');
const topPlaces = await (await api.locationPosts(new Request('https://local.test/api/locations/loc/posts?sort=top',{headers:{'x-test-user':'target'}}),env,{id:'loc'})).json();
assert.equal(topPlaces[0].id,located.id);
const recentPlaces = await (await api.locationPosts(new Request('https://local.test/api/locations/loc/posts?sort=recent',{headers:{'x-test-user':'target'}}),env,{id:'loc'})).json();
assert.equal(recentPlaces.length,2);
await call('savedPlace','target',{id:'loc'},{},'POST');
await call('savedPlace','target',{id:'loc'},{},'POST');
assert.equal((await get('savedPlace','target',{id:'loc'})).saved,true);
assert.equal((await get('savedPlace','other',{id:'loc'})).saved,false);
await call('savedPlace','target',{id:'loc'},undefined,'DELETE');
assert.equal((await get('savedPlace','target',{id:'loc'})).saved,false);
await call('followedPlace','target',{id:'loc'},{},'POST');
await call('followedPlace','target',{id:'loc'},{},'POST');
assert.equal((await get('followedPlace','target',{id:'loc'})).following,true);
assert.equal((await get('followedPlace','other',{id:'loc'})).following,false);
assert.equal((await get('savedPlace','target',{id:'loc'})).saved,false);
await assert.rejects(() => call('followedPlace',null,{id:'loc'}), {status:401});
await call('followedPlace','target',{id:'loc'},undefined,'DELETE');
assert.equal((await get('followedPlace','target',{id:'loc'})).following,false);
// The nearest place must be considered even beyond the first database batch.
const insertPlace = db.prepare('INSERT INTO locations (id,name,lat,lng,created_at) VALUES (?,?,?,?,?)');
for (let i=0;i<510;i++) insertPlace.run(`far-${String(i).padStart(4,'0')}`,`Far ${i}`,40,20,'2026-01-01');
insertPlace.run('zz-nearest','Nearest',6.40001,3.40001,'2026-01-01');
const nearby = await (await api.nearbyLocations(new Request('https://local.test/api/locations/nearby?lat=6.4&lng=3.4',{headers:{'x-test-user':'target'}}),env)).json();
assert.equal(nearby.length,20);
assert.equal(nearby[0].id,'loc');
assert.equal(nearby[1].id,'zz-nearest');
db.exec("UPDATE users SET is_private=1 WHERE id='owner'; DELETE FROM follows WHERE follower_id='target' AND following_id='owner'");
assert.equal((await get('getLocation','target',{id:'loc'})).postsCount,0);
assert.equal((await get('locationPosts','target',{id:'loc'})).length,0);
db.exec("INSERT INTO follows (follower_id,following_id,created_at) VALUES ('target','owner','2026-01-01')");
assert.equal((await get('getLocation','target',{id:'loc'})).postsCount,0, 'private accounts do not expose location posts');
assert.equal((await get('locationPosts','target',{id:'loc'})).length,0);
const noPoint = await (await call('createLocation','owner',{}, {name:'No coordinates',address:'Here'})).json();
assert.equal(noPoint.coordinatesAvailable,false);

// Exercise character publication against the same database and the actual
// normal post endpoints, including saved feed and pause/resume visibility.
const characterApi = characterRoutes({
  requireAdmin: async () => {},
  currentUser: async req => req.headers.get('x-test-user') ? { id: req.headers.get('x-test-user') } : null,
  all: async (_env, sql, ...args) => db.prepare(sql).all(...args),
  one: async (_env, sql, ...args) => db.prepare(sql).get(...args),
  run: async (_env, sql, ...args) => ({ meta: db.prepare(sql).run(...args) }),
  json: (body, status = 200) => Response.json(body, { status }),
  HttpError: class extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } },
  now: () => '2026-12-17T12:00:00.000Z',
});
const characterCall = async (method, path, body, user = 'target') => {
  const url = `https://local.test/api/${path}`;
  const req = new Request(url, { method, headers: { 'x-test-user': user }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const route = characterApi.find(([verb, pattern]) => verb === method && pattern.test(new URL(url).pathname));
  assert.ok(route, `${method} ${path}`);
  return (await route[2](req, env, route[1].exec(new URL(url).pathname).groups ?? {})).json();
};
const character = (await characterCall('POST', 'admin/ai-characters', { handle: 'sky_artist', name: 'Sky Artist', bio: 'Creates art.' })).character;
const scheduledKey = 'ai-scheduled/example/unpublished';
const secondKey = 'ai-scheduled/example/second';
db.prepare(`INSERT INTO ai_character_scheduled_posts (id,character_id,body,media_key,media_keys,media_type,scheduled_at,created_at)
  VALUES (?,?,?,?,?,?,?,?)`).run('future-photo', character.id, 'Future photo', scheduledKey, JSON.stringify([scheduledKey, secondKey]), 'image', '2026-12-18T00:00:00.000Z', '2026-12-17T00:00:00.000Z');
const media = (key = scheduledKey) => api.serveMedia(new Request(`https://local.test/media/${key}`), env, { key });
assert.equal((await media()).status, 404, 'scheduled media is private even if its key is known');
assert.equal((await media(secondKey)).status, 404);
await publishDueAiCharacterPosts(env, '2026-12-18T00:00:00.000Z');
assert.equal((await media()).status, 200, 'published media remains accessible');
assert.equal((await media(secondKey)).status, 200, 'additional published photos remain accessible');
await characterCall('PATCH', `admin/ai-characters/${character.id}`, { active: false });
assert.equal((await media()).status, 404, 'paused character media is hidden');
await characterCall('PATCH', `admin/ai-characters/${character.id}`, { active: true });
assert.equal((await media()).status, 200);
await characterCall('DELETE', 'admin/ai-character-posts/future-photo');
db.exec("INSERT INTO posts (id,user_id,image_key,media_type,caption,created_at) VALUES ('unrelated-text','target','','text','Unrelated','2026-01-01')");
await assert.rejects(() => characterCall('PATCH', 'admin/ai-characters/target', { active: false }), { status: 404 });
assert.equal(db.prepare("SELECT deleted_at FROM posts WHERE id='unrelated-text'").get().deleted_at, null);
db.exec("DELETE FROM posts WHERE id='unrelated-text'");
// Publish now needs media, so write a legacy text row and let the public feed mirror it.
const textPost = 'legacy-text-post';
db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
  VALUES (?, ?, 'Today’s update', NULL, NULL, 'image', '2026-12-17T12:00:00.000Z')`).run(textPost, character.id);
await characterCall('GET', 'ai/character-posts');
assert.equal(db.prepare('SELECT media_type FROM posts WHERE id=?').get(textPost).media_type, 'text');
await assert.rejects(() => call('likePost', null, { id: textPost }, { liked: true }), { status: 401 });
await call('likePost', 'target', { id: textPost }, { liked: true });
await call('likePost', 'target', { id: textPost }, { liked: true });
await call('savePost', 'target', { id: textPost }, { saved: true });
const savedText = (await get('listSavedPosts', 'target', {})).posts.find(post => post.id === textPost);
assert.equal(savedText.caption, 'Today’s update');
assert.equal(savedText.media_type, 'text');
assert.equal(savedText.liked_by_me, true);
assert.equal(savedText.saved_by_me, true);
const characterFeed = (await characterCall('GET', 'ai/character-posts')).posts.find(post => post.id === textPost);
assert.equal(characterFeed.like_count, 1);
assert.equal(characterFeed.liked_by_me, 1);
assert.equal(characterFeed.saved_by_me, 1);
assert.equal((await get('listSavedPosts', 'other', {})).posts.some(post => post.id === textPost), false);
await call('addComment', 'target', { id: textPost }, { body: 'Hello!' });
assert.ok((await get('listComments', 'target', { id: textPost })).some(comment => comment.body === 'Hello!'));
await characterCall('PATCH', `admin/ai-characters/${character.id}`, { active: false });
await assert.rejects(() => call('savePost', 'target', { id: textPost }, { saved: true }), { status: 404 });
assert.equal((await get('listSavedPosts', 'target', {})).posts.some(post => post.id === textPost), false);
await characterCall('PATCH', `admin/ai-characters/${character.id}`, { active: true });
assert.equal((await get('listSavedPosts', 'target', {})).posts.some(post => post.id === textPost), true);
await call('likePost', 'target', { id: textPost }, { liked: false });
await call('savePost', 'target', { id: textPost }, { saved: false });
assert.equal((await get('listSavedPosts', 'target', {})).posts.some(post => post.id === textPost), false);
assert.equal(db.prepare('SELECT count(*) AS n FROM likes WHERE post_id=?').get(textPost).n, 0);
console.log('Character text likes, saves, comments and pause visibility passed');
console.log('D1 places search, privacy, bookmarks and post publication checks passed');
console.log('D1 tag privacy, approval, notifications and settings checks passed');
