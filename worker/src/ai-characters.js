export const AI_CHARACTER_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ai_characters (
    id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, bio TEXT NOT NULL, avatar_key TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ai_character_instagram_imports (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id) ON DELETE CASCADE,
    source_url TEXT NOT NULL, source_shortcode TEXT, source_media_index INTEGER NOT NULL DEFAULT 0, source_media_type TEXT NOT NULL,
    media_key TEXT NOT NULL, caption TEXT, imported_at TEXT NOT NULL,
    UNIQUE(character_id, source_url, source_media_index)
  )`,
  `CREATE TABLE IF NOT EXISTS ai_character_posts (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id),
    body TEXT NOT NULL, media_key TEXT, media_keys TEXT, media_type TEXT NOT NULL DEFAULT 'image', created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_posts_newest ON ai_character_posts(created_at DESC, id DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_character_scheduled_posts (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id),
    body TEXT NOT NULL, media_key TEXT, media_keys TEXT, media_type TEXT NOT NULL DEFAULT 'image',
    scheduled_at TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending'
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_scheduled_due ON ai_character_scheduled_posts(status, scheduled_at, id)`,
  `CREATE TABLE IF NOT EXISTS ai_character_replies (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES ai_character_posts(id) ON DELETE CASCADE,
    character_id TEXT NOT NULL REFERENCES ai_characters(id), body TEXT NOT NULL, created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_replies_post ON ai_character_replies(post_id, created_at, id)`,
];

function storedKeys(post) {
  try {
    const keys = JSON.parse(post.media_keys || '[]');
    if (Array.isArray(keys) && keys.length && keys.every(key => typeof key === 'string')) return keys;
  } catch { /* Earlier single-photo entries use media_key. */ }
  return post.media_key ? [post.media_key] : [];
}

// Other AI characters like each new post. A failure here never undoes a post.
async function addAutomaticLikes(env, post, timestamp) {
  try {
    // Characters are normal users; make sure each liker has a user row.
    await env.DB.prepare(`INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
      SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE active=1`).run();
    await env.DB.prepare(`INSERT OR IGNORE INTO likes (post_id, user_id, created_at)
      SELECT p.id, c.id, ? FROM ai_character_posts p
      JOIN ai_characters c ON c.active=1 AND c.id!=p.character_id
      WHERE p.id=?`).bind(timestamp, post.id).run();
  } catch { /* The post is already published. */ }
}

// Character replies are optional: a provider failure never undoes a post.
async function addAutomaticReplies(env, post, generateText, timestamp) {
  if (!post.media_key || typeof generateText !== 'function') return;
  try {
    const result = await env.DB.prepare('SELECT id, name, bio FROM ai_characters WHERE active=1 AND id!=? ORDER BY RANDOM() LIMIT 2').bind(post.character_id).all();
    const kind = post.media_type === 'video' ? 'video' : 'photo';
    const system = `Write one short, natural comment on a ${kind} post. Plain text only: no links, no image or GIF tags. Stay in character and keep it under 120 characters.`;
    for (const commenter of result.results ?? []) {
      const prompt = JSON.stringify({ task: `Comment on this ${kind} post.`, name: commenter.name, bio: commenter.bio, post: post.body || `(${kind} post with no caption)` });
      const draft = String(await generateText(env, system, prompt, 120) ?? '')
        .replace(/\[(?:image|gif):[^\]]*\]/gi, ' ').replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!draft) continue;
      const replyId = crypto.randomUUID();
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO ai_character_replies (id, post_id, character_id, body, created_at)
          SELECT ?, p.id, actor.id, ?, ? FROM ai_character_posts p
          JOIN ai_characters author ON author.id=p.character_id AND author.active=1
          JOIN ai_characters actor ON actor.id=? AND actor.active=1 AND actor.id!=author.id WHERE p.id=?`)
          .bind(replyId, draft, timestamp, commenter.id, post.id),
        env.DB.prepare(`INSERT OR IGNORE INTO comments (id, post_id, user_id, body, created_at)
          SELECT id, post_id, character_id, body, created_at FROM ai_character_replies WHERE id=?`).bind(replyId),
      ]);
    }
  } catch { /* The post is already published. */ }
}

