/**
 * AI reel understanding and taste-neighbour matching.
 *
 * These helpers are pure (no network or D1) so the Worker and the tests share
 * the same parsing, fallback and similarity rules.
 *
 * The loop follows the Reels algorithm model:
 *   1. AI reads each reel (caption, tags, sound, speech transcript and poster)
 *      and stores clean topic/visual/audio labels.
 *   2. Behaviour signals attach those labels to the viewer's private profile.
 *   3. Viewers with close taste vectors are compared in memory; their positive
 *      actions become a bounded collaborative score for candidate posts.
 */

export const REEL_INTELLIGENCE_TABLES = [
  `CREATE TABLE IF NOT EXISTS reel_intelligence (
    post_id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'ready',
    topics_json TEXT NOT NULL DEFAULT '[]',
    hashtags_json TEXT NOT NULL DEFAULT '[]',
    visual_tags_json TEXT NOT NULL DEFAULT '[]',
    audio_tags_json TEXT NOT NULL DEFAULT '[]',
    mood TEXT,
    language TEXT,
    summary TEXT,
    transcript TEXT,
    model TEXT,
    analyzed_at TEXT,
    updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_reel_intelligence_status ON reel_intelligence (status, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_ranking_signals_post ON ranking_signals (post_id, created_at DESC)`,
];

export const REEL_AI_TOPIC_LIMIT = 12;
export const REEL_AI_HASHTAG_LIMIT = 8;
export const REEL_AI_VISUAL_LIMIT = 10;
export const REEL_AI_AUDIO_LIMIT = 8;
export const NEIGHBOR_LIMIT = 12;
export const NEIGHBOR_MIN_SIMILARITY = 0.15;
export const SIMILAR_USERS_REELS_WEIGHT = 0.12;
export const SIMILAR_USERS_HOME_WEIGHT = 0.08;

const AI_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'your', 'you', 'are', 'was', 'were', 'have', 'has',
  'its', 'not', 'but', 'all', 'can', 'just', 'how', 'what', 'when', 'where', 'who', 'why', 'will', 'our',
  'about', 'into', 'out', 'more', 'very', 'too', 'than', 'then', 'they', 'them', 'she', 'his', 'her', 'him',
  'video', 'reel', 'reels', 'instagram', 'follow', 'like', 'comment', 'share', 'subscribe', 'daily', 'new',
  'original', 'audio', 'sound', 'music',
]);

/** Lowercase single-token label used for topics, visual tags and audio tags. */
export function normalizeAiLabel(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/^#+/, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('')
    .slice(0, 32);
}

function cleanLabels(list, max) {
  const result = [];
  for (const item of Array.isArray(list) ? list : []) {
    const label = normalizeAiLabel(typeof item === 'string' ? item : item?.label ?? item?.name ?? '');
    if (label.length >= 2 && !result.includes(label)) result.push(label);
    if (result.length >= max) break;
  }
  return result;
}

