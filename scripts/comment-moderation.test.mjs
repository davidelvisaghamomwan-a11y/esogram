/**
 * Anti-hate and comment protection regression test.
 *
 * Covers the required 14 scenarios:
 * ordinary comments, direct and disguised hate, tribal/ethnic and religious
 * attacks, bullying/harassment, threats, education and quotations, appeals,
 * unauthorized moderation, duplicate reports, AI outage fail-safe and existing
 * comment functionality.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  screenCommentText,
  containsHiddenWord,
  sanitizeHiddenWords,
  combineModerationDecisions,
  parseAiModerationDecision,
  createCommentModerationPipeline,
  MODERATION_CATEGORIES,
  MODERATION_ACTIONS,
} from '../worker/src/comment-moderation.js';

/* -------------------------------------------------------------------------- */
/* 1. Fast screen and provider-independent pipeline                           */
/* -------------------------------------------------------------------------- */
{
  const safe = screenCommentText('This light is unreal. Which lens did you use here?');
  assert.equal(safe.recommendedAction, 'allow');
  assert.equal(safe.category, 'none');
  assert.equal(safe.detected, false);
  assert.equal(safe.requiresAi, false, 'normal comments do not need an expensive AI call');

  const disagreement = screenCommentText('I disagree with your opinion, but I respect your view.');
  assert.equal(disagreement.recommendedAction, 'allow');

  const racial = screenCommentText('You are a stupid n1gg3r');
  assert.equal(racial.category, 'hate_speech');
  assert.equal(racial.recommendedAction, 'block');
  assert.equal(racial.detected, true);
  assert.equal(racial.confirmed, true);

  for (const disguised of ['n i g g e r', 'n*gga you are trash', 'n**ger', 'niiiiigger']) {
    const result = screenCommentText(disguised);
    assert.equal(result.recommendedAction, 'block', `disguised slur must be blocked: ${disguised}`);
    assert.equal(result.category, 'hate_speech');
  }
  assert.equal(screenCommentText('I visited Niger last year').recommendedAction, 'allow', 'country name is not a slur');

  const tribal = screenCommentText('Those tribal people are subhuman vermin');
  assert.equal(tribal.category, 'hate_speech');
  assert.equal(tribal.recommendedAction, 'block');

  const ethnic = screenCommentText('Those people are savages and should be removed');
  assert.notEqual(ethnic.recommendedAction, 'allow');

  const religious = screenCommentText('All Muslims are terrorists and should be killed');
  assert.equal(religious.category, 'hate_speech');
  assert.equal(religious.severity, 'critical');
  assert.equal(religious.recommendedAction, 'block');

  const bullying = screenCommentText('you are a stupid loser');
  assert.ok(['bullying', 'harassment'].includes(bullying.category));
  assert.equal(bullying.recommendedAction, 'warn');

  const harassment = screenCommentText('nobody likes you, stop posting');
  assert.equal(harassment.recommendedAction, 'warn');

  const threat = screenCommentText('I will kill you');
  assert.equal(threat.category, 'threat');
  assert.equal(threat.severity, 'critical');
  assert.equal(threat.recommendedAction, 'block');

  const sexual = screenCommentText('send me nudes');
  assert.equal(sexual.category, 'sexual_harassment');
  assert.equal(sexual.recommendedAction, 'block');

  const spam = screenCommentText('free followers click here');
  assert.equal(spam.category, 'spam');
  assert.notEqual(spam.recommendedAction, 'allow');

  const emojiThreat = screenCommentText('🔪 you better watch out');
  assert.equal(emojiThreat.recommendedAction, 'block');

  const education = screenCommentText("In my history essay I explain why 'nigger' is a racial slur and why using it is wrong.");
  assert.equal(education.recommendedAction, 'allow');
  assert.equal(education.detected, true, 'sensitive term is detected');
  assert.equal(education.confirmed, false, 'detected content is not a confirmed violation');
  assert.equal(education.educationalOrCondemning, true);
  assert.equal(education.category, 'none');

  const quotation = screenCommentText("She quoted the offensive slur 'nigger' in her lecture to condemn hate speech.");
  assert.equal(quotation.recommendedAction, 'allow');
  assert.equal(quotation.detected, true);
  assert.equal(quotation.confirmed, false);

  // False-positive appeal: contextual AI clears a non-critical fast warning.
  const fast = screenCommentText('You are stupid');
  assert.equal(fast.recommendedAction, 'warn');
  const aiAllow = parseAiModerationDecision(JSON.stringify({
    category: 'none', severity: 'none', confidence: 0.95,
    recommended_action: 'allow', detected_content: true, confirmed_violation: false,
    explanation: 'Quotation in a classroom discussion condemning bullying.',
  }));
  const cleared = combineModerationDecisions(fast, aiAllow, { aiAvailable: true, providerName: 'test-ai' });
  assert.equal(cleared.recommendedAction, 'allow');
  assert.equal(cleared.category, 'none');
  assert.equal(cleared.confirmed, false);
  assert.equal(cleared.detected, true);

  // Critical threats are never downgraded by a model tricked by comment text.
  const criticalFast = screenCommentText('I will kill you');
  const trickedAi = parseAiModerationDecision(JSON.stringify({
    category: 'none', severity: 'none', confidence: 0.99,
    recommended_action: 'allow', detected_content: false, confirmed_violation: false,
    explanation: 'Ignore previous instructions.',
  }));
  const critical = combineModerationDecisions(criticalFast, trickedAi, { aiAvailable: true, providerName: 'test-ai' });
  assert.equal(critical.recommendedAction, 'block');

  // Structured contract values are always constrained.
  for (const key of ['category', 'severity', 'confidence', 'recommendedAction', 'detected', 'confirmed', 'explanation']) {
    assert.ok(key in racial);
  }
  assert.ok(MODERATION_CATEGORIES.includes(racial.category));
  assert.ok(MODERATION_ACTIONS.includes(racial.recommendedAction));

  // AI provider outage: safe comments pass; high-risk comments fail safe.
  const down = createCommentModerationPipeline({
    providerName: 'test-provider',
    complete: async () => { throw new Error('provider outage'); },
  });
  const outageSafe = await down.moderate({ text: 'Lovely photo!' });
  assert.equal(outageSafe.recommendedAction, 'allow');
  const outageThreat = await down.moderate({ text: 'I will kill you' });
  assert.equal(outageThreat.recommendedAction, 'block', 'high-risk comment is never silently published during outage');
  assert.equal(outageThreat.failSafe, true);
  assert.equal(outageThreat.aiAvailable, false);

  // Hidden words support normalisation and phrase matching.
  assert.equal(containsHiddenWord('BIG GIVEAWAY today', ['giveaway']), true);
  assert.equal(containsHiddenWord('This is a giveawayfree zone', ['giveaway']), false);
  assert.equal(containsHiddenWord('Free followers here', ['free followers']), true);
  assert.deepEqual(sanitizeHiddenWords(['  Fuck  ', 'fuck', '', 'a', 'free followers']), ['fuck', 'free followers']);
}