/** Publish each due item in a single D1 transaction; repeated cron runs are safe. */
export async function publishDueAiCharacterPosts(env, timestamp = new Date().toISOString(), generateText) {
  const due = await env.DB.prepare(`SELECT s.id, s.character_id, s.body, s.media_key, s.media_type FROM ai_character_scheduled_posts s
    JOIN ai_characters c ON c.id=s.character_id AND c.active=1
    WHERE s.status='pending' AND s.scheduled_at<=? ORDER BY s.scheduled_at, s.id LIMIT 50`).bind(timestamp).all();
  let failed = false;
  const publishedPosts = [];
  for (const post of due.results ?? []) {
    const { id } = post;
    try {
      const [published] = await env.DB.batch([
        env.DB.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
          SELECT s.id, s.character_id, s.body, s.media_key, s.media_keys, s.media_type, ?
          FROM ai_character_scheduled_posts s JOIN ai_characters c ON c.id=s.character_id AND c.active=1
          WHERE s.id=? AND s.status='pending' AND s.scheduled_at<=?`).bind(timestamp, id, timestamp),
        env.DB.prepare(`INSERT INTO posts (id, user_id, image_key, poster_key, media_type, caption, created_at, hide_from_feed)
          SELECT p.id, p.character_id, COALESCE(p.media_key, ''), NULL,
            CASE WHEN COALESCE(p.media_key, '')='' THEN 'text' ELSE p.media_type END,
            NULLIF(p.body, ''), p.created_at, CASE WHEN COALESCE(p.media_key, '')='' THEN 1 ELSE 0 END
          FROM ai_character_posts p JOIN ai_character_scheduled_posts s ON s.id=p.id
          JOIN ai_characters c ON c.id=s.character_id AND c.active=1
          WHERE s.id=? AND s.status='pending' AND s.scheduled_at<=?`).bind(id, timestamp),
        env.DB.prepare(`DELETE FROM ai_character_scheduled_posts WHERE id=? AND status='pending' AND scheduled_at<=?
          AND EXISTS (SELECT 1 FROM ai_characters c WHERE c.id=ai_character_scheduled_posts.character_id AND c.active=1)
          AND EXISTS (SELECT 1 FROM ai_character_posts p WHERE p.id=ai_character_scheduled_posts.id)`).bind(id, timestamp),
      ]);
      if (Number(published?.meta?.changes ?? 0) > 0) publishedPosts.push(post);
    } catch (error) {
      failed = true;
      console.error('Scheduled character post publication failed', String(error?.message ?? error));
    }
  }
  const cancelled = await env.DB.prepare("SELECT id, media_key, media_keys FROM ai_character_scheduled_posts WHERE status='cancelled' ORDER BY created_at, id LIMIT 50").all();
  for (const post of cancelled.results ?? []) {
    try {
      for (const key of storedKeys(post)) await env.FILES.delete(key);
      await env.DB.prepare("DELETE FROM ai_character_scheduled_posts WHERE id=? AND status='cancelled'").bind(post.id).run();
    } catch (error) {
      failed = true;
      console.error('Cancelled character post cleanup failed', String(error?.message ?? error));
    }
  }
  // Publish every due item before optional likes and provider calls for replies.
  for (const post of publishedPosts) {
    await addAutomaticLikes(env, post, timestamp);
    await addAutomaticReplies(env, post, generateText, timestamp);
  }
  if (failed) throw new Error('Some scheduled character posts need retry');
}

/** Upgrade databases created before photo support without hiding migration errors. */
export async function ensureAiCharacterPhotoColumns(env) {
  for (const sql of [
    'ALTER TABLE ai_characters ADD COLUMN avatar_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN media_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN media_keys TEXT',
    "ALTER TABLE ai_character_posts ADD COLUMN media_type TEXT NOT NULL DEFAULT 'image'",
    'ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'",
  ]) {
    try {
      await env.DB.prepare(sql).run();
    } catch (error) {
      if (!/duplicate column name/i.test(String(error?.message ?? error))) throw error;
    }
  }
}

export function aiCharacterRoutes({ requireAdmin, currentUser = async () => null, all, one, run, json, HttpError, now, generateText, generateImage }) {
  const id = () => crypto.randomUUID();
  const invalid = (message) => new HttpError(400, 'invalid_character_input', message);
  const missing = () => new HttpError(404, 'character_content_not_found', 'Character or post not found.');
  const conflict = (message) => new HttpError(409, 'character_conflict', message);
  const text = (value, limit, field) => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
      throw invalid(`${field} must be between 1 and ${limit} characters.`);
    }
    return value.trim();
  };
  const bodyOf = async (request) => {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Send a JSON object.');
    return body;
  };
  const inputOf = async (request) => {
    if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data')) {
      return { body: await bodyOf(request), files: [], videos: [] };
    }
    const form = await request.formData().catch(() => null);
    if (!form) throw invalid('Could not read the uploaded photo.');
    const files = form.getAll('photo').filter((file) => typeof file !== 'string');
    const videos = form.getAll('video').filter((file) => typeof file !== 'string');
    if (files.length > 10) throw invalid('Choose at most 10 photos.');
    if (files.some((file) => typeof file.arrayBuffer !== 'function')) throw invalid('Choose image files.');
    if (videos.length > 1) throw invalid('Choose one video.');
    if (videos.some((file) => typeof file.arrayBuffer !== 'function')) throw invalid('Choose a video file.');
    if (files.length && videos.length) throw invalid('Choose photos or one video, not both.');
    if (files.reduce((total, file) => total + file.size, 0) > 32 * 1024 * 1024) throw new HttpError(413, 'photos_too_large', 'Photos must total no more than 32 MB.');
    if (videos.some((file) => file.size > 80 * 1024 * 1024)) throw new HttpError(413, 'video_too_large', 'Videos must be 80 MB or less.');
    return { body: Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === 'string')), files, videos };
  };
  const savePhoto = async (env, file, namespace = 'ai-character') => {
    if (!file) return null;
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) throw new HttpError(415, 'unsupported_type', 'Choose a JPEG, PNG, WebP or GIF photo.');
    if (!file.size || file.size > 8 * 1024 * 1024) throw new HttpError(413, 'invalid_photo_size', 'Photos must be between 1 byte and 8 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const matches = (offset, values) => values.every((value, index) => bytes[offset + index] === value);
    const valid = file.type === 'image/jpeg' ? matches(0, [255, 216, 255])
      : file.type === 'image/png' ? matches(0, [137, 80, 78, 71, 13, 10, 26, 10])
      : file.type === 'image/gif' ? matches(0, [71, 73, 70, 56]) && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97
      : matches(0, [82, 73, 70, 70]) && matches(8, [87, 69, 66, 80]);
    if (!valid) throw new HttpError(415, 'invalid_photo', 'This file does not match its image format.');
    const key = `${namespace}/${id()}/${id()}`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: file.type } });
    // Character uploads are restricted to administrators and do not use the
    // automatic approval gate. Keep file validation and storage checks above.
    return key;
  };
  const saveVideo = async (env, file, namespace = 'ai-character') => {
    if (!file) return null;
    const allowed = ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'];
    if (!allowed.includes(file.type)) throw new HttpError(415, 'unsupported_type', 'Choose an MP4, MOV or WebM video.');
    if (!file.size || file.size > 80 * 1024 * 1024) throw new HttpError(413, 'invalid_video_size', 'Videos must be between 1 byte and 80 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const key = `${namespace}/${id()}/${id()}.mp4`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: file.type } });
    return key;
  };
  const fetchInstagramAsset = async (sourceUrl, expected) => {
    let parsed;
    try { parsed = new URL(sourceUrl); } catch { throw invalid('Instagram returned an invalid media URL.'); }
    const host = parsed.hostname.toLowerCase();
    const instagramCdn = host === 'instagram.com' || host.endsWith('.instagram.com')
      || host === 'cdninstagram.com' || host.endsWith('.cdninstagram.com')
      || host === 'fbcdn.net' || host.endsWith('.fbcdn.net');
    const serpApiImageProxy = host === 'serpapi.com' && parsed.pathname.startsWith('/images/url/');
    if (parsed.protocol !== 'https:' || (!instagramCdn && !(expected === 'image' && serpApiImageProxy)) || parsed.username || parsed.password) {
      throw invalid('Only secure Instagram media or SerpApi image-proxy URLs can be imported.');
    }
    const response = await fetch(parsed.toString(), { redirect: 'manual', headers: { 'User-Agent': 'Esogram/1.0 media-import' } });
    if (!response.ok || response.status >= 300) throw new HttpError(502, 'instagram_media_unavailable', 'Instagram media could not be fetched. Re-import the public profile.');
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const videoTypes = ['video/mp4', 'video/quicktime', 'video/webm'];
    if (!(expected === 'image' ? imageTypes.includes(type) : videoTypes.includes(type))) throw new HttpError(415, 'instagram_media_type', 'Instagram returned an unsupported media format.');
    const declared = Number(response.headers.get('content-length') || 0);
    const limit = expected === 'image' ? 8 * 1024 * 1024 : 80 * 1024 * 1024;
    if (declared > limit) throw new HttpError(413, 'instagram_media_too_large', 'An imported media item is too large.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > limit) throw new HttpError(413, 'instagram_media_too_large', 'An imported media item is too large.');
    return { bytes, type };
  };
  const cleanupPhoto = async (env, key) => {
    if (key) await env.FILES.delete(key).catch(() => {});
  };
  const characterUrl = (request, character) => ({ ...character, avatar_url: character.avatar_key
    ? `${new URL(request.url).origin}/api/ai/character-media/avatar/${character.id}` : null, avatar_key: undefined });
  const keysForPost = (post) => {
    return storedKeys(post);
  };
  const scheduledTime = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) throw invalid('Choose a valid date and time.');
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== value || date.getTime() <= Date.parse(now())) throw invalid('Choose a future date and time.');
    return date.toISOString();
  };
  const postUrl = (request, post) => {
    const keys = keysForPost(post);
    const url = `${new URL(request.url).origin}/api/ai/character-media/post/${post.id}`;
    return { ...post, media_type: post.media_type === 'video' ? 'video' : 'image',
      media_url: keys.length ? url : null,
      media_urls: keys.map((_, index) => `${url}/${index}`), media_key: undefined, media_keys: undefined };
  };
  const changed = (result) => Number(result.meta?.changes ?? 0) > 0;
  // An AI character is also a normal user row. The profile, follow, post and
  // comment screens then work without any AI-only branch.
  const mirrorUser = async (env, character) => {
    await run(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
      VALUES (?, ?, ?, ?, ?, 1, 'user', ?)`,
    character.id, character.handle, character.name, character.bio, character.avatar_key ?? null, now());
    await run(env, `UPDATE users SET username=?, display_name=?, bio=?, avatar_key=?, is_ai=1
      WHERE id=? AND is_ai=1`,
    character.handle, character.name, character.bio, character.avatar_key ?? null, character.id);
  };
  const mirrorPost = async (env, post, keys, body, isVideo) => {
    // Text posts need a normal post row for likes, saves and comments. They
    // reach Home through the character feed, avoiding an empty media card in
    // older clients that consume the normal Home API.
    await run(env, `INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, media_type, caption, created_at, hide_from_feed)
      SELECT ?, ?, ?, NULL, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ai_characters WHERE id=? AND active=1)`,
    post.id, post.character_id, keys[0] ?? '', keys.length ? (isVideo ? 'video' : 'image') : 'text', body || null, post.created_at ?? now(), keys.length ? 0 : 1, post.character_id);
  };
  const mirrorComment = async (env, commentId, postId, userId, body, createdAt) => {
    await run(env, 'INSERT OR IGNORE INTO comments (id, post_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
      commentId, postId, userId, body, createdAt ?? now());
  };
  // Generated text is plain words only: no markup, links or media tokens.
  const cleanText = (value) => String(value ?? '')
    .replace(/\[(?:image|gif):[^\]]*\]/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const asAdmin = (handler) => async (request, env, params) => {
    await requireAdmin(request, env);
    return handler(request, env, params);
  };
  const findCharacter = async (env, characterId) => {
    const character = await one(env, 'SELECT id, handle, name, bio, active FROM ai_characters WHERE id = ? AND active = 1', characterId);
    if (!character) throw missing();
    return character;
  };
  const findPost = async (env, postId) => {
    const post = await one(env, `SELECT p.id, p.character_id, p.body, c.name AS author_name
      FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1
      WHERE p.id=?`, postId);
    if (!post) throw missing();
    return post;
  };
  return [
    ['GET', /^\/api\/ai\/characters$/, async (request, env) => {
      const characters = await all(env, 'SELECT id, handle, name, bio, avatar_key FROM ai_characters WHERE active=1 ORDER BY name, id');
      for (const character of characters) await mirrorUser(env, character);
      return json({ characters: characters.map((character) => characterUrl(request, character)) });
    }],
    ['GET', /^\/api\/ai\/character-posts$/, async (request, env) => {
      const query = new URL(request.url).searchParams;
      const viewer = await currentUser(request, env);
      const characterId = query.get('character') ?? '';
      const before = query.get('before') ?? '';
      const cursor = before
        ? await one(env, 'SELECT created_at FROM ai_character_posts WHERE id=?', before)
        : null;
      if (before && !cursor) throw missing();
      const posts = await all(env, `SELECT p.id, p.character_id, p.body, p.media_key, p.media_keys, p.media_type, p.created_at, c.name AS author_name,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) AS like_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked_by_me,
          EXISTS(SELECT 1 FROM saves s WHERE s.post_id=p.id AND s.user_id=?) AS saved_by_me
        FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1
        WHERE (?='' OR p.character_id=?)
        ${cursor ? 'AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : ''}
        ORDER BY p.created_at DESC, p.id DESC LIMIT 31`, viewer?.id ?? '', viewer?.id ?? '', characterId, characterId,
        ...(cursor ? [cursor.created_at, cursor.created_at, before] : []));
      const page = posts.slice(0, 30);
      // The comments under each photo travel with the page, so Home shows them
      // without one request per post.
      const repliesByPost = new Map();
      if (page.length) {
        const ids = page.map((post) => post.id);
        const rows = await all(env, `SELECT r.id, r.post_id, r.character_id, r.body, r.created_at,
          c.name AS author_name, c.handle AS author_handle, c.avatar_key
          FROM ai_character_replies r JOIN ai_characters c ON c.id=r.character_id AND c.active=1
          WHERE r.post_id IN (${ids.map(() => '?').join(',')}) ORDER BY r.created_at, r.id`, ...ids);
        const origin = new URL(request.url).origin;
        for (const row of rows) {
          const list = repliesByPost.get(row.post_id) ?? [];
          list.push({
            ...row,
            author_avatar_url: row.avatar_key ? `${origin}/api/ai/character-media/avatar/${row.character_id}` : null,
            avatar_key: undefined,
          });
          repliesByPost.set(row.post_id, list);
        }
      }
      for (const post of page) {
        await mirrorPost(env, post, keysForPost(post), post.body, post.media_type === 'video');
        for (const reply of repliesByPost.get(post.id) ?? []) {
          await mirrorComment(env, reply.id, post.id, reply.character_id, reply.body, reply.created_at);
        }
      }
      return json({
        posts: page.map((post) => {
          const replies = repliesByPost.get(post.id) ?? [];
          return { ...postUrl(request, post), replies, reply_count: replies.length };
        }),
        next: posts.length > 30 ? posts[29].id : null,
      });
    }],
    ['POST', /^\/api\/ai\/characters\/(?<id>[\w-]+)\/chat$/, async (request, env, params) => {
      const character = await one(env, 'SELECT id, handle, name, bio FROM ai_characters WHERE id = ? AND active = 1', params.id);
      if (!character) throw missing();
      const body = await bodyOf(request);
      const message = text(body.message, 1000, 'Message');
      const history = Array.isArray(body.history)
        ? body.history.slice(-10).filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
          .map((item) => ({ role: item.role, content: String(item.content).slice(0, 1000) }))
        : [];
      let reply = '';
      if (typeof generateText === 'function') {
        try {
          const system = `You are ${character.name} (@${character.handle}), a character on Esogram. Bio: ${character.bio}. Reply in character as a friendly direct message. Use plain text only: no links or markup. Keep the reply under 200 characters.`;
          const prompt = JSON.stringify({ task: 'Reply to the user in this chat.', conversation: [...history, { role: 'user', content: message }] });
          reply = cleanText(await generateText(env, system, prompt, 180)).slice(0, 300);
        } catch {
          reply = '';
        }
      }
      if (!reply) throw new HttpError(502, 'ai_empty_result', 'This character could not reply right now. Try again.');
      return json({ reply });
    }],
    ['GET', /^\/api\/ai\/character-media\/(?<kind>avatar|post)\/(?<id>[\w-]+)(?:\/(?<index>\d+))?$/, async (request, env, params) => {
      const record = params.kind === 'avatar'
        ? await one(env, 'SELECT avatar_key AS media_key FROM ai_characters WHERE id=? AND active=1', params.id)
        : await one(env, `SELECT p.media_key, p.media_keys, p.media_type FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1 WHERE p.id=?`, params.id);
      if (!record || (params.kind === 'avatar' && params.index !== undefined)) throw missing();
      const index = params.index === undefined ? 0 : Number(params.index);
      const key = params.kind === 'avatar' ? record.media_key : keysForPost(record)[index];
      if (!key) throw missing();
      // Video players read the file in byte ranges; without them the whole clip
      // has to arrive before the first frame can play.
      let requestedRange = null;
      const match = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('range') ?? '').trim());
      if (match && (match[1] !== '' || match[2] !== '')) {
        if (match[1] !== '') {
          const start = Number(match[1]);
          const end = match[2] !== '' ? Number(match[2]) : undefined;
          requestedRange = { offset: start, ...(end !== undefined && end >= start ? { length: end - start + 1 } : {}) };
        } else if (match[2] !== '') {
          requestedRange = { suffix: Number(match[2]) };
        }
      }
      const object = await env.FILES.get(key, requestedRange ? { range: requestedRange } : undefined);
      if (!object) throw missing();
      const headers = new Headers({ 'access-control-allow-origin': '*', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' });
      object.writeHttpMetadata(headers);
      headers.set('accept-ranges', 'bytes');
      if (record.media_type === 'video') {
        if (!headers.get('content-type') || headers.get('content-type') === 'application/octet-stream') {
          headers.set('content-type', 'video/mp4');
        }
      }
      const fullSize = Number(object.size ?? 0);
      if (requestedRange && object.range) {
        const offset = Number(object.range.offset) || 0;
        const length = Number(object.range.length) || Math.max(0, fullSize - offset);
        headers.set('content-range', `bytes ${offset}-${offset + Math.max(0, length - 1)}/${fullSize}`);
        headers.set('content-length', String(length));
        return new Response(object.body, { status: 206, headers });
      }
      return new Response(object.body, { headers });
    }],
    ['GET', /^\/api\/ai\/character-posts\/(?<id>[\w-]+)\/replies$/, async (_request, env, params) => {
      await findPost(env, params.id);
      const replies = await all(env, `SELECT r.id, r.character_id, r.body, r.created_at, c.name AS author_name
        FROM ai_character_replies r JOIN ai_characters c ON c.id=r.character_id AND c.active=1
        JOIN ai_character_posts p ON p.id=r.post_id JOIN ai_characters author ON author.id=p.character_id AND author.active=1
        WHERE r.post_id=? ORDER BY r.created_at, r.id`, params.id);
      return json({ replies });
    }],
    ['GET', /^\/api\/admin\/ai-characters$/, asAdmin(async (request, env) => {
      const characters = await all(env, 'SELECT id, handle, name, bio, active, avatar_key FROM ai_characters ORDER BY name, id');
      return json({ characters: characters.map((character) => characterUrl(request, character)) });
    })],
    ['GET', /^\/api\/admin\/ai-character-scheduled-posts$/, asAdmin(async (request, env) => {
      const before = new URL(request.url).searchParams.get('after') ?? '';
      const cursor = before ? await one(env, "SELECT id, scheduled_at FROM ai_character_scheduled_posts WHERE id=? AND status='pending'", before) : null;
      if (before && !cursor) throw invalid('Refresh the scheduled list and try again.');
      const rows = await all(env, `SELECT s.id, s.character_id, s.body, s.media_key, s.media_keys, s.media_type, s.scheduled_at, s.created_at,
          c.name AS author_name, c.active AS character_active
        FROM ai_character_scheduled_posts s JOIN ai_characters c ON c.id=s.character_id
        WHERE s.status='pending' ${cursor ? 'AND (s.scheduled_at>? OR (s.scheduled_at=? AND s.id>?))' : ''}
        ORDER BY s.scheduled_at, s.id LIMIT 51`, ...(cursor ? [cursor.scheduled_at, cursor.scheduled_at, cursor.id] : []));
      const page = rows.slice(0, 50);
      return json({ posts: page.map(({ media_key, media_keys, ...post }) => ({ ...post, media_count: storedKeys({ media_key, media_keys }).length })),
        next: rows.length > 50 ? page[page.length - 1].id : null });
    })],
    ['DELETE', /^\/api\/admin\/ai-character-scheduled-posts\/(?<id>[\w-]+)$/, asAdmin(async (_request, env, params) => {
      const post = await one(env, "SELECT id, media_key, media_keys FROM ai_character_scheduled_posts WHERE id=? AND status='pending'", params.id);
      if (!post) throw conflict('This post has already published or was cancelled.');
      const result = await run(env, "UPDATE ai_character_scheduled_posts SET status='cancelled' WHERE id=? AND status='pending'", params.id);
      if (!changed(result)) throw conflict('This post has already published or was cancelled.');
      try {
        for (const key of storedKeys(post)) await env.FILES.delete(key);
        await run(env, "DELETE FROM ai_character_scheduled_posts WHERE id=? AND status='cancelled'", params.id);
      } catch {
        // The cron retries removal; the cancelled post cannot be published.
      }
      return json({ ok: true });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/generate-and-schedule$/, asAdmin(async (request, env, params) => {
      if (typeof generateImage !== 'function') throw new HttpError(503, 'image_generation_unavailable', 'AI image generation is not available right now.');
      const input = await bodyOf(request);
      const caption = text(input.body, 500, 'Caption');
      const prompt = text(input.prompt, 1800, 'Image prompt');
      const scheduledAt = scheduledTime(input.scheduledAt);
      const character = await findCharacter(env, params.id);
      if (!character.active) throw conflict('Resume this character before scheduling posts.');
      const bytes = await generateImage(env, prompt);
      if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 12 * 1024 * 1024) {
        throw new HttpError(502, 'ai_image_invalid', 'The image provider returned an invalid image.');
      }
      const postId = id();
      const key = `ai-scheduled/${postId}/${id()}.jpg`;
      try {
        await env.FILES.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
        const result = await run(env, `INSERT INTO ai_character_scheduled_posts
          (id, character_id, body, media_key, media_keys, media_type, scheduled_at, created_at)
          SELECT ?, id, ?, ?, ?, 'image', ?, ? FROM ai_characters WHERE id=? AND active=1`,
        postId, caption, key, JSON.stringify([key]), scheduledAt, now(), params.id);
        if (!changed(result)) throw conflict('This character is no longer active.');
      } catch (error) {
        await cleanupPhoto(env, key);
        throw error;
      }
      return json({ id: postId, scheduled_at: scheduledAt, media_type: 'image' }, 201);
    })],
    ['POST', /^\/api\/admin\/ai-characters\/draft$/, asAdmin(async (request, env) => {
      const body = await bodyOf(request);
      const brief = text(body.brief, 3000, 'Prompt');
      const system = 'Write as the given character in Esogram. Use original content, do not impersonate real people, and return only the requested plain text without markup.';
      let prompt;
      let max = 500;
      if (body.kind === 'bio') {
        prompt = JSON.stringify({ task: 'Write a short profile bio, at most 240 characters.', name: text(body.name, 60, 'Name'), brief });
        max = 240;
      } else if (body.kind === 'post' || body.kind === 'reply') {
        const { name, bio, id: authorId } = await findCharacter(env, text(body.characterId, 80, 'Character'));
        const post = body.kind === 'reply' ? await findPost(env, text(body.postId, 80, 'Post')) : null;
        if (post?.character_id === authorId) throw invalid('Choose another character to reply.');
        prompt = JSON.stringify({ task: post ? 'Write a reply to the provided post.' : 'Write a standalone social post.', name, bio, brief, post: post?.body });
      } else {
        throw invalid('Choose a bio, post or reply.');
      }
      const result = cleanText(await generateText(env, system, prompt, 220));
      if (!result) throw new HttpError(502, 'ai_empty_result', 'The AI provider returned no draft.');
      return json({ draft: result.slice(0, max) });
    })],
    ['POST', /^\/api\/admin\/ai-characters$/, asAdmin(async (request, env) => {
      const { body, files } = await inputOf(request);
      if (files.length > 1) throw invalid('Choose one profile photo.');
      const handle = text(body.handle, 30, 'Handle').toLowerCase();
      if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(handle)) throw invalid('Use 3 to 30 letters, digits or underscores for the handle.');
      const character = { id: id(), handle, name: text(body.name, 60, 'Name'), bio: text(body.bio, 240, 'Bio'), active: 1 };
      const key = await savePhoto(env, files[0]);
      try {
        const result = await run(env, `INSERT OR IGNORE INTO ai_characters (id, handle, name, bio, avatar_key, created_at)
          SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM ai_characters) < 50`,
        character.id, handle, character.name, character.bio, key, now());
        if (!changed(result)) throw conflict('This handle is taken or the 50 character limit has been reached.');
        await mirrorUser(env, { ...character, avatar_key: key });
      } catch (error) {
        await cleanupPhoto(env, key);
        throw error;
      }
      return json({ character: characterUrl(request, { ...character, avatar_key: key }) }, 201);
    })],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/import-instagram$/, asAdmin(async (request, env, params) => {
      const input = await bodyOf(request);
      const character = await one(env, 'SELECT id, avatar_key FROM ai_characters WHERE id=?', params.id);
      if (!character) throw missing();
      if (input.permissionConfirmed !== true) throw new HttpError(403, 'instagram_permission_required', 'Confirm you have permission to import this public Instagram profile.');
      const media = Array.isArray(input.media) ? input.media.slice(0, 30) : [];
      const avatarUrl = typeof input.avatarUrl === 'string' ? input.avatarUrl : null;
      const failures = [];
      let avatarImported = false;
      if (avatarUrl) {
        let avatarKey = null;
        try {
          const asset = await fetchInstagramAsset(avatarUrl, 'image');
          avatarKey = `ai-character/${params.id}/instagram-avatar-${id()}`;
          await env.FILES.put(avatarKey, asset.bytes, { httpMetadata: { contentType: asset.type } });
          await run(env, 'UPDATE ai_characters SET avatar_key=? WHERE id=?', avatarKey, params.id);
          await run(env, 'UPDATE users SET avatar_key=? WHERE id=? AND is_ai=1', avatarKey, params.id);
          if (character.avatar_key) await cleanupPhoto(env, character.avatar_key);
          avatarImported = true;
        } catch (error) {
          if (avatarKey) await cleanupPhoto(env, avatarKey);
          failures.push({ index: -1, message: error instanceof Error ? error.message : 'Profile picture could not be imported.' });
        }
      }
      let imported = 0;
      for (const [mediaIndex, item] of media.entries()) {
        if (!item || !['image','video'].includes(item.type) || typeof item.url !== 'string' || typeof item.sourceUrl !== 'string') {
          failures.push({ index: mediaIndex, message: 'Unsupported Instagram media item.' });
          continue;
        }
        const sourcePost = item.sourceUrl.slice(0, 2048);
        const sourceMediaIndex = Number.isSafeInteger(item.sourceMediaIndex) && item.sourceMediaIndex >= 0 ? item.sourceMediaIndex : mediaIndex;
        const alreadyImported = await one(env, 'SELECT id FROM ai_character_instagram_imports WHERE character_id=? AND source_url=? AND source_media_index=?', params.id, sourcePost, sourceMediaIndex);
        if (alreadyImported) continue;
        let key = null;
        let postId = null;
        let importRowCreated = false;
        try {
          const asset = await fetchInstagramAsset(item.url, item.type);
          key = `ai-character/${params.id}/instagram-${id()}`;
          await env.FILES.put(key, asset.bytes, { httpMetadata: { contentType: asset.type } });
          postId = id();
          const caption = typeof item.caption === 'string' ? item.caption.trim().slice(0, 500) : '';
          const mediaType = item.type === 'video' ? 'video' : 'image';
          const timestamp = now();
          const saved = await run(env, `INSERT OR IGNORE INTO ai_character_instagram_imports (id, character_id, source_url, source_shortcode, source_media_index, source_media_type, media_key, caption, imported_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, id(), params.id, sourcePost, String(item.shortcode || '').slice(0,100), sourceMediaIndex, mediaType, key, caption, timestamp);
          if (!changed(saved)) {
            await cleanupPhoto(env, key);
            continue;
          }
          importRowCreated = true;
          await run(env, `INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            postId, params.id, caption, key, JSON.stringify([key]), mediaType, timestamp);
          await mirrorPost(env, { id: postId, character_id: params.id, created_at: timestamp }, [key], caption, mediaType === 'video');
          imported++;
        } catch (error) {
          if (importRowCreated) {
            await run(env, 'DELETE FROM ai_character_instagram_imports WHERE character_id=? AND source_url=? AND source_media_index=?', params.id, sourcePost, sourceMediaIndex).catch(() => {});
            if (postId) await run(env, 'DELETE FROM ai_character_posts WHERE id=?', postId).catch(() => {});
            if (postId) await run(env, 'DELETE FROM posts WHERE id=?', postId).catch(() => {});
          }
          if (key) await cleanupPhoto(env, key);
          failures.push({ index: mediaIndex, message: error instanceof Error ? error.message : 'This media item could not be imported.' });
        }
      }
      return json({ imported, avatarImported, failed: failures.length, failures: failures.slice(0, 30) });
    })],
    ['PATCH', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)$/, asAdmin(async (request, env, params) => {
      const body = await bodyOf(request);
      if (typeof body.active !== 'boolean') throw invalid('Choose active or paused.');
      // Keep mirrored text posts hidden while a character is paused; do not
      // restore posts deleted for another reason when the character resumes.
      const paused = 'ai-character-paused';
      const visibility = body.active
        ? env.DB.prepare(`UPDATE posts SET deleted_at=NULL WHERE user_id=? AND media_type='text' AND deleted_at=?
            AND id IN (SELECT id FROM ai_character_posts WHERE character_id=?)`).bind(params.id, paused, params.id)
        : env.DB.prepare(`UPDATE posts SET deleted_at=? WHERE user_id=? AND media_type='text' AND deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM ai_characters WHERE id=? AND active=0)`).bind(paused, params.id, params.id);
      const [result] = await env.DB.batch([
        env.DB.prepare('UPDATE ai_characters SET active=? WHERE id=?').bind(Number(body.active), params.id),
        visibility,
      ]);
      if (!changed(result)) throw missing();
      return json({ ok: true });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/posts$/, asAdmin(async (request, env, params) => {
      const { body: input, files, videos } = await inputOf(request);
      const isVideo = videos.length === 1;
      const hasMedia = files.length > 0 || isVideo;
      const body = hasMedia && typeof input.body === 'string' && !input.body.trim() ? '' : text(input.body, 500, 'Post');
      const scheduledAt = Object.prototype.hasOwnProperty.call(input, 'scheduledAt') ? scheduledTime(input.scheduledAt) : null;
      await findCharacter(env, params.id);
      const postId = id();
      const keys = [];
      try {
        const namespace = scheduledAt ? 'ai-scheduled' : 'ai-character';
        if (isVideo) keys.push(await saveVideo(env, videos[0], namespace));
        else for (const file of files) keys.push(await savePhoto(env, file, namespace));
        if (scheduledAt) {
          scheduledTime(scheduledAt); // Uploads can finish after the selected time.
          const result = await run(env, `INSERT INTO ai_character_scheduled_posts
            (id, character_id, body, media_key, media_keys, media_type, scheduled_at, created_at)
            SELECT ?, id, ?, ?, ?, ?, ?, ? FROM ai_characters WHERE id=? AND active=1`,
          postId, body, keys[0] ?? null, keys.length ? JSON.stringify(keys) : null,
          isVideo ? 'video' : 'image', scheduledAt, now(), params.id);
          if (!changed(result)) throw missing();
          return json({ id: postId, scheduled_at: scheduledAt }, 201);
        }
        const [result] = await env.DB.batch([
          env.DB.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at)
            SELECT ?, id, ?, ?, ?, ?, ? FROM ai_characters WHERE id=? AND active=1`).bind(
            postId, body, keys[0] ?? null, keys.length ? JSON.stringify(keys) : null, isVideo ? 'video' : 'image', now(), params.id),
          env.DB.prepare(`INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, media_type, caption, created_at, hide_from_feed)
            SELECT p.id, p.character_id, COALESCE(p.media_key, ''), NULL,
              CASE WHEN COALESCE(p.media_key, '') = '' THEN 'text' ELSE p.media_type END,
              NULLIF(p.body, ''), p.created_at, CASE WHEN COALESCE(p.media_key, '') = '' THEN 1 ELSE 0 END
            FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1 WHERE p.id=?`).bind(postId),
        ]);
        if (!changed(result)) throw missing();
      } catch (error) {
        await Promise.all(keys.map((key) => cleanupPhoto(env, key)));
        throw error;
      }
      const publishedPost = { id: postId, character_id: params.id, body, media_key: keys[0], media_type: isVideo ? 'video' : 'image' };
      await addAutomaticLikes(env, publishedPost, now());
      await addAutomaticReplies(env, publishedPost, generateText, now());
      return json({ id: postId }, 201);
    })],
    ['POST', /^\/api\/admin\/ai-character-posts\/(?<id>[\w-]+)\/replies$/, asAdmin(async (request, env, params) => {
      const input = await bodyOf(request);
      const body = text(input.body, 500, 'Reply');
      const characterId = text(input.characterId, 80, 'Character');
      const replyId = id();
      const result = await run(env, `INSERT INTO ai_character_replies (id, post_id, character_id, body, created_at)
        SELECT ?, p.id, actor.id, ?, ? FROM ai_character_posts p
        JOIN ai_characters author ON author.id=p.character_id AND author.active=1
        JOIN ai_characters actor ON actor.id=? AND actor.active=1 AND actor.id!=author.id
        WHERE p.id=? AND (SELECT count(*) FROM ai_character_replies WHERE post_id=p.id)<100`,
      replyId, body, now(), characterId, params.id);
      if (!changed(result)) throw conflict('Choose another active character and a visible post with space for replies.');
      await mirrorComment(env, replyId, params.id, characterId, body, now());
      return json({ id: replyId }, 201);
    })],
    ['DELETE', /^\/api\/admin\/ai-character-posts\/(?<id>[\w-]+)$/, asAdmin(async (_request, env, params) => {
      const post = await one(env, 'SELECT media_key, media_keys FROM ai_character_posts WHERE id=?', params.id);
      await run(env, 'DELETE FROM ai_character_posts WHERE id=?', params.id);
      await run(env, 'UPDATE posts SET deleted_at=? WHERE id=?', now(), params.id);
      await run(env, 'UPDATE comments SET deleted_at=? WHERE post_id=?', now(), params.id);
      if (post) await Promise.all(keysForPost(post).map((key) => cleanupPhoto(env, key)));
      return json({ ok: true });
    })],
    ['DELETE', /^\/api\/admin\/ai-character-replies\/(?<id>[\w-]+)$/, asAdmin(async (_request, env, params) => {
      await run(env, 'DELETE FROM ai_character_replies WHERE id=?', params.id);
      await run(env, 'UPDATE comments SET deleted_at=? WHERE id=?', now(), params.id);
      return json({ ok: true });
    })],
  ];
}
