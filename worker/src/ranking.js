/**
 * Esogram ranking system.
 *
 * Signals are private per account and only change ranking order. They never
 * appear on a profile or in another account's API response. The user can list
 * and reset them from Settings > Suggested content.
 *
 * Score for each candidate:
 *   interest match 30% + predicted watch/finish 25% + relationship 15%
 *   + engagement prediction 15% + recency 10% + quality/originality 5%
 *   minus seen, Not interested topics/creators, spam/repost/low quality.
 */

export const RANK_WEIGHTS = {
  interest: 0.30,
  watch: 0.25,
  relationship: 0.15,
  engagement: 0.15,
  recency: 0.10,
  quality: 0.05,
};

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
  `CREATE TABLE IF NOT EXISTS ranking_blocked_topics (
    user_id TEXT NOT NULL, topic TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, topic))`,
  `CREATE TABLE IF NOT EXISTS ranking_blocked_creators (
    user_id TEXT NOT NULL, creator_id TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, creator_id))`,
  `CREATE TABLE IF NOT EXISTS ranking_preferences (
    user_id TEXT PRIMARY KEY, reset_at TEXT, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS content_rank_stats (
    post_id TEXT PRIMARY KEY, impressions INTEGER NOT NULL DEFAULT 0,
    completions INTEGER NOT NULL DEFAULT 0, quick_skips INTEGER NOT NULL DEFAULT 0,
    rewinds INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0,
    comments INTEGER NOT NULL DEFAULT 0, saves INTEGER NOT NULL DEFAULT 0,
    shares INTEGER NOT NULL DEFAULT 0, watch_seconds REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_blocked_topics_user ON ranking_blocked_topics (user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_blocked_creators_user ON ranking_blocked_creators (user_id)`,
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

export async function ensureRankingSchemaStrict(env) {
  for (const statement of RANKING_TABLES) await env.DB.prepare(statement).run();
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'your', 'you', 'are', 'was', 'were', 'have', 'has', 'had',
  'its', 'it', 'not', 'but', 'all', 'can', 'just', 'how', 'what', 'when', 'where', 'who', 'why', 'will', 'our',
  'about', 'into', 'out', 'more', 'very', 'too', 'than', 'then', 'they', 'them', 'she', 'his', 'her', 'him',
  'video', 'reel', 'reels', 'instagram', 'follow', 'like', 'comment', 'share', 'subscribe', 'daily', 'new',
]);