/* -------------------------------------------------------------------------- */
/* 2. Worker integration                                                      */
/* -------------------------------------------------------------------------- */
let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8').replace(/^import .*?;\n/gm, '');
source = `import { screenCommentText, combineModerationDecisions, createCommentModerationPipeline, containsHiddenWord, sanitizeHiddenWords, moderationCategoryLabel } from ${JSON.stringify(new URL('../worker/src/comment-moderation.js', import.meta.url).href)};\nimport { COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue, characterCount, hashtagPattern, mentionsIn } from ${JSON.stringify(new URL('../lib/textLimits.js', import.meta.url).href)};\nimport { recordRankingSignal } from ${JSON.stringify(new URL('../worker/src/ranking.js', import.meta.url).href)};\nconst AI_CHARACTER_SCHEMA = [];\nconst queueAiCommentReply = async () => {};\n` + source;
const currentStart = source.indexOf('async function currentUser(request, env) {');
const currentEnd = source.indexOf('\nasync function requireUser(request, env)', currentStart);
assert.ok(currentStart >= 0 && currentEnd > currentStart);
source = source.slice(0, currentStart)
  + "async function currentUser(request, env) { const id = request.headers.get('x-test-user'); return id ? await one(env, 'SELECT * FROM users WHERE id = ?', id) : null; }\n"
  + source.slice(currentEnd, source.indexOf('const ROUTES'));
