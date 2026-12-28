/**
 * Esogram ranking system.
 *
 * Signals are private per account and only change ranking order. They never
 * appear on a profile or in another account's API response. The user can list
 * and reset them from Settings > Suggested content.
 *
 * Score for each candidate, in priority order:
 *   1) viewer behavior: completion, loops/rewatches, shares/saves/comments/likes
 *      per view, minus fast skips;
 *   2) metadata affinity: hashtags/topics, sound/audio and creator affinity
 *      (never a direct follower-count boost), with language and new-topic tests;
 *   3) freshness and quality, minus seen, blocked or low-quality content.
 */

import {
  aiHashtagsFromPost,
  aiTopicsFromPost,
  REEL_INTELLIGENCE_TABLES,
  SIMILAR_USERS_HOME_WEIGHT,
  SIMILAR_USERS_REELS_WEIGHT,
} from './reel-intelligence.js';

export const INTEREST_CATEGORIES = [
  'fashion', 'dance', 'comedy', 'music', 'food', 'travel', 'sports', 'football',
  'beauty', 'art', 'tech', 'gaming', 'fitness', 'movies', 'cars', 'pets',
  'news', 'education', 'business', 'photography',
];

export const COLD_START_SIGNAL_LIMIT = 50;
export const COLD_START_HOURS = 24;

export const RANK_WEIGHTS = {
  interest: 0.22,
  watch: 0.32,
  relationship: 0.08,
  engagement: 0.28,
  recency: 0.04,
  quality: 0.06,
};

export const HIGH_INTENT_WEIGHTS = { share: 5.0, save: 4.0, comment: 3.0, like: 1.5 };
export const FAST_SKIP_SECONDS = 2.5;
export const LOW_VIEW_TEST_LIMIT = 100;

export const RANKING_TABLES = [
  `CREATE TABLE IF NOT EXISTS ranking_signals (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, post_id TEXT, creator_id TEXT,
    signal TEXT NOT NULL, value REAL NOT NULL DEFAULT 1,
    topics_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_signals_user ON ranking_signals (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ranking_topics (
    user_id TEXT NOT NULL, topic TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL, PRIMARY KEY (user_id, topic))`,
  `CREATE TABLE IF NOT EXISTS ranking_creators (
    user_id TEXT NOT NULL, creator_id TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL, PRIMARY KEY (user_id, creator_id))`,
  `CREATE TABLE IF NOT EXISTS ranking_sounds (
    user_id TEXT NOT NULL, sound_id TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL, PRIMARY KEY (user_id, sound_id))`,
  `CREATE TABLE IF NOT EXISTS ranking_hashtags (
    user_id TEXT NOT NULL, hashtag TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL, PRIMARY KEY (user_id, hashtag))`,
  `CREATE TABLE IF NOT EXISTS ranking_blocked_topics (
    user_id TEXT NOT NULL, topic TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, topic))`,
  `CREATE TABLE IF NOT EXISTS ranking_blocked_creators (
    user_id TEXT NOT NULL, creator_id TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, creator_id))`,
  `CREATE TABLE IF NOT EXISTS ranking_preferences (
    user_id TEXT PRIMARY KEY, reset_at TEXT, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ranking_onboarding (
    user_id TEXT PRIMARY KEY, interests_json TEXT NOT NULL DEFAULT '[]',
    country TEXT, city TEXT, language TEXT, skipped INTEGER NOT NULL DEFAULT 0,
    onboarding_done_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS content_rank_stats (
    post_id TEXT PRIMARY KEY, impressions INTEGER NOT NULL DEFAULT 0,
    completions INTEGER NOT NULL DEFAULT 0, quick_skips INTEGER NOT NULL DEFAULT 0,
    rewinds INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0,
    comments INTEGER NOT NULL DEFAULT 0, saves INTEGER NOT NULL DEFAULT 0,
    shares INTEGER NOT NULL DEFAULT 0, watch_seconds REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_blocked_topics_user ON ranking_blocked_topics (user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_blocked_creators_user ON ranking_blocked_creators (user_id)`,
  ...REEL_INTELLIGENCE_TABLES,
];

export async function ensureRankingSchema(env) {
  const db = env?.DB;
  if (!db?.prepare) return;
  for (const statement of RANKING_TABLES) {
    try {
      await db.prepare(statement).run();
    } catch (error) {
      console.error('ranking schema skipped', error?.message ?? error);
    }
  }
}

async function safeFirst(env, sql, ...args) {
  try {
    return await env.DB.prepare(sql).bind(...args).first();
  } catch {
    return null;
  }
}

async function safeAll(env, sql, ...args) {
  try {
    return await env.DB.prepare(sql).bind(...args).all();
  } catch {
    return { results: [] };
  }
}

export async function ensureRankingSchemaStrict(env) {
  for (const statement of RANKING_TABLES) await env.DB.prepare(statement).run();
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'your', 'you', 'are', 'was', 'were', 'have', 'has', 'had',
  'its', 'it', 'not', 'but', 'all', 'can', 'just', 'how', 'what', 'when', 'where', 'who', 'why', 'will', 'our',
  'about', 'into', 'out', 'more', 'very', 'too', 'than', 'then', 'they', 'them', 'she', 'his', 'her', 'him',
  'video', 'reel', 'reels', 'instagram', 'follow', 'like', 'comment', 'share', 'subscribe', 'daily', 'new',
]);

export function normalizeInterests(list) {
  const allowed = new Set(INTEREST_CATEGORIES);
  const result = [];
  for (const item of Array.isArray(list) ? list : []) {
    const topic = cleanTopic(item);
    if (allowed.has(topic) && !result.includes(topic)) result.push(topic);
  }
  return result.slice(0, 12);
}

