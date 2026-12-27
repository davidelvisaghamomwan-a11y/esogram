import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  aiHashtagsFromPost,
  aiTopicsFromPost,
  buildReelIntelligencePrompt,
  buildTasteVector,
  collaborativeCandidateIds,
  collaborativePostScores,
  fallbackReelIntelligence,
  normalizeAiLabel,
  parseReelIntelligenceResponse,
  rankTasteNeighbors,
} from '../worker/src/reel-intelligence.js';
import {
  ensureRankingSchemaStrict,
  hashtagsFromPost,
  rankReels,
  recordRankingSignal,
  scoreCandidate,
  topicsFromPost,
} from '../worker/src/ranking.js';

const NOW = '2026-12-27T12:00:00.000Z';

// 1. Model JSON parsing: code fences, label cleanup, limits and invalid output.
const parsed = parseReelIntelligenceResponse(`\`\`\`json
{
  "topics": ["Sustainable Fashion", "thrift", "OOTD", "thrift"],
  "hashtags": ["#ThriftFlip", "style"],
  "visual_tags": ["Woman Sewing", "old jeans", "sewing machine"],
  "audio_tags": ["Upbeat Music", "voiceover"],
  "mood": "Creative",
  "language": "EN",
  "summary": "A creator turns old jeans into a skirt.\\n"
}
\`\`\``);
assert.ok(parsed, 'Valid JSON in a code fence must parse');
assert.deepEqual(parsed.topics, ['sustainablefashion', 'thrift', 'ootd']);
assert.deepEqual(parsed.hashtags, ['thriftflip', 'style']);
assert.deepEqual(parsed.visual_tags, ['womansewing', 'oldjeans', 'sewingmachine']);
assert.deepEqual(parsed.audio_tags, ['upbeatmusic', 'voiceover']);
assert.equal(parsed.mood, 'creative');
assert.equal(parsed.language, 'en');
assert.equal(parsed.summary, 'A creator turns old jeans into a skirt.');
assert.equal(parseReelIntelligenceResponse('not json at all'), null);
assert.equal(parseReelIntelligenceResponse('{"topics": []}'), null);
assert.equal(normalizeAiLabel('  #Street Food!  '), 'streetfood');
const many = parseReelIntelligenceResponse(JSON.stringify({ topics: Array.from({ length: 30 }, (_, i) => `topic${i}`) }));
assert.equal(many.topics.length, 12, 'Topic list is bounded');

// 2. Prompt includes transcript, metadata and privacy rules.
const prompt = buildReelIntelligencePrompt({
  caption: 'Turning old jeans into a skirt', tags: 'thrift,sewing', audio_title: 'Upbeat song',
  audio_artist: 'Creator', duration_ms: 18000,
}, { transcript: 'Today I will make a skirt from old jeans.', imageAvailable: true });
assert.ok(prompt.system.includes('Do not identify private people by name'));
assert.ok(prompt.prompt.includes('Today I will make a skirt'));
assert.ok(prompt.prompt.includes('Poster image attached: yes'));

// 3. Metadata fallback still gives rankable labels when AI is unavailable.
const fallback = fallbackReelIntelligence({ caption: 'Lagos street food recipe', tags: 'food,lagos', audio_title: 'Afrobeats jam' }, ['food', 'lagos']);
assert.equal(fallback.status, 'fallback');
assert.ok(fallback.topics.includes('food'));
assert.ok(fallback.topics.includes('lagos'));
assert.ok(fallback.topics.includes('recipe'));
assert.ok(fallback.audio_tags.includes('afrobeats'));

// 4. Stored AI labels join the same topic/hashtag space as captions and tags.
const postWithAi = {
  caption: 'small clip', tags: 'video',
  ai_topics: '["sustainablefashion","diy"]',
  ai_visual_tags: JSON.stringify(['sewingmachine']),
  ai_audio_tags: ['voiceover'],
  ai_hashtags: '["thriftflip"]',
};
const topics = topicsFromPost(postWithAi);
assert.ok(topics.includes('sustainablefashion'));
assert.ok(topics.includes('diy'));
assert.ok(topics.includes('sewingmachine'));
assert.ok(topics.includes('voiceover'));
assert.ok(hashtagsFromPost(postWithAi).includes('thriftflip'));
assert.deepEqual(aiTopicsFromPost({ ai_topics: '["diy"]' }), ['diy']);
assert.deepEqual(aiHashtagsFromPost({ ai_hashtags: '["thriftflip"]' }), ['thriftflip']);

// 5. Similar viewers by cosine similarity of positive topic vectors.
const viewerVector = buildTasteVector({ topicScores: { dance: 3, food: 2, comedy: 0 } });
assert.equal(viewerVector.size, 2);
const neighbors = rankTasteNeighbors('viewer', viewerVector, [
  { user_id: 'viewer', topic: 'dance', score: 99 },
  { user_id: 'close', topic: 'dance', score: 4 },
  { user_id: 'close', topic: 'food', score: 2.5 },
  { user_id: 'far', topic: 'dance', score: 0.1 },
  { user_id: 'far', topic: 'cars', score: 50 },
  { user_id: 'unrelated', topic: 'cars', score: 20 },
], { limit: 5 });
assert.deepEqual(neighbors.map((item) => item.userId), ['close']);
assert.ok(neighbors[0].similarity > 0.95, 'Very similar taste vector ranks first');
assert.equal(neighbors[0].sharedTopics, 2);
assert.deepEqual(rankTasteNeighbors('viewer', new Map(), [{ user_id: 'close', topic: 'dance', score: 1 }]), []);