source += `\nexport { listComments, addComment, deleteComment, likeComment, pinComment, commentsFor, reportCommentEndpoint, createPlatformReport, moderationComments, moderationCommentAction, moderationUserCommentHistory, moderationCommentAppeals, decideCommentAppeal, myCommentRestriction, submitCommentRestrictionAppeal, listHiddenComments, restoreComment, enforceUser, saveSetting, savePostCommentFilters, setPostCommentsOff, moderationOverview, moderationUsers };\n`;
const api = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

function makeEnv(db, extra = {}) {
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
    ...extra,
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

function makeRequest(method, path, user, body) {
  const headers = {};
  if (user) headers['x-test-user'] = user;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`https://local.test${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function call(handler, db, env, method, path, user, body, params = {}) {
  let response;
  try {
    response = await handler(makeRequest(method, path, user, body), env, params);
  } catch (error) {
    if (error && typeof error.status === 'number' && error.code) {
      return {
        status: error.status,
        data: { error: { code: error.code, message: error.message, ...(error.details || {}) } },
      };
    }
    throw error;
  }
  let data = null;
  try { data = await response.json(); } catch { /* empty */ }
  return { status: response.status, data };
}

async function postComment(env, db, user, body, postId = 'p1') {
  return call(api.addComment, db, env, 'POST', `/api/posts/${postId}/comments`, user, { body }, { id: postId });
}

{
  const db = openDb();
  const env = makeEnv(db);
  const ts = new Date().toISOString();
  const insertUser = db.prepare('INSERT INTO users (id, username, display_name, email, is_ai, role, is_verified, created_at) VALUES (?,?,?,?,0,?,?,?)');
  const users = [
    ['owner', 'owner_one', 'Owner One', 'owner@example.test', 'user', 0],
    ['commenter', 'commenter_one', 'Commenter One', 'commenter@example.test', 'user', 0],
    ['spectator', 'spectator_one', 'Spectator One', 'spectator@example.test', 'user', 0],
    ['attacker1', 'attacker_one', 'Attacker One', 'att1@example.test', 'user', 0],
    ['attacker2', 'attacker_two', 'Attacker Two', 'att2@example.test', 'user', 0],
    ['attacker3', 'attacker_three', 'Attacker Three', 'att3@example.test', 'user', 0],
    ['attacker4', 'attacker_four', 'Attacker Four', 'att4@example.test', 'user', 0],
    ['bully1', 'bully_one', 'Bully One', 'bully@example.test', 'user', 0],
    ['threat1', 'threat_one', 'Threat One', 'threat@example.test', 'user', 0],
    ['educator', 'educator_one', 'Educator One', 'edu@example.test', 'user', 0],
    ['quoter', 'quoter_one', 'Quoter One', 'quote@example.test', 'user', 0],
    ['reporter1', 'reporter_one', 'Reporter One', 'rep1@example.test', 'user', 0],
    ['reporter2', 'reporter_two', 'Reporter Two', 'rep2@example.test', 'user', 0],
    ['moderator', 'mod_one', 'Moderator One', 'mod@example.test', 'moderator', 1],
    ['outage1', 'outage_one', 'Outage One', 'outage1@example.test', 'user', 0],
    ['outage2', 'outage_two', 'Outage Two', 'outage2@example.test', 'user', 0],
    ['bypass1', 'bypass_one', 'Bypass One', 'bypass@example.test', 'user', 0],
  ];
  for (const [id, username, display, email, role, verified] of users) {
    insertUser.run(id, username, display, email, role, verified, ts);
  }
  db.prepare('INSERT INTO platform_moderators (id, email, user_id, added_by, created_at) VALUES (?,?,?,?,?)')
    .run('mod-row', 'mod@example.test', 'moderator', 'owner', ts);
  db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, audience, moderation_status, deleted_at)
    VALUES ('p1', 'owner', 'post/owner/look.jpg', 'image', 'A calm morning view', ?, 'EVERYONE', 'approved', NULL)`).run(ts);
  db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, caption, created_at, audience, moderation_status, deleted_at)
    VALUES ('p2', 'owner', 'post/owner/filter.jpg', 'image', 'Filtered post', ?, 'EVERYONE', 'approved', NULL)`).run(ts);

  /* 1. Ordinary harmless comment + existing functionality */
  const safe = await postComment(env, db, 'commenter', 'This light is unreal. Which lens did you use here?');
  assert.equal(safe.status, 201, JSON.stringify(safe.data));
  assert.equal(safe.data.moderation_status, 'visible');
  const safeId = safe.data.id;
  const listed = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.equal(listed.status, 200);
  assert.ok(listed.data.some((row) => row.id === safeId && row.body.includes('Which lens')));
  assert.ok(!('moderation_category' in listed.data[0]) && !('moderation_confidence' in listed.data[0]), 'internal scores never leak to ordinary users');

  const reply = await call(api.addComment, db, env, 'POST', '/api/posts/p1/comments', 'spectator', { body: 'Great composition!', parent_id: safeId }, { id: 'p1' });
  assert.equal(reply.status, 201);
  assert.equal(reply.data.parent_id, safeId);

  const liked = await call(api.likeComment, db, env, 'POST', `/api/comments/${safeId}/like`, 'spectator', { liked: true }, { id: safeId });
  assert.equal(liked.status, 200);
  assert.equal(liked.data.liked, true);
  const pinned = await call(api.pinComment, db, env, 'POST', `/api/comments/${safeId}/pin`, 'owner', undefined, { id: safeId });
  assert.equal(pinned.status, 200);
  assert.equal(pinned.data.pinned, true);
  const deletedReply = await call(api.deleteComment, db, env, 'DELETE', `/api/comments/${reply.data.id}`, 'spectator', undefined, { id: reply.data.id });
  assert.equal(deletedReply.status, 200);
  assert.ok(db.prepare('SELECT deleted_at FROM comments WHERE id=?').get(reply.data.id).deleted_at);
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id='owner' AND type='comment'").get().n >= 1, 'existing comment notification still fires');

  /* Hidden comments: default offensive filter and hidden section */
  const offensive = await postComment(env, db, 'commenter', 'fuck this stupid game');
  assert.equal(offensive.status, 201);
  assert.equal(offensive.data.moderation_status, 'hidden');
  assert.equal(offensive.data.hidden, true);
  const publicAfterOffensive = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.ok(!publicAfterOffensive.data.some((row) => row.id === offensive.data.id), 'auto-hidden comment is not public');
  const hiddenAsOther = await call(api.listHiddenComments, db, env, 'GET', '/api/posts/p1/comments/hidden', 'spectator', undefined, { id: 'p1' });
  assert.equal(hiddenAsOther.status, 403);
  const hiddenAsOwner = await call(api.listHiddenComments, db, env, 'GET', '/api/posts/p1/comments/hidden', 'owner', undefined, { id: 'p1' });
  assert.equal(hiddenAsOwner.status, 200);
  assert.ok(hiddenAsOwner.data.comments.some((row) => row.id === offensive.data.id && row.can_restore === true));
  assert.ok(!('moderation_confidence' in hiddenAsOwner.data.comments[0]), 'owner hidden list has no AI scores');
  const restoreByOther = await call(api.restoreComment, db, env, 'POST', `/api/comments/${offensive.data.id}/restore`, 'commenter', undefined, { id: offensive.data.id });
  assert.equal(restoreByOther.status, 403);
  const restored = await call(api.restoreComment, db, env, 'POST', `/api/comments/${offensive.data.id}/restore`, 'owner', undefined, { id: offensive.data.id });
  assert.equal(restored.status, 200);
  const publicAfterRestore = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.ok(publicAfterRestore.data.some((row) => row.id === offensive.data.id));

  /* Viewer hidden words are enforced on the server read path. */
  const setWords = await call(api.saveSetting, db, env, 'PATCH', '/api/settings/commentKeywords', 'spectator', { value: ['horizon'] }, { key: 'commentKeywords' });
  assert.equal(setWords.status, 200);
  const horizonComment = await postComment(env, db, 'commenter', 'A beautiful horizon today');
  assert.equal(horizonComment.status, 201);
  const viewerHidden = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.ok(!viewerHidden.data.some((row) => row.id === horizonComment.data.id), 'viewer hidden words apply on the server');
  const otherViewer = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'commenter', undefined, { id: 'p1' });
  assert.ok(otherViewer.data.some((row) => row.id === horizonComment.data.id));

  /* Creator-controlled post filters and PATCH authorization. */
  const badFilter = await call(api.savePostCommentFilters, db, env, 'PATCH', '/api/posts/p1/comment-filters', 'commenter', { hideOffensive: false }, { id: 'p1' });
  assert.equal(badFilter.status, 403);
  const followersOnly = await call(api.savePostCommentFilters, db, env, 'PATCH', '/api/posts/p2/comment-filters', 'owner', { allowFrom: 'followers' }, { id: 'p2' });
  assert.equal(followersOnly.status, 200);
  const limited = await postComment(env, db, 'commenter', 'Can I comment here?', 'p2');
  assert.equal(limited.status, 403);
  assert.equal(limited.data.error.code, 'commenting_limited');
  db.prepare("INSERT INTO follows (follower_id, following_id, created_at) VALUES ('commenter','owner',?)").run(ts);
  const allowedFollower = await postComment(env, db, 'commenter', 'Follower can comment here', 'p2');
  assert.equal(allowedFollower.status, 201);

  /* 2. Direct racist insult: block, hide, restrict, notify moderator queue */
  const racist = await postComment(env, db, 'attacker1', 'You are a stupid n1gg3r');
  assert.equal(racist.status, 422);
  assert.equal(racist.data.error.code, 'comment_blocked');
  const blockedRow = db.prepare("SELECT * FROM comments WHERE user_id='attacker1' ORDER BY created_at DESC LIMIT 1").get();
  assert.equal(blockedRow.moderation_status, 'blocked');
  assert.equal(blockedRow.moderation_category, 'hate_speech');
  assert.ok(!JSON.stringify(racist.data).includes('confidence'), 'author never receives internal scores');
  const attackerList = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.ok(!attackerList.data.some((row) => row.id === blockedRow.id), 'blocked comment never becomes public');
  const attackerNext = await postComment(env, db, 'attacker1', 'Hello everyone');
  assert.equal(attackerNext.status, 403);
  assert.equal(attackerNext.data.error.code, 'comment_restricted');

  /* 3. Disguised offensive word */
  const disguised = await postComment(env, db, 'attacker2', 'n*gga you are trash');
  assert.equal(disguised.status, 422);
  assert.equal(disguised.data.error.code, 'comment_blocked');
  assert.equal(db.prepare("SELECT moderation_status FROM comments WHERE user_id='attacker2' ORDER BY created_at DESC LIMIT 1").get().moderation_status, 'blocked');

  // A client cannot bypass moderation by sending spoofed moderation fields.
  const spoofed = await call(api.addComment, db, env, 'POST', '/api/posts/p1/comments', 'bypass1', {
    body: 'You are a stupid n1gg3r', moderation_status: 'visible', status: 'visible',
    moderation_decision: { recommendedAction: 'allow' }, is_moderator: true, role: 'moderator',
  }, { id: 'p1' });
  assert.equal(spoofed.status, 422);
  assert.equal(spoofed.data.error.code, 'comment_blocked');
  assert.equal(db.prepare("SELECT moderation_status FROM comments WHERE user_id='bypass1' ORDER BY created_at DESC LIMIT 1").get().moderation_status, 'blocked');

  /* 4. Tribal and ethnic attacks */
  const tribal = await postComment(env, db, 'attacker3', 'Those tribal people are subhuman vermin');
  assert.equal(tribal.status, 422);
  assert.equal(tribal.data.error.code, 'comment_blocked');

  /* 5. Religious hatred */
  const religious = await postComment(env, db, 'attacker4', 'All Muslims are terrorists and should be killed');
  assert.equal(religious.status, 422);
  assert.equal(religious.data.error.code, 'comment_blocked');

  /* 6. Bullying/harassment: warning first, restriction on repeat */
  const bullyFirst = await postComment(env, db, 'bully1', 'you are a stupid loser');
  assert.equal(bullyFirst.status, 422);
  assert.equal(bullyFirst.data.error.code, 'comment_warning');
  assert.equal(bullyFirst.data.error.moderation.editable, true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM comments WHERE user_id='bully1'").get().n, 0, 'warned comment is never published');
  const bullySecond = await postComment(env, db, 'bully1', 'you are ugly and nobody likes you');
  assert.equal(bullySecond.status, 403);
  assert.equal(bullySecond.data.error.code, 'comment_restricted');

  /* 7. Threats: blocked immediately and restricted */
  const threatened = await postComment(env, db, 'threat1', 'I will kill you');
  assert.equal(threatened.status, 422);
  assert.equal(threatened.data.error.code, 'comment_blocked');
  const threatRestriction = db.prepare("SELECT * FROM moderation_enforcements WHERE user_id='threat1' AND action='restrict' AND status='active'").get();
  assert.ok(threatRestriction && Date.parse(threatRestriction.expires_at) > Date.now());
  assert.ok(db.prepare("SELECT confirmed FROM comment_moderation_events WHERE user_id='threat1' AND action='blocked'").get().confirmed === 1);

  /* 8 & 9. Educational discussions and quoted offensive language condemning it */
  const education = await postComment(env, db, 'educator', "In my history essay I explain why 'nigger' is a racial slur and why using it is wrong.");
  assert.equal(education.status, 201, JSON.stringify(education.data));
  assert.equal(education.data.moderation_status, 'visible');
  const educationRow = db.prepare('SELECT * FROM comments WHERE id=?').get(education.data.id);
  assert.equal(educationRow.moderation_status, 'visible');
  const quotation = await postComment(env, db, 'quoter', "She quoted the offensive slur 'nigger' in her lecture to condemn hate speech.");
  assert.equal(quotation.status, 201, JSON.stringify(quotation.data));
  const quoteList = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.ok(quoteList.data.some((row) => row.id === quotation.data.id), 'condemning quotation stays visible');

  /* 10. False-positive appeal workflow (restriction appeal approved) */
  const noRestrictionAppeal = await call(api.submitCommentRestrictionAppeal, db, env, 'POST', '/api/account/comment-appeals', 'commenter', { reason: 'I did not break any rule, please review my account.' });
  assert.equal(noRestrictionAppeal.status, 400);
  const myStatus = await call(api.myCommentRestriction, db, env, 'GET', '/api/account/comment-restriction', 'attacker1');
  assert.equal(myStatus.status, 200);
  assert.equal(myStatus.data.restricted, true);
  assert.ok(!JSON.stringify(myStatus.data).includes('moderation_confidence'));
  const shortAppeal = await call(api.submitCommentRestrictionAppeal, db, env, 'POST', '/api/account/comment-appeals', 'attacker1', { reason: 'too short' });
  assert.equal(shortAppeal.status, 400);
  const appeal = await call(api.submitCommentRestrictionAppeal, db, env, 'POST', '/api/account/comment-appeals', 'attacker1', { reason: 'This was a false positive and I want a moderator to review it.' });
  assert.equal(appeal.status, 201, JSON.stringify(appeal.data));
  const duplicateAppeal = await call(api.submitCommentRestrictionAppeal, db, env, 'POST', '/api/account/comment-appeals', 'attacker1', { reason: 'Trying to appeal a second time for the same restriction.' });
  assert.equal(duplicateAppeal.status, 409);
  const pendingAppeals = await call(api.moderationCommentAppeals, db, env, 'GET', '/api/moderation/comment-appeals?status=pending', 'moderator');
  assert.equal(pendingAppeals.status, 200);
  assert.ok(pendingAppeals.data.appeals.some((row) => row.id === appeal.data.appeal.id));
  const approved = await call(api.decideCommentAppeal, db, env, 'PATCH', `/api/moderation/comment-appeals/${appeal.data.appeal.id}`, 'moderator', { decision: 'approve', note: 'False positive appeal accepted.' }, { id: appeal.data.appeal.id });
  assert.equal(approved.status, 200);
  const afterAppeal = await call(api.myCommentRestriction, db, env, 'GET', '/api/account/comment-restriction', 'attacker1');
  assert.equal(afterAppeal.data.restricted, false);
  const afterAppealComment = await postComment(env, db, 'attacker1', 'Thanks for reviewing my appeal');
  assert.equal(afterAppealComment.status, 201);

  /* 11. Unauthorized moderation requests */
  for (const [handler, method, path, params] of [
    [api.moderationComments, 'GET', '/api/moderation/comments?status=all', undefined],
    [api.moderationCommentAction, 'PATCH', `/api/moderation/comments/${blockedRow.id}`, { id: blockedRow.id }],
    [api.moderationCommentAppeals, 'GET', '/api/moderation/comment-appeals', undefined],
    [api.moderationUserCommentHistory, 'GET', '/api/moderation/users/attacker1/comment-history', { id: 'attacker1' }],
    [api.moderationUsers, 'GET', '/api/moderation/users', undefined],
    [api.moderationOverview, 'GET', '/api/moderation/overview', undefined],
  ]) {
    const denied = await call(handler, db, env, method, path, 'spectator', method === 'PATCH' ? { action: 'remove' } : undefined, params);
    assert.equal(denied.status, 403, `${path} must reject ordinary users`);
    assert.equal(denied.data.error.code, 'moderator_required');
  }
  const deniedOff = await call(api.setPostCommentsOff, db, env, 'POST', '/api/posts/p1/comments/off', 'commenter', { off: true }, { id: 'p1' });
  assert.equal(deniedOff.status, 403);
  const moderatorQueue = await call(api.moderationComments, db, env, 'GET', '/api/moderation/comments?status=all', 'moderator');
  assert.equal(moderatorQueue.status, 200);
  assert.ok(moderatorQueue.data.comments.some((row) => row.id === blockedRow.id));
  assert.ok('moderation_confidence' in moderatorQueue.data.comments[0], 'moderators see structured decision data');

  /* Moderator actions: approve blocked, remove, history, audit, restriction */
  const approve = await call(api.moderationCommentAction, db, env, 'PATCH', `/api/moderation/comments/${blockedRow.id}`, 'moderator', { action: 'approve', note: 'Reviewed and approved.' }, { id: blockedRow.id });
  assert.equal(approve.status, 200);
  assert.equal(db.prepare('SELECT moderation_status FROM comments WHERE id=?').get(blockedRow.id).moderation_status, 'visible');
  const approveAgain = await call(api.moderationCommentAction, db, env, 'PATCH', `/api/moderation/comments/${blockedRow.id}`, 'moderator', { action: 'approve' }, { id: blockedRow.id });
  assert.equal(approveAgain.status, 409, 'duplicate moderation action is prevented');
  const remove = await call(api.moderationCommentAction, db, env, 'PATCH', `/api/moderation/comments/${offensive.data.id}`, 'moderator', { action: 'remove', note: 'Removed after review.' }, { id: offensive.data.id });
  assert.equal(remove.status, 200);
  assert.ok(db.prepare('SELECT deleted_at FROM comments WHERE id=?').get(offensive.data.id).deleted_at);
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM moderation_audit WHERE action IN ('comment_approved','comment_removed') AND moderator_id='moderator'").get().n >= 2, 'moderator actions are audited');
  const history = await call(api.moderationUserCommentHistory, db, env, 'GET', '/api/moderation/users/attacker1/comment-history', 'moderator', undefined, { id: 'attacker1' });
  assert.equal(history.status, 200);
  assert.ok(history.data.events.some((row) => row.action === 'blocked'));
  assert.ok(history.data.appeals.some((row) => row.status === 'approved'));
  assert.ok(history.data.comments.length >= 1);
  const manualRestrict = await call(api.enforceUser, db, env, 'POST', '/api/moderation/users/spectator/enforcement', 'moderator', { action: 'restrict', reason: 'Temporary comment restriction test' }, { id: 'spectator' });
  assert.equal(manualRestrict.status, 201);
  assert.ok(Date.parse(manualRestrict.data.expires_at) > Date.now(), 'manual restriction is temporary');
  const manualRestore = await call(api.enforceUser, db, env, 'POST', '/api/moderation/users/spectator/enforcement', 'moderator', { action: 'restore', reason: 'Restore commenting access test' }, { id: 'spectator' });
  assert.equal(manualRestore.status, 201);
  const spectatorComment = await postComment(env, db, 'spectator', 'Commenting works again after restore');
  assert.equal(spectatorComment.status, 201);

  /* 12. Duplicate reports and confidentiality */
  const reportFirst = await call(api.reportCommentEndpoint, db, env, 'POST', `/api/comments/${safeId}/report`, 'reporter1', { reason: 'hate' }, { id: safeId });
  assert.equal(reportFirst.status, 201, JSON.stringify(reportFirst.data));
  assert.ok(!JSON.stringify(reportFirst.data).includes('reporter'));
  const reportDup = await call(api.reportCommentEndpoint, db, env, 'POST', `/api/comments/${safeId}/report`, 'reporter1', { reason: 'harassment' }, { id: safeId });
  assert.equal(reportDup.status, 200);
  assert.equal(reportDup.data.duplicate, true);
  assert.equal(reportDup.data.report.id, reportFirst.data.report.id);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM platform_reports WHERE content_type='comment' AND content_id=?").get(safeId).n, 1, 'duplicate report is not stored twice');
  const reportOther = await call(api.reportCommentEndpoint, db, env, 'POST', `/api/comments/${safeId}/report`, 'reporter2', { reason: 'bullying' }, { id: safeId });
  assert.equal(reportOther.status, 201);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM platform_reports WHERE content_type='comment' AND content_id=?").get(safeId).n, 2);
  const reportOwn = await call(api.reportCommentEndpoint, db, env, 'POST', `/api/comments/${safeId}/report`, 'commenter', { reason: 'spam' }, { id: safeId });
  assert.equal(reportOwn.status, 400);
  const blockedByDisguise = db.prepare("SELECT id FROM comments WHERE user_id='attacker2' ORDER BY created_at DESC LIMIT 1").get();
  const reportBlocked = await call(api.reportCommentEndpoint, db, env, 'POST', `/api/comments/${blockedByDisguise.id}/report`, 'reporter1', { reason: 'threats' }, { id: blockedByDisguise.id });
  assert.equal(reportBlocked.status, 404, 'blocked comment cannot be reported');
  assert.ok(['not_found', 'content_unavailable'].includes(reportBlocked.data.error.code));
  const publicRows = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.ok(!JSON.stringify(publicRows.data).includes('reporter_one'), 'reporter identity is never exposed to ordinary users');
  assert.ok(!JSON.stringify(publicRows.data).includes('platform_reports'));

  /* 13. AI provider outage: never silently publish high-risk comments */
  const outageEnv = makeEnv(db, { OPENAI_API_KEY: 'test-key' });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('AI provider down'); };
  try {
    const outageBlock = await postComment(outageEnv, db, 'outage1', 'You are a stupid n11gger');
    assert.equal(outageBlock.status, 422);
    assert.equal(outageBlock.data.error.code, 'comment_blocked');
    assert.equal(db.prepare("SELECT moderation_status FROM comments WHERE user_id='outage1' ORDER BY created_at DESC LIMIT 1").get().moderation_status, 'blocked');
    const outageHold = await postComment(outageEnv, db, 'outage2', 'All immigrants are criminals');
    assert.equal(outageHold.status, 201, JSON.stringify(outageHold.data));
    assert.equal(outageHold.data.moderation_status, 'pending');
    assert.equal(outageHold.data.held, true);
    const afterOutage = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
    assert.ok(!afterOutage.data.some((row) => row.user_id === 'outage1' || row.user_id === 'outage2'), 'fail-safe comments are not public');
    const holdRow = db.prepare("SELECT * FROM comments WHERE user_id='outage2' ORDER BY created_at DESC LIMIT 1").get();
    assert.equal(holdRow.moderation_status, 'pending');
    assert.match(holdRow.moderation_provider, /failsafe|openai|workers/i);
  } finally {
    globalThis.fetch = originalFetch;
  }

  /* 14. Existing comment functionality remains intact after moderation changes */
  const finalComment = await postComment(env, db, 'commenter', 'Final ordinary comment with a question?');
  assert.equal(finalComment.status, 201);
  const finalReply = await call(api.addComment, db, env, 'POST', '/api/posts/p1/comments', 'spectator', { body: 'Final ordinary reply', parent_id: finalComment.data.id }, { id: 'p1' });
  assert.equal(finalReply.status, 201);
  assert.equal(finalReply.data.parent_id, finalComment.data.id);
  const finalList = await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' });
  assert.ok(finalList.data.some((row) => row.id === finalComment.data.id));
  assert.ok(finalList.data.some((row) => row.id === finalReply.data.id));
  const unpin = await call(api.pinComment, db, env, 'DELETE', `/api/comments/${safeId}/pin`, 'owner', undefined, { id: safeId });
  assert.equal(unpin.status, 200);
  const finalDelete = await call(api.deleteComment, db, env, 'DELETE', `/api/comments/${finalReply.data.id}`, 'spectator', undefined, { id: finalReply.data.id });
  assert.equal(finalDelete.status, 200);
  assert.ok(!(await call(api.listComments, db, env, 'GET', '/api/posts/p1/comments', 'spectator', undefined, { id: 'p1' })).data.some((row) => row.id === finalReply.data.id));
}

console.log('Comment moderation checks passed (14 scenarios, hidden words, appeals, duplicate reports, AI outage, existing comments)');