function cleanLocaleText(value, max) {
  return String(value ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Simple caption language guess; the client may also send its app language. */
export function detectLanguage(text) {
  const value = String(text ?? '').toLowerCase();
  if (/[\u0400-\u04ff]/.test(value)) return 'ru';
  if (/[\u0600-\u06ff]/.test(value)) return 'ar';
  const words = new Set(value.split(/[^a-z\u00c0-\u024f]+/).filter(Boolean));
  const hints = {
    it: ['che', 'sono', 'molto', 'della', 'questo', 'bella', 'grazie', 'dove', 'perche', 'milano', 'roma'],
    es: ['que', 'con', 'para', 'esta', 'muy', 'pero', 'hola', 'gracias', 'como', 'porque'],
    fr: ['les', 'des', 'une', 'avec', 'pour', 'dans', 'tres', 'bonjour', 'merci', 'comment'],
    pt: ['que', 'com', 'para', 'uma', 'nao', 'muito', 'voce', 'obrigado', 'como', 'porque'],
    de: ['und', 'der', 'die', 'das', 'mit', 'fur', 'nicht', 'sehr', 'hallo', 'danke'],
    en: ['the', 'and', 'with', 'this', 'that', 'from', 'your', 'love', 'best', 'new', 'how', 'what'],
  };
  let best = '';
  let bestCount = 0;
  for (const [language, list] of Object.entries(hints)) {
    let count = 0;
    for (const word of list) if (words.has(word)) count += 1;
    if (count > bestCount) { best = language; bestCount = count; }
  }
  return bestCount > 0 ? best : '';
}

export function cleanTopic(value) {
  return String(value ?? '').toLowerCase().replace(/^#+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 40);
}

/** Stable sound key used for sound affinity and back-to-back sound diversity. */
export function soundKeyForPost(post = {}) {
  const explicit = String(post.sound_key ?? '').trim();
  if (explicit) return explicit;
  const track = String(post.audio_track_id ?? '').trim();
  if (track) return track;
  const title = String(post.audio_title ?? '').trim().toLowerCase();
  const artist = String(post.audio_artist ?? '').trim().toLowerCase();
  if (!title && !artist) return '';
  return `audio:${artist}|${title}`.slice(0, 160);
}

export function hashtagsFromPost(post = {}) {
  const tags = new Set();
  const raw = Array.isArray(post.tags) ? post.tags.join(',') : String(post.tags ?? '');
  for (const part of raw.split(/[\s,#]+/)) {
    const tag = cleanTopic(part);
    if (tag.length >= 2) tags.add(tag);
  }
  // AI labels from the reel understanding pass join the same private profile.
  for (const tag of aiHashtagsFromPost(post)) {
    if (tag.length >= 2) tags.add(tag);
  }
  return [...tags].slice(0, 24);
}

/** Build normalized topic list from tags, caption, audio and location. */
export function topicsFromPost(post = {}) {
  const topics = new Set();
  const add = (value) => {
    const topic = cleanTopic(value);
    if (topic.length >= 2) topics.add(topic);
  };
  const rawTags = Array.isArray(post.tags) ? post.tags.join(',') : String(post.tags ?? '');
  for (const tag of rawTags.split(/[\s,#]+/)) add(tag);
  for (const key of ['location_name', 'audio_title', 'audio_artist']) {
    for (const word of String(post[key] ?? '').split(/[^a-zA-Z0-9_]+/)) add(word);
  }
  for (const word of String(post.caption ?? '').toLowerCase().split(/[^a-z0-9_#]+/)) {
    if (word.length >= 4 && !STOP_WORDS.has(word)) add(word);
  }
  // AI content, visual and audio labels are ranking topics too.
  for (const label of aiTopicsFromPost(post)) add(label);
  return [...topics].slice(0, 32);
}

export function topicsFromQuery(query) {
  const topics = new Set();
  for (const word of String(query ?? '').toLowerCase().split(/[^a-z0-9_#]+/)) {
    const topic = cleanTopic(word);
    if (topic.length >= 3 && !STOP_WORDS.has(topic)) topics.add(topic);
  }
  return [...topics].slice(0, 8);
}

const SIGNAL_DELTAS = {
  like: HIGH_INTENT_WEIGHTS.like,
  comment: HIGH_INTENT_WEIGHTS.comment,
  save: HIGH_INTENT_WEIGHTS.save,
  share: HIGH_INTENT_WEIGHTS.share,
  send: HIGH_INTENT_WEIGHTS.share,
  copy_link: 1.0,
  unlike: -HIGH_INTENT_WEIGHTS.like,
  unsave: -HIGH_INTENT_WEIGHTS.save,
  profile_tap: 1.0,
  audio_tap: 1.0,
  follow: 2.0,
  interested: 6.0,
  carousel_swipe: 0.6,
  photo_dwell: 0.5,
  search: 1.0,
  not_interested: -8.0,
  hide: -8.0,
  skip: -1.4,
  impression: 0,
  watch: 0,
};

function boundedNumber(value, min, max, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

/**
 * Apply one private signal. Returns the score changes and makes them visible to
 * the very next ranking request (including inside the same session).
 */
export async function recordRankingSignal(env, userId, input, timestamp = new Date().toISOString()) {
  await ensureRankingSchema(env);
  const signal = String(input?.signal ?? '').trim().toLowerCase();
  const known = Object.prototype.hasOwnProperty.call(SIGNAL_DELTAS, signal) || signal === 'watch';
  if (!known) throw new Error('invalid_signal');

  let post = null;
  if (input?.postId) {
    post = await safeFirst(env,
      `SELECT p.id, p.user_id, p.caption, p.tags, (SELECT name FROM locations WHERE id = p.location_id) AS location_name,
              p.audio_track_id, p.audio_title, p.audio_artist, p.media_type, p.created_at
         FROM posts p WHERE p.id = ?`, String(input.postId));
    if (!post) {
      const ai = await safeFirst(env,
        `SELECT id, character_id AS user_id, body AS caption, '' AS tags, '' AS location_name,
                NULL AS audio_track_id, '' AS audio_title, '' AS audio_artist, media_type, created_at
           FROM ai_character_posts WHERE id = ?`, String(input.postId));
      if (ai) post = { ...ai, caption: ai.caption ?? '' };
    }
  }
  if (signal !== 'search' && !post) throw new Error('missing_post');
  if ((signal === 'search') && !input?.query) throw new Error('missing_query');
  // Attach the stored AI labels so a like, save or full watch teaches the
  // profile the same visual/audio/topic concepts the model found in the reel.
  if (post?.id) {
    const ai = await safeFirst(env,
      `SELECT topics_json, hashtags_json, visual_tags_json, audio_tags_json
         FROM reel_intelligence WHERE post_id = ?`, String(post.id));
    if (ai) {
      post.ai_topics = ai.topics_json;
      post.ai_hashtags = ai.hashtags_json;
      post.ai_visual_tags = ai.visual_tags_json;
      post.ai_audio_tags = ai.audio_tags_json;
    }
  }

  const topics = signal === 'search'
    ? topicsFromQuery(input.query)
    : topicsFromPost(post ?? { caption: input?.caption, tags: input?.tags });
  const hashtags = signal === 'search'
    ? []
    : hashtagsFromPost(post ?? { tags: input?.tags });
  const soundId = signal === 'search' ? '' : soundKeyForPost(post ?? {});
  const creatorId = post?.user_id ?? input?.creatorId ?? null;
  const postId = post?.id ?? input?.postId ?? null;
  const seconds = boundedNumber(input?.seconds, 0, 3600, 0);
  const percent = boundedNumber(input?.percent, 0, 2, 0);
  const value = signal === 'watch' || signal === 'skip' ? seconds : boundedNumber(input?.value, -1, 10, 1);
  let delta = SIGNAL_DELTAS[signal] ?? 0;
  const completedWatch = signal === 'watch' && percent >= 0.85;
  const inputLoops = Math.max(0, Math.min(20, Math.floor(boundedNumber(input?.loops, 0, 20, 0))));
  const rewatched = signal === 'watch' && (Boolean(input?.rewatched) || percent > 1.15 || inputLoops > 0);
  const rewindCount = rewatched ? Math.max(1, inputLoops) : 0;
  const fastSkip = signal === 'skip'
    ? seconds < FAST_SKIP_SECONDS
    : signal === 'watch' && percent < 0.25 && seconds < FAST_SKIP_SECONDS;

  if (signal === 'watch') {
    if (completedWatch) delta = 1.5;
    else if (percent >= 0.5) delta = 0.45;
    else if (percent < 0.25) delta = -1.0;
    else delta = 0;
    if (rewatched) delta += 0.7 + Math.min(0.6, inputLoops * 0.2);
    if (percent >= 0.5) delta += Math.min(0.7, seconds / 40);
    if (fastSkip) delta = -1.2;
  } else if (signal === 'photo_dwell') {
    delta = value >= 2 ? 0.5 : 0.1;
  } else if (signal === 'carousel_swipe') {
    delta = Math.max(0.1, Math.min(1.2, value * 0.4));
  } else if (signal === 'not_interested' || signal === 'hide') {
    delta = SIGNAL_DELTAS[signal];
  }

  const id = `rs_${crypto.randomUUID()}`;
  const statements = [env.DB.prepare(
    `INSERT INTO ranking_signals (id, user_id, post_id, creator_id, signal, value, topics_json, created_at)
     VALUES (?,?,?,?,?,?,?,?)`
  ).bind(id, userId, postId, creatorId, signal, value, JSON.stringify(topics), timestamp)];
  const decay = 0.97;
  for (const topic of delta === 0 ? [] : topics) {
    statements.push(env.DB.prepare(
      `INSERT INTO ranking_topics (user_id, topic, score, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, topic) DO UPDATE SET score = ROUND(score * ${decay} + excluded.score, 4), updated_at = excluded.updated_at`
    ).bind(userId, topic, delta, timestamp));
  }
  if (creatorId && delta !== 0) {
    statements.push(env.DB.prepare(
      `INSERT INTO ranking_creators (user_id, creator_id, score, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, creator_id) DO UPDATE SET score = ROUND(score * ${decay} + excluded.score, 4), updated_at = excluded.updated_at`
    ).bind(userId, creatorId, delta, timestamp));
  }
  if (soundId && delta !== 0) {
    statements.push(env.DB.prepare(
      `INSERT INTO ranking_sounds (user_id, sound_id, score, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, sound_id) DO UPDATE SET score = ROUND(score * ${decay} + excluded.score, 4), updated_at = excluded.updated_at`
    ).bind(userId, soundId, delta, timestamp));
  }
  for (const hashtag of delta === 0 ? [] : hashtags) {
    statements.push(env.DB.prepare(
      `INSERT INTO ranking_hashtags (user_id, hashtag, score, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, hashtag) DO UPDATE SET score = ROUND(score * ${decay} + excluded.score, 4), updated_at = excluded.updated_at`
    ).bind(userId, hashtag, delta, timestamp));
  }
  if (signal === 'not_interested' || signal === 'hide') {
    for (const topic of topics) {
      statements.push(env.DB.prepare(
        `INSERT OR REPLACE INTO ranking_blocked_topics (user_id, topic, created_at) VALUES (?,?,?)`
      ).bind(userId, topic, timestamp));
    }
    if (creatorId) {
      statements.push(env.DB.prepare(
        `INSERT OR REPLACE INTO ranking_blocked_creators (user_id, creator_id, created_at) VALUES (?,?,?)`
      ).bind(userId, creatorId, timestamp));
    }
  }
  if (signal === 'interested') {
    for (const topic of topics) {
      statements.push(env.DB.prepare('DELETE FROM ranking_blocked_topics WHERE user_id = ? AND topic = ?').bind(userId, topic));
    }
    if (creatorId) {
      statements.push(env.DB.prepare('DELETE FROM ranking_blocked_creators WHERE user_id = ? AND creator_id = ?').bind(userId, creatorId));
    }
  }
  if (postId && signal !== 'search') {
    const increments = {
      impression: ['impressions', 1],
      like: ['likes', 1],
      comment: ['comments', 1],
      save: ['saves', 1],
      share: ['shares', 1],
      send: ['shares', 1],
    };
    const inc = increments[signal];
    const completes = completedWatch ? 1 : 0;
    const quickSkip = fastSkip ? 1 : 0;
    const rewind = rewindCount;
    const watched = signal === 'watch' ? seconds : 0;
    statements.push(env.DB.prepare(
      `INSERT INTO content_rank_stats
        (post_id, impressions, completions, quick_skips, rewinds, likes, comments, saves, shares, watch_seconds, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(post_id) DO UPDATE SET
         impressions = impressions + excluded.impressions,
         completions = completions + excluded.completions,
         quick_skips = quick_skips + excluded.quick_skips,
         rewinds = rewinds + excluded.rewinds,
         likes = likes + excluded.likes,
         comments = comments + excluded.comments,
         saves = saves + excluded.saves,
         shares = shares + excluded.shares,
         watch_seconds = watch_seconds + excluded.watch_seconds,
         updated_at = excluded.updated_at`
    ).bind(
      postId,
      signal === 'impression' ? 1 : 0,
      completes,
      quickSkip,
      rewind,
      inc?.[0] === 'likes' ? 1 : 0,
      inc?.[0] === 'comments' ? 1 : 0,
      inc?.[0] === 'saves' ? 1 : 0,
      inc?.[0] === 'shares' ? 1 : 0,
      watched,
      timestamp
    ));
    // A feed card shown to this viewer is a seen post for this account.
    // INSERT OR IGNORE keeps the first view time and never double-counts.
    if (signal === 'impression') {
      statements.push(env.DB.prepare(
        'INSERT OR IGNORE INTO post_views (post_id, user_id, viewed_at) VALUES (?,?,?)'
      ).bind(postId, userId, timestamp));
    }
  }
  if (statements.length) await env.DB.batch(statements);
  return { ok: true, signal, delta: Number(delta.toFixed(3)), topics, immediate: signal === 'not_interested' || signal === 'hide' };
}

export async function getRankingProfile(env, userId, now = Date.now()) {
  await ensureRankingSchema(env);
  const [topicRows, creatorRows, soundRows, hashtagRows, blockedTopicRows, blockedCreatorRows, pref, onboarding, languageSetting, signalCount] = await Promise.all([
    env.DB.prepare('SELECT topic, score, updated_at FROM ranking_topics WHERE user_id = ? ORDER BY score DESC').bind(userId).all(),
    env.DB.prepare('SELECT creator_id, score, updated_at FROM ranking_creators WHERE user_id = ? ORDER BY score DESC').bind(userId).all(),
    safeAll(env, 'SELECT sound_id, score, updated_at FROM ranking_sounds WHERE user_id = ? ORDER BY score DESC', userId),
    safeAll(env, 'SELECT hashtag, score, updated_at FROM ranking_hashtags WHERE user_id = ? ORDER BY score DESC', userId),
    env.DB.prepare('SELECT topic, created_at FROM ranking_blocked_topics WHERE user_id = ? ORDER BY created_at DESC').bind(userId).all(),
    env.DB.prepare('SELECT creator_id, created_at FROM ranking_blocked_creators WHERE user_id = ? ORDER BY created_at DESC').bind(userId).all(),
    safeFirst(env, 'SELECT reset_at FROM ranking_preferences WHERE user_id = ?', userId),
    safeFirst(env, 'SELECT * FROM ranking_onboarding WHERE user_id = ?', userId),
    safeFirst(env, "SELECT value FROM user_settings WHERE user_id = ? AND key = 'language'", userId),
    safeFirst(env, 'SELECT COUNT(*) AS total FROM ranking_signals WHERE user_id = ?', userId),
  ]);
  let savedLanguage = '';
  try { savedLanguage = JSON.parse(String(languageSetting?.value ?? '')); } catch { savedLanguage = String(languageSetting?.value ?? '').replace(/"/g, ''); }
  let interests = [];
  try { interests = normalizeInterests(JSON.parse(String(onboarding?.interests_json ?? '[]'))); } catch { interests = []; }
  const signalTotal = Number(signalCount?.total ?? 0);
  const doneAt = onboarding?.onboarding_done_at ?? null;
  const nowMs = typeof now === 'number' ? now : new Date(now).getTime();
  const ageHours = doneAt ? Math.max(0, (nowMs - new Date(doneAt).getTime()) / 3600000) : null;
  const onboardingProfile = onboarding ? {
    interests,
    country: onboarding.country ?? '',
    city: onboarding.city ?? '',
    language: onboarding.language || savedLanguage || '',
    skipped: Boolean(Number(onboarding.skipped ?? 0)),
    doneAt,
    learned: Boolean(doneAt),
    signalCount: signalTotal,
    ageHours,
    coldStart: Boolean(doneAt) && signalTotal < COLD_START_SIGNAL_LIMIT && (ageHours ?? 0) < COLD_START_HOURS,
  } : null;
  const topicsMap = new Map();
  for (const row of topicRows.results ?? []) topicsMap.set(row.topic, Number(row.score ?? 0));
  const blockedTopics = (blockedTopicRows.results ?? []).map((row) => row.topic);
  const blockedSet = new Set(blockedTopics);
  // Onboarding picks seed full-algorithm topics too, but never override a
  // stronger learned score or a Not interested block.
  for (const topic of interests) {
    if (!blockedSet.has(topic)) topicsMap.set(topic, Math.max(Number(topicsMap.get(topic) ?? 0), 2));
  }
  const topics = [...topicsMap.entries()]
    .filter(([, score]) => score > 0.05)
    .map(([topic, score]) => ({ topic, score: Number(score.toFixed(3)) }))
    .sort((a, b) => b.score - a.score || a.topic.localeCompare(b.topic));
  const topicScores = Object.fromEntries(topicsMap);
  const creatorScores = {};
  for (const row of creatorRows.results ?? []) creatorScores[row.creator_id] = Number(row.score ?? 0);
  const soundScores = {};
  for (const row of soundRows.results ?? []) soundScores[row.sound_id] = Number(row.score ?? 0);
  const hashtagScores = {};
  for (const row of hashtagRows.results ?? []) hashtagScores[row.hashtag] = Number(row.score ?? 0);
  return {
    topics,
    blockedTopics,
    blockedCreators: (blockedCreatorRows.results ?? []).map((row) => row.creator_id),
    topicScores,
    creatorScores,
    soundScores,
    hashtagScores,
    blockedTopicSet: blockedSet,
    blockedCreatorSet: new Set((blockedCreatorRows.results ?? []).map((row) => row.creator_id)),
    onboarding: onboardingProfile,
    language: onboardingProfile?.language || savedLanguage || '',
    coldStart: Boolean(onboardingProfile?.coldStart),
    interestPicks: interests,
    resetAt: pref?.reset_at ?? null,
  };
}

export async function saveOnboarding(env, userId, input = {}, timestamp = new Date().toISOString()) {
  await ensureRankingSchema(env);
  const skipped = Boolean(input.skipped);
  const interests = skipped ? [] : normalizeInterests(input.interests);
  if (!skipped && interests.length < 3) throw new Error('min_interests');
  const existing = await safeFirst(env, 'SELECT * FROM ranking_onboarding WHERE user_id = ?', userId);
  const country = cleanLocaleText(input.country ?? existing?.country, 56).toUpperCase();
  const city = cleanLocaleText(input.city ?? existing?.city, 60);
  const language = cleanLocaleText(input.language ?? existing?.language, 12).toLowerCase();
  // Keep the original onboarding time when the user edits interests later.
  const doneAt = existing?.onboarding_done_at ?? timestamp;
  await env.DB.prepare(
    `INSERT INTO ranking_onboarding (user_id, interests_json, country, city, language, skipped, onboarding_done_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id) DO UPDATE SET interests_json=excluded.interests_json, country=excluded.country, city=excluded.city,
       language=excluded.language, skipped=excluded.skipped, onboarding_done_at=excluded.onboarding_done_at, updated_at=excluded.updated_at`
  ).bind(userId, JSON.stringify(interests), country || null, city || null, language || null, skipped ? 1 : 0, doneAt, existing?.created_at ?? timestamp, timestamp).run();
  if (!skipped && interests.length) {
    const statements = interests.map((topic) => env.DB.prepare(
      `INSERT INTO ranking_topics (user_id, topic, score, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, topic) DO UPDATE SET score = MAX(score, 2), updated_at = excluded.updated_at`
    ).bind(userId, topic, 2, timestamp));
    await env.DB.batch(statements);
  }
  return { ok: true, skipped, interests, country, city, language, onboarding_done_at: doneAt };
}

export async function saveLocale(env, userId, input = {}, timestamp = new Date().toISOString()) {
  await ensureRankingSchema(env);
  const existing = await safeFirst(env, 'SELECT * FROM ranking_onboarding WHERE user_id = ?', userId);
  const country = cleanLocaleText(input.country ?? existing?.country, 56).toUpperCase();
  const city = cleanLocaleText(input.city ?? existing?.city, 60);
  const language = cleanLocaleText(input.language ?? existing?.language, 12).toLowerCase();
  await env.DB.prepare(
    `INSERT INTO ranking_onboarding (user_id, interests_json, country, city, language, skipped, onboarding_done_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id) DO UPDATE SET country=excluded.country, city=excluded.city, language=excluded.language, updated_at=excluded.updated_at`
  ).bind(userId, existing?.interests_json ?? '[]', country || null, city || null, language || null, existing?.skipped ?? 0, existing?.onboarding_done_at ?? null, existing?.created_at ?? timestamp, timestamp).run();
  return { ok: true, country, city, language };
}

/** Delete every private ranking row that belongs to one account. */
export async function deleteRankingUserData(env, userId) {
  await ensureRankingSchema(env);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ranking_signals WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_topics WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_creators WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_sounds WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_hashtags WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_blocked_topics WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_blocked_creators WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_preferences WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_onboarding WHERE user_id = ?').bind(userId),
  ]);
}

export async function resetRankingPreferences(env, userId) {
  await deleteRankingUserData(env, userId);
  const timestamp = new Date().toISOString();
  // Keep only the reset time so the account can start fresh. No signals,
  // learned topics, blocks, selected interests, locale or creator affinity stay.
  await env.DB.prepare(
    `INSERT INTO ranking_preferences (user_id, reset_at, updated_at) VALUES (?,?,?)
     ON CONFLICT(user_id) DO UPDATE SET reset_at = excluded.reset_at, updated_at = excluded.updated_at`
  ).bind(userId, timestamp, timestamp).run();
  return { ok: true, reset_at: timestamp };
}

export async function removeRankingTopic(env, userId, rawTopic) {
  await ensureRankingSchema(env);
  const topic = cleanTopic(rawTopic);
  if (!topic) return { ok: false };
  const onboarding = await safeFirst(env, 'SELECT interests_json FROM ranking_onboarding WHERE user_id = ?', userId);
  let interests = [];
  try { interests = normalizeInterests(JSON.parse(String(onboarding?.interests_json ?? '[]'))); } catch { interests = []; }
  const nextInterests = interests.filter((item) => item !== topic);
  const statements = [
    env.DB.prepare('DELETE FROM ranking_topics WHERE user_id = ? AND topic = ?').bind(userId, topic),
    env.DB.prepare('DELETE FROM ranking_blocked_topics WHERE user_id = ? AND topic = ?').bind(userId, topic),
    env.DB.prepare("DELETE FROM ranking_signals WHERE user_id = ? AND instr(topics_json, ?) > 0").bind(userId, `"${topic}"`),
  ];
  if (onboarding && nextInterests.length !== interests.length) {
    statements.push(env.DB.prepare('UPDATE ranking_onboarding SET interests_json = ?, updated_at = ? WHERE user_id = ?').bind(JSON.stringify(nextInterests), new Date().toISOString(), userId));
  }
  await env.DB.batch(statements);
  return { ok: true, removed: topic, interests: nextInterests };
}

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

function logScale(value, ceiling) {
  if (value <= 0) return 0;
  return clamp01(Math.log1p(value) / Math.log1p(ceiling));
}

export function isCarouselPost(post = {}) {
  const mediaKeys = post.media_keys;
  if (Array.isArray(mediaKeys) && mediaKeys.length > 1) return true;
  if (typeof mediaKeys === 'string') {
    try {
      const parsed = JSON.parse(mediaKeys);
      if (Array.isArray(parsed) && parsed.length > 1) return true;
    } catch { /* not JSON */ }
  }
  return Number(post.slide_count ?? 0) > 0;
}

export function contentQuality(post = {}) {
  const text = `${post.caption ?? ''} ${post.tags ?? ''}`.toLowerCase();
  let score = 0.55;
  if (/watermark|repost|re-upload|reupload|no copyright|credits to|tag the creator/.test(text)) score -= 0.35;
  if (/clickbait|you won'?t believe|must watch|follow for follow|f4f|like if|comment if|dm for/.test(text)) score -= 0.25;
  if (/\b(spam|giveaway|free followers)\b/.test(text)) score -= 0.2;
  if (post.is_original === 1 || post.is_original === true || post.audio_original === 1) score += 0.25;
  if (String(post.media_type) === 'video' && post.duration_ms && Number(post.duration_ms) < 3500) score -= 0.1;
  return clamp01(score);
}

function creatorQuality(stats = {}) {
  const impressions = Math.max(1, Number(stats.impressions ?? 0));
  const finishRate = clamp01(Number(stats.completions ?? 0) / impressions);
  const saveRate = clamp01(Number(stats.saves ?? 0) / impressions);
  const shareRate = clamp01(Number(stats.shares ?? 0) / impressions);
  const commentRate = clamp01(Number(stats.comments ?? 0) / impressions);
  return clamp01(0.35 * finishRate + 0.25 * Math.min(1, saveRate * 8) + 0.25 * Math.min(1, shareRate * 12) + 0.15 * Math.min(1, commentRate * 10));
}

/**
 * Score one candidate post or reel. The returned breakdown shows each of the
 * six weighted parts and every subtraction, so ranking is explainable.
 */
export function scoreCandidate(post, profile = {}, context = {}) {
  const nowMs = context.now ? new Date(context.now).getTime() : Date.now();
  const createdMs = post.created_at ? new Date(post.created_at).getTime() : nowMs;
  const ageHours = Math.max(0, (nowMs - createdMs) / 3600000);
  const topics = post.topics ?? topicsFromPost(post);
  const hashtags = post.hashtags ?? hashtagsFromPost(post);
  const topicScores = profile.topicScores ?? {};
  const hashtagScores = profile.hashtagScores ?? {};
  const soundScores = profile.soundScores ?? {};
  const blockedTopics = profile.blockedTopicSet ?? new Set(profile.blockedTopics ?? []);
  const blockedCreators = profile.blockedCreatorSet ?? new Set(profile.blockedCreators ?? []);
  const blockedTopicHits = topics.filter((topic) => blockedTopics.has(topic));
  const creatorId = post.user_id ?? post.creator_id;
  const blockedCreator = Boolean(creatorId && blockedCreators.has(creatorId));

  // 1) Metadata affinity: hashtags/topics, sound/audio and creator affinity.
  // No follower count is read here; affinity comes only from this account's behavior.
  let affinity = 0;
  let matched = 0;
  for (const topic of topics) {
    const score = Number(topicScores[topic] ?? 0);
    if (score > 0) {
      affinity += score;
      matched += 1;
    }
  }
  let hashtagTotal = 0;
  const matchedHashtags = [];
  for (const hashtag of hashtags) {
    const score = Number(hashtagScores[hashtag] ?? 0);
    if (score > 0) {
      hashtagTotal += score;
      matchedHashtags.push(hashtag);
    }
  }
  const soundId = soundKeyForPost(post);
  const soundScore = soundId ? Math.max(0, Number(soundScores[soundId] ?? 0)) : 0;
  const soundAffinity = clamp01(soundScore / 8);
  const creatorAffinity = clamp01((Number((profile.creatorScores ?? {})[creatorId] ?? 0) || 0) / 10);
  const weights = context.surface === 'reels'
    ? { interest: 0.17, watch: 0.34, relationship: 0.06, engagement: 0.39, recency: 0.03, quality: 0.01 }
    : context.surface === 'home'
      ? { interest: 0.19, watch: 0.24, relationship: 0.16, engagement: 0.26, recency: 0.11, quality: 0.04 }
      : RANK_WEIGHTS;
  const normalizedTopicAffinity = 1 - Math.exp(-affinity / 4.5);
  const hashtagAffinity = 1 - Math.exp(-hashtagTotal / 4.5);
  const newTopicTest = matched === 0 && topics.length > 0 ? (context.exploreNewTopicBoost ?? 0.06) : 0;
  const postLanguage = String(post.language ?? detectLanguage(post.caption ?? '')).toLowerCase();
  const languageMatch = Boolean(profile.language && postLanguage && String(profile.language).toLowerCase().startsWith(postLanguage.split('-')[0]));
  const metadataAffinity = clamp01(
    0.55 * normalizedTopicAffinity + 0.20 * hashtagAffinity + 0.15 * soundAffinity +
    newTopicTest + (languageMatch ? 0.10 : 0)
  );
  const interest = blockedTopicHits.length ? 0 : metadataAffinity;

  // 2) Viewer behavior first: completion, loops/rewatches, shares/saves/
  // comments/likes per view, and a penalty for fast skips.
  const stats = post.stats ?? {};
  const impressions = Number(stats.impressions ?? 0);
  const viewCount = Math.max(0, Number(post.view_count ?? 0));
  const likeCount = Math.max(0, Number(post.like_count ?? 0));
  const finishRate = impressions > 0 ? clamp01(Number(stats.completions ?? 0) / impressions) : null;
  const rewindRate = impressions > 0 ? clamp01(Number(stats.rewinds ?? 0) / impressions) : 0;
  const quickSkipRate = impressions > 0 ? clamp01(Number(stats.quick_skips ?? 0) / impressions) : 0;
  const heuristicFinish = clamp01(0.42 + Math.min(0.35, (viewCount > 0 ? likeCount / viewCount : 0.08) * 1.8) + interest * 0.15);
  const isVideo = String(post.media_type ?? '').toLowerCase() === 'video' || Number(post.duration_ms ?? 0) > 0;
  const lowViewTest = isVideo && !post.seen && viewCount < LOW_VIEW_TEST_LIMIT && ageHours <= 72;
  const explorationBoost = impressions < 40 ? (context.smallCreatorBoost ?? 0.12) * (1 - impressions / 40) : 0;
  const coldStartBoost = lowViewTest ? (context.coldStartTestBoost ?? 0.15) * (1 - viewCount / LOW_VIEW_TEST_LIMIT) : 0;
  const meanSeconds = Number(stats.watch_seconds ?? 0) / Math.max(1, impressions);
  const durationSeconds = Number(post.duration_ms ?? 0) / 1000;
  const watchDepth = context.surface && durationSeconds > 0 ? clamp01(meanSeconds / durationSeconds) : 0;
  const completionRate = finishRate === null ? heuristicFinish : finishRate;
  const rewatchSignal = clamp01(rewindRate * 2.5 + Number(post.rewatches ?? 0) / Math.max(1, viewCount) * 2.5);
  const watch = clamp01(
    completionRate * 0.62 + watchDepth * 0.08 + rewatchSignal * 0.18 +
    explorationBoost + coldStartBoost - quickSkipRate * 0.35
  );

  // 3) Creator affinity from this account's interactions, plus follows.
  const relationship = clamp01((post.is_following ? 0.4 : 0) + (post.is_mutual ? 0.1 : 0) + creatorAffinity * 0.5);

  // 4) High-intent actions per view: share 5.0 > save 4.0 > comment 3.0 > like 1.5.
  const behaviorImpressions = impressions > 0 ? impressions : viewCount;
  const denominator = Math.max(1, behaviorImpressions);
  const saveRate = Number(stats.saves ?? 0) / denominator;
  const shareRate = Number(stats.shares ?? 0) / denominator;
  const commentRate = Number(stats.comments ?? 0) / denominator;
  const likeRate = Math.max(Number(stats.likes ?? 0), likeCount) / denominator;
  const highIntent = clamp01(
    shareRate * HIGH_INTENT_WEIGHTS.share + saveRate * HIGH_INTENT_WEIGHTS.save +
    commentRate * HIGH_INTENT_WEIGHTS.comment + likeRate * HIGH_INTENT_WEIGHTS.like
  );
  const hasBehaviorData = impressions > 0 || viewCount > 0 ||
    Number(stats.shares ?? 0) + Number(stats.saves ?? 0) + Number(stats.comments ?? 0) > 0;
  const engagement = hasBehaviorData ? highIntent : clamp01(0.10 + interest * 0.1);
  const negativeAffinity = context.surface
    ? topics.reduce((sum, topic) => sum + Math.min(0, Number(topicScores[topic] ?? 0)), 0)
    : 0;

  // 5) Recency: gentle 72-hour half-life; fresh content still ranks on merit.
  const recency = clamp01(0.85 * Math.exp(-ageHours / 72) + 0.15 * Math.exp(-ageHours / 720));

  // 6) Quality/originality, plus creator quality learned from rates, not likes.
  const originalQuality = contentQuality(post);
  const learnedQuality = creatorQuality(stats);
  const quality = clamp01(0.6 * originalQuality + 0.4 * learnedQuality);

  // 7) Collaborative matching: viewers with a close taste vector engaged with
  // this reel. The score is 0 when there are no similar viewers, so cold-start
  // and small-account ranking stay unchanged.
  const similarUsers = clamp01(Number(context.similarUsersScore ?? post.similar_users_score ?? 0));
  const similarUsersWeight = context.surface === 'reels'
    ? SIMILAR_USERS_REELS_WEIGHT
    : context.surface === 'home' ? SIMILAR_USERS_HOME_WEIGHT : 0;
  const similarUsersPart = similarUsersWeight * similarUsers;

  const weighted =
    weights.interest * interest +
    weights.watch * watch +
    weights.relationship * relationship +
    weights.engagement * engagement +
    weights.recency * recency +
    weights.quality * quality +
    similarUsersPart;

  const penalties = { seen: 0, blockedTopic: 0, blockedCreator: 0, lowQuality: 0, fastSkip: 0, disinterest: Math.min(0.22, -negativeAffinity * 0.012) };
  if (post.seen) penalties.seen = 0.35;
  if (blockedTopicHits.length) penalties.blockedTopic = 1.0;
  if (blockedCreator) penalties.blockedCreator = 1.0;
  if (originalQuality < 0.35) penalties.lowQuality = 0.2;
  if (impressions >= 20 && quickSkipRate >= 0.6) penalties.fastSkip = 0.25;

  const totalPenalty = Object.values(penalties).reduce((sum, value) => sum + value, 0);
  const score = Math.max(0, weighted - totalPenalty);

  const parts = {
    interest: Number((weights.interest * interest).toFixed(4)),
    watch: Number((weights.watch * watch).toFixed(4)),
    relationship: Number((weights.relationship * relationship).toFixed(4)),
    engagement: Number((weights.engagement * engagement).toFixed(4)),
    recency: Number((weights.recency * recency).toFixed(4)),
    quality: Number((weights.quality * quality).toFixed(4)),
    similarUsers: Number(similarUsersPart.toFixed(4)),
  };
  return {
    score: Number(score.toFixed(4)),
    breakdown: {
      parts,
      normalized: {
        behavior: Number((0.55 * watch + 0.45 * engagement).toFixed(3)),
        metadata: Number(interest.toFixed(3)),
        interest: Number(interest.toFixed(3)),
        watch: Number(watch.toFixed(3)),
        relationship: Number(relationship.toFixed(3)),
        engagement: Number(engagement.toFixed(3)),
        recency: Number(recency.toFixed(3)),
        quality: Number(quality.toFixed(3)),
        hashtags: Number(hashtagAffinity.toFixed(3)),
        sound: Number(soundAffinity.toFixed(3)),
        creatorAffinity: Number(creatorAffinity.toFixed(3)),
        similarUsers: Number(similarUsers.toFixed(3)),
        coldStartTest: lowViewTest,
      },
      coldStartTest: lowViewTest,
      soundKey: soundId || null,
      penalties: Object.fromEntries(Object.entries(penalties).filter(([, value]) => value > 0)),
      matchedTopics: topics.filter((topic) => (topicScores[topic] ?? 0) > 0),
      matchedHashtags,
      blockedTopicHits,
      blockedCreator,
      languageMatch,
      isSuggested: !post.is_following && !post.is_own,
      reasons: {
        interest: matched > 0 || matchedHashtags.length > 0
          ? `Matches ${matched} engaged topic${matched === 1 ? '' : 's'}`
          : 'New topic test',
        watch: finishRate === null ? 'Predicted from early engagement' : `Finish rate ${(finishRate * 100).toFixed(0)}%${impressions < 40 ? ' (small audience test)' : ''}`,
        engagement: 'Share/save/comment/like per view',
        similarUsers: similarUsers > 0 ? 'Viewers with similar taste engaged with this reel' : '',
        coldStart: lowViewTest ? 'Fresh low-view test audience' : '',
        recency: ageHours < 48 ? 'Fresh' : `${Math.floor(ageHours / 24)} days old`,
        quality: originalQuality < 0.35 ? 'Repost/spam/clickbait reduced' : 'Original content',
      },
    },
  };
}

function itemRow(item) {
  return item && item.row ? item.row : item;
}

function itemCreator(item) {
  const row = itemRow(item);
  return row?.user_id ?? row?.creator_id ?? '';
}

function itemSound(item) {
  return soundKeyForPost(itemRow(item) ?? {});
}

/**
 * Diversity pass: keep score order but never put the same creator or sound
 * back-to-back when another candidate is available. An optional sliding
 * creator cap limits how often one creator appears in a short window.
 */
export function diversifyRankingOrder(items, options = {}) {
  const remaining = [...items];
  const result = [];
  const creatorCap = Math.max(0, Number(options.creatorCap ?? 0));
  const creatorWindow = Math.max(1, Number(options.creatorWindow ?? 6));
  const after = options.after ?? null;
  while (remaining.length) {
    const last = result.length ? result[result.length - 1] : after;
    const lastCreator = last ? itemCreator(last) : '';
    const lastSound = last ? itemSound(last) : '';
    let chosen = 0;
    for (let i = 0; i < remaining.length; i += 1) {
      const creator = itemCreator(remaining[i]);
      const sound = itemSound(remaining[i]);
      if (lastCreator && creator === lastCreator) continue;
      if (lastSound && sound === lastSound) continue;
      if (creatorCap && creator) {
        let count = 0;
        for (let j = Math.max(0, result.length - creatorWindow + 1); j < result.length; j += 1) {
          if (itemCreator(result[j]) === creator) count += 1;
        }
        if (count >= creatorCap) continue;
      }
      chosen = i;
      break;
    }
    result.push(remaining.splice(chosen, 1)[0]);
  }
  return result;
}

/**
 * Rank rows and mix a For you feed: about 60% followed creators ranked and 40%
 * suggested non-followed creators labelled Suggested for you. A diversity pass
 * prevents back-to-back repeats from the same creator or sound.
 */
export function rankHomeRows(rows, profile = {}, options = {}) {
  const limit = options.limit ?? 10;
  const offset = options.offset ?? 0;
  const now = options.now;
  const scored = rows.map((row, index) => {
    const post = { ...row, topics: row.topics ?? topicsFromPost(row), is_following: Boolean(row.is_following), is_own: Boolean(row.is_own) };
    const result = scoreCandidate(post, profile, {
      now,
      surface: options.scoreOrder ? 'home' : undefined,
      similarUsersScore: Number(options.similarUserScores?.[row.id] ?? 0),
    });
    return { row, post, index, ...result };
  });
  const usable = scored.filter((item) => !item.breakdown.blockedCreator && !item.breakdown.blockedTopicHits.length);
  let ordered = [];
  // Seen posts always go below unseen posts, whatever their score. Newer
  // unseen posts from followed creators and suggestions then fill the top.
  const seenLast = (a, b) => Number(Boolean(a.post.seen)) - Number(Boolean(b.post.seen));
  if (options.scoreOrder) {
    const withMix = usable.sort((a, b) => seenLast(a, b) || b.score - a.score || a.index - b.index).map((item) => ({
      ...item, mixSource: item.post.is_following || item.post.is_own ? 'followed' : 'suggested',
    }));
    if (options.diversify === false) ordered = withMix;
    else {
      const unseenOrdered = diversifyRankingOrder(withMix.filter((item) => !item.post.seen), { creatorCap: 2, creatorWindow: 6 });
      const seenOrdered = diversifyRankingOrder(withMix.filter((item) => item.post.seen), { creatorCap: 2, creatorWindow: 6, after: unseenOrdered.at(-1) ?? null });
      ordered = [...unseenOrdered, ...seenOrdered];
    }
  } else {
    const followed = usable.filter((item) => item.post.is_following || item.post.is_own).sort((a, b) => seenLast(a, b) || b.score - a.score || a.index - b.index);
    const suggested = usable.filter((item) => !item.post.is_following && !item.post.is_own).sort((a, b) => seenLast(a, b) || b.score - a.score || a.index - b.index);


    const pattern = ['followed', 'followed', 'suggested', 'followed', 'suggested'];
    const lastCreators = [];
    const lastTypes = [];
    const take = (pool, track) => {
      for (let i = 0; i < pool.length; i += 1) {
        const item = pool[i];
        const creator = item.post.user_id;
        const type = String(item.post.media_type ?? 'image') === 'video' ? 'reel' : isCarouselPost(item.post) ? 'carousel' : 'photo';
        // Full two-slot check: never three posts from one creator in a row.
        if (lastCreators.length >= 2 && lastCreators[lastCreators.length - 1] === creator && lastCreators[lastCreators.length - 2] === creator) continue;
        // Prefer a different media type when the last two are the same.
        if (lastTypes.length >= 2 && lastTypes[lastTypes.length - 1] === type && lastTypes[lastTypes.length - 2] === type) {
          const alternative = pool.find((candidate, index) => {
            if (index === i) return false;
            const candidateType = String(candidate.post.media_type ?? 'image') === 'video' ? 'reel' : isCarouselPost(candidate.post) ? 'carousel' : 'photo';
            return candidateType !== type && !(lastCreators.length >= 1 && lastCreators[lastCreators.length - 1] === candidate.post.user_id);
          });
          if (alternative) {
            pool.splice(pool.indexOf(alternative), 1);
            ordered.push({ ...alternative, mixSource: track });
            lastCreators.push(alternative.post.user_id);
            const altType = String(alternative.post.media_type ?? 'image') === 'video' ? 'reel' : isCarouselPost(alternative.post) ? 'carousel' : 'photo';
            lastTypes.push(altType);
            if (lastCreators.length > 2) lastCreators.shift();
            if (lastTypes.length > 2) lastTypes.shift();
            return true;
          }
        }
        pool.splice(i, 1);
        ordered.push({ ...item, mixSource: track });
        lastCreators.push(creator);
        lastTypes.push(type);
        if (lastCreators.length > 2) lastCreators.shift();
        if (lastTypes.length > 2) lastTypes.shift();
        return true;
      }
      return false;
    };

    let slot = 0;
    while (followed.length || suggested.length) {
      const want = pattern[slot % pattern.length];
      let added = want === 'followed' ? take(followed, 'followed') : take(suggested, 'suggested');
      if (!added) added = want === 'followed' ? take(suggested, 'suggested') : take(followed, 'followed');
      if (!added) break;
      slot += 1;
    }
    if (options.diversify !== false) ordered = diversifyRankingOrder(ordered);
  }
  const page = ordered.slice(offset, offset + limit);
  const hasMore = ordered.length > offset + limit || (options.hasMoreCandidates === true && rows.length >= (options.candidateLimit ?? 120));
  return {
    rows: page.map((item) => ({
      ...item.row,
      feed_source: item.mixSource === 'suggested' ? 'suggested' : (item.row.is_own ? 'own' : 'followingUser'),
      ranking: {
        score: item.score,
        breakdown: item.breakdown,
        mix: item.mixSource,
      },
    })),
    next: hasMore ? { offset: offset + limit } : null,
    debug: scored.map((item) => ({ id: item.row.id, creator: item.row.username ?? item.row.user_id, score: item.score, breakdown: item.breakdown })).sort((a, b) => b.score - a.score),
  };
}

/** Reels audience waves: small test first, then expand on good finish/share, stop on fast skips. */
export function audienceWave(stats = {}) {
  const impressions = Number(stats.impressions ?? 0);
  const completions = Number(stats.completions ?? 0);
  const quickSkips = Number(stats.quick_skips ?? 0);
  const shares = Number(stats.shares ?? 0);
  const saves = Number(stats.saves ?? 0);
  if (impressions < 40) return { wave: 'test', reachMultiplier: 1.2 };
  const quickSkipRate = quickSkips / Math.max(1, impressions);
  const finishRate = completions / Math.max(1, impressions);
  const shareRate = shares / Math.max(1, impressions);
  if (quickSkipRate >= 0.6 || (finishRate < 0.2 && quickSkipRate >= 0.4)) return { wave: 'stop', reachMultiplier: 0.5 };
  if (finishRate >= 0.55 && (shareRate >= 0.02 || saves / Math.max(1, impressions) >= 0.03)) return { wave: 'expand', reachMultiplier: 1.5 };
  return { wave: 'hold', reachMultiplier: 1.0 };
}

/** Reels order by finish, rewatch and share prediction. */
export function rankReels(rows, profile = {}, options = {}) {
  const offset = options.offset ?? 0;
  const limit = options.limit ?? 5;
  const scored = rows.map((row, index) => {
    const post = { ...row, topics: row.topics ?? topicsFromPost(row), is_following: Boolean(row.is_following) };
    const result = scoreCandidate(post, profile, {
      now: options.now,
      surface: options.scoreOrder ? 'reels' : undefined,
      smallCreatorBoost: options.smallCreatorBoost ?? 0.12,
      exploreNewTopicBoost: options.exploreNewTopicBoost ?? 0.08,
      similarUsersScore: Number(options.similarUserScores?.[row.id] ?? 0),
    });
    const stats = row.stats ?? {};
    const impressions = Number(stats.impressions ?? 0);
    const finish = impressions > 0 ? clamp01(Number(stats.completions ?? 0) / impressions) : 0.3;
    const shares = impressions > 0 ? clamp01(Number(stats.shares ?? 0) / impressions) : 0;
    const rewind = impressions > 0 ? clamp01(Number(stats.rewinds ?? 0) / impressions) : 0;
    const wave = audienceWave(stats);
    // Reels emphasis: watch/finish prediction is the largest part. A small
    // creator test gets a chance; a high finish/share reel expands; fast skips
    // stop the push.
    const reelScore = Math.max(0, result.score - (options.scoreOrder ? 0 : (result.breakdown.penalties.seen ?? 0)) + (finish * 0.12 + shares * 0.2 + rewind * 0.08)) * wave.reachMultiplier;
    return { row, post, index, result, wave, score: Number(reelScore.toFixed(4)) };
  });
  const usable = scored.filter((item) => !item.result.breakdown.blockedCreator && !item.result.breakdown.blockedTopicHits.length);
  usable.sort((a, b) => b.score - a.score || a.index - b.index);
  // Diversity: no back-to-back creator or sound; cap one creator at 2 per 6 reels.
  const ordered = options.diversify === false ? usable : diversifyRankingOrder(usable, { creatorCap: 2, creatorWindow: 6 });
  const page = ordered.slice(offset, offset + limit);
  return {
    rows: page.map((item) => ({
      ...item.row,
      ranking: {
        score: item.score,
        breakdown: item.result.breakdown,
        reasons: item.result.breakdown.reasons,
        audienceWave: item.wave,
      },
    })),
    next: ordered.length > offset + limit ? { page: (options.page ?? 1) + 1 } : null,
    debug: ordered.map((item) => ({ id: item.row.id, creator: item.row.username ?? item.row.user_id, score: item.score, wave: item.wave.wave, breakdown: item.result.breakdown })),
  };
}

/** Explore order: engaged topics first, one or two adjacent new topics, no blocked topics. */
export function rankExploreRows(rows, profile = {}, options = {}) {
  const limit = options.limit ?? 30;
  const now = options.now;
  const scored = rows.map((row, index) => {
    const post = { ...row, topics: row.topics ?? topicsFromPost(row), is_following: Boolean(row.is_following) };
    const result = scoreCandidate(post, profile, { now, exploreNewTopicBoost: 0.08 });
    return { row, post, index, ...result };
  });
  const usable = scored.filter((item) => !item.breakdown.blockedCreator && !item.breakdown.blockedTopicHits.length);
  const engaged = usable.filter((item) => item.breakdown.matchedTopics.length > 0).sort((a, b) => b.score - a.score);
  // Keep a small share of unseen topics to avoid an echo chamber.
  const fresh = usable.filter((item) => item.breakdown.matchedTopics.length === 0).sort((a, b) => b.score - a.score);
  const result = [];
  const freshEvery = options.freshEvery ?? 5;
  let fi = 0, ni = 0;
  while (result.length < limit && (fi < engaged.length || ni < fresh.length)) {
    const wantFresh = result.length > 0 && result.length % freshEvery === freshEvery - 1 && ni < fresh.length;
    if (wantFresh || fi >= engaged.length) {
      if (ni < fresh.length) result.push({ ...fresh[ni++], explorePath: 'new-topic' });
      else result.push(engaged[fi++]);
    } else {
      result.push({ ...engaged[fi++], explorePath: 'interest' });
    }
  }
  return result.map((item) => ({
    ...item.row,
    ranking: {
      score: item.score,
      breakdown: item.breakdown,
      explorePath: item.explorePath,
      label: item.explorePath === 'new-topic' ? 'New topic' : 'Interest',
    },
  }));
}

const COUNTRY_NAMES = {
  ng: ['nigeria', 'naija'], it: ['italy', 'italia'], us: ['united states', 'usa', 'america'], gb: ['united kingdom', 'uk', 'england', 'britain'],
  fr: ['france'], de: ['germany', 'deutschland'], es: ['spain', 'espana'], pt: ['portugal'], br: ['brazil', 'brasil'],
  ca: ['canada'], au: ['australia'], in: ['india'], jp: ['japan'], kr: ['south korea', 'korea'], cn: ['china'],
  za: ['south africa'], gh: ['ghana'], ke: ['kenya'], eg: ['egypt'], mx: ['mexico'], ar: ['argentina'], nl: ['netherlands'],
  se: ['sweden'], ch: ['switzerland'], ae: ['united arab emirates', 'uae'], sa: ['saudi arabia'], tr: ['turkey'],
};

export function rowLanguage(row) {
  return String(row.language || detectLanguage(`${row.caption ?? ''} ${row.tags ?? ''}`) || '').toLowerCase().split('-')[0];
}

export function rowMatchesLocation(row, profile = {}) {
  const onboarding = profile.onboarding ?? {};
  const country = String(onboarding.country ?? '').toLowerCase().trim();
  const city = String(onboarding.city ?? '').toLowerCase().trim();
  if (!country && !city) return false;
  const haystack = `${row.location_name ?? ''} ${row.city ?? ''} ${row.country ?? ''}`.toLowerCase();
  const countryNames = COUNTRY_NAMES[country] ?? [country];
  const countryHit = Boolean(country) && (countryNames.some((name) => name && haystack.includes(name)) || String(row.country ?? '').toLowerCase() === country);
  const cityHit = Boolean(city) && haystack.includes(city);
  return countryHit || cityHit;
}

export function rowMatchesInterests(row, profile = {}) {
  const onboarding = profile.onboarding ?? {};
  const picks = onboarding.interests ?? profile.interestPicks ?? [];
  if (!picks.length) return [];
  const topics = row.topics ?? topicsFromPost(row);
  const text = `${row.caption ?? ''} ${row.tags ?? ''} ${row.audio_title ?? ''}`.toLowerCase();
  return picks.filter((pick) => topics.includes(pick) || text.includes(String(pick).toLowerCase()));
}

function rowMatchesLanguage(row, profile = {}) {
  const wanted = String(profile.language ?? profile.onboarding?.language ?? '').toLowerCase().split('-')[0];
  const language = rowLanguage(row);
  return Boolean(wanted && language && wanted === language);
}

function prepareColdRows(rows, profile, options = {}) {
  return rows.map((row, index) => {
    const post = {
      ...row,
      topics: row.topics ?? topicsFromPost(row),
      is_following: Boolean(row.is_following),
      is_own: Boolean(row.is_own),
    };
    const result = scoreCandidate(post, profile, { now: options.now });
    const interestMatches = rowMatchesInterests(post, profile);
    const local = rowMatchesLocation(post, profile);
    const language = rowMatchesLanguage(post, profile);
    const picks = new Set(profile.onboarding?.interests ?? profile.interestPicks ?? []);
    // New-topic discovery means content outside all chosen interests, not a
    // chosen-interest post that happens to carry an extra caption word.
    const freshTopic = picks.size > 0 && !post.topics.some((topic) => picks.has(topic));
    const viral = clamp01(
      result.score + clamp01(Number(post.view_count ?? 0) / 5000) * 0.05 + clamp01(Number(post.like_count ?? 0) / 1000) * 0.05
    );
    return { row, post, index, result, interestMatches, local, language, freshTopic, viral };
  }).filter((item) => !item.result.breakdown.blockedCreator && !item.result.breakdown.blockedTopicHits.length);
}

function pickDifferentCreator(pool, used, lastCreator, selector = (item) => item.score, lastSound = '') {
  let best = null;
  for (const item of pool) {
    if (used.has(item.row.id)) continue;
    if (lastCreator && item.row.user_id === lastCreator) continue;
    const sound = soundKeyForPost(item.row);
    if (lastSound && sound && sound === lastSound) continue;
    if (!best || selector(item) > selector(best)) best = item;
  }
  if (best) return best;
  // Prefer a different creator first, then fall back to any unused item.
  for (const item of pool) {
    if (used.has(item.row.id)) continue;
    if (lastCreator && item.row.user_id === lastCreator) continue;
    if (!best || selector(item) > selector(best)) best = item;
  }
  if (best) return best;
  for (const item of pool) {
    if (!used.has(item.row.id)) {
      if (!best || selector(item) > selector(best)) best = item;
    }
  }
  return best;
}

/**
 * First feed for a new account. Mix: 40% interest trending, 30% country/
 * language popular, 20% global viral quality, 10% new topic discovery.
 * Always returns a full non-chronological feed and never repeats a creator in
 * two consecutive rows.
 */
export function rankColdStartHome(rows, profile = {}, options = {}) {
  const limit = options.limit ?? 10;
  const offset = options.offset ?? 0;
  const scored = prepareColdRows(rows, profile, options);
  const interest = scored.filter((item) => item.interestMatches.length > 0).sort((a, b) => b.interestMatches.length - b.interestMatches.length || b.result.score - a.result.score || a.index - b.index);
  const local = scored.filter((item) => (item.local || item.language) && item.interestMatches.length === 0).sort((a, b) => (Number(b.local) - Number(a.local)) || b.result.score - a.result.score || a.index - b.index);
  const viral = [...scored].sort((a, b) => b.viral - a.viral || a.index - b.index);
  const fresh = scored.filter((item) => item.freshTopic).sort((a, b) => b.result.score - a.result.score || a.index - b.index);
  const buckets = { interest, local, viral, fresh };
  const pattern = ['interest', 'interest', 'local', 'interest', 'viral', 'local', 'interest', 'viral', 'local', 'fresh'];
  const used = new Set();
  const ordered = [];
  let lastCreator = null;
  let lastSound = '';
  let slot = 0;
  let pickCursor = 0;
  const picks = profile.onboarding?.interests ?? profile.interestPicks ?? [];
  while (ordered.length < scored.length) {
    const bucket = pattern[slot % pattern.length];
    let item = null;
    if (bucket === 'interest' && picks.length) {
      for (let attempt = 0; attempt < picks.length && !item; attempt += 1) {
        const topic = picks[pickCursor % picks.length];
        const pool = scored.filter((candidate) => !used.has(candidate.row.id) && candidate.interestMatches.includes(topic));
        item = pickDifferentCreator(pool, used, lastCreator, (candidate) => candidate.result.score + candidate.viral * 0.1, lastSound);
        pickCursor += 1;
      }
    }
    if (!item) {
      const selector = bucket === 'local'
        ? (candidate) => Number(candidate.local) * 2 + Number(candidate.language) + candidate.result.score * 0.2
        : (candidate) => candidate.result.score + candidate.viral * 0.1;
      item = pickDifferentCreator(buckets[bucket], used, lastCreator, selector, lastSound);
    }
    if (!item) item = pickDifferentCreator(scored, used, lastCreator, (candidate) => candidate.viral, lastSound);
    if (item && lastCreator && item.row.user_id === lastCreator) {
      const alternative = pickDifferentCreator(scored, used, lastCreator, (candidate) => candidate.viral, lastSound);
      if (alternative) item = alternative;
    }
    if (!item) break;
    used.add(item.row.id);
    ordered.push({ ...item, coldBucket: bucket });
    lastCreator = item.row.user_id;
    lastSound = soundKeyForPost(item.row);
    slot += 1;
  }
  const page = ordered.slice(offset, offset + limit);
  return {
    rows: page.map((item) => ({
      ...item.row,
      feed_source: 'suggested',
      ranking: {
        coldStart: true,
        bucket: item.coldBucket,
        score: item.result.score,
        breakdown: item.result.breakdown,
        reasons: { coldStartBucket: item.coldBucket },
      },
    })),
    next: offset + limit < ordered.length ? { offset: offset + limit } : null,
    debug: ordered.map((item) => ({ id: item.row.id, creator: item.row.username ?? item.row.user_id, bucket: item.coldBucket, score: item.result.score })),
  };
}

/**
 * First Reels session. Reels 1-10 vary chosen interests, local/language trends
 * and global trends. From reel 11 the score uses freshly recorded watch, skip,
 * save and like signals from this same session.
 */
export function rankColdStartReels(rows, profile = {}, options = {}) {
  const offset = options.offset ?? 0;
  const limit = options.limit ?? 5;
  const scored = prepareColdRows(rows, profile, options);
  const picks = profile.onboarding?.interests ?? profile.interestPicks ?? [];
  const used = new Set();
  const firstTen = [];
  let lastCreator = null;
  let lastSound = '';
  let pickCursor = 0;
  const pattern = ['interest', 'local', 'interest', 'viral', 'interest', 'local', 'fresh', 'interest', 'local', 'viral'];
  for (let slot = 0; slot < 10; slot += 1) {
    const bucket = pattern[slot];
    let item = null;
    if (bucket === 'interest') {
      if (picks.length) {
        for (let attempt = 0; attempt < picks.length && !item; attempt += 1) {
          const topic = picks[pickCursor % picks.length];
          const pool = scored.filter((candidate) => !used.has(candidate.row.id) && candidate.interestMatches.includes(topic));
          item = pickDifferentCreator(pool, used, lastCreator, (candidate) => candidate.result.score, lastSound);
          pickCursor += 1;
        }
      }
      if (!item) item = pickDifferentCreator(scored.filter((candidate) => candidate.interestMatches.length > 0), used, lastCreator, (candidate) => candidate.result.score, lastSound);
    } else if (bucket === 'local') {
      item = pickDifferentCreator(
        scored.filter((candidate) => candidate.local && !used.has(candidate.row.id)),
        used,
        lastCreator,
        (candidate) => candidate.result.score,
        lastSound
      );
      if (!item) item = pickDifferentCreator(scored.filter((candidate) => candidate.language), used, lastCreator, (candidate) => candidate.result.score, lastSound);
    } else if (bucket === 'fresh') {
      item = pickDifferentCreator(scored.filter((candidate) => candidate.freshTopic), used, lastCreator, (candidate) => candidate.result.score, lastSound);
    } else {
      item = pickDifferentCreator(scored, used, lastCreator, (candidate) => candidate.viral, lastSound);
    }
    if (!item) item = pickDifferentCreator(scored, used, lastCreator, (candidate) => candidate.viral, lastSound);
    if (item && lastCreator && item.row.user_id === lastCreator) {
      const alternative = pickDifferentCreator(scored, used, lastCreator, (candidate) => candidate.viral, lastSound);
      if (alternative) item = alternative;
    }
    if (!item) break;
    used.add(item.row.id);
    firstTen.push({ ...item, coldBucket: bucket });
    lastCreator = item.row.user_id;
    lastSound = soundKeyForPost(item.row);
  }

  if (offset < 10) {
    const page = firstTen.slice(offset, offset + limit);
    return {
      rows: page.map((item) => ({
        ...item.row,
        ranking: { coldStart: true, sessionAdapted: false, bucket: item.coldBucket, score: item.result.score, breakdown: item.result.breakdown },
      })),
      next: offset + limit < firstTen.length ? { page: (options.page ?? 1) + 1 } : null,
      debug: firstTen.map((item) => ({ id: item.row.id, bucket: item.coldBucket, score: item.result.score })),
    };
  }

  // Reel 11 onward: apply the live profile, updated by this session's signals.
  const remaining = diversifyRankingOrder(scored.filter((item) => !used.has(item.row.id)).map((item) => {
    const live = scoreCandidate(item.post, profile, { now: options.now, smallCreatorBoost: 0.12, exploreNewTopicBoost: 0.08 });
    const sessionLift = item.interestMatches.reduce((sum, topic) => sum + Math.max(0, Number(profile.topicScores?.[topic] ?? 0)), 0);
    return { ...item, live, liveScore: Number((live.score + Math.min(0.2, sessionLift * 0.015)).toFixed(4)) };
  }).sort((a, b) => b.liveScore - a.liveScore || a.index - b.index));
  const start = Math.max(0, offset - 10);
  const page = remaining.slice(start, start + limit);
  return {
    rows: page.map((item) => ({
      ...item.row,
      ranking: {
        coldStart: true,
        sessionAdapted: true,
        bucket: 'adapted',
        score: item.liveScore,
        breakdown: item.live.breakdown,
        matchedTopics: item.live.breakdown.matchedTopics,
      },
    })),
    next: offset + limit < 10 + remaining.length ? { page: (options.page ?? 1) + 1 } : null,
    debug: remaining.map((item) => ({ id: item.row.id, score: item.liveScore, matched: item.live.breakdown.matchedTopics })),
  };
}

/** Explore for a new account: interest tiles first, then trending in the user's country/language. */
export function rankColdStartExplore(rows, profile = {}, options = {}) {
  const limit = options.limit ?? 30;
  const scored = prepareColdRows(rows, profile, options);
  const interest = scored.filter((item) => item.interestMatches.length > 0).sort((a, b) => b.interestMatches.length - b.interestMatches.length || b.result.score - a.result.score || a.index - b.index);
  const local = scored.filter((item) => (item.local || item.language) && item.interestMatches.length === 0).sort((a, b) => (Number(b.local) - Number(a.local)) || b.result.score - a.result.score || a.index - b.index);
  const trending = [...scored].sort((a, b) => b.viral - a.viral || a.index - b.index);
  const buckets = { interest, local, trending };
  const labels = { interest: 'Interest', local: 'Trending in your area', trending: 'Trending' };
  const pattern = ['interest', 'interest', 'local', 'interest', 'trending', 'interest', 'local', 'interest', 'trending', 'local'];
  const used = new Set();
  const result = [];
  let slot = 0;
  let lastCreator = null;
  let lastSound = '';
  while (result.length < Math.min(limit, scored.length)) {
    const bucket = pattern[slot % pattern.length];
    const selector = bucket === 'local'
      ? (candidate) => Number(candidate.local) * 2 + Number(candidate.language) + candidate.result.score * 0.2
      : (candidate) => candidate.result.score + candidate.viral * 0.1;
    let item = pickDifferentCreator(buckets[bucket], used, lastCreator, selector, lastSound);
    if (!item) item = pickDifferentCreator(scored, used, lastCreator, (candidate) => candidate.viral, lastSound);
    if (item && lastCreator && item.row.user_id === lastCreator) {
      const alternative = pickDifferentCreator(scored, used, lastCreator, (candidate) => candidate.viral, lastSound);
      if (alternative) item = alternative;
    }
    if (!item) break;
    used.add(item.row.id);
    result.push({ ...item, coldBucket: bucket });
    lastCreator = item.row.user_id;
    lastSound = soundKeyForPost(item.row);
    slot += 1;
  }
  return result.map((item) => ({
    ...item.row,
    ranking: {
      coldStart: true,
      bucket: item.coldBucket,
      score: item.result.score,
      breakdown: item.result.breakdown,
      label: labels[item.coldBucket],
    },
  }));
}

/** Suggested people: mutual follows plus topic overlap over their recent posts. */
export function rankSuggestedPeople(rows, profile = {}) {
  const topicScores = profile.topicScores ?? {};
  const blockedCreators = profile.blockedCreatorSet ?? new Set(profile.blockedCreators ?? []);
  return rows.map((row, index) => {
    const topics = row.topics ?? topicsFromPost(row);
    let affinity = 0;
    for (const topic of topics) affinity += Math.max(0, Number(topicScores[topic] ?? 0));
    const topicMatch = 1 - Math.exp(-affinity / 4);
    const mutual = clamp01(Number(row.mutual_count ?? 0) / 5);
    const score = clamp01(0.55 * topicMatch + 0.25 * mutual + (row.follows_you ? 0.2 : 0));
    return { row, index, score, topicMatch, mutual, blocked: Boolean(blockedCreators.has(row.id)) };
  }).filter((item) => !item.blocked).sort((a, b) => b.score - a.score || a.index - b.index).map((item) => ({
    ...item.row,
    ranking: {
      score: Number(item.score.toFixed(4)),
      reason: item.topicMatch >= 0.25 ? 'Based on your interests' : item.mutual > 0 ? 'Mutual followers' : 'Popular on Esogram',
    },
  }));
}
