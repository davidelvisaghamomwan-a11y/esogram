import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Runs the real Worker story and thread handlers against SQLite. Only
// authentication and the OpenAI text call are replaced in this harness.
let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
source = source.replace(/^import .*?;\n/gm, '');
source = `const AI_CHARACTER_SCHEMA=[],aiCharacterRoutes=()=>[],ensureAiCharacterPhotoColumns=()=>{};const createCoinCheckout=()=>{},createAdvertiserCheckout=()=>{},createSubscriptionCheckout=()=>{},createSubscriptionPortal=()=>{},getSubscriptionStatus=()=>{},subscriptionReturn=()=>{},handleStripeWebhook=()=>{},checkoutReturn=()=>{},checkoutCancel=()=>{},createCreatorPayoutOnboarding=()=>{},creatorPayoutStatus=()=>{},creatorPayoutReturn=()=>{},scanMediaWithSightengine=()=>{},classifySightengineResult=()=>{};\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request, env) {
  const id = request.headers.get('x-test-user');
  return id ? one(env, 'SELECT * FROM users WHERE id = ?', id) : null;
}
` + source.slice(end);
source = source.replace(
  /async function openaiText\(env, system, prompt, maxTokens = 500\) \{[\s\S]*?\n\}\n\nfunction splitOptions/,
  `async function openaiText(env, system, prompt, maxTokens = 500) {
  globalThis.__aiCalls.push({ system, prompt });
  return globalThis.__aiHandler(system, prompt);
}

function splitOptions`
);
assert.ok(source.includes('globalThis.__aiCalls.push'), 'openaiText stub was not installed');
source += '\nexport { storyFeed, storiesByUser, storyReply, reactStory, storyLikes, threadMessages, listThreads, threadTyping, queueAiStoryReply, saveSetting };\n';
const handlers = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, bio TEXT, is_private INTEGER, deactivated_at TEXT, deletion_requested_at TEXT, avatar_key TEXT, is_verified INTEGER, is_ai INTEGER DEFAULT 0);
  CREATE TABLE ai_characters (id TEXT PRIMARY KEY, handle TEXT, name TEXT, bio TEXT);
  CREATE TABLE stories (id TEXT PRIMARY KEY, user_id TEXT, audience TEXT, media_key TEXT, media_type TEXT, created_at TEXT, expires_at TEXT, moderation_status TEXT, poster_key TEXT, duration INTEGER, filter_id TEXT, filter_intensity REAL, photo_scale REAL, photo_x REAL, photo_y REAL, video_volume REAL DEFAULT 1, music_volume REAL DEFAULT 1, music_muted INTEGER DEFAULT 0, music_from_database INTEGER NOT NULL DEFAULT 0, music_track_id TEXT, music_start_at REAL, music_duration REAL, music_title TEXT, music_artist TEXT, music_cover_url TEXT, background_color TEXT, stickers TEXT, text_layers TEXT, drawings TEXT, link_url TEXT, caption TEXT, save_to_archive INTEGER DEFAULT 1, is_highlighted INTEGER DEFAULT 0, highlight_id TEXT, shared_story_id TEXT, allow_reshare INTEGER DEFAULT 0);
  CREATE TABLE story_mentions (story_id TEXT, user_id TEXT, PRIMARY KEY(story_id, user_id));
  CREATE TABLE follows (follower_id TEXT, following_id TEXT);
  CREATE TABLE user_settings (user_id TEXT, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY(user_id, key));
  CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT);
  CREATE TABLE user_mutes (muter_id TEXT, muted_id TEXT, mute_posts INTEGER);
  CREATE TABLE story_views (story_id TEXT, viewer_id TEXT, seen_at TEXT, PRIMARY KEY(story_id, viewer_id));
  CREATE TABLE story_reactions (id TEXT, story_id TEXT, user_id TEXT, emoji TEXT, created_at TEXT);
  CREATE UNIQUE INDEX idx_story_reactions_one ON story_reactions (story_id, user_id, emoji);
  CREATE TABLE story_reply_ai (message_id TEXT PRIMARY KEY, story_id TEXT NOT NULL, character_id TEXT NOT NULL, reply_message_id TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, completed_at TEXT);
  CREATE TABLE story_poll_votes (story_id TEXT, user_id TEXT, option_index INTEGER, created_at TEXT, PRIMARY KEY(story_id, user_id));
  CREATE TABLE story_question_answers (id TEXT, story_id TEXT, user_id TEXT, answer TEXT, created_at TEXT);
  CREATE TABLE threads (id TEXT PRIMARY KEY, created_at TEXT);
  CREATE TABLE thread_members (thread_id TEXT, user_id TEXT);
  CREATE TABLE thread_prefs (thread_id TEXT, user_id TEXT, pinned INTEGER, muted INTEGER, muted_until TEXT, theme_id TEXT, wallpaper_id TEXT, quick_emoji TEXT, archived INTEGER);
  CREATE TABLE messages (id TEXT PRIMARY KEY, thread_id TEXT, sender_id TEXT, body TEXT, media_key TEXT, created_at TEXT, kind TEXT, duration_ms INTEGER, story_id TEXT, story_action TEXT, story_highlight_id TEXT, story_thumb_key TEXT);
  CREATE TABLE story_highlights (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, cover_key TEXT, created_at TEXT);
  CREATE TABLE story_highlight_items (highlight_id TEXT, story_id TEXT, created_at TEXT, PRIMARY KEY(highlight_id, story_id));
  CREATE TABLE message_reads (message_id TEXT, user_id TEXT, read_at TEXT, PRIMARY KEY(message_id,user_id));
  CREATE TABLE private_message_reads (message_id TEXT, user_id TEXT, PRIMARY KEY(message_id,user_id));
  CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, actor_id TEXT, type TEXT, post_id TEXT, created_at TEXT, thread_id TEXT, read_at TEXT);
  CREATE TABLE push_tokens (user_id TEXT, token TEXT, session_id TEXT);
  CREATE TABLE auth_sessions (id TEXT, revoked_at TEXT, last_active_at TEXT);
  CREATE TABLE message_requests (id TEXT PRIMARY KEY, thread_id TEXT, from_id TEXT, to_id TEXT, text TEXT, status TEXT, created_at TEXT, UNIQUE(thread_id, to_id));
  CREATE TABLE comments (id TEXT PRIMARY KEY, post_id TEXT, user_id TEXT, body TEXT, created_at TEXT);

  INSERT INTO users VALUES
    ('owner', 'maya', 'Maya', 'Photographer', 0, NULL, NULL, 'profile/owner/avatar.jpg', 1, 0),
    ('friend', 'friend', 'Friend', '', 0, NULL, NULL, 'profile/friend/avatar.jpg', 0, 0),
    ('other', 'other', 'Other', '', 0, NULL, NULL, NULL, 0, 0),
    ('ai', 'nova', 'Nova', 'Travel photographer chasing sunsets', 0, NULL, NULL, 'ai/nova/avatar.jpg', 1, 1);
  INSERT INTO ai_characters VALUES ('ai', 'nova', 'Nova', 'Travel photographer chasing sunsets');
  INSERT INTO follows VALUES ('owner', 'friend');

  INSERT INTO stories (id, user_id, audience, media_key, media_type, created_at, expires_at, moderation_status, poster_key, caption, stickers) VALUES
    ('human-photo', 'owner', 'EVERYONE', 'story/owner/pier.jpg', 'IMAGE', '2026-12-20T10:00:00.000Z', '2099-01-01T00:00:00.000Z', 'approved', NULL, 'Sunset by the pier', '[]'),
    ('human-video', 'owner', 'EVERYONE', 'story/owner/wave.mp4', 'VIDEO', '2026-12-20T10:01:00.000Z', '2099-01-01T00:00:00.000Z', 'approved', 'story/owner/wave.jpg', 'Morning waves', '[]'),
    ('human-temp', 'owner', 'EVERYONE', 'story/owner/temp.jpg', 'IMAGE', '2026-12-20T10:02:00.000Z', '2099-01-01T00:00:00.000Z', 'approved', NULL, 'Temporary shot', '[]'),
    ('ai-sunset', 'ai', 'EVERYONE', 'story/ai/sunset.jpg', 'IMAGE', '2026-12-20T10:03:00.000Z', '2099-01-01T00:00:00.000Z', 'approved', NULL, 'Golden hour at the pier', '[{"type":"question","question":"Where should I shoot next?"}]'),
    ('human-highlight', 'owner', 'EVERYONE', 'story/owner/highlight.jpg', 'IMAGE', '2026-12-20T10:04:00.000Z', '2099-01-01T00:00:00.000Z', 'approved', NULL, 'Highlight shot', '[]'),
    ('old-ai', 'ai', 'EVERYONE', 'story/ai/old.jpg', 'IMAGE', '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z', 'approved', NULL, 'Old sunset', '[]');
  UPDATE stories SET highlight_id='hl-1', is_highlighted=1 WHERE id='human-highlight';
  INSERT INTO story_highlights (id,user_id,title,created_at) VALUES ('hl-1','owner','Travel','2026-12-20T10:04:00.000Z');
  INSERT INTO story_highlight_items (highlight_id,story_id,created_at) VALUES ('hl-1','human-highlight','2026-12-20T10:04:00.000Z');