export function cleanTopic(value) {
  return String(value ?? '').toLowerCase().replace(/^#+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 40);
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
  return [...topics].slice(0, 18);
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
  like: 1.2,
  comment: 1.5,
  save: 2.2,
  share: 2.4,
  profile_tap: 0.8,
  follow: 2.0,
  interested: 2.5,
  carousel_swipe: 0.6,
  photo_dwell: 0.5,
  search: 0.8,
  not_interested: -4.0,
  hide: -3.0,
  skip: -1.4,
  impression: 0,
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
              p.audio_title, p.audio_artist, p.media_type, p.created_at
         FROM posts p WHERE p.id = ?`, String(input.postId));
    if (!post) {
      const ai = await safeFirst(env,
        `SELECT id, character_id AS user_id, body AS caption, '' AS tags, '' AS location_name,
                '' AS audio_title, '' AS audio_artist, media_type, created_at
           FROM ai_character_posts WHERE id = ?`, String(input.postId));
      if (ai) post = { ...ai, caption: ai.caption ?? '' };
    }
  }
  if (signal !== 'search' && !post && !input?.postId) throw new Error('missing_post');
  if ((signal === 'search') && !input?.query) throw new Error('missing_query');

  const topics = signal === 'search'
    ? topicsFromQuery(input.query)
    : topicsFromPost(post ?? { caption: input?.caption, tags: input?.tags });
  const creatorId = post?.user_id ?? input?.creatorId ?? null;
  const postId = post?.id ?? input?.postId ?? null;
  const value = boundedNumber(input?.value, -1, 10, 1);
  let delta = SIGNAL_DELTAS[signal] ?? 0;

  if (signal === 'watch') {
    const seconds = boundedNumber(input?.seconds, 0, 3600, 0);
    const percent = boundedNumber(input?.percent, 0, 2, 0);
    const rewatched = Boolean(input?.rewatched) || percent > 1.15;
    if (percent >= 0.8) delta = 1.3;
    else if (percent >= 0.5) delta = 0.45;
    else if (percent < 0.25) delta = -1.0;
    else delta = 0;
    if (rewatched) delta += 0.7;
    // Explicit skip wins over a half-watch when the client sends both.
    if (String(input?.signal ?? '').toLowerCase() === 'skip') delta = SIGNAL_DELTAS.skip;
    if (seconds < 2 && percent < 0.25) delta = -1.2;
  } else if (signal === 'photo_dwell') {
    delta = value >= 2 ? 0.5 : 0.1;
  } else if (signal === 'carousel_swipe') {
    delta = Math.max(0.1, Math.min(1.2, value * 0.4));
  } else if (signal === 'not_interested' || signal === 'hide') {
    delta = SIGNAL_DELTAS[signal];
  }

  const id = `rs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await env.DB.prepare(
    `INSERT INTO ranking_signals (id, user_id, post_id, creator_id, signal, value, topics_json, created_at)
     VALUES (?,?,?,?,?,?,?,?)`
  ).bind(id, userId, postId, creatorId, signal, value, JSON.stringify(topics), timestamp).run();

  const statements = [];
  const decay = 0.97;
  for (const topic of topics) {
    statements.push(env.DB.prepare(
      `INSERT INTO ranking_topics (user_id, topic, score, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, topic) DO UPDATE SET score = ROUND(score * ${decay} + excluded.score, 4), updated_at = excluded.updated_at`
    ).bind(userId, topic, delta, timestamp));
  }
  if (creatorId) {
    statements.push(env.DB.prepare(
      `INSERT INTO ranking_creators (user_id, creator_id, score, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, creator_id) DO UPDATE SET score = ROUND(score * ${decay} + excluded.score, 4), updated_at = excluded.updated_at`
    ).bind(userId, creatorId, delta, timestamp));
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
    };
    const inc = increments[signal];
    const completes = signal === 'watch' && boundedNumber(input?.percent, 0, 2) >= 0.8 ? 1 : 0;
    const quickSkip = signal === 'skip' || (signal === 'watch' && boundedNumber(input?.percent, 0, 2) < 0.25) ? 1 : 0;
    const rewind = signal === 'watch' && Boolean(input?.rewatched) ? 1 : 0;
    const seconds = signal === 'watch' ? boundedNumber(input?.seconds, 0, 3600, 0) : 0;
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
      seconds,
      timestamp
    ));
  }
  if (statements.length) await env.DB.batch(statements);
  return { ok: true, signal, delta: Number(delta.toFixed(3)), topics, immediate: signal === 'not_interested' || signal === 'hide' };
}

