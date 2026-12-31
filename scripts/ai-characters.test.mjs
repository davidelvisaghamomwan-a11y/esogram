import { ensurePostAudio } from '../worker/src/post-audio.js';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { AI_CHARACTER_SCHEMA, aiCharacterRoutes, ensureAiCharacterPhotoColumns, publishDueAiCharacterPosts } from '../worker/src/ai-characters.js';

const legacy = new DatabaseSync(':memory:');
legacy.exec('CREATE TABLE users (id TEXT PRIMARY KEY); CREATE TABLE ai_characters (id TEXT PRIMARY KEY); CREATE TABLE ai_character_posts (id TEXT PRIMARY KEY); CREATE TABLE ai_character_scheduled_posts (id TEXT PRIMARY KEY)');
const legacyEnv = { DB: { prepare: (sql) => ({ run: async () => legacy.exec(sql) }) } };
await ensureAiCharacterPhotoColumns(legacyEnv);
await ensureAiCharacterPhotoColumns(legacyEnv);
assert.ok(legacy.prepare('PRAGMA table_info(ai_characters)').all().some((column) => column.name === 'avatar_key'));
assert.ok(legacy.prepare('PRAGMA table_info(ai_character_posts)').all().some((column) => column.name === 'media_key'));
assert.ok(legacy.prepare('PRAGMA table_info(ai_character_posts)').all().some((column) => column.name === 'media_keys'));
assert.ok(legacy.prepare('PRAGMA table_info(users)').all().some((column) => column.name === 'is_ai'));
assert.ok(legacy.prepare('PRAGMA table_info(users)').all().some((column) => column.name === 'role'));
await assert.rejects(ensureAiCharacterPhotoColumns({ DB: { prepare: () => ({ run: async () => { throw new Error('database unavailable'); } }) } }), /database unavailable/);
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const sql of AI_CHARACTER_SCHEMA) db.exec(sql);
const completeSchema = new DatabaseSync(':memory:');
completeSchema.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
for (const table of ['ai_characters', 'ai_character_posts', 'ai_character_replies', 'ai_character_scheduled_posts']) {
  const statement = `SELECT sql FROM sqlite_master WHERE name='${table}'`;
  assert.equal(completeSchema.prepare(statement).get().sql, db.prepare(statement).get().sql);
}
// The AI routes also mirror characters, posts and replies into the normal
// app tables; initialize those tables and the existing user migrations.
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
db.exec("ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'; ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0; ALTER TABLE posts ADD COLUMN music_volume REAL NOT NULL DEFAULT 1; ALTER TABLE stories ADD COLUMN poster_key TEXT");
class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
let calls = 0;
let scanCount = 0;
let putCount = 0;
let failAtPut = 0;
const objects = new Map();
let failDelete = false;
const env = { DB: {
  prepare(sql) { let args = []; return { bind(...values) { args = values; return this; }, first() { return db.prepare(sql).get(...args); }, run() { return { meta: db.prepare(sql).run(...args) }; }, all() { return { results: db.prepare(sql).all(...args) }; } }; },
  async batch(statements) { db.exec('BEGIN'); try { const result = statements.map(statement => statement.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } },
}, FILES: {
  async put(key, bytes, options) {
    if (++putCount === failAtPut) throw new Error('synthetic storage failure');
    objects.set(key, { bytes, type: options.httpMetadata.contentType });
  },
  async get(key) {
    const object = objects.get(key);
    return object ? { body: object.bytes, writeHttpMetadata(headers) { headers.set('content-type', object.type); } } : null;
  },
  async head(key) {
    const object = objects.get(key);
    return object ? { size: object.bytes.byteLength, httpMetadata: { contentType: object.type } } : null;
  },
  async delete(key) { if (failDelete) throw Error('synthetic storage failure'); objects.delete(key); },
} };
const json = (data, status = 200) => Response.json(data, { status });
const preview = process.argv.includes('--preview');
const routes = aiCharacterRoutes({
  all: async (_env, sql, ...args) => db.prepare(sql).all(...args),
  one: async (_env, sql, ...args) => db.prepare(sql).get(...args),
  run: async (_env, sql, ...args) => ({ meta: db.prepare(sql).run(...args) }),
  requireAdmin: async (request) => {
    if (!preview && request.headers.get('x-test-admin') !== 'verified') {
      throw new HttpError(403, 'admin_required', 'Administrator only');
    }
    return { id: 'staff-1' };
  },
  currentUser: async (request) => request.headers.get('x-test-user') ? { id: request.headers.get('x-test-user') } : null,
  now: () => '2026-12-12T00:00:00.000Z',
  generateText: async (_env, _system, prompt) => {
    calls++;
    const { task, name } = JSON.parse(prompt);
    return `${name}: sample ${task.includes('reply') ? 'reply' : 'draft'} for local verification.`;
  },
  generateImage: async (_env, prompt) => { assert.match(prompt, /image|photo|photograph/i); return Uint8Array.from([255, 216, 255, 217]); },
  inspectMedia: async () => { scanCount++; throw new Error('scanner unavailable'); },
  json,
  HttpError,
});
async function dispatch(request) {
  const path = new URL(request.url).pathname;
  const route = routes.find(([method, pattern]) => method === request.method && pattern.test(path));
  if (!route) return json({ error: { message: 'No fixture for this path' } }, 404);
  try {
    return await route[2](request, env, route[1].exec(path).groups ?? {});
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return json({ error: { code: error.code, message: error.message } }, error.status);
  }
}
function seedPostFolders() {
  const when = '2026-12-11T09:00:00.000Z';
  const add = db.prepare('INSERT INTO ai_characters (id, handle, name, bio, avatar_key, active, created_at) VALUES (?,?,?,?,?,?,?)');
  for (const [id, handle, name, active] of [
    ['folder-aasiya', 'aasiya', 'Aasiya Saran', 1], ['folder-aarav', 'aarav', 'Aarav Kumar', 1],
    ['folder-maya', 'maya-johnson', 'Maya Johnson', 0], ['folder-number', 'seven', '7 Seven', 1],
    ['folder-bruno', 'bruno', 'Bruno Lima', 1], ['folder-ananya', 'ananya', 'Ananya Roy', 1],
  ]) add.run(id, handle, name, '', 'fixture/folder-avatar.png', active, when);
  const thumb = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/fWQAAAAASUVORK5CYII=', 'base64');
  objects.set('fixture/folder-avatar.png', { bytes: thumb, type: 'image/png' });
  objects.set('fixture/thumb.png', { bytes: thumb, type: 'image/png' });
  objects.set('fixture/video.mp4', { bytes: Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112]), type: 'video/mp4' });
  const insert = db.prepare(`INSERT INTO ai_character_posts
    (id, character_id, body, media_key, media_type, thumb_key, media_metadata, created_at) VALUES (?,?,?,?,?,?,?,?)`);
  for (let i = 1; i <= 142; i++) {
    const video = i % 4 === 0;
    insert.run(`folder-post-${String(i).padStart(3, '0')}`, 'folder-aasiya', `Aasiya post ${i}`,
      video ? 'fixture/video.mp4' : 'fixture/full.png', video ? 'video' : 'image',
      'fixture/thumb.png', video ? '{"duration_ms":42000}' : null, when);
  }
  insert.run('folder-paused', 'folder-maya', 'Paused post', 'fixture/full.png', 'image', 'fixture/thumb.png', null, when);
  db.prepare(`INSERT INTO ai_character_scheduled_posts
    (id, character_id, body, media_key, media_type, thumb_key, created_at, scheduled_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run('folder-scheduled', 'folder-aasiya', 'Scheduled post', 'fixture/full.png', 'image', 'fixture/thumb.png', when, '2030-12-12T00:00:00.000Z');
}
if (preview) {
  seedPostFolders();
  const server = createServer(async (req, res) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,PATCH,OPTIONS' };
    if (req.method === 'OPTIONS') { res.writeHead(204, headers).end(); return; }
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const result = await dispatch(new Request(`http://127.0.0.1:8789${req.url}`, {
        method: req.method, headers: req.headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      }));
      res.writeHead(result.status, { ...headers, 'content-type': result.headers.get('content-type') ?? 'application/json' }).end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      res.writeHead(500, headers).end(JSON.stringify({ error: { message: String(error) } }));
    }
  });
  server.listen(8789, '0.0.0.0', () => console.log('AI characters test fixture listening on 8789'));
} else {
  const call = async (method, path, body, admin = true) => {
    const result = await dispatch(new Request(`https://example.test/api/${path}`, {
      method,
      headers: admin ? { 'x-test-admin': 'verified' } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
    }));
    return { status: result.status, ...await result.json() };
  };
  const withPhoto = async (path, fields, bytes, mime = 'image/png', admin = true) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    form.append('photo', new Blob([bytes], { type: mime }), 'photo.png');
    const response = await dispatch(new Request(`https://example.test/api/${path}`, {
      method: 'POST', headers: admin ? { 'x-test-admin': 'verified' } : {}, body: form,
    }));
    return { status: response.status, ...await response.json() };
  };
  const withPhotos = async (path, photos, admin = true) => {
    const form = new FormData();
    form.append('body', '');
    for (const [index, bytes] of photos.entries()) form.append('photo', new Blob([bytes], { type: 'image/png' }), `photo-${index}.png`);
    const response = await dispatch(new Request(`https://example.test/api/${path}`, {
      method: 'POST', headers: admin ? { 'x-test-admin': 'verified' } : {}, body: form,
    }));
    return { status: response.status, ...await response.json() };
  };
  const png = Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
  const admin = 'admin/ai-characters';
  const postPath = 'admin/ai-character-posts';
  const feed = (suffix = '') => call('GET', `ai/character-posts${suffix}`, undefined, false);
  const profile = { name: 'Nova', handle: 'nova', bio: 'A fictional sky gardener.' };
  assert.equal((await call('GET', admin, undefined, false)).status, 403);
  assert.equal((await call('POST', `${admin}/draft`, { kind: 'bio', name: 'Nova', brief: 'Space gardener' }, false)).status, 403);
  assert.equal(calls, 0);
  assert.equal((await call('POST', admin, profile, false)).status, 403);
  assert.equal((await call('POST', `${admin}/draft`, { kind: 'bio', name: 'Nova', brief: 'Space gardener' })).status, 200);
  assert.deepEqual((await call('GET', 'ai/characters', undefined, false)).characters, []);
  assert.equal((await withPhoto(admin, profile, png, 'image/png', false)).status, 403);
  assert.equal(objects.size, 0);
  assert.equal((await withPhoto(admin, profile, png, 'image/jpeg')).status, 415);
  assert.equal((await withPhoto(admin, profile, new Uint8Array(8 * 1024 * 1024 + 1))).status, 413);
  assert.equal(objects.size, 0);
  // Even an unavailable scanner cannot block an administrator's photo.
  const a = (await withPhoto(admin, profile, png)).character;
  assert.equal(scanCount, 0);
  assert.equal(objects.size, 1);
  assert.equal((await withPhoto(admin, profile, png)).status, 409);
  assert.equal(objects.size, 1);
  const readMedia = (path) => dispatch(new Request(path));
  assert.equal((await readMedia(a.avatar_url)).status, 200);
  assert.equal((await readMedia(a.avatar_url)).headers.get('content-type'), 'image/png');
  const driveCharacter = (await call('POST', admin, { ...profile, name: 'Drive Import', handle: 'drive-import' })).character;
  db.prepare('INSERT INTO ai_character_google_drive_connections (user_id, encrypted_refresh_token, connected_at, updated_at) VALUES (?,?,?,?)')
    .run('staff-1', 'test-encrypted-token', '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z');
  const compressedDriveKey = 'ai-character/staff-1/drive-import.webp';
  objects.set(compressedDriveKey, { bytes: new Uint8Array(2048), type: 'image/webp' });
  const driveAttachResponse = await dispatch(new Request('https://example.test/api/admin/ai-characters/google-drive/attach', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-admin': 'verified' },
    body: JSON.stringify({
      fileId: 'drive-file-1', characterId: driveCharacter.id, mediaKey: compressedDriveKey,
      fileName: 'drive-photo.webp', mimeType: 'image/webp',
    }),
  }));
  assert.equal(driveAttachResponse.status, 200);
  const driveLibraryRow = db.prepare('SELECT media_key, mime_type, file_size, source_file_id FROM ai_character_media_library WHERE character_id=?').get(driveCharacter.id);
  assert.deepEqual(Object.values(driveLibraryRow), [compressedDriveKey, 'image/webp', 2048, 'drive-file-1']);
  assert.equal((await dispatch(new Request('https://example.test/api/admin/ai-characters/google-drive/attach', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-admin': 'verified' },
    body: JSON.stringify({ fileId: 'drive-file-2', characterId: driveCharacter.id }),
  }))).status, 400);
  objects.delete(compressedDriveKey);
  db.prepare('DELETE FROM ai_character_media_library WHERE character_id=?').run(driveCharacter.id);
  db.prepare('DELETE FROM ai_characters WHERE id=?').run(driveCharacter.id);
  const b = (await call('POST', admin, { ...profile, name: 'Fern', handle: 'fern' })).character;
  const captionDraft = await call('POST', `${admin}/draft`, {
    kind: 'caption', characterId: a.id, brief: 'A relaxed weekend photo carousel.',
  });
  assert.equal(captionDraft.status, 200);
  assert.match(captionDraft.draft, /Nova/);

  const photoWithMusic = await withPhoto(`${admin}/${b.id}/posts`, {
    body: 'A carousel with music', audioId: 'catalogue-fixture', audioName: 'Soft Horizon', audioArtist: 'Esogram Artist',
  }, png);
  assert.equal(photoWithMusic.status, 201);
  assert.deepEqual(
    Object.values(db.prepare('SELECT audio_track_id, audio_title, audio_artist FROM posts WHERE id=?').get(photoWithMusic.id)),
    ['catalogue-fixture', 'Soft Horizon', 'Esogram Artist'],
  );
  const photoMusicFeedEntry = (await feed()).posts.find((item) => item.id === photoWithMusic.id);
  assert.equal(photoMusicFeedEntry.audio_id, 'catalogue-fixture');
  assert.equal(photoMusicFeedEntry.audio_name, 'Soft Horizon');
  await call('DELETE', `${postPath}/${photoWithMusic.id}`);

  const c = (await call('POST', admin, { ...profile, name: 'Luna', handle: 'luna' })).character;
  assert.equal((await call('POST', admin, { ...profile, handle: 'NOVA' })).status, 409);
  const schedules = 'admin/ai-character-scheduled-posts';
  const scheduleFor = '2026-12-12T00:05:00.000Z';
  const scheduledPhotoMusic = await withPhoto(`${admin}/${c.id}/posts`, {
    body: 'Scheduled carousel with music', scheduledAt: scheduleFor,
    audioId: 'scheduled-catalogue-fixture', audioName: 'Blue Hour', audioArtist: 'Night Garden',
  }, png);
  assert.equal(scheduledPhotoMusic.status, 201);
  assert.deepEqual(
    Object.values(db.prepare('SELECT audio_track_id, audio_title, audio_artist FROM ai_character_scheduled_posts WHERE id=?').get(scheduledPhotoMusic.id)),
    ['scheduled-catalogue-fixture', 'Blue Hour', 'Night Garden'],
  );
  const generatedImage = await call('POST', `${admin}/${a.id}/generate-and-schedule`, {
    body: 'A new caption', prompt: 'A bright editorial garden photograph', scheduledAt: scheduleFor,
  });
  assert.equal(generatedImage.status, 201);
  assert.equal(generatedImage.media_type, 'image');
  const generatedRow = db.prepare('SELECT media_type, media_key, media_keys FROM ai_character_scheduled_posts WHERE id=?').get(generatedImage.id);
  assert.equal(generatedRow.media_type, 'image');
  assert.match(generatedRow.media_key, /^ai-scheduled\//);
  assert.deepEqual(JSON.parse(generatedRow.media_keys), [generatedRow.media_key]);
  assert.equal(objects.get(generatedRow.media_key).type, 'image/jpeg');
  await publishDueAiCharacterPosts(env, scheduleFor);
  assert.equal(db.prepare('SELECT media_type FROM posts WHERE id=?').get(generatedImage.id).media_type, 'image');
  assert.deepEqual(
    Object.values(db.prepare('SELECT audio_track_id, audio_title, audio_artist FROM posts WHERE id=?').get(scheduledPhotoMusic.id)),
    ['scheduled-catalogue-fixture', 'Blue Hour', 'Night Garden'],
  );
  await call('DELETE', `${postPath}/${scheduledPhotoMusic.id}`);
  assert.equal((await readMedia(`https://example.test/api/ai/character-media/post/${generatedImage.id}`)).status, 200);
  await call('DELETE', `${postPath}/${generatedImage.id}`);
  assert.equal(objects.has(generatedRow.media_key), false);
  assert.equal((await call('GET', schedules, undefined, false)).status, 403);
  assert.equal((await call('POST', `${admin}/${a.id}/posts`, { body: 'No access', scheduledAt: scheduleFor }, false)).status, 403);
  for (const invalid of ['', '2026-12-12T00:00:00.000Z', '2026-02-30T12:00:00.000Z', '2026-12-13T00:00:00', 'not-a-date']) {
    assert.equal((await call('POST', `${admin}/${a.id}/posts`, { body: 'Invalid', scheduledAt: invalid })).status, 400);
  }
  const textOnlyScheduled = await call('POST', `${admin}/${a.id}/posts`, { body: 'Text only', scheduledAt: scheduleFor });
  assert.equal(textOnlyScheduled.status, 422);
  const future = await withPhoto(`${admin}/${a.id}/posts`, { body: 'Scheduled text', scheduledAt: scheduleFor }, png);
  assert.equal(future.status, 201);
  assert.equal(future.scheduled_at, scheduleFor);
  assert.equal((await feed()).posts.some(item => item.id === future.id), false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM posts WHERE id=?').get(future.id).n, 0);
  const upcoming = await call('GET', schedules);
  const pending = upcoming.posts.find(item => item.id === future.id);
  assert.equal(pending.body, 'Scheduled text');
  assert.equal('media_key' in pending, false);
  await publishDueAiCharacterPosts(env, '2026-12-12T00:04:59.999Z');
  assert.equal((await feed()).posts.some(item => item.id === future.id), false);
  await Promise.all([publishDueAiCharacterPosts(env, scheduleFor), publishDueAiCharacterPosts(env, scheduleFor)]);
  assert.equal((await feed()).posts.filter(item => item.id === future.id).length, 1);
  assert.equal(db.prepare('SELECT created_at FROM posts WHERE id=?').get(future.id).created_at, scheduleFor);
  assert.equal((await call('DELETE', `${schedules}/${future.id}`)).status, 409);
  await call('DELETE', `${postPath}/${future.id}`);

  assert.equal((await withPhoto(`${admin}/${a.id}/posts`, { body: 'No access', scheduledAt: scheduleFor }, png, 'image/png', false)).status, 403);
  const scheduledPhoto = await withPhoto(`${admin}/${a.id}/posts`, { body: 'Photo at launch', scheduledAt: scheduleFor }, png);
  assert.equal(scheduledPhoto.status, 201);
  assert.equal(scanCount, 0);
  let scheduledDrafts = 0;
  await publishDueAiCharacterPosts(env, scheduleFor, async () => { scheduledDrafts++; return 'Wonderful photo!'; });
  await publishDueAiCharacterPosts(env, scheduleFor, async () => { scheduledDrafts++; return 'Duplicate'; });
  assert.equal(scheduledDrafts, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ai_character_replies WHERE post_id=?').get(scheduledPhoto.id).n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM comments WHERE post_id=? AND deleted_at IS NULL').get(scheduledPhoto.id).n, 0);
  await call('DELETE', `${postPath}/${scheduledPhoto.id}`);

  // Legacy video posts and a real user's video predate the audio catalogue.
  const oldPost = db.prepare("INSERT INTO posts (id, user_id, image_key, media_type, created_at) VALUES (?, ?, ?, ?, ?)");
  const realId = 'original-audio-human';
  db.prepare("INSERT INTO users (id, username, created_at) VALUES (?, ?, ?)").run(realId, 'human-audio', scheduleFor);
  oldPost.run('legacy-ai', a.id, 'ai-character/fixture/video.mp4', 'video', scheduleFor);
  oldPost.run('real-video', realId, 'post/fixture/video.mp4', 'video', scheduleFor);
  oldPost.run('plain-photo', realId, 'post/fixture/photo.jpg', 'image', scheduleFor);
  oldPost.run('legacy-song', a.id, 'ai-character/fixture/song.mp4', 'video', scheduleFor);
  db.exec("UPDATE posts SET audio_track_id='known', audio_title='Song', audio_artist='Artist' WHERE id='legacy-song'");
  await ensurePostAudio(env);
  await ensurePostAudio(env);
  const audit = db.prepare('SELECT pending, remaining FROM post_audio_migration').get();
  assert.equal(audit.pending, 1);
  assert.equal(audit.remaining, 0);
  assert.deepEqual(Object.values(db.prepare("SELECT audio_track_id,audio_title,audio_artist FROM posts WHERE id='legacy-song'").get()), ['known', 'Song', 'Artist']);
  const getAudio = db.prepare("SELECT audio_track_id, audio_title, audio_artist FROM posts WHERE id = ?");
  for (const [postId, userId] of [['legacy-ai', a.id], ['real-video', realId]]) {
    const record = db.prepare("SELECT * FROM original_audio WHERE source_post_id=?").get(postId);
    assert.equal(record.owner_id, userId);
    assert.equal(getAudio.get(postId).audio_track_id, record.id);
    assert.equal(getAudio.get(postId).audio_title, 'Original audio');
  }
  assert.equal(getAudio.get('plain-photo').audio_track_id, null);

  const originalForm = new FormData();
  originalForm.append('body', 'Original video');
  originalForm.append('video', new Blob([new Uint8Array([0, 0, 0, 8])], { type: 'video/mp4' }), 'original.mp4');
  const originalResponse = await dispatch(new Request(`https://example.test/api/${admin}/${a.id}/posts`, {
    method: 'POST', headers: { 'x-test-admin': 'verified' }, body: originalForm,
  }));
  assert.equal(originalResponse.status, 201);
  const original = await originalResponse.json();
  const entry = (await feed()).posts.find(item => item.id === original.id);
  assert.equal(entry.audio_id, `audio-original-${original.id}`);
  assert.equal(entry.audio_name, 'Original audio');
  assert.equal(db.prepare("SELECT owner_id FROM original_audio WHERE id=?").get(entry.audio_id).owner_id, a.id);
  await call('DELETE', `${postPath}/${original.id}`);

  // An AI video with its own music and optional song details is catalogued as
  // an original track so the editor sound picker can list and stream it.
  const namedForm = new FormData();
  namedForm.append('body', 'Video with named music');
  namedForm.append('audioName', 'Midnight Bloom');
  namedForm.append('audioArtist', 'AI Singer');
  namedForm.append('video', new Blob([new Uint8Array([0, 0, 0, 8])], { type: 'video/mp4' }), 'named.mp4');
  const namedResponse = await dispatch(new Request(`https://example.test/api/${admin}/${a.id}/posts`, {
    method: 'POST', headers: { 'x-test-admin': 'verified' }, body: namedForm,
  }));
  assert.equal(namedResponse.status, 201);
  const named = await namedResponse.json();
  assert.deepEqual(
    Object.values(db.prepare('SELECT audio_track_id, audio_title, audio_artist FROM posts WHERE id=?').get(named.id)),
    [`audio-original-${named.id}`, 'Midnight Bloom', 'AI Singer'],
  );
  const namedEntry = (await feed()).posts.find(item => item.id === named.id);
  assert.equal(namedEntry.audio_id, `audio-original-${named.id}`);
  assert.equal(namedEntry.audio_name, 'Midnight Bloom');
  assert.equal(namedEntry.audio_artist, 'AI Singer');
  await call('DELETE', `${postPath}/${named.id}`);

  const videoForm = new FormData();
  videoForm.append('body', 'Scheduled video');
  videoForm.append('scheduledAt', scheduleFor);
  videoForm.append('audioId', 'licensed-fixture');
  videoForm.append('audioName', 'Example song');
  videoForm.append('audioArtist', 'Example artist');
  videoForm.append('video', new Blob([new Uint8Array([0, 0, 0, 8])], { type: 'video/mp4' }), 'clip.mp4');
  const videoResponse = await dispatch(new Request(`https://example.test/api/${admin}/${a.id}/posts`, {
    method: 'POST', headers: { 'x-test-admin': 'verified' }, body: videoForm,
  }));
  assert.equal(videoResponse.status, 201);
  const scheduledVideo = await videoResponse.json();
  const queuedVideo = db.prepare('SELECT media_type, media_key FROM ai_character_scheduled_posts WHERE id=?').get(scheduledVideo.id);
  assert.equal(queuedVideo.media_type, 'video');
  assert.match(queuedVideo.media_key, /^ai-scheduled\//);
  assert.equal((await feed()).posts.some(item => item.id === scheduledVideo.id), false);
  await publishDueAiCharacterPosts(env, scheduleFor);
  assert.equal(db.prepare('SELECT media_type FROM posts WHERE id=?').get(scheduledVideo.id).media_type, 'video');
  assert.equal((await readMedia(`https://example.test/api/ai/character-media/post/${scheduledVideo.id}`)).status, 200);
  await ensurePostAudio(env);
  const licensed = (await feed()).posts.find(item => item.id === scheduledVideo.id);
  assert.equal(licensed.audio_id, 'licensed-fixture');
  assert.equal(licensed.audio_name, 'Example song');
  assert.equal(licensed.audio_artist, 'Example artist');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM original_audio WHERE source_post_id = ?").get(scheduledVideo.id).n, 0);
  await call('DELETE', `${postPath}/${scheduledVideo.id}`);

  const pendingPhoto = await withPhoto(`${admin}/${a.id}/posts`, { body: 'Later photo', scheduledAt: scheduleFor }, png);
  const pendingKey = db.prepare('SELECT media_key FROM ai_character_scheduled_posts WHERE id=?').get(pendingPhoto.id).media_key;
  assert.equal((await readMedia(`https://example.test/api/ai/character-media/post/${pendingPhoto.id}`)).status, 404);
  assert.equal((await call('DELETE', `${schedules}/${pendingPhoto.id}`, undefined, false)).status, 403);
  failDelete = true;
  assert.equal((await call('DELETE', `${schedules}/${pendingPhoto.id}`)).status, 200);
  assert.equal(db.prepare('SELECT status FROM ai_character_scheduled_posts WHERE id=?').get(pendingPhoto.id).status, 'cancelled');
  assert.ok(objects.has(pendingKey));
  failDelete = false;
  await publishDueAiCharacterPosts(env, scheduleFor);
  assert.equal(objects.has(pendingKey), false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ai_character_posts WHERE id=?').get(pendingPhoto.id).n, 0);

  const delayed = await withPhoto(`${admin}/${a.id}/posts`, { body: 'Wait for resume', scheduledAt: scheduleFor }, png);
  await call('PATCH', `${admin}/${a.id}`, { active: false });
  await publishDueAiCharacterPosts(env, scheduleFor);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ai_character_scheduled_posts WHERE id=?').get(delayed.id).n, 1);
  await call('PATCH', `${admin}/${a.id}`, { active: true });
  db.exec("CREATE TRIGGER reject_scheduled BEFORE INSERT ON posts WHEN NEW.caption='Wait for resume' BEGIN SELECT RAISE(ABORT, 'scheduled failure'); END");
  await assert.rejects(() => publishDueAiCharacterPosts(env, scheduleFor), /need retry/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ai_character_posts WHERE id=?').get(delayed.id).n, 0);
  db.exec('DROP TRIGGER reject_scheduled');
  await publishDueAiCharacterPosts(env, '2026-12-12T00:10:00.000Z');
  assert.equal(db.prepare('SELECT created_at FROM posts WHERE id=?').get(delayed.id).created_at, '2026-12-12T00:10:00.000Z');
  await call('DELETE', `${postPath}/${delayed.id}`);
  const insertScheduled = db.prepare(`INSERT INTO ai_character_scheduled_posts (id, character_id, body, scheduled_at, created_at) VALUES (?,?,?,?,?)`);
  for (let i = 0; i < 52; i++) insertScheduled.run(`schedule-page-${String(i).padStart(2, '0')}`, a.id, 'Page item', scheduleFor, '2026-12-12T00:00:00.000Z');
  const scheduledPage = await call('GET', schedules);
  assert.equal(scheduledPage.posts.length, 50);
  const scheduledLast = await call('GET', `${schedules}?after=${encodeURIComponent(scheduledPage.next)}`);
  assert.equal(scheduledLast.posts.length, 2);
  assert.ok(!scheduledLast.posts.some(item => scheduledPage.posts.some(first => first.id === item.id)));
  db.exec("DELETE FROM ai_character_scheduled_posts WHERE id LIKE 'schedule-page-%'");
  objects.set('legacy/single', { bytes: png, type: 'image/png' });
  db.prepare('INSERT INTO ai_character_posts (id, character_id, body, media_key, created_at) VALUES (?, ?, ?, ?, ?)')
    .run('legacy-post', a.id, 'Legacy single photo', 'legacy/single', '2026-12-12T00:00:00.000Z');
  const legacyPost = (await feed()).posts.find((item) => item.id === 'legacy-post');
  assert.equal(legacyPost.media_urls.length, 1);
  assert.equal((await readMedia(legacyPost.media_url)).status, 200);
  assert.equal((await readMedia(legacyPost.media_urls[0])).status, 200);
  await call('DELETE', `${postPath}/legacy-post`);
  assert.equal(objects.has('legacy/single'), false);
  const publish = (body, allow = true) => call('POST', `${admin}/${a.id}/posts`, { body }, allow);
  assert.equal((await publish('Private attempt', false)).status, 403);
  assert.equal((await call('POST', `${admin}/draft`, { kind: 'post', characterId: a.id, brief: 'Water the sky' })).status, 200);
  assert.deepEqual((await feed()).posts, []);
  db.exec("CREATE TRIGGER reject_mirror BEFORE INSERT ON posts WHEN NEW.caption='Rejected photo' BEGIN SELECT RAISE(ABORT, 'mirror failed'); END");
  await assert.rejects(() => withPhoto(`${admin}/${a.id}/posts`, { body: 'Rejected photo' }, png), /mirror failed/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM ai_character_posts WHERE body='Rejected photo'").get().n, 0);
  db.exec('DROP TRIGGER reject_mirror');
  const post = await withPhoto(`${admin}/${a.id}/posts`, { body: '' }, png);
  assert.equal(post.status, 201);
  const photoPost = (await feed()).posts[0];
  assert.equal(photoPost.body, '');
  assert.equal((await readMedia(photoPost.media_url)).status, 200);
  // Text posts are mirrored for normal post actions; old text rows are
  // backfilled when read, and viewer-specific interaction flags stay private.
  // The publish route no longer creates text-only posts, so a legacy row is written directly.
  const textPost = { id: 'legacy-text-post' };
  db.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
    VALUES (?, ?, 'Text-only update', NULL, NULL, 'image', '2026-12-12T00:00:00.000Z')`).run(textPost.id, a.id);
  db.prepare('INSERT INTO likes (post_id,user_id,created_at) VALUES (?,?,?)').run(textPost.id, b.id, '2026-12-12T00:00:00.000Z');
  await feed();
  const textRow = db.prepare('SELECT image_key,media_type,hide_from_feed FROM posts WHERE id=?').get(textPost.id);
  assert.deepEqual({ ...textRow }, { image_key: '', media_type: 'text', hide_from_feed: 1 });
  // Other active AI characters like each new post automatically.
  assert.deepEqual(
    { ...db.prepare('SELECT user_id, created_at FROM likes WHERE post_id=?').get(textPost.id) },
    { user_id: b.id, created_at: '2026-12-12T00:00:00.000Z' }
  );
  db.prepare('INSERT INTO likes (post_id,user_id,created_at) VALUES (?,?,?)').run(textPost.id, 'viewer', '2026-12-12');
  db.prepare('INSERT INTO saves (post_id,user_id,created_at) VALUES (?,?,?)').run(textPost.id, 'viewer', '2026-12-12');
  const signedResponse = await dispatch(new Request('https://example.test/api/ai/character-posts', { headers: { 'x-test-user': 'viewer' } }));
  const signedPost = (await signedResponse.json()).posts.find(item => item.id === textPost.id);
  assert.equal(signedPost.like_count, 2);
  assert.equal(signedPost.liked_by_me, 1);
  assert.equal(signedPost.saved_by_me, 1);
  const anonymousPost = (await feed()).posts.find(item => item.id === textPost.id);
  assert.equal(anonymousPost.liked_by_me, 0);
  assert.equal(anonymousPost.saved_by_me, 0);
  db.exec("CREATE TRIGGER reject_pause BEFORE UPDATE OF deleted_at ON posts WHEN NEW.deleted_at='ai-character-paused' BEGIN SELECT RAISE(ABORT, 'pause failed'); END");
  await assert.rejects(() => call('PATCH', `${admin}/${a.id}`, { active: false }), /pause failed/);
  assert.equal(db.prepare('SELECT active FROM ai_characters WHERE id=?').get(a.id).active, 1);
  db.exec('DROP TRIGGER reject_pause');
  await call('PATCH', `${admin}/${a.id}`, { active: false });
  assert.equal(db.prepare('SELECT deleted_at FROM posts WHERE id=?').get(textPost.id).deleted_at, 'ai-character-paused');
  await call('PATCH', `${admin}/${a.id}`, { active: true });
  assert.equal(db.prepare('SELECT deleted_at FROM posts WHERE id=?').get(textPost.id).deleted_at, null);
  db.prepare('DELETE FROM posts WHERE id=?').run(textPost.id);
  await feed();
  assert.equal(db.prepare('SELECT media_type FROM posts WHERE id=?').get(textPost.id).media_type, 'text');
  await call('DELETE', `${postPath}/${textPost.id}`);
  const png2 = Uint8Array.from([...png, 1]);
  const png3 = Uint8Array.from([...png, 2]);
  const groupPath = `${admin}/${a.id}/posts`;
  const beforeObjects = objects.size;
  assert.equal((await withPhotos(groupPath, [png, png2], false)).status, 403);
  assert.equal(objects.size, beforeObjects);
  assert.equal((await withPhotos(groupPath, Array.from({ length: 11 }, () => png))).status, 400);
  assert.equal(objects.size, beforeObjects);
  // A storage failure still cleans up earlier photos in the same upload.
  failAtPut = putCount + 2;
  await assert.rejects(() => withPhotos(groupPath, [png, png2, png3]), /synthetic storage failure/);
  failAtPut = 0;
  assert.equal(objects.size, beforeObjects);
  const grouped = await withPhotos(groupPath, [png, png2, png3]);
  assert.equal(grouped.status, 201);
  assert.equal(scanCount, 0);
  const groupedPost = (await feed()).posts.find((item) => item.id === grouped.id);
  assert.equal(groupedPost.media_urls.length, 3);
  for (const [index, value] of [png, png2, png3].entries()) {
    const response = await readMedia(groupedPost.media_urls[index]);
    assert.equal(response.status, 200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), value);
  }
  assert.equal((await readMedia(groupedPost.media_urls[0].replace(/0$/, '3'))).status, 404);
  assert.equal((await readMedia(`${a.avatar_url}/0`)).status, 404);
  assert.equal((await call('POST', `${postPath}/${grouped.id}/replies`, { characterId: b.id, body: 'Great photos!' })).status, 201);
  const groupedReplies = (await feed(`/${grouped.id}/replies`)).replies;
  assert.deepEqual(groupedReplies.map((item) => item.body), ['Great photos!'], 'publishing did not add an automatic comment');
  const settingsPath = `${admin}/${b.id}/comment-settings`;
  assert.equal((await call('PATCH', settingsPath, { frequency: 'low', paused: true }, false)).status, 403);
  assert.equal((await call('PATCH', settingsPath, { frequency: 'invalid', paused: true })).status, 400);
  assert.equal((await call('PATCH', settingsPath, { frequency: 'low', paused: true })).status, 200);
  const settings = (await call('GET', admin)).characters.find((character) => character.id === b.id);
  assert.equal(settings.comment_frequency, 'low');
  assert.equal(settings.commenting_paused, true);
  assert.ok((await call('GET', `${admin}/${b.id}/comments`)).comments.some((item) => item.id === groupedReplies[0].id));
  assert.equal((await call('DELETE', `admin/ai-character-replies/${groupedReplies[0].id}`)).status, 200);
  assert.deepEqual((await feed(`/${grouped.id}/replies`)).replies, []);
  await call('PATCH', `${admin}/${a.id}`, { active: false });
  assert.equal((await readMedia(groupedPost.media_urls[1])).status, 404);
  await call('PATCH', `${admin}/${a.id}`, { active: true });
  assert.equal((await readMedia(groupedPost.media_urls[1])).status, 200);
  await call('DELETE', `${postPath}/${grouped.id}`);
  assert.equal(objects.size, beforeObjects);
  assert.equal((await readMedia(groupedPost.media_urls[1])).status, 404);
  for (const count of [6, 4]) {
    const photos = Array.from({ length: count }, (_, index) => Uint8Array.from([...png, index]));
    const album = await withPhotos(groupPath, photos);
    assert.equal(album.status, 201);
    const entry = (await feed()).posts.find((item) => item.id === album.id);
    assert.equal(entry.media_urls.length, count);
    for (const [index, expected] of photos.entries()) {
      assert.deepEqual(new Uint8Array(await (await readMedia(entry.media_urls[index])).arrayBuffer()), expected);
    }
    await call('DELETE', `${postPath}/${album.id}`);
  }
  assert.equal(objects.size, beforeObjects);
  const reply = (characterId, allow = true) => call('POST', `${postPath}/${post.id}/replies`, { characterId, body: 'Beautiful!' }, allow);
  assert.equal((await reply(b.id, false)).status, 403);
  assert.equal((await reply(a.id)).status, 409);
  const allowed = await reply(b.id);
  assert.equal(allowed.status, 201);
  const readReplies = () => feed(`/${post.id}/replies`);
  assert.equal((await readReplies()).replies[0].author_name, 'Fern');
  assert.equal((await call('PATCH', `${admin}/${b.id}`, { active: false }, false)).status, 403);
  await call('PATCH', `${admin}/${b.id}`, { active: false });
  assert.deepEqual((await readReplies()).replies, []);
  assert.equal((await reply(b.id)).status, 409);
  await call('PATCH', `${admin}/${a.id}`, { active: false });
  assert.equal((await readMedia(a.avatar_url)).status, 404);
  assert.equal((await readMedia(photoPost.media_url)).status, 404);
  assert.equal((await withPhoto(`${admin}/${a.id}/posts`, { body: 'Paused' }, png)).status, 404);
  assert.equal((await readReplies()).status, 404);
  assert.deepEqual((await feed()).posts, []);
  await call('PATCH', `${admin}/${a.id}`, { active: true });
  assert.equal((await readMedia(photoPost.media_url)).status, 200);
  await call('PATCH', `${admin}/${b.id}`, { active: true });
  const restoredReplies = (await readReplies()).replies;
  assert.equal(restoredReplies.length, 1);
  assert.ok(restoredReplies.some((item) => item.body === 'Beautiful!'));
  assert.equal((await call('DELETE', `${postPath}/${post.id}`, undefined, false)).status, 403);
  db.prepare('INSERT OR IGNORE INTO likes (post_id,user_id,created_at) VALUES (?,?,?)').run(post.id, 'viewer', '2026-12-12');
  db.prepare('INSERT OR IGNORE INTO saves (post_id,user_id,created_at) VALUES (?,?,?)').run(post.id, 'viewer', '2026-12-12');
  await call('DELETE', `${postPath}/${post.id}`);
  assert.equal(objects.size, 1);
  assert.equal((await readMedia(photoPost.media_url)).status, 404);
  assert.equal(db.prepare('SELECT count(*) AS count FROM ai_character_replies').get().count, 0);
  // Staff removal deletes the post and every linked row from D1 directly.
  for (const [table, column] of [['ai_character_posts', 'id'], ['posts', 'id'], ['comments', 'post_id'], ['likes', 'post_id'], ['saves', 'post_id'], ['notifications', 'post_id'], ['post_views', 'post_id']]) {
    assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${column}=?`).get(post.id).n, 0, `${table} rows for the removed post are gone`);
  }
  for (let i = 0; i < 31; i++) assert.equal((await withPhoto(`${admin}/${a.id}/posts`, { body: `Page post ${i}` }, png)).status, 201);
  const page = await feed(`?character=${a.id}`);
  assert.equal(page.posts.length, 30);
  assert.equal((await feed(`?character=${b.id}`)).posts.length, 0);
  const after = await feed(`?character=${a.id}&before=${page.next}`);
  assert.equal(after.posts.length, 1);
  assert.ok(!page.posts.some((row) => row.id === after.posts[0].id));

  // Complete public Instagram import: pagination, R2 media, poster, ordering,
  // unavailable media reporting, idempotency and exact counts.
  const originalFetch = globalThis.fetch;
  env.SERPAPI_API_KEY = 'local-test-key';
  env.STREAM_API_TOKEN = 'stream-test-token';
  env.CLOUDFLARE_ACCOUNT_ID = 'acct-test';
  const carouselPngA = Uint8Array.from([...png, 7]);
  const carouselPngB = Uint8Array.from([...png, 8]);
  const importedWebp = Uint8Array.from([82, 73, 70, 70, 4, 0, 0, 0, 87, 69, 66, 80]);
  const importedWebpA = Uint8Array.from([82, 73, 70, 70, 5, 0, 0, 0, 87, 69, 66, 80, 7]);
  const importedWebpB = Uint8Array.from([82, 73, 70, 70, 5, 0, 0, 0, 87, 69, 66, 80, 8]);
  const videoBytes = Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109]);
  const igProfile = {
    username: 'test_import', full_name: 'Import Test', biography: 'Public import biography', followers: 123, following: 4,
    is_verified: false, is_private: false, serpapi_profile_pic_url: 'https://proxy.test/avatar', profile_pic_url: 'https://cdn.test/avatar.jpg',
  };
  const serpPageOne = {
    id: '101', shortcode: 'PHOTO1', is_video: false, product_type: 'feed', serpapi_display_url: 'https://proxy.test/photo1', display_url: 'https://cdn.test/photo1.jpg', media_captions: ['First photo caption'],
  };
  const serpReel = {
    id: '102', shortcode: 'REEL1', is_video: true, product_type: 'clips', display_url: 'https://cdn.test/reel1.jpg', video_url: 'https://cdn.test/reel1.mp4', media_captions: ['Reel caption'],
  };
  const serpCarouselCoverOnly = { id: '103', shortcode: 'CAR1', is_video: false, product_type: 'carousel_container', display_url: 'https://cdn.test/car1.jpg', media_captions: ['Carousel cover only'] };
  const serpUnavailablePhoto = { id: '104', shortcode: 'GONE1', is_video: false, product_type: 'feed', media_captions: ['Deleted photo'] };
  const serpPageTwo = {
    id: '105', shortcode: 'CAR2', is_video: false, product_type: 'carousel_container', display_url: 'https://cdn.test/car2a.jpg', media_captions: ['Carousel caption'],
    images: ['https://cdn.test/car2a.jpg', 'https://cdn.test/car2b.jpg'],
  };
  const serpVideo = { id: '106', shortcode: 'VIDEO1', is_video: true, product_type: 'feed', display_url: 'https://cdn.test/video1.jpg', video_url: 'https://cdn.test/video1.mp4', media_captions: ['Long video caption'] };
  const mediaCalls = [];
  globalThis.fetch = async (input, init) => {
    const url = String(typeof input === 'string' ? input : input.url);
    if (url.startsWith('https://serpapi.com/search.json')) {
      const params = new URL(url).searchParams;
      assert.equal(params.get('api_key'), 'local-test-key');
      assert.equal(params.get('profile_id'), 'test_import');
      if (params.get('next_page_token') === 'tok-2') return Response.json({ profile_results: { ...igProfile, posts: [serpPageTwo, serpVideo] }, serpapi_pagination: {} });
      return Response.json({ profile_results: { ...igProfile, posts: [serpPageOne, serpReel, serpCarouselCoverOnly, serpUnavailablePhoto] }, serpapi_pagination: { next_page_token: 'tok-2' } });
    }
    if (url.startsWith('https://api.cloudflare.com/client/v4/accounts/acct-test/stream')) {
      // Cloudflare Stream: copy the source, return a ready H.264 MP4, then delete the temporary video.
      const path = new URL(url).pathname.replace('/client/v4/accounts/acct-test/stream', '');
      const uid = 'a'.repeat(32);
      if (init?.method === 'DELETE') return Response.json({ success: true, result: {} });
      if (path === '/copy') return Response.json({ success: true, result: { uid, readyToStream: true } });
      if (path === `/${uid}`) return Response.json({ success: true, result: { uid, readyToStream: true } });
      if (path === `/${uid}/downloads/default`) return Response.json({ success: true, result: { default: { status: 'ready', url: 'https://stream.test/encoded.mp4' } } });
      throw new Error(`unexpected Stream call ${init?.method ?? 'GET'} ${path}`);
    }
    mediaCalls.push(url);
    const type = url.endsWith('.mp4') ? 'video/mp4' : init?.cf?.image ? 'image/webp' : 'image/png';
    const bytes = type === 'video/mp4' ? videoBytes : init?.cf?.image
      ? url.endsWith('car2a.jpg') ? importedWebpA : url.endsWith('car2b.jpg') ? importedWebpB : importedWebp
      : url.endsWith('car2a.jpg') ? carouselPngA : url.endsWith('car2b.jpg') ? carouselPngB : png;
    return new Response(bytes, { status: 200, headers: { 'content-type': type, 'content-length': String(bytes.length) } });
  };
  try {
    assert.equal((await call('POST', `${admin}/import-instagram`, { profileUrl: 'https://www.instagram.com/test_import/', ownershipConfirmed: true }, false)).status, 403);
    assert.equal((await call('POST', `${admin}/import-instagram`, { profileUrl: 'https://www.instagram.com/test_import/', ownershipConfirmed: false })).status, 400);
    assert.equal((await call('POST', `${admin}/import-instagram`, { profileUrl: 'https://www.instagram.com/p/abc/', ownershipConfirmed: true })).status, 400);
    const started = await call('POST', `${admin}/import-instagram`, { profileUrl: 'https://www.instagram.com/test_import/', ownershipConfirmed: true });
    assert.equal(started.status, 201);
    assert.equal(started.character.handle, 'test_import');
    assert.equal(started.job.avatarImported, true);
    assert.equal(started.resolver.apify, false);
    assert.equal(started.profile.fullName, 'Import Test');
    assert.equal(started.profile.bio, 'Public import biography');
    assert.equal(db.prepare('SELECT instagram_username FROM ai_characters WHERE id=?').get(started.character.id).instagram_username, 'test_import', 'the import connects the character to the public profile');
    const avatarKey = db.prepare('SELECT avatar_key FROM ai_characters WHERE id=?').get(started.character.id).avatar_key;
    assert.ok(avatarKey && objects.has(avatarKey));
    assert.equal((await readMedia(started.character.avatar_url)).status, 200);
    assert.equal((await readMedia(started.character.avatar_url)).headers.get('content-type'), 'image/webp');
    let job = started.job;
    for (let step = 0; step < 5 && job.status === 'running'; step += 1) {
      const stepped = await call('POST', `${admin}/import-instagram/${job.id}/step`);
      assert.equal(stepped.status, 200);
      job = stepped.job;
      assert.equal(job.avatarImported, true);
    }
    assert.equal(job.status, 'completed');
    assert.equal(job.done, true);
    assert.equal(job.page, 2);
    assert.equal(job.seen, 6);
    assert.equal(job.imported, 4);
    assert.equal(job.photos, 1);
    assert.equal(job.reels, 1);
    assert.equal(job.carousels, 1);
    assert.equal(job.videos, 1);
    assert.equal(job.skipped, 2);
    assert.equal(job.failed, 0);
    assert.deepEqual(job.unavailable.map((item) => item.reason).sort(), ['carousel_slides_unavailable', 'photo_media_unavailable']);
    const imported = await feed(`?character=${started.character.id}`);
    assert.deepEqual(imported.posts.map((post) => post.source_shortcode), ['PHOTO1', 'REEL1', 'CAR2', 'VIDEO1']);
    const [photoEntry, reelEntry, carouselEntry, videoEntry] = imported.posts;
    assert.equal(photoEntry.body, 'First photo caption');
    assert.equal(photoEntry.media_urls.length, 1);
    assert.equal(photoEntry.source_url, 'https://www.instagram.com/p/PHOTO1/');
    assert.equal(photoEntry.poster_url, null);
    assert.deepEqual(new Uint8Array(await (await readMedia(photoEntry.media_url)).arrayBuffer()), importedWebp);
    assert.equal(reelEntry.media_type, 'video');
    assert.equal(reelEntry.body, 'Reel caption');
    assert.equal(reelEntry.source_url, 'https://www.instagram.com/reel/REEL1/');
    assert.match(reelEntry.poster_url, /\/api\/ai\/character-media\/poster\//);
    assert.deepEqual(new Uint8Array(await (await readMedia(reelEntry.media_url)).arrayBuffer()), videoBytes);
    assert.equal((await readMedia(reelEntry.media_url)).headers.get('content-type'), 'video/mp4');
    assert.deepEqual(new Uint8Array(await (await readMedia(reelEntry.poster_url)).arrayBuffer()), importedWebp);
    const mirroredReel = db.prepare('SELECT image_key, poster_key, media_type FROM posts WHERE id=?').get(reelEntry.id);
    assert.equal(mirroredReel.media_type, 'video');
    assert.equal(mirroredReel.poster_key, reelEntry.poster_url ? mirroredReel.poster_key : null);
    assert.ok(mirroredReel.poster_key);
    assert.equal(carouselEntry.body, 'Carousel caption');
    assert.equal(carouselEntry.media_urls.length, 2);
    assert.deepEqual(new Uint8Array(await (await readMedia(carouselEntry.media_urls[0])).arrayBuffer()), importedWebpA);
    assert.deepEqual(new Uint8Array(await (await readMedia(carouselEntry.media_urls[1])).arrayBuffer()), importedWebpB);
    assert.equal(videoEntry.media_type, 'video');
    assert.equal(videoEntry.body, 'Long video caption');
    assert.ok(videoEntry.poster_url);
    assert.equal((await call('GET', `${admin}/import-instagram/${job.id}`)).job.status, 'completed');
    // Importing the same public profile again keeps one copy of each post.
    const repeat = await call('POST', `${admin}/import-instagram`, { profileUrl: '@test_import', ownershipConfirmed: true });
    let repeatJob = repeat.job;
    for (let step = 0; step < 5 && repeatJob.status === 'running'; step += 1) repeatJob = (await call('POST', `${admin}/import-instagram/${repeatJob.id}/step`)).job;
    assert.equal(repeatJob.status, 'completed');
    assert.equal(repeatJob.imported, 0);
    assert.equal((await feed(`?character=${started.character.id}`)).posts.length, 4);
    assert.ok(mediaCalls.includes('https://proxy.test/photo1'));
    assert.ok(mediaCalls.includes('https://stream.test/encoded.mp4'), 'reels are stored from the Stream MP4, not the raw Instagram file');
    assert.ok(!mediaCalls.includes('https://cdn.test/reel1.mp4'), 'the raw Instagram video is never downloaded or stored');

    // Optional Apify enrichment: full carousel slides and real video files.
    env.APIFY_TOKEN = 'apify-test-token';
    globalThis.fetch = async (input, init) => {
      const url = String(typeof input === 'string' ? input : input.url);
      if (url.startsWith('https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items')) {
        assert.equal(new URL(url).searchParams.get('token'), 'apify-test-token');
        assert.match(String(init.body), /apify_import/);
        return Response.json([
          { id: '201', shortCode: 'AREEL', type: 'Video', productType: 'clips', caption: 'Apify reel caption', displayUrl: 'https://cdn.test/apify-reel.jpg', videoUrl: 'https://cdn.test/apify-reel.mp4', timestamp: '2026-12-10T10:00:00.000Z', url: 'https://www.instagram.com/reel/AREEL/' },
          { id: '202', shortCode: 'ACAR', type: 'Sidecar', productType: 'carousel_container', caption: 'Apify carousel caption', displayUrl: 'https://cdn.test/acar-a.jpg', timestamp: '2026-12-09T10:00:00.000Z', childPosts: [{ type: 'Image', displayUrl: 'https://cdn.test/acar-a.jpg' }, { type: 'Image', displayUrl: 'https://cdn.test/acar-b.jpg' }] },
        ]);
      }
      if (url.startsWith('https://serpapi.com/search.json')) {
        return Response.json({ profile_results: { ...igProfile, username: 'apify_import', full_name: 'Apify Import', posts: [
          { id: '201', shortcode: 'AREEL', is_video: true, product_type: 'clips', display_url: 'https://cdn.test/apify-reel.jpg', media_captions: ['Apify reel caption'] },
          { id: '202', shortcode: 'ACAR', is_video: false, product_type: 'carousel_container', display_url: 'https://cdn.test/acar-a.jpg', media_captions: ['Apify carousel caption'] },
        ] }, serpapi_pagination: {} });
      }
      if (url.startsWith('https://api.cloudflare.com/client/v4/accounts/acct-test/stream')) {
        const path = new URL(url).pathname.replace('/client/v4/accounts/acct-test/stream', '');
        const uid = 'b'.repeat(32);
        if (init?.method === 'DELETE') return Response.json({ success: true, result: {} });
        if (path === '/copy' || path === `/${uid}`) return Response.json({ success: true, result: { uid, readyToStream: true } });
        if (path === `/${uid}/downloads/default`) return Response.json({ success: true, result: { default: { status: 'ready', url: 'https://stream.test/apify-encoded.mp4' } } });
        throw new Error(`unexpected Stream call ${init?.method ?? 'GET'} ${path}`);
      }
      const type = url.endsWith('.mp4') ? 'video/mp4' : init?.cf?.image ? 'image/webp' : 'image/png';
      const bytes = type === 'video/mp4' ? videoBytes : init?.cf?.image ? importedWebp : png;
      return new Response(bytes, { status: 200, headers: { 'content-type': type, 'content-length': String(bytes.length) } });
    };
    const apifyStart = await call('POST', `${admin}/import-instagram`, { profileUrl: 'https://www.instagram.com/apify_import/', ownershipConfirmed: true });
    assert.equal(apifyStart.status, 201);
    assert.equal(apifyStart.resolver.apify, true);
    let apifyJob = apifyStart.job;
    for (let step = 0; step < 5 && apifyJob.status === 'running'; step += 1) {
      apifyJob = (await call('POST', `${admin}/import-instagram/${apifyJob.id}/step`)).job;
    }
    assert.equal(apifyJob.status, 'completed');
    assert.equal(apifyJob.imported, 2);
    assert.equal(apifyJob.reels, 1);
    assert.equal(apifyJob.carousels, 1);
    assert.equal(apifyJob.skipped, 0);
    const apifyFeed = await feed(`?character=${apifyStart.character.id}`);
    const [apifyReel, apifyCarousel] = apifyFeed.posts;
    assert.equal(apifyReel.media_type, 'video');
    assert.equal(apifyReel.source_url, 'https://www.instagram.com/reel/AREEL/');
    assert.equal(apifyReel.published_at, '2026-12-10T10:00:00.000Z');
    assert.deepEqual(new Uint8Array(await (await readMedia(apifyReel.media_url)).arrayBuffer()), videoBytes);
    assert.deepEqual(new Uint8Array(await (await readMedia(apifyReel.poster_url)).arrayBuffer()), importedWebp);
    assert.equal(apifyCarousel.media_urls.length, 2);
    assert.equal(apifyCarousel.published_at, '2026-12-09T10:00:00.000Z');
    assert.ok([...objects.keys()].some((key) => key.includes('/apify.json')));
    env.APIFY_TOKEN = '';
  } finally {
    globalThis.fetch = originalFetch;
    delete env.SERPAPI_API_KEY;
    delete env.APIFY_TOKEN;
  }
  seedPostFolders();
  const folders = 'admin/ai-character-post-folders';
  const byLetter = async () => (await call('GET', `${folders}?letter=A`)).characters;
  assert.equal((await call('GET', folders, undefined, false)).status, 403);
  assert.equal((await call('GET', postPath, undefined, false)).status, 403);
  const letterA = (await call('GET', folders)).folders.find((folder) => folder.letter === 'A');
  assert.equal(letterA.post_count >= 142, true);
  assert.ok((await call('GET', folders)).folders.some((folder) => folder.letter === '#'));
  const first = await byLetter();
  assert.ok(first.find((character) => character.id === 'folder-aasiya').last_post_at);
  assert.deepEqual(first.filter((row) => row.id.startsWith('folder-')).map((row) => row.handle), ['aarav', 'aasiya', 'ananya']);
  assert.equal((await call('GET', `${folders}?q=%40maya-johnson`)).characters[0].active, 0);
  assert.equal((await call('PATCH', `${admin}/folder-aasiya`, { name: 'Ziya Saran' })).status, 200);
  assert.equal((await call('GET', `${folders}?letter=Z`)).characters[0].post_count, 142);
  assert.equal((await call('PATCH', `${admin}/folder-aasiya`, { name: 'Aasiya Saran' })).status, 200);

  const charPosts = `${postPath}?character=folder-aasiya`;
  let list = await call('GET', charPosts);
  assert.equal(list.posts.length, 20);
  assert.equal(list.posts[0].id, 'folder-post-142');
  assert.equal((await call('GET', postPath)).posts.length, 20);
  assert.match(list.posts[2].thumbnail_path, /\/thumb$/);
  assert.equal(list.posts[2].duration_ms, 42000);
  assert.ok(list.posts.every((post) => !('media_url' in post) && !('media_key' in post)));
  const thumbPath = list.posts[2].thumbnail_path;
  assert.equal((await dispatch(new Request(`https://example.test${thumbPath}`))).status, 403);
  const thumbResponse = await dispatch(new Request(`https://example.test${thumbPath}`, { headers: { 'x-test-admin': 'verified' } }));
  assert.equal(thumbResponse.status, 200);
  assert.equal(thumbResponse.headers.get('content-type'), 'image/png');
  const ids = [];
  while (true) {
    ids.push(...list.posts.map((post) => post.id));
    if (!list.next) break;
    list = await call('GET', `${charPosts}&before=${encodeURIComponent(list.next)}`);
  }
  assert.equal(ids.length, 142);
  assert.equal(new Set(ids).size, 142);
  assert.equal((await call('GET', `${charPosts}&filter=videos`)).posts.every((post) => post.media_type === 'video'), true);
  assert.equal((await call('GET', `${postPath}?character=folder-maya&filter=paused`)).posts[0].id, 'folder-paused');
  assert.equal((await call('GET', `${charPosts}&filter=scheduled`)).posts[0].id, 'folder-scheduled');
  const edited = await call('PATCH', `${postPath}/scheduled/folder-scheduled`, { body: 'Rescheduled', scheduledAt: '2031-01-01T00:00:00.000Z' });
  assert.equal(edited.status, 200);
  assert.equal((await call('GET', `${postPath}/scheduled/folder-scheduled`)).post.scheduled_at, '2031-01-01T00:00:00.000Z');
  assert.equal((await call('PATCH', `${postPath}/published/folder-post-142`, { body: 'Edited caption' })).status, 200);
  assert.equal((await call('GET', `${postPath}/published/folder-post-142`)).post.body, 'Edited caption');
  // A deleted page anchor remains usable because the cursor contains the sort tuple.
  const anchor = JSON.parse((await call('GET', charPosts)).next);
  assert.equal((await call('DELETE', `${postPath}/${anchor[1]}`)).status, 200);
  assert.equal((await call('GET', `${charPosts}&before=${encodeURIComponent(JSON.stringify(anchor))}`)).posts[0].id, 'folder-post-122');
  assert.equal((await byLetter()).find((character) => character.id === 'folder-aasiya').post_count, 141);
  // Runtime migrations create these tables outside the static schema.
  db.exec('CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT); CREATE TABLE user_mutes (muter_id TEXT, muted_id TEXT); CREATE TABLE post_media (post_id TEXT);');
  assert.equal((await call('DELETE', `${admin}/folder-maya`)).status, 200);
  assert.ok(!(await call('GET', `${folders}?q=%40maya-johnson`)).characters.length);
  console.log('AI character access, drafts, posts, replies, pause, pagination and Instagram import passed');
}