`);

const DB = {
  batch(statements) { return Promise.all(statements.map((statement) => statement.run())); },
  prepare(sql) {
    let params = [];
    return {
      bind(...values) { params = values; return this; },
      async first() { return db.prepare(sql).get(...params) ?? null; },
      async all() {
        if (sql.includes('FROM posts p JOIN users u')) return { results: [] };
        return { results: db.prepare(sql).all(...params) };
      },
      async run() { const result = db.prepare(sql).run(...params); return { meta: { changes: Number(result.changes) } }; },
    };
  },
};
const env = { DB, FILES: { head: async () => ({}), get: async () => ({}), put: async () => {}, delete: async () => {} } };
const request = (id, method = 'GET', body, path = '/api/stories/feed') => new Request(`https://local.test${path}`, {
  method,
  headers: { ...(id ? { 'x-test-user': id } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
});
const data = (response) => response.json();
const count = (sql, ...params) => db.prepare(sql).get(...params).count;
const waitFor = async (check, label, timeout = 3000) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeout) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for ${label}`);
};

globalThis.__aiCalls = [];
globalThis.__aiHandler = async () => { throw new Error('AI was called unexpectedly'); };

// 1. Feed rows carry the real avatar and reply privacy; a viewer's own story has no reply box.
const friend = 'friend';
const other = 'other';
const feed = await data(await handlers.storyFeed(request(friend), env));
const photoStory = feed.stories.find((story) => story.id === 'human-photo');
const videoStory = feed.stories.find((story) => story.id === 'human-video');
const aiStory = feed.stories.find((story) => story.id === 'ai-sunset');
assert.ok(aiStory.avatar_url.includes('/media/ai/nova/avatar.jpg'), 'feed row returns the real profile photo');
assert.equal(aiStory.reply_privacy, 'everyone');
assert.equal(aiStory.can_reply, true);
assert.equal(photoStory.avatar_url.includes('/media/profile/owner/avatar.jpg'), true);
assert.equal(feed.stories.some((story) => story.id === 'old-ai'), false, 'expired story is not in the feed');
const aiByUser = await data(await handlers.storiesByUser(request(friend), env, { username: 'nova' }));
const aiByUserStory = aiByUser.find((story) => story.id === 'ai-sunset');
assert.ok(aiByUserStory.avatar_url.includes('/media/ai/nova/avatar.jpg'));
assert.equal(aiByUserStory.reply_privacy, 'everyone');
assert.equal(aiByUserStory.can_reply, true);
const ownThroughUser = await data(await handlers.storiesByUser(request('ai'), env, { username: 'nova' }));
assert.equal(ownThroughUser.find((story) => story.id === 'ai-sunset').can_reply, false, 'own story never offers a reply box');

// 2. A real user story reply becomes a private DM with story preview and an owner notification.
const humanReply = await data(await handlers.storyReply(request(friend, 'POST', { text: 'This is gorgeous' }), env, { id: 'human-photo' }));
assert.equal(humanReply.ok, true);
assert.equal(humanReply.ai_replying, false);
assert.ok(humanReply.thread_id);
assert.ok(humanReply.message_id);
const friendView = await data(await handlers.threadMessages(request(friend), env, { id: humanReply.thread_id }));
assert.equal(friendView.length, 1);
assert.equal(friendView[0].id, humanReply.message_id);
assert.equal(friendView[0].kind, 'story_reply');
assert.equal(friendView[0].story_reply, true);
assert.equal(friendView[0].story_unavailable, false);
assert.equal(friendView[0].story_id, 'human-photo');
assert.equal(friendView[0].story_caption, 'Sunset by the pier');
assert.ok(friendView[0].story_thumbnail.includes('/media/story/owner/pier.jpg'), 'DM preview carries the story thumbnail');
assert.equal(friendView[0].body, 'This is gorgeous');
assert.equal(friendView[0].is_mine, true);
const ownerView = await data(await handlers.threadMessages(request('owner'), env, { id: humanReply.thread_id }));
assert.equal(ownerView[0].kind, 'story_reply');
assert.equal(ownerView[0].is_mine, false);
assert.equal(ownerView[0].story_thumbnail.includes('/media/story/owner/pier.jpg'), true);
const ownerNote = db.prepare("SELECT * FROM notifications WHERE user_id='owner' AND type='story_reply'").get();
assert.equal(ownerNote.thread_id, humanReply.thread_id);
assert.equal(ownerNote.actor_id, friend);
assert.equal(count('SELECT COUNT(*) AS count FROM comments'), 0, 'a story reply is never a public comment');

// 3. A video story reply keeps the video poster as the DM preview.
const videoReply = await data(await handlers.storyReply(request(friend, 'POST', { text: 'Those waves!' }), env, { id: 'human-video' }));
assert.equal(videoReply.ai_replying, false);
const videoMessage = (await data(await handlers.threadMessages(request('owner'), env, { id: videoReply.thread_id }))).find((message) => message.id === videoReply.message_id);
assert.equal(videoMessage.kind, 'story_reply');
assert.ok(videoMessage.story_thumbnail.includes('/media/story/owner/wave.jpg'), 'video story preview uses its poster');
assert.equal(videoMessage.body, 'Those waves!');

// 4. Privacy: Off hides the reply box and rejects replies/reactions; People I follow allows only followed viewers.
const offSaved = await (await handlers.saveSetting(request('owner', 'PATCH', { value: 'off' }, '/api/settings/storyReplies'), env, { key: 'storyReplies' })).json();
assert.equal(offSaved.saved, true);
const offFeed = await data(await handlers.storyFeed(request(friend), env));
const offStory = offFeed.stories.find((story) => story.id === 'human-photo');
assert.equal(offStory.reply_privacy, 'off');
assert.equal(offStory.can_reply, false);
await assert.rejects(() => handlers.storyReply(request(friend, 'POST', { text: 'Blocked?' }), env, { id: 'human-photo' }), (error) => error.status === 403 && error.code === 'story_replies_off');
await assert.rejects(() => handlers.reactStory(request(friend, 'POST', { liked: true }), env, { id: 'human-photo' }), (error) => error.status === 403 && error.code === 'story_replies_off');
const followersSaved = await (await handlers.saveSetting(request('owner', 'PATCH', { value: 'followers' }, '/api/settings/storyReplies'), env, { key: 'storyReplies' })).json();
assert.equal(followersSaved.saved, true);
const followerFeedForFriend = await data(await handlers.storyFeed(request(friend), env));
assert.equal(followerFeedForFriend.stories.find((story) => story.id === 'human-photo').reply_privacy, 'followers');
assert.equal(followerFeedForFriend.stories.find((story) => story.id === 'human-photo').can_reply, true, 'owner follows friend');
const followerFeedForOther = await data(await handlers.storyFeed(request(other), env));
assert.equal(followerFeedForOther.stories.find((story) => story.id === 'human-photo').can_reply, false, 'owner does not follow other');
await assert.rejects(() => handlers.storyReply(request(other, 'POST', { text: 'Let me in' }), env, { id: 'human-photo' }), (error) => error.status === 403 && error.code === 'story_replies_followers_only');
await assert.rejects(() => handlers.reactStory(request(other, 'POST', { liked: true }), env, { id: 'human-photo' }), (error) => error.status === 403 && error.code === 'story_replies_followers_only');
const allowedReply = await data(await handlers.storyReply(request(friend, 'POST', { text: 'Allowed by follow' }), env, { id: 'human-photo' }));
assert.equal(allowedReply.ok, true);
await handlers.saveSetting(request('owner', 'PATCH', { value: 'everyone' }, '/api/settings/storyReplies'), env, { key: 'storyReplies' });

// 5. Heart reaction delivers one ❤️ DM instantly, reuses the thread, and a duplicate sends no second DM.
const noteCountBeforeHeart = count("SELECT COUNT(*) AS count FROM notifications WHERE user_id='owner' AND type='story_like'");
const heart = await data(await handlers.reactStory(request(friend, 'POST', { liked: true }), env, { id: 'human-video' }));
assert.equal(heart.ok, true);
assert.equal(heart.reaction_count, 1);
assert.equal(heart.thread_id, videoReply.thread_id, 'reaction joins the same private thread as the reply');
assert.equal(heart.ai_replying, false);
const heartMessage = db.prepare("SELECT * FROM messages WHERE thread_id=? AND body='❤️'").get(videoReply.thread_id);
assert.ok(heartMessage, 'heart reaction is written to the DM');
assert.equal(heartMessage.kind, 'story_reply');
assert.equal(heartMessage.story_id, 'human-video');
assert.equal(heartMessage.story_action, 'like');
assert.ok(db.prepare("SELECT 1 AS ok FROM story_views WHERE story_id='human-video' AND viewer_id='friend'").get(), 'a like also adds the viewer row');
const heartView = (await data(await handlers.threadMessages(request('owner'), env, { id: videoReply.thread_id }))).find((message) => message.body === '❤️');
assert.equal(heartView.story_like, true);
assert.equal(heartView.story_action, 'like');
assert.equal(count("SELECT COUNT(*) AS count FROM notifications WHERE user_id='owner' AND type='story_like'"), noteCountBeforeHeart + 1);
const duplicateHeart = await data(await handlers.reactStory(request(friend, 'POST', { liked: true }), env, { id: 'human-video' }));
assert.equal(duplicateHeart.reaction_count, 1);
assert.equal(duplicateHeart.thread_id, null);
const heartNotes = count("SELECT COUNT(*) AS count FROM notifications WHERE user_id='owner' AND type='story_like'");
assert.equal(heartNotes, noteCountBeforeHeart + 1, 'a duplicate heart creates no second notification');
assert.equal(count("SELECT COUNT(*) AS count FROM messages WHERE story_id='human-video' AND body='❤️'"), 1, 'a duplicate heart creates no second DM');

// 6. AI story reply: typing first, one in-character answer in the same DM, then typing stops.
let releaseAi;
globalThis.__aiHandler = () => new Promise((resolve) => {
  releaseAi = () => resolve('That pier sunset was pure gold — where should I shoot next, the harbor?');
});
const aiReply = await data(await handlers.storyReply(request(friend, 'POST', { text: 'Where was this taken?' }), env, { id: 'ai-sunset' }));
assert.equal(aiReply.ok, true);
assert.equal(aiReply.ai_replying, true, 'story owner is an AI character');
assert.ok(aiReply.thread_id);
assert.ok(aiReply.message_id);
assert.equal(globalThis.__aiCalls.length, 1, 'one AI generation starts for one message');
const aiThreadBefore = await data(await handlers.threadMessages(request('ai'), env, { id: aiReply.thread_id }));
assert.equal(aiThreadBefore.length, 1);
assert.equal(aiThreadBefore[0].body, 'Where was this taken?');
assert.equal(aiThreadBefore[0].kind, 'story_reply');
const pendingTyping = await data(await handlers.threadTyping(request('ai'), env, { id: aiReply.thread_id }));
assert.deepEqual(pendingTyping.typing, ['nova'], 'typing indicator is on while the AI answer is pending');
assert.equal(db.prepare('SELECT status FROM story_reply_ai WHERE message_id=?').get(aiReply.message_id).status, 'pending');
const firstCall = globalThis.__aiCalls[0];
assert.ok(firstCall.system.includes('Nova'), 'AI system prompt names the character');
assert.ok(firstCall.system.includes('@nova'));
assert.ok(firstCall.system.includes('Travel photographer chasing sunsets'));
assert.ok(firstCall.prompt.includes('Golden hour at the pier'), 'AI prompt includes the story caption');
assert.ok(firstCall.prompt.includes('Where should I shoot next?'), 'AI prompt includes the story question sticker');
assert.ok(firstCall.prompt.includes('Where was this taken?'), 'AI prompt includes the viewer reply');
assert.equal(typeof releaseAi, 'function');
releaseAi();
await waitFor(() => count("SELECT COUNT(*) AS count FROM messages WHERE thread_id=? AND sender_id='ai'", aiReply.thread_id) === 1, 'AI answer message');
await waitFor(() => db.prepare('SELECT status FROM story_reply_ai WHERE message_id=?').get(aiReply.message_id).status === 'done', 'AI row done');
const doneTyping = await data(await handlers.threadTyping(request('ai'), env, { id: aiReply.thread_id }));
assert.deepEqual(doneTyping.typing, [], 'typing indicator clears after the answer');
const aiThreadAfter = await data(await handlers.threadMessages(request(friend), env, { id: aiReply.thread_id }));
assert.equal(aiThreadAfter.length, 2);
const aiMessage = aiThreadAfter.find((message) => message.sender_id === 'ai');
assert.ok(aiMessage, 'AI answer lands in the same DM thread');
assert.equal(aiMessage.kind, 'text');
assert.equal(aiMessage.body, 'That pier sunset was pure gold — where should I shoot next, the harbor?');
assert.ok(aiThreadAfter.some((message) => message.kind === 'story_reply' && message.body === 'Where was this taken?'), 'the viewer reply stays beside the answer');
const aiRow = db.prepare('SELECT * FROM story_reply_ai WHERE message_id=?').get(aiReply.message_id);
assert.equal(aiRow.reply_message_id, aiMessage.id);
assert.ok(aiRow.completed_at);
const viewerNote = db.prepare("SELECT * FROM notifications WHERE user_id='friend' AND type='message' AND thread_id=?").get(aiReply.thread_id);
assert.ok(viewerNote, 'viewer gets an in-app notification for the AI answer');
assert.equal(viewerNote.actor_id, 'ai');
// One reply per message: claiming the same message again refuses a second AI answer.
const duplicateClaim = await handlers.queueAiStoryReply(
  request(friend, 'POST'),
  env,
  { id: 'ai-sunset', user_id: 'ai', caption: 'Golden hour at the pier', media_type: 'IMAGE', stickers: JSON.stringify([{ type: 'question', question: 'Where should I shoot next?' }]) },
  { id: 'friend', username: 'friend' },
  { messageId: aiReply.message_id, threadId: aiReply.thread_id, text: 'Where was this taken?' }
);
assert.equal(duplicateClaim, false);
assert.equal(globalThis.__aiCalls.length, 1, 'no second AI generation for the same message');
assert.equal(count("SELECT COUNT(*) AS count FROM messages WHERE thread_id=? AND sender_id='ai'", aiReply.thread_id), 1, 'no spam AI message');

// 7. AI heart reaction: the character answers in character to the heart, once.
globalThis.__aiHandler = async () => 'A heart for that sunset! Next time I will shoot the harbor at dusk.';
const aiHeart = await data(await handlers.reactStory(request(friend, 'POST', { liked: true }), env, { id: 'ai-sunset' }));
assert.equal(aiHeart.ok, true);
assert.equal(aiHeart.reaction_count, 1);
assert.equal(aiHeart.thread_id, aiReply.thread_id, 'AI reaction DM is the same conversation');
assert.equal(aiHeart.ai_replying, true);
assert.equal(globalThis.__aiCalls.length, 2, 'one AI generation for the heart reaction');
const heartCall = globalThis.__aiCalls[1];
assert.ok(heartCall.system.includes('reacted to your story'));
assert.ok(heartCall.prompt.includes('Golden hour at the pier'));
assert.ok(heartCall.prompt.includes('❤️'));
await waitFor(() => count("SELECT COUNT(*) AS count FROM messages WHERE thread_id=? AND sender_id='ai'", aiReply.thread_id) === 2, 'AI answer to heart');
const aiThreadWithHeart = await data(await handlers.threadMessages(request(friend), env, { id: aiReply.thread_id }));
const aiHeartMessage = aiThreadWithHeart.find((message) => message.sender_id === 'friend' && message.body === '❤️');
assert.ok(aiHeartMessage);
assert.equal(aiHeartMessage.kind, 'story_reply');
assert.equal(aiHeartMessage.story_id, 'ai-sunset');
const latestAi = aiThreadWithHeart.filter((message) => message.sender_id === 'ai').at(-1);
assert.equal(latestAi.kind, 'text');
assert.equal(latestAi.body, 'A heart for that sunset! Next time I will shoot the harbor at dusk.');
const duplicateAiHeart = await data(await handlers.reactStory(request(friend, 'POST', { liked: true }), env, { id: 'ai-sunset' }));
assert.equal(duplicateAiHeart.ai_replying, false);
assert.equal(duplicateAiHeart.thread_id, null);
assert.equal(globalThis.__aiCalls.length, 2, 'a duplicate heart does not trigger another AI reply');
assert.equal(count("SELECT COUNT(*) AS count FROM messages WHERE thread_id=? AND sender_id='ai'", aiReply.thread_id), 2);

// 8. Expired story: the preview becomes Story unavailable, the message stays.
const expiredReply = await data(await handlers.storyReply(request(friend, 'POST', { text: 'Remember this one' }), env, { id: 'human-temp' }));
const beforeExpiry = (await data(await handlers.threadMessages(request('owner'), env, { id: expiredReply.thread_id }))).find((message) => message.id === expiredReply.message_id);
assert.equal(beforeExpiry.story_unavailable, false);
assert.equal(beforeExpiry.story_id, 'human-temp');
assert.ok(beforeExpiry.story_thumbnail.includes('/media/story/owner/temp.jpg'));
db.exec("UPDATE stories SET expires_at='2000-01-01T00:00:00.000Z' WHERE id='human-temp'");
const ownerAfterExpiry = (await data(await handlers.threadMessages(request('owner'), env, { id: expiredReply.thread_id }))).find((message) => message.id === expiredReply.message_id);
assert.equal(ownerAfterExpiry.kind, 'story_reply');
assert.equal(ownerAfterExpiry.story_reply, true);
assert.equal(ownerAfterExpiry.story_unavailable, true);
assert.equal(ownerAfterExpiry.story_id, null);
assert.ok(ownerAfterExpiry.story_thumbnail.includes('/media/story/owner/temp.jpg'), 'expired story keeps its thumbnail dimmed in the DM');
assert.equal(ownerAfterExpiry.story_caption, 'Temporary shot');
assert.equal(ownerAfterExpiry.story_action, 'reply');
assert.equal(ownerAfterExpiry.body, 'Remember this one', 'the message body stays after expiry');
const friendAfterExpiry = (await data(await handlers.threadMessages(request(friend), env, { id: expiredReply.thread_id }))).find((message) => message.id === expiredReply.message_id);
assert.equal(friendAfterExpiry.story_unavailable, true);
assert.equal(friendAfterExpiry.body, 'Remember this one');
await assert.rejects(() => handlers.storyReply(request(friend, 'POST', { text: 'Too late' }), env, { id: 'human-temp' }), (error) => error.status === 404);
await assert.rejects(() => handlers.storyReply(request(friend, 'POST', { text: 'Too late' }), env, { id: 'old-ai' }), (error) => error.status === 404);

// 9. Owner sees who liked the story; anyone else gets 403. Owners cannot reply to their own story.
const likes = await data(await handlers.storyLikes(request('owner'), env, { id: 'human-video' }));
assert.equal(likes.length, 1);
assert.equal(likes[0].username, 'friend');
assert.equal(likes[0].display_name, 'Friend');
assert.ok(likes[0].avatar_url.includes('/media/profile/friend/avatar.jpg'));
assert.equal(likes[0].emoji, '❤️');
assert.ok(likes[0].reacted_at);
await assert.rejects(() => handlers.storyLikes(request('friend'), env, { id: 'human-video' }), (error) => error.status === 403);
await assert.rejects(() => handlers.storyReply(request('owner', 'POST', { text: 'Me' }), env, { id: 'human-photo' }), (error) => error.status === 400 && error.code === 'own_story');
const aiLikes = await data(await handlers.storyLikes(request('ai'), env, { id: 'ai-sunset' }));
assert.deepEqual(aiLikes.map((row) => row.username), ['friend']);

// 10. Retry idempotency: the same client_reply_id never creates a second DM or notification.
const retryOne = await data(await handlers.storyReply(request(friend, 'POST', { text: 'Retry me', client_reply_id: 'retry-0001' }), env, { id: 'human-photo' }));
const retryTwo = await data(await handlers.storyReply(request(friend, 'POST', { text: 'Retry me', client_reply_id: 'retry-0001' }), env, { id: 'human-photo' }));
assert.equal(retryTwo.message_id, retryOne.message_id);
assert.equal(retryTwo.duplicate, true);
assert.equal(count("SELECT COUNT(*) AS count FROM messages WHERE body='Retry me'"), 1, 'retry does not duplicate the DM');
const retryList = await data(await handlers.listThreads(request('owner'), env));
const retryThread = retryList.find((thread) => thread.id === retryOne.thread_id);
assert.equal(retryThread.last_kind, 'story_reply');
assert.equal(retryThread.last_story_action, 'reply');
assert.equal(retryThread.last_sender, 'friend');

// 11. Highlight replies keep their highlight id so the DM label and open target work.
const highlightReply = await data(await handlers.storyReply(request(friend, 'POST', { text: 'Highlight love' }), env, { id: 'human-highlight' }));
const highlightMessage = (await data(await handlers.threadMessages(request('owner'), env, { id: highlightReply.thread_id }))).find((message) => message.id === highlightReply.message_id);
assert.equal(highlightMessage.story_highlight_id, 'hl-1');
assert.equal(highlightMessage.story_owner, 'maya');
assert.equal(highlightMessage.story_unavailable, false);
assert.equal(highlightMessage.story_id, 'human-highlight');
assert.ok(highlightMessage.story_thumbnail.includes('/media/story/owner/highlight.jpg'));
await assert.rejects(() => handlers.threadTyping(request(other), env, { id: aiReply.thread_id }), (error) => error.status === 403);

console.log('Story reply, reaction, AI character and expiry worker checks passed');
