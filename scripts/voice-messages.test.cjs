const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');

const source = readFileSync('worker/src/index.js', 'utf8');
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('worker/schema.sql', 'utf8'));
db.exec("PRAGMA foreign_keys=OFF; INSERT INTO thread_members(thread_id,user_id) VALUES ('chat','sender'),('chat','listener'),('other','outsider')");
const one = async (_env, sql, ...args) => db.prepare(sql).get(...args);
class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const objects = new Map();
const env = {
  DEEPGRAM_API_KEY: 'fixture-key',
  FILES: {
    async put(key, stream, { httpMetadata }) {
      const bytes = await new Response(stream).arrayBuffer();
      objects.set(key, { size: bytes.byteLength, bytes, httpMetadata });
    },
    async get(key) {
      const object = objects.get(key);
      return object && { ...object, body: new Blob([object.bytes]).stream() };
    },
    async delete(key) { objects.delete(key); },
  },
  DB: {
    prepare: (sql) => ({ bind: (...args) => () => db.prepare(sql).run(...args) }),
    async batch(statements) {
      db.exec('BEGIN');
      try { statements.forEach((execute) => execute()); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  },
};
let providerCalls = 0;
let date = '2026-12-13T04:00:00Z';
const handlers = new Function('one', 'HttpError', 'requireUser', 'ensureThreadMember', 'now', 'json', 'mediaUrl', 'notify', 'sha256Hex', 'fetch',
  source.slice(source.indexOf('async function sendVoiceMessage'), source.indexOf('async function voiceHistory')) +
  '\nreturn { sendVoiceMessage, transcribeVoiceMessage, captionEditorVideo };'
)(
  one, HttpError,
  async (request) => {
    const id = request.headers.get('x-fixture-user');
    if (!id) throw new HttpError(401, 'unauthorized');
    return { id };
  },
  async (_env, threadId, userId) => {
    if (!db.prepare('SELECT 1 FROM thread_members WHERE thread_id=? AND user_id=?').get(threadId, userId)) {
      throw new HttpError(403, 'not_a_member');
    }
  },
  () => date, (data, status = 200) => Response.json(data, { status }),
  (_request, key) => '/media/' + key, async () => {},
  (input) => createHash('sha256').update(input).digest('hex'),
  async (url, init) => {
    providerCalls++;
    assert.equal(new URL(url).origin, 'https://api.deepgram.com');
    assert.equal(init.redirect, 'error');
    if (init.headers['content-type'] === 'video/mp4') {
      assert.equal(await new Response(init.body).text(), 'test');
      return Response.json({ results: { channels: [{ alternatives: [{ words: [
        { word: 'hello', punctuated_word: 'Hello!', start: 1, end: 2 },
      ] }] }] } });
    }
    assert.equal(init.headers['content-type'], 'audio/webm');
    assert.equal(await new Response(init.body).text(), 'synthetic audio');
    return Response.json({ results: { channels: [{ alternatives: [{ transcript: '  Spoken sentence.  ' }] }] } });
  }
);

const request = (user, body) => new Request('https://example.test/voice', {
  method: 'POST', headers: user ? { 'x-fixture-user': user } : {}, body,
});
const send = (user, mime = 'audio/webm') => {
  const form = new FormData();
  form.append('duration_ms', '2000');
  form.append('request_id', 'recording-123');
  form.append('file', new Blob(['synthetic audio'], { type: mime }), 'voice.webm');
  return handlers.sendVoiceMessage(request(user, form), env, { id: 'chat' });
};

(async () => {
  await assert.rejects(send('outsider'), { status: 403 });
  await assert.rejects(send('sender', 'image/png'), { status: 415 });
  const created = await send('sender');
  assert.equal(created.status, 201);
  const voice = await created.json();
  assert.match(voice.media_url, /^\/media\/message\/sender\/.+\.webm$/);
  assert.equal(voice.duration, 2000);
  const duplicate = await send('sender');
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), voice);
  assert.equal(objects.size, 1);
  assert.equal(db.prepare('SELECT kind FROM messages WHERE id = ?').get(voice.id).kind, 'voice');

  const transcribe = (user) => handlers.transcribeVoiceMessage(request(user), env, { id: voice.id });
  await assert.rejects(transcribe(null), { status: 401 });
  await assert.rejects(transcribe('outsider'), { status: 404 });
  assert.equal(providerCalls, 0);
  delete env.DEEPGRAM_API_KEY;
  await assert.rejects(transcribe('listener'), { status: 503 });
  env.DEEPGRAM_API_KEY = 'fixture-key';
  assert.deepEqual(await (await transcribe('listener')).json(), { text: 'Spoken sentence.' });
  for (let i = 1; i < 25; i++) await transcribe('listener');
  await assert.rejects(transcribe('listener'), { status: 429 });
  assert.equal(providerCalls, 25);
  date = '2026-12-14T04:00:00Z';
  await transcribe('listener');
  db.prepare('DELETE FROM messages WHERE id = ?').run(voice.id);
  await assert.rejects(transcribe('listener'), { status: 404 });
  assert.equal(providerCalls, 26);
  const captions = (user, type = 'video/mp4', length = 4) => {
    const req = request(user, 'test');
    req.headers.set('content-type', type);
    req.headers.set('content-length', String(length));
    return handlers.captionEditorVideo(req, env);
  };
  await assert.rejects(captions(null), { status: 401 });
  await assert.rejects(captions('listener', 'text/plain'), { status: 415 });
  await assert.rejects(captions('listener', 'video/mp4', 70000000), { status: 413 });
  assert.equal(providerCalls, 26);
  assert.deepEqual(await (await captions('listener')).json(), { words: [{ text: 'Hello!', start: 1, end: 2 }] });
  console.log('Voice upload, safe retry, thread access, provider behavior and daily limits passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
