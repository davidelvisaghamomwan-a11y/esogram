import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  buildReelIntelligencePrompt,
  fallbackReelIntelligence,
  parseReelIntelligenceResponse,
} from '../worker/src/reel-intelligence.js';
import { topicsFromPost } from '../worker/src/ranking.js';

const source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
function extract(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `missing worker section: ${start}`);
  return source.slice(from, to);
}
const workerCode = [
  extract('async function openaiRequest(', '/**\n * Free text from Cloudflare Workers AI.'),
  extract('async function workersAiText(', 'async function openaiCharacterImage('),
  extract('async function openaiText(', '/** Vision JSON from OpenAI'),
  extract('async function openaiVisionJson(', '/** Small poster/thumbnail copy for vision;'),
  extract('async function reelPosterDataUrl(', '/** Speech transcript from the reel video'),
  extract('async function reelTranscript(', '/**\n * Analyse one reel and store its AI labels.'),
  extract('async function analyzeReelContent(', '/** Backfill reels created before AI understanding'),
  extract('async function backfillReelIntelligence(', 'function splitOptions('),
].join('\n');

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function makeEnv({ db, fetchImpl, ai } = {}) {
  const env = {
    OPENAI_API_KEY: 'test-key',
    FILES: {
      async get(key) {
        if (key !== 'post/uA/poster.jpg') return null;
        const bytes = new Uint8Array([1, 2, 3]);
        return {
          key,
          size: bytes.byteLength,
          httpMetadata: { contentType: 'image/jpeg' },
          async arrayBuffer() { return bytes.buffer; },
        };
      },
    },
    DB: {
      prepare(sql) {
        let args = [];
        return {
          bind(...values) { args = values; return this; },
          async run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
          async all() { return { results: db.prepare(sql).all(...args) }; },
          async first() { return db.prepare(sql).get(...args) ?? null; },
        };
      },
    },
    AI: ai,
  };
  const helpers = {
    async one(env, sql, ...args) { return env.DB.prepare(sql).bind(...args).first(); },
    async all(env, sql, ...args) { return (await env.DB.prepare(sql).bind(...args).all()).results ?? []; },
    async run(env, sql, ...args) { return env.DB.prepare(sql).bind(...args).run(); },
    now: () => '2026-12-27T12:00:00.000Z',
  };
  const factory = new Function(
    'HttpError', 'one', 'all', 'run', 'now', 'fetch', 'File', 'FormData', 'btoa', 'console',
    'topicsFromPost', 'buildReelIntelligencePrompt', 'fallbackReelIntelligence', 'parseReelIntelligenceResponse',
    `${workerCode}\nreturn { analyzeReelContent, backfillReelIntelligence };`
  );
  const api = factory(
    HttpError, helpers.one, helpers.all, helpers.run, helpers.now,
    fetchImpl ?? fetch, File, FormData, btoa, console,
    topicsFromPost, buildReelIntelligencePrompt, fallbackReelIntelligence, parseReelIntelligenceResponse
  );
  return { env, ...api };
}

function freshDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  db.prepare('INSERT INTO users (id, username, display_name, created_at) VALUES (?,?,?,?)').run('uA', 'alice', 'Alice', '2026-12-27T12:00:00.000Z');
  db.prepare(`INSERT INTO posts (id, user_id, image_key, poster_key, media_type, post_kind, caption, tags, audio_title, audio_artist, duration_ms, created_at, moderation_status)
    VALUES ('reelAI', 'uA', 'post/uA/reel.mp4', 'post/uA/poster.jpg', 'video', 'reel', 'Small sewing clip', 'sewing', 'Upbeat jam', 'Creator', 18000, '2026-12-27T12:00:00.000Z', 'approved')`).run();
  return db;
}