export async function getRankingProfile(env, userId) {
  await ensureRankingSchema(env);
  const [topicRows, creatorRows, blockedTopicRows, blockedCreatorRows, pref] = await Promise.all([
    env.DB.prepare('SELECT topic, score, updated_at FROM ranking_topics WHERE user_id = ? ORDER BY score DESC').bind(userId).all(),
    env.DB.prepare('SELECT creator_id, score, updated_at FROM ranking_creators WHERE user_id = ? ORDER BY score DESC').bind(userId).all(),
    env.DB.prepare('SELECT topic, created_at FROM ranking_blocked_topics WHERE user_id = ? ORDER BY created_at DESC').bind(userId).all(),
    env.DB.prepare('SELECT creator_id, created_at FROM ranking_blocked_creators WHERE user_id = ? ORDER BY created_at DESC').bind(userId).all(),
    safeFirst(env, 'SELECT reset_at FROM ranking_preferences WHERE user_id = ?', userId),
  ]);
  const topics = (topicRows.results ?? []).filter((row) => Number(row.score) > 0.05).map((row) => ({ topic: row.topic, score: Number(Number(row.score).toFixed(3)) }));
  const blockedTopics = (blockedTopicRows.results ?? []).map((row) => row.topic);
  const blockedSet = new Set(blockedTopics);
  const topicScores = {};
  for (const row of topicRows.results ?? []) topicScores[row.topic] = Number(row.score ?? 0);
  const creatorScores = {};
  for (const row of creatorRows.results ?? []) creatorScores[row.creator_id] = Number(row.score ?? 0);
  return {
    topics,
    blockedTopics,
    blockedCreators: (blockedCreatorRows.results ?? []).map((row) => row.creator_id),
    topicScores,
    creatorScores,
    blockedTopicSet: blockedSet,
    blockedCreatorSet: new Set((blockedCreatorRows.results ?? []).map((row) => row.creator_id)),
    resetAt: pref?.reset_at ?? null,
  };
}

export async function resetRankingPreferences(env, userId) {
  await ensureRankingSchema(env);
  const timestamp = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ranking_signals WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_topics WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_creators WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_blocked_topics WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ranking_blocked_creators WHERE user_id = ?').bind(userId),
    env.DB.prepare(
      `INSERT INTO ranking_preferences (user_id, reset_at, updated_at) VALUES (?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET reset_at = excluded.reset_at, updated_at = excluded.updated_at`
    ).bind(userId, timestamp, timestamp),
  ]);
  return { ok: true, reset_at: timestamp };
}