function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Parse the JSON returned by the model. Returns null when nothing usable is found. */
export function parseReelIntelligenceResponse(text) {
  if (!text) return null;
  let value = text;
  if (typeof value === 'string') {
    const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) value = fenced[1];
    const start = value.indexOf('{');
    const end = value.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      value = JSON.parse(value.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const topics = cleanLabels(value.topics, REEL_AI_TOPIC_LIMIT);
  const hashtags = cleanLabels(value.hashtags ?? value.tags, REEL_AI_HASHTAG_LIMIT);
  const visualTags = cleanLabels(value.visual_tags ?? value.visualTags, REEL_AI_VISUAL_LIMIT);
  const audioTags = cleanLabels(value.audio_tags ?? value.audioTags, REEL_AI_AUDIO_LIMIT);
  const summary = cleanText(value.summary, 240);
  const mood = normalizeAiLabel(value.mood).slice(0, 24);
  const language = cleanText(value.language, 12).toLowerCase().replace(/[^a-z-]/g, '');
  if (!topics.length && !hashtags.length && !visualTags.length && !audioTags.length && !summary) return null;
  return {
    status: 'ready',
    topics,
    hashtags,
    visual_tags: visualTags,
    audio_tags: audioTags,
    mood: mood || null,
    language: language || null,
    summary: summary || null,
  };
}

/** Metadata-only labels used when both AI providers are unavailable. */
export function fallbackReelIntelligence(post = {}, extraTopics = []) {
  const topics = cleanLabels(extraTopics, REEL_AI_TOPIC_LIMIT);
  const addWords = (text, max) => {
    for (const word of String(text ?? '').toLowerCase().split(/[^a-z0-9]+/)) {
      if (word.length < 3 || AI_STOP_WORDS.has(word)) continue;
      const label = normalizeAiLabel(word);
      if (label.length >= 2 && !topics.includes(label)) topics.push(label);
      if (topics.length >= max) break;
    }
  };
  addWords(post.tags, REEL_AI_TOPIC_LIMIT);
  addWords(post.title, REEL_AI_TOPIC_LIMIT);
  addWords(post.caption, REEL_AI_TOPIC_LIMIT);
  addWords(post.audio_title, REEL_AI_TOPIC_LIMIT);
  addWords(post.audio_artist, REEL_AI_TOPIC_LIMIT);
  const hashtags = cleanLabels(String(post.tags ?? '').split(/[\s,#]+/), REEL_AI_HASHTAG_LIMIT);
  const audioTags = cleanLabels(
    `${post.audio_title ?? ''} ${post.audio_artist ?? ''}`.split(/[^a-zA-Z0-9]+/),
    REEL_AI_AUDIO_LIMIT
  );
  return {
    status: 'fallback',
    topics: topics.slice(0, REEL_AI_TOPIC_LIMIT),
    hashtags,
    visual_tags: [],
    audio_tags: audioTags,
    mood: null,
    language: null,
    summary: cleanText(post.caption || post.title || '', 240) || null,
  };
}

/** Prompt sent to the vision/text model. The model must answer only with JSON. */
export function buildReelIntelligencePrompt(post = {}, options = {}) {
  const transcript = cleanText(options.transcript, 1500);
  const system = [
    'You label short social video reels for a recommendation system.',
    'Read the caption, hashtags, sound title/artist, spoken transcript and poster image.',
    'Return only a JSON object with these keys:',
    `"topics": up to ${REEL_AI_TOPIC_LIMIT} main subjects as lowercase single English words,`,
    `"hashtags": up to ${REEL_AI_HASHTAG_LIMIT} lowercase topic hashtags without #,`,
    `"visual_tags": up to ${REEL_AI_VISUAL_LIMIT} lowercase English labels for what is visible (people, objects, activity, setting, style),`,
    `"audio_tags": up to ${REEL_AI_AUDIO_LIMIT} lowercase English labels for speech/music/sound mood or genre,`,
    '"mood": one lowercase word, "language": the main spoken or written language code,',
    '"summary": one short neutral sentence under 240 characters.',
    'Do not identify private people by name. Do not guess facts not shown. Use lowercase ASCII labels.',
  ].join(' ');
  const lines = [
    `Caption: ${cleanText(post.caption, 600) || '(none)'}`,
    `Title: ${cleanText(post.title, 120) || '(none)'}`,
    `Tags: ${cleanText(post.tags, 300) || '(none)'}`,
    `Sound: ${cleanText(post.audio_title, 120) || '(none)'} by ${cleanText(post.audio_artist, 120) || '(unknown)'}`,
    `Duration: ${post.duration_ms ? `${(Number(post.duration_ms) / 1000).toFixed(1)} seconds` : '(unknown)'}`,
    `Transcript: ${transcript || '(no speech transcript available)'}`,
    `Poster image attached: ${options.imageAvailable ? 'yes' : 'no'}`,
  ];
  return { system, prompt: lines.join('\n') };
}

/** Reading stored AI labels from a joined ranking row or an analysis row. */
export function aiTopicsFromPost(post = {}) {
  const combined = [];
  for (const value of [
    post.ai_topics, post.ai_topics_json,
    post.ai_visual_tags, post.ai_visual_tags_json,
    post.ai_audio_tags, post.ai_audio_tags_json,
  ]) {
    const list = Array.isArray(value) ? value : parseJsonArray(value);
    for (const item of list) {
      const label = normalizeAiLabel(item);
      if (label.length >= 2 && !combined.includes(label)) combined.push(label);
      if (combined.length >= 28) return combined;
    }
  }
  return combined;
}

export function aiHashtagsFromPost(post = {}) {
  const combined = [];
  for (const value of [post.ai_hashtags, post.ai_hashtags_json]) {
    const list = Array.isArray(value) ? value : parseJsonArray(value);
    for (const item of list) {
      const label = normalizeAiLabel(item);
      if (label.length >= 2 && !combined.includes(label)) combined.push(label);
      if (combined.length >= REEL_AI_HASHTAG_LIMIT) return combined;
    }
  }
  return combined;
}

/**
 * Build a viewer's positive taste vector from private topic scores.
 * Cold-start and unknown profiles produce an empty vector.
 */
export function buildTasteVector(profile = {}) {
  const vector = new Map();
  for (const [topic, rawScore] of Object.entries(profile.topicScores ?? {})) {
    const key = normalizeAiLabel(topic);
    const score = Math.max(0, Number(rawScore) || 0);
    if (key.length >= 2 && score > 0.05) vector.set(key, score);
  }
  return vector;
}

/**
 * Rank other viewers by cosine similarity of shared positive topic scores.
 * rows: { user_id, topic, score }. The viewer is always excluded.
 */
export function rankTasteNeighbors(viewerId, viewerVector, rows = [], options = {}) {
  if (!(viewerVector instanceof Map) || viewerVector.size === 0) return [];
  const limit = Math.max(1, Math.min(50, Number(options.limit) || NEIGHBOR_LIMIT));
  const minSimilarity = Number.isFinite(Number(options.minSimilarity)) ? Number(options.minSimilarity) : NEIGHBOR_MIN_SIMILARITY;
  let viewerNormSq = 0;
  for (const value of viewerVector.values()) viewerNormSq += value * value;
  if (viewerNormSq <= 0) return [];
  const candidates = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const otherId = String(row?.user_id ?? '');
    if (!otherId || otherId === viewerId) continue;
    const topic = normalizeAiLabel(row?.topic);
    const otherScore = Math.max(0, Number(row?.score) || 0);
    if (otherScore <= 0.05) continue;
    // Every positive topic grows the other viewer's norm, shared or not,
    // so a single weak shared topic cannot look like a perfect match.
    const entry = candidates.get(otherId) ?? { dot: 0, normSq: 0, shared: 0 };
    entry.normSq += otherScore * otherScore;
    const viewerScore = viewerVector.get(topic);
    if (viewerScore) {
      entry.dot += viewerScore * otherScore;
      entry.shared += 1;
    }
    candidates.set(otherId, entry);
  }
  const viewerNorm = Math.sqrt(viewerNormSq);
  return [...candidates.entries()]
    .map(([userId, entry]) => ({
      userId,
      similarity: entry.normSq > 0 ? entry.dot / (viewerNorm * Math.sqrt(entry.normSq)) : 0,
      sharedTopics: entry.shared,
    }))
    .filter((item) => item.sharedTopics > 0 && item.similarity >= minSimilarity)
    .sort((a, b) => b.similarity - a.similarity || b.sharedTopics - a.sharedTopics || a.userId.localeCompare(b.userId))
    .slice(0, limit);
}

const COLLAB_SIGNAL_WEIGHTS = {
  interested: 5.0,
  share: 4.0,
  send: 4.0,
  save: 3.0,
  comment: 2.5,
  follow: 2.0,
  like: 1.2,
  copy_link: 1.0,
  profile_tap: 0.5,
  audio_tap: 0.5,
  carousel_swipe: 0.4,
  photo_dwell: 0.4,
  search: 0.0,
  impression: 0.0,
  not_interested: -2.0,
  hide: -2.0,
  skip: -0.6,
};

function collaborativeSignalWeight(row) {
  const signal = String(row?.signal ?? '').toLowerCase();
  const value = Number(row?.value ?? 0);
  if (signal === 'watch') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value >= 8 ? 1.4 : value >= 3 ? 0.7 : 0.15;
  }
  const base = Object.prototype.hasOwnProperty.call(COLLAB_SIGNAL_WEIGHTS, signal) ? COLLAB_SIGNAL_WEIGHTS[signal] : 0;
  return base;
}

/**
 * Turn similar viewers' positive actions into a 0..1 score per post.
 * rows: { post_id, user_id, signal, value, created_at }
 * neighbors: [{ userId, similarity }]
 */
export function collaborativePostScores(rows = [], neighbors = [], nowMs = Date.now(), options = {}) {
  const neighborWeights = new Map();
  for (const neighbor of Array.isArray(neighbors) ? neighbors : []) {
    const weight = Math.max(0, Math.min(1, Number(neighbor?.similarity) || 0));
    if (neighbor?.userId && weight > 0) neighborWeights.set(String(neighbor.userId), weight);
  }
  if (neighborWeights.size === 0) return {};
  const halfLifeDays = Number(options.halfLifeDays) > 0 ? Number(options.halfLifeDays) : 14;
  const raw = new Map();
  const rawNeighbors = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const postId = String(row?.post_id ?? '');
    const userId = String(row?.user_id ?? '');
    const similarity = neighborWeights.get(userId);
    if (!postId || !similarity) continue;
    const weight = collaborativeSignalWeight(row);
    if (!weight) continue;
    const createdMs = Date.parse(String(row?.created_at ?? ''));
    const ageDays = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 86400000) : 0;
    const decay = Math.pow(0.5, ageDays / halfLifeDays);
    const contribution = similarity * weight * decay;
    raw.set(postId, (raw.get(postId) ?? 0) + contribution);
    if (contribution > 0) {
      const set = rawNeighbors.get(postId) ?? new Set();
      set.add(userId);
      rawNeighbors.set(postId, set);
    }
  }
  const scores = {};
  const normalizer = Math.log1p(12);
  for (const [postId, value] of raw.entries()) {
    if (value <= 0) continue;
    scores[postId] = Number(Math.min(1, Math.log1p(value) / normalizer).toFixed(4));
  }
  return scores;
}

/** Candidate post IDs ordered by how strongly similar viewers engaged with them. */
export function collaborativeCandidateIds(rows = [], neighbors = [], options = {}) {
  const limit = Math.max(1, Math.min(200, Number(options.limit) || 60));
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const neighborWeights = new Map((Array.isArray(neighbors) ? neighbors : []).map((n) => [String(n.userId), Number(n.similarity) || 0]));
  const totals = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const postId = String(row?.post_id ?? '');
    const weight = collaborativeSignalWeight(row);
    const similarity = neighborWeights.get(String(row?.user_id ?? '')) ?? 0;
    if (!postId || weight <= 0 || similarity <= 0) continue;
    const createdMs = Date.parse(String(row?.created_at ?? ''));
    const ageDays = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 86400000) : 0;
    totals.set(postId, (totals.get(postId) ?? 0) + similarity * weight * Math.pow(0.5, ageDays / 14));
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([postId]) => postId);
}