// 1. Vision + transcript path calls OpenAI vision with the poster data URL and stores AI labels.
{
  const db = freshDb();
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            topics: ['sewing', 'diy'], hashtags: ['thriftflip'],
            visual_tags: ['sewingmachine'], audio_tags: ['voiceover'],
            mood: 'creative', language: 'en', summary: 'Old jeans become a skirt.',
          }),
        },
      }],
    });
  };
  const { env, analyzeReelContent } = makeEnv({ db, fetchImpl });
  const result = await analyzeReelContent(env, 'reelAI');
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.topics, ['sewing', 'diy']);
  assert.equal(calls.length, 1, 'One vision request is enough');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(calls[0].body.model, 'gpt-4o');
  const userContent = calls[0].body.messages[1].content;
  assert.ok(Array.isArray(userContent));
  const imagePart = userContent.find((part) => part.type === 'image_url');
  assert.ok(imagePart && imagePart.image_url.url.startsWith('data:image/jpeg;base64,'), 'Poster is sent as a data URL');
  const row = db.prepare("SELECT * FROM reel_intelligence WHERE post_id='reelAI'").get();
  assert.ok(row, 'Analysis row is stored');
  assert.equal(row.status, 'ready');
  assert.equal(JSON.parse(row.topics_json).includes('diy'), true);
  assert.equal(JSON.parse(row.visual_tags_json).includes('sewingmachine'), true);
  assert.equal(row.model, 'gpt-4o-vision');
  assert.equal(row.analyzed_at, '2026-12-27T12:00:00.000Z');
  db.close();
}

// 2. OpenAI quota failure falls back to Workers AI text and still stores-ready labels.
{
  const db = freshDb();
  let aiCalls = 0;
  const fetchImpl = async () => Response.json({ error: { message: 'quota exceeded' } }, { status: 429 });
  const ai = {
    async run(model, input) {
      aiCalls += 1;
      assert.equal(model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
      assert.ok(input.messages[1].content.includes('Small sewing clip'));
      return { response: JSON.stringify({ topics: ['sewing'], summary: 'Fallback from Workers AI' }) };
    },
  };
  const { env, analyzeReelContent } = makeEnv({ db, fetchImpl, ai });
  const result = await analyzeReelContent(env, 'reelAI');
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.topics, ['sewing']);
  assert.equal(aiCalls, 1, 'Workers AI is used after OpenAI fails');
  const row = db.prepare("SELECT model, status FROM reel_intelligence WHERE post_id='reelAI'").get();
  assert.equal(row.model, 'workers-ai-llama-3.3');
  assert.equal(row.status, 'ready');
  db.close();
}

// 3. If every provider fails, metadata fallback keeps the reel rankable and stored.
{
  const db = freshDb();
  const fetchImpl = async () => new Response('down', { status: 500 });
  const ai = { async run() { throw new Error('AI unavailable'); } };
  const { env, analyzeReelContent } = makeEnv({ db, fetchImpl, ai });
  const result = await analyzeReelContent(env, 'reelAI');
  assert.equal(result.status, 'fallback');
  assert.ok(result.topics.includes('sewing'));
  const row = db.prepare("SELECT model, status, topics_json FROM reel_intelligence WHERE post_id='reelAI'").get();
  assert.equal(row.status, 'fallback');
  assert.equal(row.model, 'metadata-fallback');
  assert.ok(JSON.parse(row.topics_json).includes('sewing'));
  db.close();
}

// 4. Scheduled backfill analyses only missing video reels and honours its limit.
{
  const db = freshDb();
  db.prepare(`INSERT INTO posts (id, user_id, image_key, media_type, post_kind, caption, created_at, moderation_status)
    VALUES ('imagePost', 'uA', 'post/uA/photo.jpg', 'image', 'photo', 'photo', '2026-12-27T12:00:00.000Z', 'approved')`).run();
  let visionCalls = 0;
  const fetchImpl = async () => {
    visionCalls += 1;
    return Response.json({ choices: [{ message: { content: '{"topics":["sewing"]}' } }] });
  };
  const { env, backfillReelIntelligence } = makeEnv({ db, fetchImpl });
  const done = await backfillReelIntelligence(env, 2);
  assert.equal(done, 1, 'Only the missing video reel is analysed');
  assert.equal(visionCalls, 1);
  const rows = db.prepare('SELECT post_id FROM reel_intelligence').all();
  assert.deepEqual(rows.map((row) => row.post_id), ['reelAI']);
  assert.equal(await backfillReelIntelligence(env, 2), 0, 'Second run has nothing left to do');
  db.close();
}

console.log('Worker AI reel analysis and backfill tests passed.');