// 6. Collaborative scores use positive actions from similar viewers and decay.
const collabNeighbors = [
  { userId: 'close', similarity: 0.9 },
  { userId: 'far', similarity: 0.2 },
];
const collabRows = [
  { post_id: 'p1', user_id: 'close', signal: 'save', value: 1, created_at: NOW },
  { post_id: 'p1', user_id: 'close', signal: 'watch', value: 12, created_at: NOW },
  { post_id: 'p2', user_id: 'far', signal: 'like', value: 1, created_at: NOW },
  { post_id: 'p3', user_id: 'close', signal: 'skip', value: 0.5, created_at: NOW },
  { post_id: 'p4', user_id: 'close', signal: 'like', value: 1, created_at: '2025-01-01T00:00:00.000Z' },
];
const collab = collaborativePostScores(collabRows, collabNeighbors, Date.parse(NOW));
assert.ok(collab.p1 > collab.p2, 'Close neighbour save/watch beats distant like');
assert.equal(collab.p3 ?? 0, 0, 'A fast skip is not a positive neighbour signal');
assert.ok(collab.p4 < 0.2, 'Old neighbour signals decay');
assert.deepEqual(Object.keys(collab), ['p1', 'p2', 'p4']);
assert.deepEqual(collaborativeCandidateIds(collabRows, collabNeighbors, { nowMs: Date.parse(NOW) }).slice(0, 1), ['p1']);

// 7. Ranking: collaborative score boosts a candidate, but is zero without neighbours.
const baseProfile = { topicScores: { dance: 1 }, hashtagScores: {}, soundScores: {}, creatorScores: {} };
const basePost = {
  id: 'p1', user_id: 'creator', caption: 'dance', tags: 'dance', created_at: NOW,
  media_type: 'video', duration_ms: 15000, like_count: 5, view_count: 20, stats: {},
};
const plain = scoreCandidate(basePost, baseProfile, { now: NOW, surface: 'reels' });
const withNeighbors = scoreCandidate(basePost, baseProfile, { now: NOW, surface: 'reels', similarUsersScore: 0.8 });
assert.ok(withNeighbors.score > plain.score, 'Similar viewers lift the ranking score');
assert.equal(plain.breakdown.parts.similarUsers, 0);
assert.ok(withNeighbors.breakdown.parts.similarUsers > 0.09);
assert.equal(withNeighbors.breakdown.reasons.similarUsers.includes('similar taste'), true);
const ranked = rankReels([
  { ...basePost, id: 'plain' },
  { ...basePost, id: 'neighbourFav', created_at: '2026-12-26T12:00:00.000Z' },
], baseProfile, {
  now: NOW, limit: 2, scoreOrder: true, diversify: false,
  similarUserScores: { neighbourFav: 0.9 },
});
assert.equal(ranked.rows[0].id, 'neighbourFav', 'Potential from similar viewers can outrank a slightly newer reel');

// 8. Recording a signal teaches the private profile from stored AI labels.
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
const env = {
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
      try { const result = statements.map((statement) => statement.run()); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  },
};
await ensureRankingSchemaStrict(env);
db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?,?,?,?)').run('uA', 'alice', 'Alice', NOW);
db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, post_kind, caption, tags, created_at, moderation_status)
  VALUES ('pAI', 'uA', 'post/uA/reel.mp4', 'video', 'reel', 'small clip', 'video', ?, 'approved')`).run(NOW);
db.prepare(`INSERT INTO reel_intelligence (post_id, status, topics_json, hashtags_json, visual_tags_json, audio_tags_json, summary, model, updated_at)
  VALUES ('pAI', 'ready', '["sustainablefashion","diy"]', '["thriftflip"]', '["sewingmachine"]', '["voiceover"]', 'Old jeans become a skirt', 'test', ?)`).run(NOW);
await recordRankingSignal(env, 'uB', { postId: 'pAI', signal: 'like' }, NOW);
const learned = db.prepare("SELECT topic, score FROM ranking_topics WHERE user_id='uB'").all();
const learnedTopics = learned.map((row) => row.topic);
for (const topic of ['sustainablefashion', 'diy', 'sewingmachine', 'voiceover']) {
  assert.ok(learnedTopics.includes(topic), `AI topic ${topic} is learned from the signal`);
}
const learnedHashtags = db.prepare("SELECT hashtag FROM ranking_hashtags WHERE user_id='uB'").all().map((row) => row.hashtag);
assert.ok(learnedHashtags.includes('thriftflip'), 'AI hashtag is learned from the signal');
db.close();

// 9. Worker wiring: publish analysis, vision call, ranked candidates and backfill.
const workerSource = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
assert.ok(workerSource.includes("if (mediaType === 'video' && (env.OPENAI_API_KEY || env.AI)) {\n    inBackground(request, analyzeReelContent(env, id));"));
assert.ok(workerSource.includes("model: 'gpt-4o'"));
assert.ok(workerSource.includes("type: 'image_url'"));
assert.ok(workerSource.includes("FROM reel_intelligence WHERE post_id IN"));
assert.ok(workerSource.includes('similarUserScores'));
assert.ok(workerSource.includes('backfillReelIntelligence(env, 2)'));
assert.ok(workerSource.includes("DELETE FROM reel_intelligence WHERE post_id = ?"));
assert.ok(workerSource.includes("DELETE FROM reel_intelligence WHERE post_id IN (SELECT id FROM posts WHERE user_id = ?)"));
assert.ok(workerSource.indexOf("['DELETE FROM reel_intelligence WHERE post_id IN (SELECT id FROM posts WHERE user_id = ?)'") < workerSource.indexOf("['DELETE FROM posts WHERE user_id = ?', userId]"));

console.log('Reel AI understanding and similar-viewer ranking tests passed.');