export async function removeRankingTopic(env, userId, rawTopic) {
  await ensureRankingSchema(env);
  const topic = cleanTopic(rawTopic);
  if (!topic) return { ok: false };
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ranking_topics WHERE user_id = ? AND topic = ?').bind(userId, topic),
    env.DB.prepare('DELETE FROM ranking_blocked_topics WHERE user_id = ? AND topic = ?').bind(userId, topic),
    env.DB.prepare("DELETE FROM ranking_signals WHERE user_id = ? AND instr(topics_json, ?) > 0").bind(userId, `"${topic}"`),
  ]);
  return { ok: true, removed: topic };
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
  const topicScores = profile.topicScores ?? {};
  const blockedTopics = profile.blockedTopicSet ?? new Set(profile.blockedTopics ?? []);
  const blockedCreators = profile.blockedCreatorSet ?? new Set(profile.blockedCreators ?? []);
  const blockedTopicHits = topics.filter((topic) => blockedTopics.has(topic));
  const creatorId = post.user_id ?? post.creator_id;
  const blockedCreator = Boolean(creatorId && blockedCreators.has(creatorId));

  // 1) Interest match: engaged topics count more, a small new-topic test boost
  // keeps Explore from locking into one subject.
  let affinity = 0;
  let matched = 0;
  for (const topic of topics) {
    const score = Number(topicScores[topic] ?? 0);
    if (score > 0) {
      affinity += score;
      matched += 1;
    }
  }
  const normalizedAffinity = 1 - Math.exp(-affinity / 4.5);
  const newTopicTest = matched === 0 && topics.length > 0 ? (context.exploreNewTopicBoost ?? 0.06) : 0;
  const interest = clamp01(blockedTopicHits.length ? 0 : normalizedAffinity + newTopicTest);

  // 2) Predicted watch/finish. Use global completion data when it exists; a
  // new reel with no data gets a small-creator exploration boost.
  const stats = post.stats ?? {};
  const impressions = Number(stats.impressions ?? 0);
  const finishRate = impressions > 0 ? clamp01(Number(stats.completions ?? 0) / impressions) : null;
  const rewindRate = impressions > 0 ? clamp01(Number(stats.rewinds ?? 0) / impressions) : 0;
  const quickSkipRate = impressions > 0 ? clamp01(Number(stats.quick_skips ?? 0) / impressions) : 0;
  const viewCount = Number(post.view_count ?? 0);
  const likeCount = Number(post.like_count ?? 0);
  const heuristicFinish = clamp01(0.42 + Math.min(0.35, (viewCount > 0 ? likeCount / viewCount : 0.08) * 1.8) + interest * 0.15);
  const explorationBoost = impressions < 40 ? (context.smallCreatorBoost ?? 0.12) * (1 - impressions / 40) : 0;
  const watch = clamp01((finishRate === null ? heuristicFinish : finishRate) + rewindRate * 0.25 + explorationBoost - quickSkipRate * 0.35);

  // 3) Relationship: follow baseline, mutual follows, and DM/comment/profile
  // interactions already recorded as creator affinity.
  const creatorAffinity = clamp01((Number((profile.creatorScores ?? {})[creatorId] ?? 0) || 0) / 10);
  const relationship = clamp01((post.is_following ? 0.7 : 0) + (post.is_mutual ? 0.15 : 0) + creatorAffinity * 0.3);

  // 4) Predicted save/share/comment engagement.
  const saveRate = impressions > 0 ? Number(stats.saves ?? 0) / impressions : 0;
  const shareRate = impressions > 0 ? Number(stats.shares ?? 0) / impressions : 0;
  const commentRate = impressions > 0 ? Number(stats.comments ?? 0) / impressions : 0;
  const likeRate = viewCount > 0 ? likeCount / viewCount : 0;
  const predicted = clamp01(
    0.25 + Math.min(0.3, saveRate * 8) + Math.min(0.25, shareRate * 12) + Math.min(0.2, commentRate * 10) + Math.min(0.2, likeRate * 1.5)
  );
  const engagement = clamp01(0.65 * predicted + 0.35 * interest);

  // 5) Recency: strong in the first 48 hours, gently decays for older good
  // content so it can still rank on merit.
  const recency = clamp01(Math.exp(-ageHours / 60) * 0.85 + 0.15 * Math.exp(-ageHours / 720));

  // 6) Quality/originality, plus creator quality learned from rates, not likes.
  const originalQuality = contentQuality(post);
  const learnedQuality = creatorQuality(stats);
  const quality = clamp01(0.6 * originalQuality + 0.4 * learnedQuality);

  let weighted =
    RANK_WEIGHTS.interest * interest +
    RANK_WEIGHTS.watch * watch +
    RANK_WEIGHTS.relationship * relationship +
    RANK_WEIGHTS.engagement * engagement +
    RANK_WEIGHTS.recency * recency +
    RANK_WEIGHTS.quality * quality;

  const penalties = { seen: 0, blockedTopic: 0, blockedCreator: 0, lowQuality: 0, fastSkip: 0 };
  if (post.seen) penalties.seen = 0.35;
  if (blockedTopicHits.length) penalties.blockedTopic = 1.0;
  if (blockedCreator) penalties.blockedCreator = 1.0;
  if (originalQuality < 0.35) penalties.lowQuality = 0.2;
  if (impressions >= 20 && quickSkipRate >= 0.6) penalties.fastSkip = 0.25;

  const totalPenalty = Object.values(penalties).reduce((sum, value) => sum + value, 0);
  const score = Math.max(0, weighted - totalPenalty);

  const parts = {
    interest: Number((RANK_WEIGHTS.interest * interest).toFixed(4)),
    watch: Number((RANK_WEIGHTS.watch * watch).toFixed(4)),
    relationship: Number((RANK_WEIGHTS.relationship * relationship).toFixed(4)),
    engagement: Number((RANK_WEIGHTS.engagement * engagement).toFixed(4)),
    recency: Number((RANK_WEIGHTS.recency * recency).toFixed(4)),
    quality: Number((RANK_WEIGHTS.quality * quality).toFixed(4)),
  };
  return {
    score: Number(score.toFixed(4)),
    breakdown: {
      parts,
      normalized: {
        interest: Number(interest.toFixed(3)),
        watch: Number(watch.toFixed(3)),
        relationship: Number(relationship.toFixed(3)),
        engagement: Number(engagement.toFixed(3)),
        recency: Number(recency.toFixed(3)),
        quality: Number(quality.toFixed(3)),
      },
      penalties: Object.fromEntries(Object.entries(penalties).filter(([, value]) => value > 0)),
      matchedTopics: topics.filter((topic) => (topicScores[topic] ?? 0) > 0),
      blockedTopicHits,
      blockedCreator,
      isSuggested: !post.is_following && !post.is_own,
      reasons: {
        interest: matched > 0 ? `Matches ${matched} engaged topic${matched === 1 ? '' : 's'}` : 'New topic test',
        watch: finishRate === null ? 'Predicted from early engagement' : `Finish rate ${(finishRate * 100).toFixed(0)}%${impressions < 40 ? ' (small audience test)' : ''}`,
        engagement: 'Predicted save/share/comment',
        recency: ageHours < 48 ? 'Fresh' : `${Math.floor(ageHours / 24)} days old`,
        quality: originalQuality < 0.35 ? 'Repost/spam/clickbait reduced' : 'Original content',
      },
    },
  };
}

/**
 * Rank rows and mix a For you feed: about 60% followed creators ranked and 40%
 * suggested non-followed creators labelled Suggested for you. No creator takes
 * three rows in a row, and photo/reel/carousel types alternate when possible.
 */
export function rankHomeRows(rows, profile = {}, options = {}) {
  const limit = options.limit ?? 10;
  const offset = options.offset ?? 0;
  const now = options.now;
  const scored = rows.map((row, index) => {
    const post = { ...row, topics: row.topics ?? topicsFromPost(row), is_following: Boolean(row.is_following), is_own: Boolean(row.is_own) };
    const result = scoreCandidate(post, profile, { now });
    return { row, post, index, ...result };
  });
  const usable = scored.filter((item) => !item.breakdown.blockedCreator && !item.breakdown.blockedTopicHits.length);
  const followed = usable.filter((item) => item.post.is_following || item.post.is_own).sort((a, b) => b.score - a.score || a.index - b.index);
  const suggested = usable.filter((item) => !item.post.is_following && !item.post.is_own).sort((a, b) => b.score - a.score || a.index - b.index);

  const ordered = [];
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
    const result = scoreCandidate(post, profile, { now: options.now, smallCreatorBoost: options.smallCreatorBoost ?? 0.12, exploreNewTopicBoost: options.exploreNewTopicBoost ?? 0.08 });
    const stats = row.stats ?? {};
    const impressions = Number(stats.impressions ?? 0);
    const finish = impressions > 0 ? clamp01(Number(stats.completions ?? 0) / impressions) : 0.3;
    const shares = impressions > 0 ? clamp01(Number(stats.shares ?? 0) / impressions) : 0;
    const rewind = impressions > 0 ? clamp01(Number(stats.rewinds ?? 0) / impressions) : 0;
    const wave = audienceWave(stats);
    // Reels emphasis: watch/finish prediction is the largest part. A small
    // creator test gets a chance; a high finish/share reel expands; fast skips
    // stop the push.
    const reelScore = Math.max(0, result.score - (result.breakdown.penalties.seen ?? 0) + (finish * 0.12 + shares * 0.2 + rewind * 0.08)) * wave.reachMultiplier;
    return { row, post, index, result, wave, score: Number(reelScore.toFixed(4)) };
  });
  const usable = scored.filter((item) => !item.result.breakdown.blockedCreator && !item.result.breakdown.blockedTopicHits.length);
  usable.sort((a, b) => b.score - a.score || a.index - b.index);
  const page = usable.slice(offset, offset + limit);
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
    next: usable.length > offset + limit ? { page: (options.page ?? 1) + 1 } : null,
    debug: usable.map((item) => ({ id: item.row.id, creator: item.row.username ?? item.row.user_id, score: item.score, wave: item.wave.wave, breakdown: item.result.breakdown })),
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
