import { brightDataInstagramPage } from './brightdata-instagram.js';
import { MAX_IMPORT_VIDEO_BYTES } from './mediaLimits.js';
import { transcodeInstagramVideoToMp4, transcodeVideoBytesToMp4 } from './instagramVideoTranscode.js';
import { AI_ADMIN_FOLLOW_SCHEMA, adminFollowStatements, aiAdminFollowStatus, getAiFollowAdmin, repairAiAdminFollows } from './ai-admin-follow.js';
import { AI_COMMENT_SCHEMA, runGroundedAiComments } from './ai-comments.js';
import { boundGeneratedCaption, captionIssue } from '../../lib/textLimits.js';
import { adminHighlightsPayload, HIGHLIGHT_MIN_STORY_DATE, HIGHLIGHT_CHECK_INTERVAL_MS, normalizeInstagramHighlights, purgePreCutoffAiHighlights, syncAiCharacterHighlights, syncDueAiCharacterHighlights } from './ai-highlights.js';
export { HIGHLIGHT_MIN_STORY_DATE, HIGHLIGHT_CHECK_INTERVAL_MS, normalizeInstagramHighlights, purgePreCutoffAiHighlights, syncAiCharacterHighlights, syncDueAiCharacterHighlights };
export const AI_CHARACTER_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ai_characters (
    id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, bio TEXT NOT NULL, avatar_key TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at TEXT NOT NULL,
    instagram_username TEXT, instagram_connected_at TEXT, instagram_checked_at TEXT, instagram_last_synced_at TEXT,
    instagram_last_error TEXT, instagram_auto_sync INTEGER NOT NULL DEFAULT 1, story_post_id TEXT,
    ai_auto_follow INTEGER NOT NULL DEFAULT 1, instagram_watermark TEXT, instagram_initial_count INTEGER, instagram_new_count INTEGER NOT NULL DEFAULT 0,
    instagram_sync_lock TEXT, instagram_sync_lock_until TEXT,
    instagram_highlights_checked_at TEXT, instagram_highlights_next_at TEXT, instagram_highlights_last_status TEXT,
    instagram_highlights_last_error TEXT, instagram_highlights_last_new INTEGER NOT NULL DEFAULT 0,
    instagram_highlights_fail_count INTEGER NOT NULL DEFAULT 0, instagram_highlights_removed_pre2026 INTEGER NOT NULL DEFAULT 0,
    instagram_highlights_lock TEXT, instagram_highlights_lock_until TEXT,
    instagram_stories_checked_at TEXT, instagram_stories_last_error TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS ai_character_google_drive_connections (
    user_id TEXT PRIMARY KEY, encrypted_refresh_token TEXT NOT NULL, google_email TEXT,
    connected_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ai_character_google_drive_oauth_states (
    state_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ai_character_media_library (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id) ON DELETE CASCADE,
    media_key TEXT NOT NULL, file_name TEXT NOT NULL, mime_type TEXT NOT NULL, file_size INTEGER NOT NULL,
    source TEXT NOT NULL, source_file_id TEXT NOT NULL, created_at TEXT NOT NULL,
    UNIQUE(character_id, source, source_file_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_media_library_owner ON ai_character_media_library(character_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_drive_oauth_expiry ON ai_character_google_drive_oauth_states(expires_at)`,
  `CREATE TABLE IF NOT EXISTS ai_character_instagram_seen (
    character_id TEXT NOT NULL REFERENCES ai_characters(id) ON DELETE CASCADE, shortcode TEXT NOT NULL,
    status TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (character_id, shortcode)
  )`,
  `CREATE TABLE IF NOT EXISTS ai_character_posts (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id),
    body TEXT NOT NULL, media_key TEXT, media_keys TEXT, media_type TEXT NOT NULL DEFAULT 'image', created_at TEXT NOT NULL,
    poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT, media_metadata TEXT,
    source TEXT, source_post_id TEXT, source_shortcode TEXT, source_url TEXT, source_position INTEGER, published_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_posts_newest ON ai_character_posts(created_at DESC, id DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_highlight_blocklist (
    character_id TEXT NOT NULL, instagram_highlight_id TEXT NOT NULL,
    instagram_item_id TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
    PRIMARY KEY (character_id, instagram_highlight_id, instagram_item_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_posts_owner_newest ON ai_character_posts(character_id, created_at DESC, id DESC)`,

  `CREATE TABLE IF NOT EXISTS ai_character_scheduled_posts (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id),
    body TEXT NOT NULL, media_key TEXT, media_keys TEXT, media_type TEXT NOT NULL DEFAULT 'image',
    scheduled_at TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    audio_track_id TEXT, audio_title TEXT, audio_artist TEXT,
    poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT, media_metadata TEXT,
    source TEXT, source_post_id TEXT, source_shortcode TEXT, source_url TEXT, source_position INTEGER, source_published_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_scheduled_due ON ai_character_scheduled_posts(status, scheduled_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_scheduled_newest ON ai_character_scheduled_posts(status, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_scheduled_owner_newest ON ai_character_scheduled_posts(character_id, status, created_at DESC, id DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_character_replies (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES ai_character_posts(id) ON DELETE CASCADE,
    character_id TEXT NOT NULL REFERENCES ai_characters(id), body TEXT NOT NULL, created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_replies_post ON ai_character_replies(post_id, created_at, id)`,
  `CREATE TABLE IF NOT EXISTS ai_character_import_jobs (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL, username TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'running',
    next_page_token TEXT, pending_json TEXT, profile_json TEXT, apify_key TEXT, page INTEGER NOT NULL DEFAULT 0,
    avatar_imported INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, imported INTEGER NOT NULL DEFAULT 0,
    photos INTEGER NOT NULL DEFAULT 0, videos INTEGER NOT NULL DEFAULT 0, reels INTEGER NOT NULL DEFAULT 0,
    carousels INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
    unavailable_json TEXT, resolver_error TEXT, last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    max_pages INTEGER NOT NULL DEFAULT 100
  )`,
  `CREATE TABLE IF NOT EXISTS post_views (
    post_id TEXT NOT NULL, user_id TEXT NOT NULL, viewed_at TEXT NOT NULL,
    PRIMARY KEY (post_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS ai_character_auto_likes (
    post_id TEXT NOT NULL, user_id TEXT NOT NULL, scheduled_at TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (post_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_character_auto_likes_due ON ai_character_auto_likes(scheduled_at)`,
  `CREATE INDEX IF NOT EXISTS idx_post_views_post ON post_views(post_id, viewed_at DESC)`,
  ...AI_COMMENT_SCHEMA,
  AI_ADMIN_FOLLOW_SCHEMA,
];

// Plain words only: no markup, links or media tokens.
function base64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function googleDriveRedirectUri(env) {
  const origin = String(env.GOOGLE_DRIVE_REDIRECT_ORIGIN || 'https://esogram-api.davidelvisaghamomwan.workers.dev').replace(/\/$/, '');
  return `${origin}/api/ai-characters/google-drive/callback`;
}

async function googleDriveAesKey(secret) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(secret)));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encryptGoogleDriveToken(token, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await googleDriveAesKey(secret);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token));
  return `${base64Url(iv)}.${base64Url(new Uint8Array(encrypted))}`;
}

async function decryptGoogleDriveToken(value, secret) {
  const [ivPart, dataPart] = String(value || '').split('.');
  if (!ivPart || !dataPart) throw new Error('Stored Google Drive token is malformed');
  const decode = (part) => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - part.length % 4) % 4)), (char) => char.charCodeAt(0));
  const key = await googleDriveAesKey(secret);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(ivPart) }, key, decode(dataPart));
  return new TextDecoder().decode(plain);
}

function validatePostCaption(value, HttpError) {
  const caption = typeof value === 'string' ? value : '';
  const issue = captionIssue(caption);
  if (issue) throw new HttpError(400, 'invalid_caption', issue);
  return caption;
}

function cleanText(value) {
  return String(value ?? '')
    .replace(/\[(?:image|gif):[^\]]*\]/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const changes = (result) => Number(result?.meta?.changes ?? 0);

async function socialAll(env, sql, ...args) {
  const result = await env.DB.prepare(sql).bind(...args).all();
  return result.results ?? [];
}

async function socialOne(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).first();
}

/** The first row of a query, or null when it has none. */
async function socialFirst(env, sql, ...args) {
  const rows = await socialAll(env, sql, ...args);
  return rows[0] ?? null;
}

async function socialTryRun(env, sql, ...args) {
  try {
    return await env.DB.prepare(sql).bind(...args).run();
  } catch {
    return null;
  }
}

function rotateCharacters(characters, start) {
  if (!characters.length) return [];
  const offset = ((start % characters.length) + characters.length) % characters.length;
  return [...characters.slice(offset), ...characters.slice(0, offset)];
}

async function copyStoryPostMedia(env, characterId, sourceKey, mediaType, poster = false) {
  if (!sourceKey) return null;
  const object = await env.FILES.get(sourceKey);
  if (!object) return null;
  const body = object.bytes ?? object.body;
  if (!body) return null;
  const extMatch = /\.([a-z0-9]{1,8})$/i.exec(sourceKey);
  const ext = mediaType === 'VIDEO' ? 'mp4' : (extMatch?.[1]?.toLowerCase() ?? 'jpg');
  const contentType = object.httpMetadata?.contentType ?? object.type
    ?? (mediaType === 'VIDEO' ? 'video/mp4' : 'image/jpeg');
  const key = `story/${characterId}/${crypto.randomUUID()}${poster ? '-poster' : ''}.${ext}`;
  await env.FILES.put(key, body, { httpMetadata: { contentType } });
  return key;
}

async function storedStoryMediaIsUsable(env, key, mediaType) {
  if (!key) return false;
  const object = await env.FILES.get(key);
  if (!object) return false;
  const size = Number(object.size ?? object.bytes?.byteLength ?? 0);
  if (size < 1024) return false;
  const contentType = String(object.httpMetadata?.contentType ?? object.type ?? '').split(';')[0].trim().toLowerCase();
  const expectedType = mediaType === 'VIDEO' ? 'video/mp4' : /^image\/(?:jpeg|png|webp|gif)$/;
  if (mediaType === 'VIDEO' ? contentType !== expectedType : !expectedType.test(contentType)) return false;

  let prefix;
  if (object.bytes) {
    prefix = object.bytes.slice(0, 32);
  } else if (object.body?.getReader) {
    const reader = object.body.getReader();
    const chunks = [];
    let length = 0;
    try {
      while (length < 32) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        length += value.byteLength;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    prefix = new Uint8Array(Math.min(length, 32));
    let offset = 0;
    for (const chunk of chunks) {
      const part = chunk.subarray(0, Math.min(chunk.byteLength, prefix.length - offset));
      prefix.set(part, offset);
      offset += part.byteLength;
      if (offset >= prefix.length) break;
    }
  } else {
    return false;
  }

  if (mediaType === 'VIDEO') {
    return prefix.length >= 8 && String.fromCharCode(...prefix.slice(4, 8)) === 'ftyp';
  }
  const starts = (...bytes) => bytes.every((byte, index) => prefix[index] === byte);
  const isJpeg = starts(0xff, 0xd8, 0xff);
  const isPng = starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  const isGif = String.fromCharCode(...prefix.slice(0, 6)) === 'GIF87a'
    || String.fromCharCode(...prefix.slice(0, 6)) === 'GIF89a';
  const isWebp = String.fromCharCode(...prefix.slice(0, 4)) === 'RIFF'
    && String.fromCharCode(...prefix.slice(8, 12)) === 'WEBP';
  return isJpeg || isPng || isGif || isWebp;
}

function storedKeys(post) {
  try {
    const keys = JSON.parse(post.media_keys || '[]');
    if (Array.isArray(keys) && keys.length && keys.every(key => typeof key === 'string')) return keys;
  } catch { /* Earlier single-photo entries use media_key. */ }
  return post.media_key ? [post.media_key] : [];
}

// Keep the original index with each key so thumb/preview lists stay aligned
// when a missing slide is removed. Missing first slides used to turn a
// carousel's cover photo into a 404 while the other slides still loaded.
export async function liveAiMediaKeys(env, keys) {
  const list = (Array.isArray(keys) ? keys : [])
    .map((key, index) => ({ key: typeof key === 'string' ? key : '', index }))
    .filter((item) => item.key);
  if (typeof env?.FILES?.head !== 'function') return list;
  const checked = await Promise.all(list.map(async (item) => {
    try {
      return (await env.FILES.head(item.key)) ? item : null;
    } catch {
      return item;
    }
  }));
  return checked.filter(Boolean);
}

// AI characters like each new post over a few hours, not all at once. Each
// post gets a small group of likers with spaced times; the social cron moves
// each due like into the real likes table when its time arrives.
const AI_AUTO_LIKE_MAX_LIKERS = 6;
const AI_AUTO_LIKE_FIRST_DELAY_MS = 10 * 60 * 1000;
const AI_AUTO_LIKE_GAP_MIN_MS = 18 * 60 * 1000;
const AI_AUTO_LIKE_GAP_MAX_MS = 35 * 60 * 1000;

async function scheduleAutomaticLikes(env, post, timestamp, options = {}) {
  if (!post?.id || !env?.DB) return 0;
  const postId = String(post.id);
  const baseMs = Number.isFinite(Date.parse(timestamp)) ? Date.parse(timestamp) : Date.now();
  try {
    let authorId = options.authorId ?? post.character_id ?? post.user_id ?? null;
    if (!authorId) {
      const row = await socialFirst(env, 'SELECT user_id FROM posts WHERE id=?', postId);
      authorId = row?.user_id ?? null;
    }
    const characters = await socialAll(env, 'SELECT id FROM ai_characters WHERE active=1 ORDER BY id');
    const likers = rotateCharacters(
      characters.filter((character) => character.id !== authorId),
      textSeed(postId),
    ).slice(0, Math.max(1, Math.min(Number(options.max ?? AI_AUTO_LIKE_MAX_LIKERS), AI_AUTO_LIKE_MAX_LIKERS)));
    if (!likers.length) return 0;
    const windowMs = AI_AUTO_LIKE_GAP_MAX_MS - AI_AUTO_LIKE_GAP_MIN_MS + 1;
    let at = baseMs + AI_AUTO_LIKE_FIRST_DELAY_MS + (textSeed(`${postId}|first`) % (10 * 60 * 1000));
    let scheduled = 0;
    for (const character of likers) {
      const result = await socialTryRun(env, `INSERT OR IGNORE INTO ai_character_auto_likes (post_id, user_id, scheduled_at, created_at)
        VALUES (?, ?, ?, ?)`, postId, character.id, new Date(at).toISOString(), new Date(baseMs).toISOString());
      if (changes(result) > 0) scheduled += 1;
      at += AI_AUTO_LIKE_GAP_MIN_MS + (textSeed(`${postId}|${character.id}`) % windowMs);
    }
    return scheduled;
  } catch {
    return 0;
  }
}

// Other AI characters like each new post later, spread over a few hours.
// A failure here never undoes a post.
async function addAutomaticLikes(env, post, timestamp) {
  try {
    // Characters are normal users; make sure each liker has a user row.
    await env.DB.prepare(`INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
      SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE active=1`).run();
  } catch { /* The post is already published. */ }
  await scheduleAutomaticLikes(env, post, timestamp);
}

/** Every stored key of a character post, including thumbnails and video qualities. */
function jsonKeyList(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function allPostMediaKeys(post) {
  if (!post) return [];
  const keys = [];
  for (const value of [
    post.media_key, post.poster_key, post.thumb_key, post.preview_key, post.low_key,
    ...jsonKeyList(post.media_keys), ...jsonKeyList(post.thumb_keys), ...jsonKeyList(post.preview_keys),
  ]) {
    if (typeof value === 'string' && value && !keys.includes(value)) keys.push(value);
  }
  return keys;
}

// Deterministic small hash, so scheduled times vary by character and day.
function textSeed(value) {
  let hash = 2166136261;
  for (const char of String(value ?? '')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

const AI_AUTO_SCHEDULE_START_MINUTE = 8 * 60;
const AI_AUTO_SCHEDULE_END_MINUTE = 22 * 60 + 30;

function utcDayKey(value) {
  const ms = Date.parse(String(value ?? ''));
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function shiftUtcDay(day, delta) {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

function minuteText(totalMinutes) {
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
}

// Days that already hold a published post or a pending scheduled post for one character.
async function autoScheduleOccupiedDays(env, characterId) {
  const rows = await socialAll(env, `SELECT created_at AS at FROM ai_character_posts WHERE character_id=?
    UNION SELECT scheduled_at AS at FROM ai_character_scheduled_posts WHERE character_id=? AND status='pending'`, characterId, characterId);
  return new Set(rows.map((row) => utcDayKey(row.at)));
}

// Keep every character's automatic publish time on a different minute.
async function autoScheduleBookedMinutes(env, day) {
  const rows = await socialAll(env, `SELECT scheduled_at AS at FROM ai_character_scheduled_posts WHERE status='pending' AND substr(scheduled_at,1,10)=?
    UNION SELECT created_at AS at FROM ai_character_posts WHERE substr(created_at,1,10)=?`, day, day);
  return new Set(rows.map((row) => String(row.at ?? '').slice(11, 16)).filter((value) => value.length === 5));
}

// Seeded natural time on a UTC day, inside 08:00-22:30 UTC or later today.
async function naturalAutoPublishTime(env, characterId, day, nowMs = null) {
  const dayStart = Date.parse(`${day}T00:00:00.000Z`);
  const dayEnd = dayStart + 86_400_000;
  let start = AI_AUTO_SCHEDULE_START_MINUTE;
  let end = AI_AUTO_SCHEDULE_END_MINUTE;
  if (Number.isFinite(nowMs) && nowMs >= dayStart && nowMs < dayEnd) {
    const currentMinute = Math.max(0, Math.floor((nowMs - dayStart) / 60_000));
    start = Math.max(start, currentMinute + 1);
    end = 23 * 60 + 59;
    if (start > end) return null;
  }
  const span = end - start + 1;
  if (span <= 0) return null;
  const booked = await autoScheduleBookedMinutes(env, day);
  const seed = textSeed(`${characterId}|${day}`);
  for (let step = 0; step < span; step += 1) {
    const minute = start + ((seed + step) % span);
    const label = minuteText(minute);
    if (booked.has(label)) continue;
    const seconds = textSeed(`${characterId}|${day}|seconds`) % 60;
    return `${day}T${label}:${String(seconds).padStart(2, '0')}.000Z`;
  }
  return null;
}

async function nextAutoPublishTime(env, characterId, timestamp = new Date().toISOString()) {
  const normalized = Number.isFinite(Date.parse(timestamp)) ? new Date(timestamp).toISOString() : new Date().toISOString();
  const today = normalized.slice(0, 10);
  const nowMs = Date.parse(normalized);
  const occupied = await autoScheduleOccupiedDays(env, characterId);
  for (let offset = 0; offset < 3660; offset += 1) {
    const day = shiftUtcDay(today, offset);
    if (occupied.has(day)) continue;
    const when = await naturalAutoPublishTime(env, characterId, day, offset === 0 ? nowMs : null);
    if (when) return when;
  }
  throw new Error('No open publishing day is available for this character.');
}

/** Publish each due item in a single D1 transaction; repeated cron runs are safe. */
// Resolve captions only against character identities. Preserve an existing
// tag on edits even if its original relationship has since ended.
async function characterTags(env, author, postId, text, timestamp, imported = false) {
  if (!text?.includes('@')) return { caption: text, statements: [] };
  const { results } = await env.DB.prepare(
    'SELECT id, handle, instagram_username FROM ai_characters WHERE id<>?'
  ).bind(author).all();
  const targets = new Map();
  const eligible = await env.DB.prepare(`SELECT c.id FROM ai_characters c
    WHERE EXISTS (SELECT 1 FROM post_tags t WHERE t.post_id=? AND t.user_id=c.id)
    OR (EXISTS (SELECT 1 FROM follows WHERE follower_id=? AND following_id=c.id)
      AND EXISTS (SELECT 1 FROM follows WHERE following_id=? AND follower_id=c.id)
      AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=c.id) OR (blocked_id=? AND blocker_id=c.id)))`)
    .bind(postId, author, author, author, author).all();
  const allowed = new Set(eligible.results.map((c) => c.id));
  const caption = text.replace(/@([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*)/g, (_, name) => {
    const key = name.toLowerCase();
    const matches = imported ? results.filter((c) => c.instagram_username?.toLowerCase() === key) : [];
    const target = matches.length ? (matches.length === 1 ? matches[0] : null)
      : results.find((c) => c.handle.toLowerCase() === key);
    if (!target || !allowed.has(target.id) || (targets.size >= 20 && !targets.has(target.id))) return name;
    targets.set(target.id, target);
    return '@' + target.handle;
  });
  const statements = [];
  for (const [i, target] of [...targets.values()].entries()) {
    const tagId = crypto.randomUUID();
    statements.push(
      env.DB.prepare(`INSERT OR IGNORE INTO post_tags (id,post_id,user_id,tagged_by,x,y,status,created_at)
        SELECT ?,id,?,user_id,?,?,'approved',? FROM posts WHERE id=? AND user_id=?
          AND EXISTS (SELECT 1 FROM follows WHERE follower_id=? AND following_id=?)
          AND EXISTS (SELECT 1 FROM follows WHERE follower_id=? AND following_id=?)
          AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?))`)
        .bind(tagId, target.id, 0.2 + i % 4 * 0.2, 0.25 + Math.floor(i / 4) * 0.12, timestamp, postId, author,
          author, target.id, target.id, author, author, target.id, target.id, author)
    );
  }
  return { caption, statements };
}

export async function publishDueAiCharacterPosts(env, timestamp = new Date().toISOString()) {
  const due = await env.DB.prepare(`SELECT s.id, s.character_id, s.body, s.media_key, s.media_type, s.scheduled_at, s.source FROM ai_character_scheduled_posts s
    JOIN ai_characters c ON c.id=s.character_id AND c.active=1
    WHERE s.status='pending' AND s.scheduled_at<=? ORDER BY s.scheduled_at, s.id LIMIT 50`).bind(timestamp).all();
  const dayKey = utcDayKey(timestamp);
  const dayStart = `${dayKey}T00:00:00.000Z`;
  const dayEnd = `${shiftUtcDay(dayKey, 1)}T00:00:00.000Z`;
  const alreadyPublished = await socialAll(env, `SELECT DISTINCT character_id FROM ai_character_posts
    WHERE created_at>=? AND created_at<?`, dayStart, dayEnd);
  const publishedToday = new Set(alreadyPublished.map((row) => row.character_id));
  let failed = false;
  const publishedPosts = [];
  for (const post of due.results ?? []) {
    const { id, character_id: characterId } = post;
    // One published post per day per AI character, picture or reel TOTAL.
    if (publishedToday.has(characterId)) {
      try {
        const nextAt = await nextAutoPublishTime(env, characterId, timestamp);
        await env.DB.prepare("UPDATE ai_character_scheduled_posts SET scheduled_at=? WHERE id=? AND status='pending'").bind(nextAt, id).run();
      } catch (error) {
        failed = true;
        console.error('Scheduled character post reschedule failed', String(error?.message ?? error));
      }
      continue;
    }
    try {
      const tags = await characterTags(env, post.character_id, id, post.body, timestamp, post.source === 'instagram');
      const [published] = await env.DB.batch([
        env.DB.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys, media_metadata, source, source_post_id, source_shortcode, source_url, source_position, published_at)
          SELECT s.id, s.character_id, ?, s.media_key, s.media_keys, s.media_type, ?, s.poster_key, s.thumb_key, s.preview_key, s.low_key, s.thumb_keys, s.preview_keys, s.media_metadata, s.source, s.source_post_id, s.source_shortcode, s.source_url, s.source_position, s.source_published_at
          FROM ai_character_scheduled_posts s JOIN ai_characters c ON c.id=s.character_id AND c.active=1
          WHERE s.id=? AND s.status='pending' AND s.scheduled_at<=?`).bind(boundGeneratedCaption(tags.caption ?? ''), timestamp, id, timestamp),
        env.DB.prepare(`INSERT INTO posts (id, user_id, image_key, poster_key, thumb_key, preview_key, low_key, media_type, caption, created_at, hide_from_feed, audio_track_id, audio_title, audio_artist, music_volume)
          SELECT p.id, p.character_id, COALESCE(p.media_key, ''), p.poster_key, p.thumb_key, p.preview_key, p.low_key,
            CASE WHEN COALESCE(p.media_key, '')='' THEN 'text' ELSE p.media_type END,
            NULLIF(p.body, ''), p.created_at, CASE WHEN COALESCE(p.media_key, '')='' THEN 1 ELSE 0 END,
            s.audio_track_id, s.audio_title, s.audio_artist, 0
          FROM ai_character_posts p JOIN ai_character_scheduled_posts s ON s.id=p.id
          JOIN ai_characters c ON c.id=s.character_id AND c.active=1
          WHERE s.id=? AND s.status='pending' AND s.scheduled_at<=?`).bind(id, timestamp),
        env.DB.prepare(`DELETE FROM ai_character_scheduled_posts WHERE id=? AND status='pending' AND scheduled_at<=?
          AND EXISTS (SELECT 1 FROM ai_characters c WHERE c.id=ai_character_scheduled_posts.character_id AND c.active=1)
          AND EXISTS (SELECT 1 FROM ai_character_posts p WHERE p.id=ai_character_scheduled_posts.id)`).bind(id, timestamp),
        ...tags.statements,
      ]);
      if (Number(published?.meta?.changes ?? 0) > 0) {
        publishedToday.add(characterId);
        publishedPosts.push(post);
      }
    } catch (error) {
      failed = true;
      console.error('Scheduled character post publication failed', String(error?.message ?? error));
    }
  }
  const cancelled = await env.DB.prepare("SELECT id, media_key, media_keys, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys FROM ai_character_scheduled_posts WHERE status='cancelled' ORDER BY created_at, id LIMIT 50").all();
  for (const post of cancelled.results ?? []) {
    try {
      for (const key of allPostMediaKeys(post)) await env.FILES.delete(key);
      await env.DB.prepare("DELETE FROM ai_character_scheduled_posts WHERE id=? AND status='cancelled'").bind(post.id).run();
    } catch (error) {
      failed = true;
      console.error('Cancelled character post cleanup failed', String(error?.message ?? error));
    }
  }
  // Publish every due item before optional likes.
  for (const post of publishedPosts) {
    await addAutomaticLikes(env, post, timestamp);
  }
  if (failed) throw new Error('Some scheduled character posts need retry');
}

/**
 * Fictional characters act like active accounts: they follow and view one
 * another, like and comment on posts, argue in the comments, and also engage
 * with real users' public posts. Safe to run on every cron tick; repeats add
 * no duplicate likes, follows or views, and comments stop at a small limit.
 */
export async function runAiCharacterSocialActivity(env, timestamp = new Date().toISOString(), adminEmail) {
  const summary = { follows: 0, likes: 0, views: 0, comment_likes: 0, reposts: 0, comments: 0, posts: 0 };
  const characters = await socialAll(env,
    'SELECT id, handle, name, bio FROM ai_characters WHERE active=1 ORDER BY id');
  if (await getAiFollowAdmin(env, adminEmail)) summary.follows += await repairAiAdminFollows(env, timestamp);
  if (!characters.length) return summary;

  // Keep the normal user row for each character before social rows use it.
  await socialTryRun(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
    SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE active=1`);

  const addChanges = (result, key) => { summary[key] += changes(result); };

  // Move scheduled AI likes into the real likes table when their time is due.
  try {
    const due = await socialAll(env, `SELECT l.post_id, l.user_id, l.scheduled_at
      FROM ai_character_auto_likes l
      JOIN ai_characters c ON c.id=l.user_id AND c.active=1
      JOIN posts p ON p.id=l.post_id AND p.deleted_at IS NULL
      WHERE l.scheduled_at<=?
        AND NOT EXISTS (SELECT 1 FROM likes x WHERE x.post_id=l.post_id AND x.user_id=l.user_id)
      ORDER BY l.scheduled_at ASC, l.post_id, l.user_id LIMIT 30`, timestamp);
    for (const row of due) {
      addChanges(await socialTryRun(env, 'INSERT OR IGNORE INTO likes (post_id, user_id, created_at) VALUES (?, ?, ?)',
        row.post_id, row.user_id, row.scheduled_at), 'likes');
    }
    // Drop schedules for paused characters, deleted posts and old finished rows.
    await socialTryRun(env, `DELETE FROM ai_character_auto_likes
      WHERE user_id IN (SELECT id FROM ai_characters WHERE active=0)
         OR NOT EXISTS (SELECT 1 FROM posts p WHERE p.id=ai_character_auto_likes.post_id AND p.deleted_at IS NULL)`);
    const oldCutoff = new Date(Date.parse(timestamp) - 8 * 24 * 60 * 60 * 1000).toISOString();
    if (Number.isFinite(Date.parse(oldCutoff))) {
      await socialTryRun(env, 'DELETE FROM ai_character_auto_likes WHERE scheduled_at<?', oldCutoff);
    }
  } catch { /* Auto-like scheduling is best effort. */ }

  // Characters follow each other.
  try {
    const result = await env.DB.prepare(`INSERT OR IGNORE INTO follows (follower_id, following_id, created_at)
      SELECT a.id, b.id, ? FROM ai_characters a JOIN ai_characters b ON b.id != a.id
      WHERE a.active=1 AND b.active=1 AND a.ai_auto_follow=1
        AND NOT EXISTS (SELECT 1 FROM follows WHERE follower_id=a.id AND following_id=b.id)
        AND NOT EXISTS (SELECT 1 FROM user_blocks WHERE (blocker_id=a.id AND blocked_id=b.id) OR (blocker_id=b.id AND blocked_id=a.id))
        AND NOT EXISTS (SELECT 1 FROM follows f JOIN ai_characters x ON x.id=f.follower_id
          JOIN ai_characters y ON y.id=f.following_id WHERE f.created_at>?)
      ORDER BY random() LIMIT 1`).bind(timestamp, new Date(Date.parse(timestamp)-15*60000).toISOString()).run();
    addChanges(result, 'follows');
  } catch { /* Social activity is best effort. */ }

  // Keep AI-to-AI engagement bounded. The previous whole-table cross join
  // re-scanned every AI post against every active character on every cron tick.
  // Views stay immediate; likes are scheduled for later so they do not all
  // arrive at once.
  try {
    const recentPosts = await socialAll(env, `SELECT p.id, p.character_id, p.created_at
      FROM ai_character_posts p
      JOIN ai_characters author ON author.id=p.character_id AND author.active=1
      ORDER BY p.created_at DESC, p.id DESC LIMIT 10`);
    const interactions = [];
    for (const post of recentPosts) {
      const candidates = rotateCharacters(
        characters.filter((character) => character.id !== post.character_id),
        textSeed(post.id),
      ).slice(0, 3);
      for (const character of candidates) interactions.push([post.id, character.id, timestamp]);
      if (Number.isFinite(Date.parse(post.created_at)) &&
          Date.parse(timestamp) - Date.parse(post.created_at) <= 7 * 24 * 60 * 60 * 1000) {
        await scheduleAutomaticLikes(env, post, timestamp, { max: 3 });
      }
    }
    if (interactions.length) {
      const values = interactions.map(() => '(?,?,?)').join(',');
      const params = interactions.flat();
      const viewsResult = await env.DB.prepare(`INSERT OR IGNORE INTO post_views (post_id, user_id, viewed_at) VALUES ${values}`).bind(...params).run();
      addChanges(viewsResult, 'views');
    }
  } catch { /* Social activity is best effort. */ }

  // Keep existing views, likes and follows independent of comment generation.
  try {
    const nowMs = Date.parse(timestamp);
    const cutoff = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
    const realPosts = await socialAll(env, `SELECT p.id, p.user_id, p.caption, p.media_type, p.created_at,
        u.username, u.display_name
      FROM posts p JOIN users u ON u.id=p.user_id
      WHERE p.deleted_at IS NULL
        AND COALESCE(p.moderation_status, 'approved') = 'approved'
        AND COALESCE(u.is_private, 0) = 0 AND COALESCE(u.is_ai, 0) = 0
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND COALESCE(p.audience, 'EVERYONE') = 'EVERYONE'
        AND p.created_at >= ?
      ORDER BY p.created_at DESC, p.id DESC LIMIT 12`, cutoff);
      for (const [index, post] of realPosts.entries()) {
      const picks = rotateCharacters(characters, index);
      // View the post.
      for (const character of picks.slice(0, Math.min(3, picks.length))) {
        addChanges(await socialTryRun(env, 'INSERT OR IGNORE INTO post_views (post_id, user_id, viewed_at) VALUES (?, ?, ?)', post.id, character.id, timestamp), 'views');
      }
      // Like the post later: a few likes spread over hours, not all at once.
      await scheduleAutomaticLikes(env, post, timestamp, { max: 4 });
      // Follow the author.
      for (const character of picks.slice(0, Math.min(2, picks.length))) {
        addChanges(await socialTryRun(env, `INSERT OR IGNORE INTO follows (follower_id,following_id,created_at)
          SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM user_blocks b
            WHERE (b.blocker_id=? AND b.blocked_id=?) OR (b.blocker_id=? AND b.blocked_id=?))`,
        character.id, post.user_id, timestamp, character.id, post.user_id, post.user_id, character.id), 'follows');
      }
    }
  } catch { /* Real-user engagement is best effort. */ }

  summary.comments = await runGroundedAiComments(env, timestamp).catch((error) => {
    console.error('AI commenting tick skipped', error?.name ?? 'Error');
    return 0;
  });

  // Keep AI characters busy even when no new Instagram media is importing:
  // if grounded comments didn't run on this tick, let one character exchange
  // a short comment or playful reply with another character (2-hour cooldown).
  if (summary.comments === 0 && characters.length >= 2 && (env.OPENAI_API_KEY || env.AI)) {
    try {
      const paused = new Set((await socialAll(env, 'SELECT character_id FROM ai_comment_settings WHERE paused=1')).map((row) => row.character_id));
      const twoHoursAgo = new Date(Date.parse(timestamp) - 2 * 60 * 60 * 1000).toISOString();
      const post = await socialFirst(env, `SELECT p.id, p.user_id, p.caption, u.username
        FROM posts p
        JOIN ai_characters ac ON ac.id = p.user_id AND ac.active = 1
        JOIN users u ON u.id = p.user_id
        WHERE p.deleted_at IS NULL
          AND COALESCE(p.moderation_status, 'approved') = 'approved'
          AND COALESCE(p.audience, 'EVERYONE') = 'EVERYONE'
          AND (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) < 8
          AND NOT EXISTS (
            SELECT 1 FROM comments c
            JOIN ai_characters x ON x.id = c.user_id
            WHERE c.post_id = p.id AND c.created_at > ?
          )
        ORDER BY p.created_at DESC, RANDOM() LIMIT 1`, twoHoursAgo);
      if (post) {
        const eligible = rotateCharacters(
          characters.filter((c) => c.id !== post.user_id && !paused.has(c.id)),
          textSeed(post.id) + Math.floor(Date.parse(timestamp) / (2 * 60 * 60 * 1000)),
        );
        const actor = eligible[0];
        if (actor) {
          const lastComment = await socialFirst(env, `SELECT c.id, c.parent_id, c.body, u.username
            FROM comments c JOIN users u ON u.id = c.user_id
            WHERE c.post_id = ? AND c.deleted_at IS NULL AND c.user_id <> ?
            ORDER BY c.created_at DESC LIMIT 1`, post.id, actor.id);
          const rootId = lastComment ? (lastComment.parent_id || lastComment.id) : null;
          const system = `You are ${actor.name} (@${actor.handle}) on Esogram. Bio: ${actor.bio || 'social creator'}. Write ONE short, natural comment (under 180 chars) reacting to this post or replying playfully to the previous comment. Mix laughs, curiosity, genuine reactions, or friendly debate. No insults, no links, no hashtags, plain text only.`;
          const prompt = lastComment
            ? `Post by @${post.username}: "${String(post.caption ?? '').slice(0, 220)}"\nReply to @${lastComment.username}: "${String(lastComment.body ?? '').slice(0, 180)}"`
            : `Post by @${post.username}: "${String(post.caption ?? '').slice(0, 220)}"`;
          let text = '';
          if (env.OPENAI_API_KEY) {
            try {
              const resp = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
                signal: AbortSignal.timeout(15_000),
                body: JSON.stringify({
                  model: env.OPENAI_COMMENT_MODEL || 'gpt-4o-mini',
                  messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
                  max_tokens: 80,
                  temperature: 0.9,
                }),
              });
              if (resp.ok) {
                const data = await resp.json();
                text = String(data?.choices?.[0]?.message?.content ?? '').trim().replace(/^["']|["']$/g, '').slice(0, 220);
              } else {
                console.warn('AI banter OpenAI request failed', resp.status);
              }
            } catch (error) {
              console.warn('AI banter OpenAI request error', error?.name ?? 'Error');
            }
          }
          // An OpenAI key can be out of credits. Use Workers AI, the same free
          // text model the other writing tools fall back to.
          if (!text && env.AI?.run) {
            try {
              const out = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
                messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
                max_tokens: 120,
              });
              text = String(out?.response ?? '').trim().replace(/^["']|["']$/g, '').slice(0, 220);
            } catch (error) {
              console.warn('AI banter Workers AI error', error?.name ?? 'Error');
            }
          }
          text = text.replace(/\s+/g, ' ').trim();
          if (text && !/https?:|[<>]/i.test(text)) {
            const cid = crypto.randomUUID();
            // Record the comment as AI activity too, so the media-aware commenter
            // sees it, avoids repeating it, and keeps its per-post limits.
            await socialTryRun(env, `INSERT OR IGNORE INTO ai_comment_activity (id, post_id, character_id, created_at, sentences)
              VALUES (?, ?, ?, ?, ?)`, cid, post.id, actor.id, timestamp, JSON.stringify([text.toLowerCase()]));
            await socialTryRun(env, `INSERT INTO comments (id, post_id, user_id, body, parent_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?)`, cid, post.id, actor.id, text, rootId, timestamp);
            await socialTryRun(env, `INSERT INTO notifications (id, user_id, actor_id, type, post_id, comment_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), post.user_id, actor.id, rootId ? 'comment_reply' : 'comment', post.id, cid, timestamp);
            summary.comments += 1;
          }
        }
      }
    } catch { /* AI banter exchange is best effort. */ }
  }

  // Like recent comments on public posts so threads feel alive like real users.
  try {
    const nowMs = Date.parse(timestamp);
    const commentCutoff = new Date(nowMs - 3 * 24 * 60 * 60 * 1000).toISOString();
    const recentComments = await socialAll(env, `SELECT c.id, c.user_id, c.post_id
      FROM comments c
      JOIN posts p ON p.id = c.post_id
      JOIN users pu ON pu.id = p.user_id
      JOIN users cu ON cu.id = c.user_id
      WHERE c.deleted_at IS NULL
        AND COALESCE(c.moderation_status, 'visible') = 'visible'
        AND p.deleted_at IS NULL
        AND COALESCE(p.moderation_status, 'approved') = 'approved'
        AND COALESCE(p.audience, 'EVERYONE') = 'EVERYONE'
        AND COALESCE(pu.is_private, 0) = 0 AND COALESCE(cu.is_private, 0) = 0
        AND c.created_at >= ?
      ORDER BY c.created_at DESC, c.id DESC LIMIT 12`, commentCutoff);
    for (const [index, comment] of recentComments.entries()) {
      const picks = rotateCharacters(
        characters.filter((character) => character.id !== comment.user_id),
        textSeed(comment.id) + index,
      ).slice(0, 2);
      for (const character of picks) {
        addChanges(await socialTryRun(env, `INSERT OR IGNORE INTO comment_likes (comment_id, user_id, created_at)
          SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM user_blocks b
            WHERE (b.blocker_id=? AND b.blocked_id=?) OR (b.blocker_id=? AND b.blocked_id=?))`,
        comment.id, character.id, timestamp, character.id, comment.user_id, comment.user_id, character.id), 'comment_likes');
      }
    }
  } catch { /* Comment liking is best effort. */ }

  // AI characters are restricted from reposting. Clean up any legacy reposts
  // created by AI characters so they never appear on the home feed.
  try {
    await socialTryRun(env, `DELETE FROM reposts WHERE user_id IN (SELECT id FROM ai_characters)`);
  } catch { /* Cleanup is best effort. */ }

  // Best-effort R2 maintenance: remove expired temporary data exports (>7d)
  // and stale Instagram import JSON caches (>1d). Bounded to 100 objects per prefix.
  if (env.FILES?.list && env.FILES?.delete) {
    try {
      const nowMs = Date.parse(timestamp);
      const prefixes = [
        { prefix: 'exports/', maxAgeMs: 7 * 24 * 60 * 60 * 1000 },
        { prefix: 'ai-character-import/', maxAgeMs: 24 * 60 * 60 * 1000 },
      ];
      for (const { prefix, maxAgeMs } of prefixes) {
        const page = await env.FILES.list({ prefix, limit: 100 });
        for (const obj of page?.objects ?? []) {
          const uploadedMs = obj.uploaded ? new Date(obj.uploaded).getTime() : 0;
          if (uploadedMs > 0 && nowMs - uploadedMs > maxAgeMs) {
            await env.FILES.delete(obj.key).catch(() => {});
          }
        }
      }
    } catch { /* R2 cleanup is best effort. */ }
  }

  return summary;
}

/** Default error shape for Instagram work that runs outside an HTTP route (cron). */
class InstagramImportError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const INSTAGRAM_SYNC_INTERVAL_MINUTES = 60;
// One sync per character at a time. The lock expires on its own if a Worker
// stops mid-sync, and the post insert still refuses a duplicate.
const AI_INSTAGRAM_SYNC_LOCK_MS = 15 * 60 * 1000;
// A character gets at most one story in a rolling 2-day window, and a story
// lives for its 24h lifetime.
const AI_CHARACTER_STORY_SPACING_MS = 2 * 24 * 60 * 60 * 1000;
const AI_CHARACTER_STORY_LIFETIME_MS = 24 * 60 * 60 * 1000;
// Paid Instagram providers cool down for 60 minutes after quota or billing errors
// so we stop hammering an exhausted provider and fall straight through to gallery-dl.
const PROVIDER_COOLDOWN_MS = 60 * 60 * 1000;
let serpApiCooldownUntil = 0;
let apifyCooldownUntil = 0;

function providerCooldownActive(until) {
  return Number.isFinite(until) && Date.now() < until;
}

function serpQuotaFailure(error) {
  const detail = String(error?.message ?? error);
  return /\b429\b|quota|credit|out of searches|run out/i.test(detail);
}

function apifyBillingFailure(error) {
  const detail = String(error?.message ?? error);
  return /\b(402|429)\b|billing|usage|rate limit|cooldown/i.test(detail);
}

function instagramProfileSummary(rawProfile) {
  return {
    username: String(rawProfile.username),
    fullName: rawProfile.full_name ?? null,
    bio: rawProfile.biography ?? null,
    externalUrl: rawProfile.external_url ?? null,
    avatar: rawProfile.serpapi_profile_pic_url || rawProfile.profile_pic_url || null,
    followers: Number(rawProfile.followers ?? 0),
    following: Number(rawProfile.following ?? 0),
    isVerified: Boolean(rawProfile.is_verified),
    hasReels: Boolean(rawProfile.has_reels),
  };
}

// ---- Public Instagram profile import ------------------------------------
// SerpApi paginates profile posts but only supplies cover images. When an
// APIFY_TOKEN is configured the Apify Instagram scraper enriches the same
// shortcodes with full carousel slides and real video files. Media is always
// downloaded into R2; nothing is generated or substituted.
function parseInstagramUsername(value, HttpError = InstagramImportError) {
  const raw = String(value ?? '').trim();
  const match = raw.match(/instagram\.com\/([A-Za-z0-9._]{1,30})/i);
  const username = (match?.[1] ?? raw.replace(/^@+/, '')).toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(username) || ['p', 'reel', 'reels', 'tv', 'explore', 'stories'].includes(username)) {
    throw new HttpError(400, 'invalid_character_input', 'Enter a public Instagram profile link.');
  }
  return username;
}
// Keep manual requests below the client deadline. Independent cron jobs retain
// their longer provider limits. Slow or failed optional lookups keep the results
// already obtained.
function instagramTimeout(ms, deadline) {
  const timeout = AbortSignal.timeout(ms);
  return deadline ? AbortSignal.any([deadline, timeout]) : timeout;
}

async function galleryDlProfilePage(env, username, HttpError = InstagramImportError, deadline) {
  const service = String(env.GALLERY_DL_URL ?? '').trim();
  const token = String(env.GALLERY_DL_TOKEN ?? '').trim();
  if (!service || !token) throw new HttpError(503, 'instagram_not_configured', 'Instagram search is unavailable and gallery-dl is not configured.');
  try {
    const endpoint = new URL('/profile', service);
    if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
      throw new Error('gallery-dl service URL must use HTTPS.');
    }
    const response = await fetch(endpoint.toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ username, limit: INITIAL_LIMIT }),
      signal: instagramTimeout(220000, deadline),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = typeof payload?.error === 'string' ? payload.error.trim() : '';
      const code = typeof payload?.code === 'string' ? payload.code.trim() : '';
      if (code === 'instagram_profile_private' || /instagram_profile_private|only public instagram profiles|profile is private/i.test(`${code} ${detail}`)) {
        throw new HttpError(403, 'instagram_profile_private', 'Only public Instagram profiles can be imported.');
      }
      if (response.status === 404 || code === 'instagram_profile_not_found') {
        throw new HttpError(404, 'instagram_profile_not_found', 'This Instagram profile was not found.');
      }
      throw new Error(`gallery-dl profile service returned ${response.status}${code ? ` (${code})` : ''}${detail ? `: ${detail}` : '.'}`);
    }
    if (!payload || typeof payload !== 'object' || !payload?.profile?.username || !Array.isArray(payload.posts)) {
      throw new Error('gallery-dl returned an invalid profile response.');
    }
    if (payload.profile.is_private === true) throw new HttpError(403, 'instagram_profile_private', 'Only public Instagram profiles can be imported.');
    return { profile: payload.profile, posts: payload.posts, next: '', mediaItems: payload.posts, provider: payload.provider || 'gallery-dl' };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, 'instagram_search_failed', String(error?.message ?? error).slice(0, 220));
  }
}
async function apifyProfilePage(env, username, deadline) {
  if (!String(env.APIFY_TOKEN ?? '').trim()) throw new Error('Apify is not configured.');
  const cappedDeadline = deadline ?? AbortSignal.timeout(65000);
  const items = await apifyPosts(env, username, INITIAL_LIMIT, cappedDeadline);
  if (!Array.isArray(items) || !items.length) throw new Error('Apify returned no profile media.');
  const first = items[0] ?? {};
  const profile = {
    username,
    full_name: first.ownerFullName ?? first.fullName ?? first.owner_full_name ?? username,
    biography: first.ownerBiography ?? first.biography ?? '',
    profile_pic_url: first.ownerProfilePicUrl ?? first.profilePicUrl ?? first.profile_pic_url ?? null,
    external_url: first.externalUrl ?? null,
    followers: Number(first.followersCount ?? first.followers ?? 0),
    following: Number(first.followsCount ?? first.following ?? 0),
    is_verified: Boolean(first.ownerIsVerified ?? first.isVerified),
    is_private: false,
  };
  return { profile, posts: items, next: '', mediaItems: items, provider: 'apify' };
}

// Only expose known, actionable provider failures. Provider response bodies and
// network errors can contain internal details that do not belong in the UI.
function instagramProviderIssue(provider, error) {
  const detail = String(error?.message ?? error);
  if (provider === 'SerpApi') {
    if (/quota|credit|out of searches|run out of|\b429\b/i.test(detail)) return 'SerpApi: search quota exhausted';
    if (/cooldown/i.test(detail)) return 'SerpApi: quota cooldown active';
    if (/not configured/i.test(detail)) return 'SerpApi: not configured';
    return 'SerpApi: unavailable';
  }
  if (provider === 'Apify') {
    if (/returned (402|429)\b|billing|usage|rate limit|cooldown/i.test(detail)) return 'Apify: billing or usage limit';
    if (/not configured/i.test(detail)) return 'Apify: not configured';
    if (/no profile media|no posts/i.test(detail)) return 'Apify: no profile media returned';
    return 'Apify: unavailable';
  }
  if (provider === 'Bright Data') {
    if (/not configured/i.test(detail)) return 'Bright Data: API key not configured';
    if (/returned 401|unauthorized/i.test(detail)) return 'Bright Data: API key rejected';
    if (/returned 402|insufficient funds|account is suspended/i.test(detail)) return 'Bright Data: account balance or activation required';
    if (/still running|timeout/i.test(detail)) return 'Bright Data: collection timed out; retry shortly';
    return 'Bright Data: unavailable';
  }
  const label = galleryIssueLabel(detail);
  const reason = instaloaderReason(detail);
  return reason ? `${label} (${reason})` : label;
}

// Gallery service failures the Studio can act on: login wall, configuration,
// private profile, timeout, otherwise a generic unavailable label.
function galleryIssueLabel(detail) {
  if (/login wall|login required|session rejected|GALLERY_DL_COOKIES|instagram_auth_failed/i.test(detail)) {
    return 'Gallery service: Instagram login wall. Add authorized GALLERY_DL_COOKIES to the gallery-dl service.';
  }
  if (/rate limit|too many requests|\b429\b/i.test(detail)) return 'Gallery service: Instagram rate limit reached';
  if (/not found|\b404\b/i.test(detail)) return 'Gallery service: profile not found';
  if (/not configured|returned (401|403)\b/i.test(detail)) return 'Gallery service: check configuration';
  if (/instagram_profile_private|only public instagram profiles|profile is private|\bprivate profile\b/i.test(detail)) {
    return 'Gallery service: profile is private';
  }
  if (/timeout|timed out/i.test(detail)) return 'Gallery service: timed out';
  if (/invalid (profile|media|story|highlight)|malformed|unexpected response/i.test(detail)) return 'Gallery service: invalid response';
  return 'Gallery service: unavailable';
}

// The gallery service joins each provider's error as "gallery-dl: ... | instaloader: ...".
// Keep the instaloader slice so Instagram's own reason (checkpoint, 429 rate limit,
// expired cookie) reaches AI Character Studio. Cookie and token values are redacted.
function instaloaderReason(detail) {
  const match = /instaloader:\s*([^|]+)/i.exec(detail);
  if (!match) return '';
  const cleaned = match[1]
    .replace(/\b(sessionid|csrftoken|ds_user_id|token|authorization)\s*[=:]\s*\S+/gi, '$1=[redacted]')
    .trim()
    .slice(0, 160);
  return cleaned ? `instaloader: ${cleaned}` : '';
}

function instagramEmbedContext(html) {
  const match = /"contextJSON":"((?:\\.|[^"\\])*)"/.exec(String(html ?? ''));
  if (!match) return null;
  try {
    const decoded = JSON.parse(`"${match[1]}"`);
    const parsed = JSON.parse(decoded);
    return parsed?.context && typeof parsed.context === 'object' ? parsed.context : null;
  } catch {
    return null;
  }
}

function instagramEmbedPageFromHtml(html, requestedUsername) {
  const context = instagramEmbedContext(html);
  if (!context || !context.username) return null;
  const contextUsername = String(context.username).trim().toLowerCase();
  if (requestedUsername && contextUsername !== requestedUsername) return null;
  const graphqlMedia = Array.isArray(context.graphql_media) ? context.graphql_media : [];
  const posts = [];
  for (const item of graphqlMedia) {
    const node = item?.shortcode_media && typeof item.shortcode_media === 'object' ? item.shortcode_media : item;
    if (!node || typeof node !== 'object') continue;
    const shortcode = String(node.shortcode ?? '').trim();
    if (!shortcode) continue;
    const captionEdges = node.edge_media_to_caption?.edges;
    const caption = Array.isArray(captionEdges)
      ? captionEdges.map((edge) => edge?.node?.text).filter(Boolean).join('\n').trim()
      : '';
    const sidecar = Array.isArray(node.edge_sidecar_to_children?.edges)
      ? node.edge_sidecar_to_children.edges.map((edge) => edge?.node).filter(Boolean)
      : [];
    const displayResources = Array.isArray(node.display_resources) ? [...node.display_resources]
      .sort((a, b) => Number(b?.config_width ?? 0) - Number(a?.config_width ?? 0)) : [];
    posts.push({
      id: String(node.id ?? shortcode),
      shortcode,
      is_video: Boolean(node.is_video),
      display_url: sidecar.length ? undefined : (node.display_url || displayResources[0]?.src || undefined),
      child_posts: sidecar.length ? sidecar : undefined,
      taken_at: node.taken_at_timestamp ?? node.taken_at ?? null,
      caption: caption || undefined,
      product_type: node.product_type || undefined,
      video_url: node.video_url || undefined,
      video_versions: Array.isArray(node.video_versions) ? node.video_versions : undefined,
    });
  }
  return {
    profile: {
      username: contextUsername,
      full_name: context.full_name ?? null,
      biography: context.biography ?? null,
      external_url: context.profile_link ?? context.external_url ?? null,
      profile_pic_url: context.profile_pic_url ?? null,
      followers: Number(context.followers_count ?? 0),
      following: 0,
      is_verified: Boolean(context.verified ?? context.is_verified),
      has_reels: false,
    },
    posts,
    next: '',
    provider: 'embed',
  };
}

async function instagramPublicEmbedPage(username, deadline) {
  const endpoint = `https://www.instagram.com/${encodeURIComponent(username)}/embed/`;
  // Instagram serves a login page to normal browser user agents from cloud
  // networks. Its public embed data is still available to link crawlers.
  const userAgents = [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  ];
  let lastError = null;
  for (const userAgent of userAgents) {
    if (deadline?.aborted) break;
    try {
      const response = await fetch(endpoint, {
        headers: {
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'accept-language': 'en-US,en;q=0.9',
          'user-agent': userAgent,
        },
        signal: instagramTimeout(12000, deadline),
      });
      if (!response.ok) {
        lastError = new Error(`Instagram public embed returned ${response.status}.`);
        continue;
      }
      const page = instagramEmbedPageFromHtml(await response.text(), username);
      if (page) return page;
      lastError = new Error('Instagram public embed did not include public profile data.');
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error('Instagram public embed did not include public profile data.');
}

async function serpApiPage(env, username, pageToken, HttpError = InstagramImportError, deadline) {
  const statusIsProviderUnavailable = (status, message = '') =>
    [401, 402, 403, 429].includes(status) || status >= 500 ||
    /quota|credit|limit|out of searches|run out of/i.test(message);
  const requestSerpApi = async () => {
    if (!env.SERPAPI_API_KEY) throw new Error('SerpApi is not configured.');
    const endpoint = new URL('https://serpapi.com/search.json');
    endpoint.searchParams.set('engine', 'instagram_profile');
    endpoint.searchParams.set('profile_id', username);
    endpoint.searchParams.set('api_key', env.SERPAPI_API_KEY);
    if (pageToken) endpoint.searchParams.set('next_page_token', pageToken);
    const response = await fetch(endpoint.toString(), { headers: { accept: 'application/json' }, signal: instagramTimeout(15000, deadline) });
    const payload = await response.json().catch(() => null);
    const failure = typeof payload?.error === 'string' ? payload.error.trim() : '';
    if (/not found/i.test(failure)) throw new HttpError(404, 'instagram_profile_not_found', 'This Instagram profile was not found.');
    if (statusIsProviderUnavailable(response.status, failure)) {
      throw new Error(failure ? `SerpApi returned ${response.status}: ${failure}` : `SerpApi returned ${response.status}.`);
    }
    if (!payload || failure || !response.ok) throw new Error(failure || 'SerpApi profile lookup failed.');
    const profile = payload.profile_results ?? {};
    if (!profile.username) throw new HttpError(404, 'instagram_profile_not_found', 'This Instagram profile was not found.');
    if (profile.is_private === true) throw new HttpError(403, 'instagram_profile_private', 'Only public Instagram profiles can be imported.');
    return { profile, posts: Array.isArray(profile.posts) ? profile.posts : [], next: String(payload?.serpapi_pagination?.next_page_token ?? '') || '', provider: 'serpapi' };
  };
  let serpFailure = null;
  if (env.SERPAPI_API_KEY) {
    if (providerCooldownActive(serpApiCooldownUntil)) {
      serpFailure = new Error('SerpApi quota cooldown is active.');
    } else {
      try { return await requestSerpApi(); }
      catch (error) {
        if (error instanceof HttpError && [403, 404].includes(error.status)) throw error;
        serpFailure = error;
        if (serpQuotaFailure(error)) serpApiCooldownUntil = Date.now() + PROVIDER_COOLDOWN_MS;
      }
    }
  } else {
    serpFailure = new Error('SerpApi API key is not configured.');
  }

  const failures = [instagramProviderIssue('SerpApi', serpFailure)];
  const tryApify = async (force = false) => {
    if (!force && providerCooldownActive(apifyCooldownUntil)) {
      failures.push('Apify: billing or usage limit (cooldown active)');
      return null;
    }
    try { return await apifyProfilePage(env, username, deadline); }
    catch (error) {
      if (apifyBillingFailure(error)) apifyCooldownUntil = Date.now() + PROVIDER_COOLDOWN_MS;
      failures.push(instagramProviderIssue('Apify', error));
      return null;
    }
  };
  const tryGallery = async () => {
    try { return await galleryDlProfilePage(env, username, HttpError, deadline); }
    catch (error) {
      if (error instanceof HttpError && [403, 404].includes(error.status)) throw error;
      failures.push(instagramProviderIssue('Gallery', error));
      return null;
    }
  };
  // Self-hosted extraction goes first when requested, or when both paid APIs
  // are cooling down after quota, billing or rate errors.
  const paidInCooldown = providerCooldownActive(serpApiCooldownUntil) && providerCooldownActive(apifyCooldownUntil);
  const preferSelfHosted = env.INSTAGRAM_PREFER_SELF_HOSTED === 'true' || paidInCooldown;
  const attempts = preferSelfHosted ? [tryGallery, () => tryApify()] : [() => tryApify(), tryGallery];
  for (const attempt of attempts) {
    const result = await attempt();
    if (result) return result;
  }

  // Bright Data is the independent managed fallback when SerpApi/Apify and
  // the self-hosted extractor are unavailable. It discovers posts and Reels
  // separately from the profile record so direct media URLs reach the R2 importer.
  if (String(env.BRIGHTDATA_API_KEY ?? '').trim() && !deadline?.aborted) {
    try { return await brightDataInstagramPage(env, username, deadline); }
    catch (error) { failures.push(instagramProviderIssue('Bright Data', error)); }
  }

  // One bounded SerpApi retry after the alternate providers have been tried.
  // Never retry a quota failure, and never loop indefinitely.
  if (env.SERPAPI_API_KEY && !deadline?.aborted && !serpQuotaFailure(serpFailure) && !providerCooldownActive(serpApiCooldownUntil)) {
    try { return { ...(await requestSerpApi()), retryAfterFallback: true }; }
    catch { /* The original SerpApi failure already appears in the summary. */ }
  }
  if (deadline?.aborted) {
    throw new HttpError(504, 'instagram_search_timeout', 'Instagram did not respond in time. Try importing this profile again.');
  }
  // Instagram's public profile embed is free and does not need a login. It
  // returns the profile summary and recent post covers when paid providers are
  // out of quota and the gallery session has expired. Video files and extra
  // carousel slides still need Apify or the gallery service.
  if (!pageToken) {
    try { return await instagramPublicEmbedPage(username, deadline); }
    catch { /* Keep the provider failures as the final diagnostic. */ }
  }
  throw new HttpError(502, 'instagram_search_failed', `Could not import this Instagram profile. ${failures.join('. ')}. Check provider accounts and the gallery service, then try again.`);
}
async function apifyPosts(env, username, resultsLimit = 200, deadline) {
  const token = String(env.APIFY_TOKEN ?? '').trim();
  if (!token) return null;
  if (providerCooldownActive(apifyCooldownUntil)) throw new Error('Apify billing or rate cooldown is active.');
  const endpoint = new URL('https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items');
  endpoint.searchParams.set('token', token);
  endpoint.searchParams.set('timeout', deadline ? '55' : '180');
  endpoint.searchParams.set('format', 'json');
  const response = await fetch(endpoint.toString(), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ directUrls: [`https://www.instagram.com/${username}/`], resultsType: 'posts', resultsLimit }),
    signal: instagramTimeout(deadline ? 65000 : 200000, deadline),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = typeof payload?.error?.message === 'string' ? payload.error.message
      : typeof payload?.error === 'string' ? payload.error
      : typeof payload?.message === 'string' ? payload.message : '';
    const error = new Error(`Apify returned ${response.status}${detail ? `: ${detail.slice(0, 200)}` : '.'}`);
    if (apifyBillingFailure(error)) apifyCooldownUntil = Date.now() + PROVIDER_COOLDOWN_MS;
    throw error;
  }
  const items = await response.json().catch(() => null);
  if (!Array.isArray(items)) throw new Error('Apify returned no posts.');
  return items;
}
/**
 * gallery-dl runs in a separate Python container, never inside the Worker.
 * Its small authenticated adapter returns Apify-compatible post records so
 * the existing R2 importer and deduplication path remain unchanged.
 */
async function galleryDlPosts(env, username, resultsLimit = 200, deadline) {
  const service = String(env.GALLERY_DL_URL ?? '').trim();
  const token = String(env.GALLERY_DL_TOKEN ?? '').trim();
  if (!service || !token) return null;
  const endpoint = new URL('/extract', service);
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
    throw new Error('gallery-dl service URL must use HTTPS.');
  }
  const response = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ username, limit: Math.max(1, Math.min(200, Number(resultsLimit) || 200)) }),
    signal: instagramTimeout(160000, deadline),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof payload?.error === 'string' ? payload.error.trim() : '';
    const code = typeof payload?.code === 'string' ? payload.code.trim() : '';
    throw new Error(`gallery-dl extract service returned ${response.status}${code ? ` (${code})` : ''}${detail ? `: ${detail}` : '.'}`);
  }
  const items = Array.isArray(payload) ? payload : payload?.items;
  if (!Array.isArray(items)) throw new Error('gallery-dl service returned an invalid media list.');
  return items;
}

/** Fetch live 24h stories for one Instagram username from the gallery-dl service. */
async function galleryDlStories(env, username, resultsLimit = 25, deadline) {
  const service = String(env.GALLERY_DL_URL ?? '').trim();
  const token = String(env.GALLERY_DL_TOKEN ?? '').trim();
  if (!service || !token) return null;
  const endpoint = new URL('/stories', service);
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
    throw new Error('gallery-dl service URL must use HTTPS.');
  }
  const response = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ username, limit: Math.max(1, Math.min(50, Number(resultsLimit) || 25)) }),
    signal: instagramTimeout(55000, deadline),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof payload?.error === 'string' ? payload.error.trim() : '';
    const code = typeof payload?.code === 'string' ? payload.code.trim() : '';
    throw new Error(`gallery-dl stories service returned ${response.status}${code ? ` (${code})` : ''}${detail ? `: ${detail}` : '.'}`);
  }
  const items = Array.isArray(payload) ? payload : payload?.stories ?? payload?.items;
  if (!Array.isArray(items)) throw new Error('gallery-dl stories service returned an invalid story list.');
  return items;
}
function imageTypeFromBytes(bytes) {
  const at = (offset, values) => values.every((value, index) => bytes[offset + index] === value);
  if (at(0, [255, 216, 255])) return 'image/jpeg';
  if (at(0, [137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (at(0, [71, 73, 70, 56]) && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97) return 'image/gif';
  if (at(0, [82, 73, 70, 70]) && at(8, [87, 69, 66, 80])) return 'image/webp';
  return null;
}
async function downloadMedia(urls, kind, deadline) {
  const max = kind === 'video' ? MAX_IMPORT_VIDEO_BYTES : 8 * 1024 * 1024;
  for (const url of urls.filter((value) => typeof value === 'string' && /^https?:\/\//.test(value))) {
    if (deadline?.aborted) break;
    try {
      const request = {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; EsogramImport/1.0)', accept: '*/*' },
        redirect: 'follow',
        signal: instagramTimeout(40000, deadline),
      };
      // Cloudflare Image Resizing runs at the edge before the bytes enter R2.
      // Imported profile photos, post photos, carousel slides and story covers
      // all pass through this same path. If the zone does not have image
      // transformations enabled, retry the source URL without the cf option;
      // never mislabel an untransformed response as WebP.
      let response;
      if (kind === 'image') {
        try {
          response = await fetch(url, {
            ...request,
            cf: { image: { width: 2560, fit: 'scale-down', quality: 82, format: 'webp' } },
          });
          const transformedType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
          if (!response.ok || transformedType !== 'image/webp') {
            response = await fetch(url, request);
          }
        } catch {
          response = await fetch(url, request);
        }
      } else {
        response = await fetch(url, request);
      }
      if (!response.ok) continue;
      const declared = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      const length = Number(response.headers.get('content-length') ?? 0);
      if (length > max) continue;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length || bytes.length > max) continue;
      if (kind === 'video') {
        // Instagram CDN URLs can omit .mp4 and reply as octet-stream; an MP4
        // file starts with a box size then the ASCII 'ftyp' marker at offset 4.
        const mp4Header = bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
        if (!declared.startsWith('video/') && !/\.mp4(\?|$)/i.test(url) && !mp4Header) continue;
        return { bytes, type: declared.startsWith('video/') ? declared : 'video/mp4' };
      }
      const sniffed = imageTypeFromBytes(bytes);
      if (!sniffed) continue;
      return { bytes, type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(declared) ? declared : sniffed };
    } catch { /* Try the next URL for this media item. */ }
  }
  return null;
}
/** True when the bytes start with a JPEG, PNG or WebP header. */
export function isImageBytes(bytes) {
  if (!bytes || bytes.length < 12) return false;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const webp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  return jpeg || png || webp;
}
function instagramCaption(raw) {
  if (typeof raw?.caption === 'string') return raw.caption.trim();
  if (typeof raw?.caption?.text === 'string') return raw.caption.text.trim();
  if (Array.isArray(raw?.media_captions) && raw.media_captions.length) return String(raw.media_captions[0] ?? '').trim();
  return '';
}
function normalizeInstagramPost(serp, apify, position) {
  const shortcode = String(apify?.shortCode ?? apify?.shortcode ?? serp?.shortcode ?? serp?.shortCode ?? serp?.id ?? '').trim();
  const caption = instagramCaption(apify) || instagramCaption(serp);
  const type = String(apify?.type ?? '').toLowerCase();
  const productType = String(apify?.productType ?? apify?.product_type ?? serp?.product_type ?? '').toLowerCase();
  const children = Array.isArray(apify?.childPosts) ? apify.childPosts
    : Array.isArray(apify?.child_posts) ? apify.child_posts
    : Array.isArray(serp?.child_posts) ? serp.child_posts : [];
  const images = [];
  const addImage = (value) => { if (typeof value === 'string' && /^https?:\/\//.test(value) && !images.includes(value)) images.push(value); };
  if (Array.isArray(apify?.images)) apify.images.forEach(addImage);
  if (Array.isArray(serp?.images)) serp.images.forEach(addImage);
  for (const child of children) {
    if (Array.isArray(child?.images)) child.images.forEach(addImage);
    if (!child?.videoUrl && !child?.video_url) addImage(child?.displayUrl ?? child?.display_url);
  }
  const displayCandidates = [
    apify?.displayUrl, serp?.serpapi_display_url, serp?.display_url, serp?.thumbnail_src, serp?.thumbnail_tall_src, ...images,
  ];
  if (!images.length) addImage(serp?.display_url || serp?.serpapi_display_url || serp?.thumbnail_src);
  const hasVideoChildren = children.some((child) => child?.videoUrl || child?.video_url || String(child?.type ?? '').toLowerCase() === 'video');
  const videoUrls = [apify?.videoUrl, apify?.video_url, serp?.video_url,
    ...(Array.isArray(serp?.video_versions) ? serp.video_versions.map((version) => version?.url) : []),
    ...children.map((child) => child?.videoUrl ?? child?.video_url)].filter(Boolean);
  const isReel = productType === 'clips' || productType === 'reel' || /\/reels?\//i.test(String(apify?.url ?? serp?.url ?? ''));
  const isVideo = Boolean(serp?.is_video || type === 'video' || videoUrls.length || isReel);
  const isCarousel = !isVideo && (productType === 'carousel_container' || productType === 'sidecar' || type === 'sidecar' || children.length > 1 || images.length > 1);
  const publishedAt = sourceDate(apify?.timestamp, serp?.taken_at, serp?.timestamp);
  const imageOrder = isCarousel ? images : displayCandidates;
  const seconds = Number(apify?.videoDuration ?? serp?.video_duration);
  const durationMs = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null;
  return {
    shortcode, sourcePostId: String(apify?.id ?? serp?.id ?? shortcode), caption: boundGeneratedCaption(caption),
    url: shortcode ? `https://www.instagram.com/${isReel ? 'reel' : 'p'}/${shortcode}/` : null,
    isVideo, isReel, isCarousel, hasVideoChildren, images: imageOrder,
    videoUrl: videoUrls[0] || null, durationMs, publishedAt, position,
  };
}
const importJobState = (job) => ({
  id: job.id, characterId: job.character_id, username: job.username, status: job.status, page: Number(job.page ?? 0),
  avatarImported: Boolean(job.avatar_imported), seen: Number(job.seen ?? 0), imported: Number(job.imported ?? 0),
  photos: Number(job.photos ?? 0), videos: Number(job.videos ?? 0), reels: Number(job.reels ?? 0),
  carousels: Number(job.carousels ?? 0), skipped: Number(job.skipped ?? 0), failed: Number(job.failed ?? 0),
  unavailable: (() => { try { const list = JSON.parse(job.unavailable_json || '[]'); return Array.isArray(list) ? list : []; } catch { return []; } })(),
  resolverError: job.resolver_error || null,
  profile: (() => { try { return JSON.parse(job.profile_json || '{}'); } catch { return {}; } })(),
});
async function importInstagramPost(env, character, post, timestamp, options = {}) {
  const shortcode = post.shortcode || post.sourcePostId;
  const scheduleOnly = options.schedule === true;
  const [existing] = await socialAll(env, `SELECT id FROM ai_character_posts WHERE character_id=? AND source='instagram' AND (source_post_id=? OR source_shortcode=?)
    UNION SELECT id FROM ai_character_scheduled_posts WHERE character_id=? AND source='instagram' AND (source_post_id=? OR source_shortcode=?)
    LIMIT 1`, character.id, post.sourcePostId, shortcode, character.id, post.sourcePostId, shortcode);
  if (existing) return { status: 'already' };
  const unavailability = (kind, reason) => ({ status: 'unavailable', kind, reason, shortcode, url: post.url });
  const stored = [];
  const cleanup = async () => { await Promise.all(stored.map((key) => env.FILES.delete(key).catch(() => {}))); };
  const insert = async (keys, isVideo, posterKey) => {
    const postId = crypto.randomUUID();
    if (scheduleOnly) {
      const caption = boundGeneratedCaption(post.caption || '') || '';
      const metadata = isVideo && post.durationMs ? JSON.stringify({ duration_ms: post.durationMs }) : null;
      const scheduledAt = await nextAutoPublishTime(env, character.id, timestamp);
      const result = await env.DB.prepare(`INSERT INTO ai_character_scheduled_posts
        (id, character_id, body, media_key, media_keys, media_type, scheduled_at, created_at, poster_key, media_metadata, source, source_post_id, source_shortcode, source_url, source_position, source_published_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'instagram', ?, ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM ai_character_scheduled_posts WHERE character_id=? AND source='instagram' AND (source_post_id=? OR source_shortcode=?))
          AND NOT EXISTS (SELECT 1 FROM ai_character_posts WHERE character_id=? AND source='instagram' AND (source_post_id=? OR source_shortcode=?))`)
        .bind(postId, character.id, caption, keys[0], JSON.stringify(keys), isVideo ? 'video' : 'image', scheduledAt, timestamp, posterKey ?? null, metadata,
          post.sourcePostId, post.shortcode, post.url, Number(post.position) || 0, post.publishedAt,
          character.id, post.sourcePostId, shortcode, character.id, post.sourcePostId, shortcode).run();
      return changes(result) > 0 ? postId : null;
    }
    const tags = await characterTags(env, character.id, postId, post.caption, timestamp, true);
    const caption = boundGeneratedCaption(tags.caption || '') || '';
    const metadata = isVideo && post.durationMs ? JSON.stringify({ duration_ms: post.durationMs }) : null;
    const createdAt = post.publishedAt || new Date(Date.parse(timestamp) - Math.max(0, Number(post.position) || 0) * 1000).toISOString();
    // The duplicate check is inside the INSERT, so two callers that race cannot
    // both add the same source post. One gets the row; the other gets null.
    const results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at, poster_key, media_metadata, source, source_post_id, source_shortcode, source_url, source_position, published_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'instagram', ?, ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM ai_character_posts WHERE character_id=? AND source='instagram' AND (source_post_id=? OR source_shortcode=?))
          AND NOT EXISTS (SELECT 1 FROM ai_character_scheduled_posts WHERE character_id=? AND source='instagram' AND (source_post_id=? OR source_shortcode=?))`).bind(
        postId, character.id, caption, keys[0], JSON.stringify(keys), isVideo ? 'video' : 'image', createdAt,
        posterKey ?? null, metadata, post.sourcePostId, post.shortcode, post.url, Number(post.position) || 0, post.publishedAt,
        character.id, post.sourcePostId, shortcode, character.id, post.sourcePostId, shortcode),
      env.DB.prepare(`INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, media_type, caption, created_at, hide_from_feed)
        SELECT ?, ?, ?, ?, ?, ?, ?, 0
        WHERE EXISTS (SELECT 1 FROM ai_character_posts WHERE id=?)
          AND EXISTS (SELECT 1 FROM ai_characters WHERE id=? AND active=1)`).bind(
        postId, character.id, keys[0], posterKey ?? null, isVideo ? 'video' : 'image', caption || null, createdAt, postId, character.id),
      ...tags.statements,
    ]);
    return changes(results?.[0]) > 0 ? postId : null;
  };
  if (post.isCarousel) {
    if (post.hasVideoChildren) return unavailability('carousel', 'carousel_contains_video_unsupported');
    const slides = [...new Set(post.images)].slice(0, 10);
    if (slides.length < 2) return unavailability('carousel', 'carousel_slides_unavailable');
    try {
      // Download all slides in parallel, then keep their carousel order.
      const keys = await Promise.all(slides.map(async (imageUrl, index) => {
        const media = await downloadMedia([imageUrl], 'image', options.deadline);
        if (!media) throw new Error('slide download failed');
        const key = `ai-character/imported/${character.id}/instagram/${shortcode}/${index}-${crypto.randomUUID()}`;
        await env.FILES.put(key, media.bytes, { httpMetadata: { contentType: media.type } });
        stored.push(key);
        return key;
      }));
      const postId = await insert(keys, false, null);
      if (!postId) {
        await cleanup();
        return { status: 'already' };
      }
      return { status: 'imported', kind: 'carousel', slides: keys.length };
    } catch {
      await cleanup();
      return { status: 'failed', kind: 'carousel', reason: 'carousel_media_download_failed', shortcode, url: post.url };
    }
  }
  if (post.isVideo) {
    const kind = post.isReel ? 'reel' : 'video';
    if (!post.videoUrl) return unavailability(kind, 'video_file_unavailable');
    try {
      const [encodedVideo, poster] = await Promise.all([
        transcodeInstagramVideoToMp4(env, post.videoUrl, options.deadline),
        downloadMedia(post.images, 'image', options.deadline),
      ]);
      // Fail closed: only Stream's encoded MP4 is stored. The raw Instagram
      // download is never saved under an .mp4 name, and a missing or invalid
      // poster stops the import instead of creating a broken post.
      if (!encodedVideo) throw new Error('Cloudflare Stream did not return an MP4.');
      if (!poster || !isImageBytes(poster.bytes)) throw new Error('Instagram poster image is missing or invalid.');
      const video = encodedVideo;
      const videoKey = `ai-character/imported/${character.id}/instagram/${shortcode}/${crypto.randomUUID()}.mp4`;
      await env.FILES.put(videoKey, video.bytes, { httpMetadata: { contentType: video.type } });
      stored.push(videoKey);
      let posterKey = null;
      if (poster) {
        posterKey = `ai-character/imported/${character.id}/instagram/${shortcode}/${crypto.randomUUID()}-poster`;
        await env.FILES.put(posterKey, poster.bytes, { httpMetadata: { contentType: poster.type } });
        stored.push(posterKey);
      }
      const postId = await insert([videoKey], true, posterKey);
      if (!postId) {
        await cleanup();
        return { status: 'already' };
      }
      return { status: 'imported', kind };
    } catch (error) {
      console.error('Instagram video import failed', String(error?.message ?? error));
      await cleanup();
      return { status: 'failed', kind, reason: 'video_media_download_failed', shortcode, url: post.url };
    }
  }
  try {
    const media = await downloadMedia(post.images, 'image', options.deadline);
    if (!media) return unavailability('photo', 'photo_media_unavailable');
    const key = `ai-character/imported/${character.id}/instagram/${shortcode}/${crypto.randomUUID()}`;
    await env.FILES.put(key, media.bytes, { httpMetadata: { contentType: media.type } });
    stored.push(key);
    const postId = await insert([key], false, null);
    if (!postId) {
      await cleanup();
      return { status: 'already' };
    }
    return { status: 'imported', kind: 'photo' };
  } catch {
    await cleanup();
    return { status: 'failed', kind: 'photo', reason: 'photo_media_download_failed', shortcode, url: post.url };
  }
}

const INITIAL_LIMIT = 30;

function syncMinutes(env) {
  const value = Number(env.INSTAGRAM_SYNC_INTERVAL_MINUTES);
  return Number.isFinite(value) && value >= 5 ? value : INSTAGRAM_SYNC_INTERVAL_MINUTES;
}

function sourceDate(...values) {
  for (const value of values) {
    if (!value) continue;
    const n = Number(value);
    const ms = Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(value);
    if (Number.isFinite(new Date(ms).getTime())) return new Date(ms).toISOString();
  }
  return null;
}

async function instagramBoundary(env, id) {
  const state = await env.DB.prepare(`SELECT instagram_watermark, instagram_last_synced_at FROM ai_characters WHERE id=?`).bind(id).first();
  const latest = await env.DB.prepare(`SELECT MAX(at) AS latest FROM (
    SELECT COALESCE(published_at,created_at) AS at FROM ai_character_posts WHERE character_id=? AND source='instagram'
    UNION ALL
    SELECT source_published_at AS at FROM ai_character_scheduled_posts
      WHERE character_id=? AND source='instagram' AND status='pending' AND source_published_at IS NOT NULL
  )`).bind(id, id).first();
  return sourceDate(state.instagram_watermark, latest?.latest, state.instagram_last_synced_at);
}

// Freeze a single combined window before downloading any files. Provider
// order breaks ties and supplies the recommendation order for undated rows.
async function instagramWindow(env, username, first, boundary, maxPages, HttpError, deadline) {
  const rows = new Map();
  const tokens = new Set();
  let page = first;
  let pages = 0;
  do {
    pages++;
    for (const raw of page.posts) {
      const key = String(raw.shortcode ?? raw.shortCode ?? raw.id ?? '').trim();
      if (key && !rows.has(key)) rows.set(key, raw);
    }
    if (boundary || rows.size >= INITIAL_LIMIT || !page.next || !page.posts.length ||
        tokens.has(page.next) || pages >= maxPages || deadline?.aborted) break;
    tokens.add(page.next);
    try {
      page = await serpApiPage(env, username, page.next, HttpError, deadline);
    } catch {
      // Keep the pages already fetched instead of failing the whole import.
      break;
    }
  } while (true);
  const date = (raw) => sourceDate(raw.taken_at, raw.timestamp) || '';
  const posts = [...rows.values()].sort((a,b) => date(b).localeCompare(date(a)))
    .slice(0, INITIAL_LIMIT);
  return { posts, pages };
}

async function finishInstagramSync(env, id, username, boundary, imported, timestamp) {
  const latest = await env.DB.prepare(`SELECT MAX(at) AS latest FROM (
    SELECT COALESCE(published_at,created_at) AS at FROM ai_character_posts WHERE character_id=? AND source='instagram'
    UNION ALL
    SELECT source_published_at AS at FROM ai_character_scheduled_posts
      WHERE character_id=? AND source='instagram' AND status='pending' AND source_published_at IS NOT NULL
  )`).bind(id, id).first();
  const watermark = sourceDate(latest?.latest) || boundary || timestamp;
  await env.DB.prepare(`UPDATE ai_characters SET instagram_checked_at=?, instagram_last_synced_at=?,
    instagram_last_error=NULL, instagram_new_count=?, instagram_initial_count=COALESCE(instagram_initial_count,?),
    instagram_watermark=MAX(COALESCE(instagram_watermark,''),?,?)
    WHERE id=? AND instagram_username=?`).bind(timestamp,timestamp,imported,boundary ? null : imported,
      boundary || '',watermark,id,username).run();
}

export async function syncConnectedAiCharacterInstagram(env, character, timestamp = new Date().toISOString(), HttpError = InstagramImportError) {
  const username = String(character?.instagram_username ?? '').trim().toLowerCase();
  if (!username) throw new HttpError(409, 'character_conflict', 'Connect this character to an Instagram profile first.');
  const summary = { characterId: character.id, username, imported: 0, skipped: 0, failed: 0 };
  // Claim the per-character sync lock in one conditional UPDATE. A second
  // sync for the same character finds the lock held and does no provider call
  // or import. The lock is released in `finally`, and expires on its own if
  // this Worker stops.
  const lockToken = crypto.randomUUID();
  const lockBase = Number.isFinite(Date.parse(timestamp)) ? Date.parse(timestamp) : Date.now();
  const lockUntil = new Date(lockBase + AI_INSTAGRAM_SYNC_LOCK_MS).toISOString();
  const claim = await env.DB.prepare(`UPDATE ai_characters SET instagram_sync_lock=?, instagram_sync_lock_until=?
    WHERE id=? AND NOT EXISTS (SELECT 1 FROM ai_character_import_jobs j WHERE j.character_id=ai_characters.id
      AND j.status='running' AND datetime(j.updated_at)>datetime(?, '-15 minutes'))
    AND (instagram_sync_lock_until IS NULL OR instagram_sync_lock_until <= ?)`)
    .bind(lockToken, lockUntil, character.id, timestamp, timestamp).run();
  if (changes(claim) === 0) return { ...summary, alreadyRunning: true };
  try {
    const first = await serpApiPage(env, username, null, HttpError);
    const boundary = await instagramBoundary(env, character.id);
    const window = await instagramWindow(env, username, first, boundary, 30, HttpError);
    const prior = await socialAll(env, `SELECT shortcode FROM ai_character_instagram_seen WHERE character_id=? AND status IN ('imported','unavailable')
      UNION SELECT source_post_id AS shortcode FROM ai_character_posts WHERE character_id=? AND source='instagram' AND source_post_id IS NOT NULL
      UNION SELECT source_shortcode AS shortcode FROM ai_character_posts WHERE character_id=? AND source='instagram' AND source_shortcode IS NOT NULL
      UNION SELECT source_post_id AS shortcode FROM ai_character_scheduled_posts WHERE character_id=? AND source='instagram' AND source_post_id IS NOT NULL
      UNION SELECT source_shortcode AS shortcode FROM ai_character_scheduled_posts WHERE character_id=? AND source='instagram' AND source_shortcode IS NOT NULL`, character.id, character.id, character.id, character.id, character.id);
    const seen = new Set(prior.map((row) => String(row.shortcode)));
    const fresh = [];
    const queued = new Set();
    for (const raw of window.posts) {
      const date = sourceDate(raw.taken_at, raw.timestamp);
      if (boundary && date && date <= boundary) continue;
      const shortcode = String(raw?.shortcode ?? raw?.shortCode ?? raw?.id ?? '').trim();
      if (!shortcode || seen.has(shortcode) || queued.has(shortcode)) continue;
      queued.add(shortcode);
      fresh.push(raw);
    }
    const apifyByShortcode = new Map();
    let apifyFailed = false;
    if (fresh.length) {
      let items = ['apify', 'gallery-dl', 'instaloader', 'brightdata'].includes(first.provider) && Array.isArray(first.mediaItems) && first.mediaItems.length ? first.mediaItems : null;
      if (!items && String(env.APIFY_TOKEN ?? '').trim()) {
        try { items = await apifyPosts(env, username, 30); }
        catch { apifyFailed = true; }
      }
      if ((!Array.isArray(items) || !items.length) && String(env.GALLERY_DL_URL ?? '').trim() && String(env.GALLERY_DL_TOKEN ?? '').trim()) {
        try {
          const fallback = await galleryDlPosts(env, username, 30);
          if (Array.isArray(fallback) && fallback.length) items = fallback;
        } catch { apifyFailed = true; }
      }
      if ((!Array.isArray(items) || !items.length) && String(env.BRIGHTDATA_API_KEY ?? '').trim()) {
        try {
          const fallback = await brightDataInstagramPage(env, username);
          if (Array.isArray(fallback.mediaItems) && fallback.mediaItems.length) items = fallback.mediaItems;
        } catch { apifyFailed = true; }
      }
      if (Array.isArray(items)) {
        for (const item of items) {
          const key = String(item?.shortCode ?? item?.shortcode ?? '');
          if (key) apifyByShortcode.set(key, item);
        }
      }
    }
    const markSeen = (shortcode, status) => socialTryRun(env,
      'INSERT OR REPLACE INTO ai_character_instagram_seen (character_id, shortcode, status, created_at) VALUES (?, ?, ?, ?)',
      character.id, shortcode, status, timestamp);
    for (const [index, raw] of fresh.entries()) {
      const shortcode = String(raw?.shortcode ?? raw?.shortCode ?? raw?.id ?? '').trim();
      let outcome;
      try {
        const normalized = normalizeInstagramPost(raw, apifyByShortcode.get(shortcode), index);
        if (boundary && (!normalized.publishedAt || normalized.publishedAt <= boundary)) continue;
        outcome = await importInstagramPost(env, character, normalized, timestamp, { schedule: true });
      } catch {
        outcome = { status: 'failed', shortcode };
      }
      if (outcome.status === 'imported') {
        summary.imported += 1;
        await markSeen(shortcode, 'imported');
      } else if (outcome.status === 'already') {
        await markSeen(shortcode, 'imported');
      } else if (outcome.status === 'unavailable') {
        summary.skipped += 1;
        // A missing Apify answer is temporary: retry these posts on the next check.
        const needsApify = ['video_file_unavailable', 'carousel_slides_unavailable', 'carousel_contains_video_unsupported'].includes(outcome.reason);
        if (!(apifyFailed && needsApify)) await markSeen(shortcode, 'unavailable');
      } else {
        summary.failed += 1;
      }
    }
    // Auto-disconnect if no new posts imported (prevents blocking from stale sessions)
    if (summary.imported === 0) {
      await socialTryRun(env,
        'UPDATE ai_characters SET instagram_username=NULL, instagram_connected_at=NULL,
          instagram_last_synced_at=NULL, instagram_last_error=NULL, instagram_auto_sync=0 WHERE id=?',
        character.id);
    }
    await finishInstagramSync(env, character.id, username, boundary, summary.imported, timestamp);
    return summary;
  } catch (error) {
    const message = String(error?.message ?? error).slice(0, 300);
    await socialTryRun(env, 'UPDATE ai_characters SET instagram_checked_at=?, instagram_last_error=? WHERE id=? AND instagram_username=?',
      timestamp, message, character.id, username);
    throw error;
  } finally {
    await socialTryRun(env, 'UPDATE ai_characters SET instagram_sync_lock=NULL, instagram_sync_lock_until=NULL WHERE id=? AND instagram_sync_lock=?',
      character.id, lockToken);
  }
}

/**
 * Cron entry: check connected Instagram profiles that are due. The default
 * check interval is 15 minutes (env INSTAGRAM_SYNC_INTERVAL_MINUTES, 5 or
 * more), and at most two profiles per five-minute tick go first so a large
 * list of characters spreads its provider calls.
 */
export async function syncConnectedAiCharacters(env, timestamp = new Date().toISOString(), HttpError = InstagramImportError, options = {}) {
  const configured = Number(options.intervalMinutes ?? syncMinutes(env));
  const intervalMinutes = Number.isFinite(configured) && configured >= 5 ? configured : INSTAGRAM_SYNC_INTERVAL_MINUTES;
  const cutoff = new Date(Date.parse(timestamp) - intervalMinutes * 60 * 1000).toISOString();
  const limit = Math.max(1, Math.min(5, Math.floor(Number(options.limit ?? 2)) || 2));
  const due = await socialAll(env, `SELECT id, handle, name, bio, instagram_username FROM ai_characters
    WHERE active=1 AND instagram_auto_sync=1 AND COALESCE(TRIM(instagram_username), '') != ''
      AND (instagram_checked_at IS NULL OR instagram_checked_at <= ?)
    ORDER BY COALESCE(instagram_checked_at, '') ASC, id ASC LIMIT ?`, cutoff, limit);
  const summary = { checked: 0, imported: 0, failed: 0 };
  for (const character of due) {
    try {
      const result = await syncConnectedAiCharacterInstagram(env, character, timestamp, HttpError);
      // Another sync for this character is still running: leave it for the next tick.
      if (result.alreadyRunning) continue;
      summary.checked += 1;
      summary.imported += result.imported;
    } catch {
      summary.failed += 1;
    }
  }
  return summary;
}

/* Picture stories pick a track from the app music catalogue. Video stories
 * keep their own original sound and never get added catalogue music. */
const AI_STORY_MUSIC_BASES = [
  'https://discoveryprovider.audius.co/v1',
  'https://api.audius.co/v1',
];
const AI_STORY_MUSIC_TTL_MS = 10 * 60 * 1000;
let aiStoryMusicCache = { at: 0, tracks: [] };

async function aiStoryMusicCatalog(env) {
  const at = Date.now();
  if (aiStoryMusicCache.tracks.length && at - aiStoryMusicCache.at < AI_STORY_MUSIC_TTL_MS) {
    return aiStoryMusicCache.tracks;
  }
  const tracks = [];
  const seen = new Set();
  const add = (track) => {
    if (!track?.id || !track.title || seen.has(track.id)) return;
    seen.add(track.id);
    tracks.push(track);
  };
  const attempts = [];
  if (env.AUDIUS_API_KEY) attempts.push({ base: 'https://api.audius.co/v1', key: env.AUDIUS_API_KEY, appName: false });
  for (const base of AI_STORY_MUSIC_BASES) attempts.push({ base, key: '', appName: true });
  for (const attempt of attempts) {
    if (tracks.length) break;
    try {
      const url = new URL(`${attempt.base}/tracks/trending`);
      if (attempt.appName) url.searchParams.set('app_name', 'esogram');
      url.searchParams.set('limit', '30');
      const response = await fetch(url.toString(), {
        headers: { Accept: 'application/json', ...(attempt.key ? { 'x-api-key': attempt.key } : {}) },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        await response.body?.cancel?.().catch(() => {});
        continue;
      }
      const payload = await response.json().catch(() => null);
      const list = Array.isArray(payload?.data) ? payload.data : [];
      for (const track of list) {
        const id = String(track?.id ?? '').trim();
        const title = String(track?.title ?? '').trim();
        const duration = Number(track?.duration ?? 0);
        if (!/^[A-Za-z0-9-]{1,64}$/.test(id) || !title || !(duration > 5)) continue;
        const artwork = track?.artwork ?? {};
        const avatar = track?.user?.profile_picture ?? {};
        add({
          id,
          title,
          artist: String(track?.user?.name ?? track?.user?.handle ?? 'Audius').trim() || 'Audius',
          duration,
          coverUrl: artwork['480x480'] ?? artwork['150x150'] ?? avatar['480x480'] ?? avatar['150x150'] ?? null,
        });
      }
    } catch { /* Try the next catalogue source. */ }
  }
  if (!tracks.length) {
    // Without Audius, use named original sounds from the AI music catalogue.
    try {
      const rows = await socialAll(env, `SELECT p.id, p.audio_title, p.audio_artist, p.duration_ms, u.username
        FROM posts p JOIN users u ON u.id=p.user_id
        WHERE p.deleted_at IS NULL AND p.media_type='video' AND COALESCE(u.is_ai,0)=1
          AND COALESCE(p.moderation_status,'approved')='approved'
          AND COALESCE(p.audience,'EVERYONE')='EVERYONE'
          AND (COALESCE(p.audio_track_id,'')='' OR p.audio_track_id LIKE 'audio-original-%')
        ORDER BY p.created_at DESC LIMIT 25`);
      for (const row of rows) {
        const title = String(row.audio_title ?? '').trim();
        if (!title || /^original audio$/i.test(title)) continue;
        add({
          id: `audio-original-${row.id}`,
          title,
          artist: String(row.audio_artist ?? row.username ?? 'AI character').trim() || 'AI character',
          duration: Math.max(8, Math.round(Number(row.duration_ms ?? 0) / 1000) || 15),
          coverUrl: null,
        });
      }
    } catch { /* No music is available. */ }
  }
  if (tracks.length) aiStoryMusicCache = { at, tracks };
  return tracks;
}

function pickAiStoryMusic(tracks, seed) {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  const track = tracks[textSeed(seed) % tracks.length];
  if (!track?.id || !track.title) return null;
  return {
    id: String(track.id),
    title: String(track.title),
    artist: String(track.artist || 'Audio'),
    coverUrl: track.coverUrl ?? null,
    startAt: 0,
    // A picture story is one 5 second slide; play at most 15 seconds.
    duration: Math.max(1, Math.min(15, Math.floor(Number(track.duration) || 15))),
  };
}

/**
 * Give each active character a fresh story at most once in a rolling 2-day
 * window. The story reuses the character's own reel video, or a picture when
 * the character has no video. Picture stories get a track from the music
 * catalogue; video stories keep their original sound. Stories expire after
 * 24 hours, like normal stories.
 */
export async function refreshAiCharacterStories(env, timestamp = new Date().toISOString()) {
  const nowMs = Date.parse(timestamp);
  const summary = { created: 0, skipped: 0, live: 0, fallback: 0 };
  const storyMusicTracks = await aiStoryMusicCatalog(env).catch(() => []);
  const liveCharacters = new Set();

  // First sync live 24h Instagram stories for up to 2 due active characters.
  const service = String(env.GALLERY_DL_URL ?? '').trim();
  const token = String(env.GALLERY_DL_TOKEN ?? '').trim();
  if (service && token) {
    const dueCutoff = new Date(nowMs - syncMinutes(env) * 60 * 1000).toISOString();
    // At most one story per character in a rolling 2-day window.
    const spacingCutoff = new Date(nowMs - AI_CHARACTER_STORY_SPACING_MS).toISOString();
    const due = await socialAll(env, `SELECT id, instagram_username FROM ai_characters c
      WHERE c.active=1 AND COALESCE(TRIM(c.instagram_username), '') != ''
        AND (c.instagram_stories_checked_at IS NULL OR c.instagram_stories_checked_at <= ?)
        AND NOT EXISTS (SELECT 1 FROM stories s WHERE s.user_id=c.id AND s.created_at > ?)
      ORDER BY COALESCE(c.instagram_stories_checked_at, '') ASC, c.id ASC LIMIT 2`, dueCutoff, spacingCutoff);
    const storyClaimed = new Set();
    for (const character of due) {
      if (storyClaimed.has(character.id)) continue;
      const username = String(character.instagram_username ?? '').trim().replace(/^@+/, '').toLowerCase();
      if (!username) continue;
      try {
        const stories = await galleryDlStories(env, username, 25, instagramTimeout(55000));
        if (!Array.isArray(stories)) throw new Error('gallery-dl stories service returned an invalid story list.');
        // Stories join the normal users table; make sure the character has a row.
        await socialTryRun(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
          SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE id=? AND active=1`, character.id);
        let createdHere = 0;
        for (const story of stories) {
          try {
            const storyId = String(story?.storyId ?? story?.mediaId ?? story?.shortcode ?? story?.id ?? '').trim();
            if (!storyId) continue;
            const exists = await socialOne(env, `SELECT id FROM stories
              WHERE user_id=? AND source='instagram' AND source_story_id=? LIMIT 1`, character.id, storyId);
            if (exists) continue;
            const takenAt = sourceDate(story?.takenAt, story?.taken_at, story?.timestamp, story?.date);
            const expiresRaw = sourceDate(story?.expiresAt, story?.expires_at);
            const createdAt = takenAt && Date.parse(takenAt) <= nowMs ? takenAt : timestamp;
            const expiresAt = expiresRaw ?? new Date(Date.parse(createdAt) + AI_CHARACTER_STORY_LIFETIME_MS).toISOString();
            if (Date.parse(expiresAt) <= nowMs) continue;
            const videoUrl = story?.videoUrl ?? story?.video_url ?? null;
            const isVideo = String(story?.mediaType ?? story?.media_type ?? '').toUpperCase() === 'VIDEO' || Boolean(videoUrl);
            let media = null;
            let poster = null;
            if (isVideo) {
              if (!videoUrl) continue;
              // Compress with Cloudflare Stream first, like Instagram does.
              // The raw file is only a fallback when Stream is not available.
              try {
                media = await transcodeInstagramVideoToMp4(env, videoUrl, instagramTimeout(45000));
              } catch {
                media = null;
              }
              if (!media) media = await downloadMedia([videoUrl], 'video', instagramTimeout(45000));
              if (!media || !(media.bytes?.byteLength >= 1024) || media.bytes.byteLength > MAX_IMPORT_VIDEO_BYTES) continue;
              poster = await downloadMedia([story?.posterUrl, story?.poster_url, story?.thumbnailUrl, story?.thumbnail_url,
                story?.imageUrl, story?.image_url].filter(Boolean), 'image', instagramTimeout(20000));
              if (poster && !(poster.bytes?.byteLength >= 512)) poster = null;
            } else {
              media = await downloadMedia([story?.imageUrl, story?.image_url, story?.displayUrl, story?.display_url,
                story?.posterUrl, story?.thumbnailUrl].filter(Boolean), 'image', instagramTimeout(30000));
              if (!media || !(media.bytes?.byteLength >= 1024)) continue;
            }
            if (!media) continue;
            const safeId = storyId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || crypto.randomUUID();
            const base = `ai-character/stories/${character.id}/instagram/${safeId}-${crypto.randomUUID()}`;
            const mediaKey = isVideo ? `${base}.mp4` : base;
            let posterKey = null;
            const discard = async () => {
              await env.FILES.delete?.(mediaKey).catch?.(() => {});
              if (posterKey) await env.FILES.delete?.(posterKey).catch?.(() => {});
            };
            try {
              await env.FILES.put(mediaKey, media.bytes, { httpMetadata: { contentType: media.type } });
              if (poster) {
                posterKey = `${base}-poster`;
                await env.FILES.put(posterKey, poster.bytes, { httpMetadata: { contentType: poster.type } });
              }
            } catch {
              posterKey = null;
              await discard();
              continue;
            }
            const storyMusic = isVideo ? null : pickAiStoryMusic(storyMusicTracks, `${character.id}|${storyId}`);
            const inserted = storyMusic
              ? await socialTryRun(env, `INSERT INTO stories
                (id, user_id, media_key, media_type, poster_key, duration, caption, created_at, expires_at, moderation_status,
                 save_to_archive, audience, source, source_story_id,
                 music_track_id, music_start_at, music_duration, music_title, music_artist, music_cover_url)
                SELECT ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'approved', 0, 'EVERYONE', 'instagram', ?, ?, ?, ?, ?, ?, ?
                WHERE EXISTS (SELECT 1 FROM users WHERE id=?)
                  AND NOT EXISTS (SELECT 1 FROM stories WHERE user_id=? AND source='instagram' AND source_story_id=?)`,
              crypto.randomUUID(), character.id, mediaKey, isVideo ? 'VIDEO' : 'IMAGE', posterKey, isVideo ? 15 : 5,
              createdAt, expiresAt, storyId, storyMusic.id, storyMusic.startAt, storyMusic.duration,
              storyMusic.title, storyMusic.artist, storyMusic.coverUrl, character.id, character.id, storyId)
              : await socialTryRun(env, `INSERT INTO stories
                (id, user_id, media_key, media_type, poster_key, duration, caption, created_at, expires_at, moderation_status,
                 save_to_archive, audience, source, source_story_id)
                SELECT ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'approved', 0, 'EVERYONE', 'instagram', ?
                WHERE EXISTS (SELECT 1 FROM users WHERE id=?)
                  AND NOT EXISTS (SELECT 1 FROM stories WHERE user_id=? AND source='instagram' AND source_story_id=?)`,
              crypto.randomUUID(), character.id, mediaKey, isVideo ? 'VIDEO' : 'IMAGE', posterKey, isVideo ? 15 : 5,
              createdAt, expiresAt, storyId, character.id, character.id, storyId);
            if (changes(inserted) > 0) {
              createdHere += 1;
              summary.created += 1;
              summary.live += 1;
            } else {
              await discard();
            }
          } catch {
            summary.skipped += 1;
          }
        }
        if (createdHere > 0) {
          storyClaimed.add(character.id);
          liveCharacters.add(character.id);
        }
        await socialTryRun(env, `UPDATE ai_characters SET instagram_stories_checked_at=?, instagram_stories_last_error=NULL WHERE id=?`,
          timestamp, character.id);
      } catch (error) {
        await socialTryRun(env, `UPDATE ai_characters SET instagram_stories_checked_at=?, instagram_stories_last_error=? WHERE id=?`,
          timestamp, String(error?.message ?? error).slice(0, 300), character.id);
      }
    }
  }

  // Fallback: give each active character a fresh story from a recent
  // character post, but only when no live Instagram story was added and the
  // character has no story in the last 2 days.
  const characters = await socialAll(env, `SELECT c.id, c.story_post_id,
      (SELECT MAX(s.created_at) FROM stories s WHERE s.user_id=c.id) AS last_story_at
    FROM ai_characters c WHERE c.active=1 ORDER BY c.id`);
  for (const character of characters) {
    if (liveCharacters.has(character.id)) continue;
    try {
      const last = character.last_story_at ? Date.parse(character.last_story_at) : NaN;
      // At most one story per character in a rolling 2-day window.
      if (Number.isFinite(last) && nowMs - last < AI_CHARACTER_STORY_SPACING_MS) {
        summary.skipped += 1;
        continue;
      }
      const posts = await socialAll(env, `SELECT id, body, media_key, media_keys, poster_key, media_type, created_at
        FROM ai_character_posts WHERE character_id=? AND COALESCE(media_key, '') != '' AND media_type IN ('image','video')
        ORDER BY created_at DESC, id DESC LIMIT 20`, character.id);
      // A story uses one of the character's own reel videos; a picture only
      // when the character has no video posts.
      const videoPosts = posts.filter((post) => post.media_type === 'video');
      const candidates = (videoPosts.length ? videoPosts : posts).map((post) => ({ ...post, key: storedKeys(post)[0] ?? '' })).filter((post) => post.key);
      if (!candidates.length) {
        summary.skipped += 1;
        continue;
      }
      let pick = candidates[0];
      const lastIndex = candidates.findIndex((post) => post.id === character.story_post_id);
      if (lastIndex >= 0) {
        const lastUsed = candidates[lastIndex];
        if (candidates[0].id === lastUsed.id) {
          pick = candidates[1] ?? candidates[0];
        } else if (Date.parse(candidates[0].created_at) <= Date.parse(lastUsed.created_at)) {
          pick = candidates[(lastIndex + 1) % candidates.length];
        }
      }
      // Validate the actual R2 object, not just its database key. A stale,
      // empty or malformed object must never be published as a black Story.
      const orderedCandidates = [pick, ...candidates.filter((post) => post.id !== pick.id)];
      let usablePick = null;
      for (const candidate of orderedCandidates) {
        if (await storedStoryMediaIsUsable(env, candidate.key, candidate.media_type === 'video' ? 'VIDEO' : 'IMAGE')) {
          usablePick = candidate;
          break;
        }
      }
      if (!usablePick) {
        summary.skipped += 1;
        continue;
      }
      pick = usablePick;
      // Stories join the normal users table; make sure the character has a row.
      await socialTryRun(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
        SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE id=? AND active=1`, character.id);
      const mediaType = pick.media_type === 'video' ? 'VIDEO' : 'IMAGE';
      // Copy the post media to a separate Story key. Reusing the post key let
      // the 24h Story cleanup delete the post's cover photo from R2.
      let storyKey = null;
      try {
        storyKey = await copyStoryPostMedia(env, character.id, pick.key, mediaType);
      } catch { storyKey = null; }
      if (!storyKey) {
        summary.skipped += 1;
        continue;
      }
      let storyPosterKey = null;
      if (pick.poster_key) {
        try {
          storyPosterKey = await copyStoryPostMedia(env, character.id, pick.poster_key, 'IMAGE', true);
        } catch { storyPosterKey = null; }
      }
      // Never copy post captions onto character stories. Picture stories get
      // catalogue music; video stories keep their original sound.
      const expiresAt = new Date(nowMs + AI_CHARACTER_STORY_LIFETIME_MS).toISOString();
      const storyMusic = mediaType === 'IMAGE' ? pickAiStoryMusic(storyMusicTracks, `${character.id}|${pick.id}`) : null;
      const result = storyMusic
        ? await socialTryRun(env, `INSERT INTO stories (id, user_id, media_key, media_type, poster_key, duration, caption, created_at, expires_at, moderation_status, save_to_archive, audience, music_track_id, music_start_at, music_duration, music_title, music_artist, music_cover_url)
          SELECT ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'approved', 0, 'EVERYONE', ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id=?)`,
        crypto.randomUUID(), character.id, storyKey, mediaType, storyPosterKey, mediaType === 'VIDEO' ? 15 : 5, timestamp, expiresAt,
        storyMusic.id, storyMusic.startAt, storyMusic.duration, storyMusic.title, storyMusic.artist, storyMusic.coverUrl, character.id)
        : await socialTryRun(env, `INSERT INTO stories (id, user_id, media_key, media_type, poster_key, duration, caption, created_at, expires_at, moderation_status, save_to_archive, audience)
          SELECT ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'approved', 0, 'EVERYONE' WHERE EXISTS (SELECT 1 FROM users WHERE id=?)`,
        crypto.randomUUID(), character.id, storyKey, mediaType, storyPosterKey, mediaType === 'VIDEO' ? 15 : 5, timestamp, expiresAt, character.id);
      if (changes(result) > 0) {
        await socialTryRun(env, 'UPDATE ai_characters SET story_post_id=? WHERE id=?', pick.id, character.id);
        summary.created += 1;
        summary.fallback += 1;
      } else {
        summary.skipped += 1;
      }
    } catch {
      summary.skipped += 1;
    }
  }
  // Give existing live AI picture stories a catalogue track now, so the music
  // change applies before their 24h lifetime ends. AI video stories stay silent
  // of added music and keep their original sound.
  if (storyMusicTracks.length) {
    try {
      const liveImages = await socialAll(env, `SELECT s.id, s.user_id FROM stories s
        JOIN ai_characters c ON c.id=s.user_id
        WHERE s.media_type='IMAGE' AND s.expires_at>?
          AND (s.music_track_id IS NULL OR s.music_track_id='')
        ORDER BY s.created_at DESC LIMIT 100`, timestamp);
      for (const row of liveImages) {
        const music = pickAiStoryMusic(storyMusicTracks, `${row.user_id}|${row.id}`);
        if (!music) continue;
        await socialTryRun(env, `UPDATE stories
          SET music_track_id=?, music_start_at=?, music_duration=?, music_title=?, music_artist=?, music_cover_url=?
          WHERE id=? AND user_id=? AND media_type='IMAGE' AND (music_track_id IS NULL OR music_track_id='')`,
        music.id, music.startAt, music.duration, music.title, music.artist, music.coverUrl, row.id, row.user_id);
      }
    } catch { /* The next tick retries the picture story music backfill. */ }
  }
  return summary;
}

/** Upgrade databases created before photo support without hiding migration errors. */
export async function ensureAiCharacterPhotoColumns(env, knownColumns = new Map()) {
  for (const sql of [
    'ALTER TABLE ai_characters ADD COLUMN avatar_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN media_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN media_keys TEXT',
    "ALTER TABLE ai_character_posts ADD COLUMN media_type TEXT NOT NULL DEFAULT 'image'",
    'ALTER TABLE ai_character_posts ADD COLUMN poster_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN thumb_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN preview_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN low_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN thumb_keys TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN preview_keys TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN media_metadata TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN poster_key TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN thumb_key TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN preview_key TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN low_key TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN thumb_keys TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN preview_keys TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN media_metadata TEXT',
    'ALTER TABLE posts ADD COLUMN low_key TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN source TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN source_post_id TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN source_shortcode TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN source_url TEXT',
    'ALTER TABLE ai_character_posts ADD COLUMN source_position INTEGER',
    'ALTER TABLE ai_character_posts ADD COLUMN published_at TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN audio_track_id TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN audio_title TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN audio_artist TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN source TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN source_post_id TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN source_shortcode TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN source_url TEXT',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN source_position INTEGER',
    'ALTER TABLE ai_character_scheduled_posts ADD COLUMN source_published_at TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_username TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_connected_at TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_checked_at TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_last_synced_at TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_last_error TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_auto_sync INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE ai_characters ADD COLUMN story_post_id TEXT',
    'ALTER TABLE ai_characters ADD COLUMN ai_auto_follow INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE ai_characters ADD COLUMN instagram_watermark TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_initial_count INTEGER',
    'ALTER TABLE ai_characters ADD COLUMN instagram_new_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE ai_characters ADD COLUMN instagram_sync_lock TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_sync_lock_until TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_checked_at TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_next_at TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_last_status TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_last_error TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_last_new INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_fail_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_removed_pre2026 INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_lock TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_highlights_lock_until TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_stories_checked_at TEXT',
    'ALTER TABLE ai_characters ADD COLUMN instagram_stories_last_error TEXT',
    'ALTER TABLE stories ADD COLUMN source TEXT',
    'ALTER TABLE stories ADD COLUMN source_story_id TEXT',
    'ALTER TABLE story_highlights ADD COLUMN instagram_highlight_id TEXT',
    'ALTER TABLE story_highlights ADD COLUMN instagram_username TEXT',
    'ALTER TABLE story_highlights ADD COLUMN source TEXT',
    'ALTER TABLE story_highlights ADD COLUMN source_position INTEGER',
    'ALTER TABLE story_highlights ADD COLUMN paused INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE story_highlights ADD COLUMN last_synced_at TEXT',
    'ALTER TABLE story_highlight_items ADD COLUMN instagram_item_id TEXT',
    'ALTER TABLE story_highlight_items ADD COLUMN source_date TEXT',
    'ALTER TABLE story_highlight_items ADD COLUMN source_position INTEGER',
    "ALTER TABLE story_highlight_items ADD COLUMN status TEXT NOT NULL DEFAULT 'active'",
    'ALTER TABLE users ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'",
    'ALTER TABLE ai_character_import_jobs ADD COLUMN max_pages INTEGER NOT NULL DEFAULT 100',
  ]) {
    const match = /^ALTER TABLE ([a-z_]+) ADD COLUMN ([a-z0-9_]+)/i.exec(sql);
    if (match && knownColumns.get(match[1])?.has(match[2])) continue;
    try {
      await env.DB.prepare(sql).run();
    } catch (error) {
      if (!/duplicate column name|no such table/i.test(String(error?.message ?? error))) throw error;
    }
  }
}

export function aiCharacterRoutes({ requireAdmin, requirePlatformAdmin = requireAdmin, adminEmail, currentUser = async () => null, all, one, run, json, HttpError, now, generateText, generateImage, inBackground = (_request, work) => { void work; } }) {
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
    if (videos.some((file) => file.size > MAX_IMPORT_VIDEO_BYTES)) throw new HttpError(413, 'video_too_large', 'Videos must be 80 MB or less.');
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
    if (!file.size || file.size > MAX_IMPORT_VIDEO_BYTES) throw new HttpError(413, 'invalid_video_size', 'Videos must be between 1 byte and 80 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const key = `${namespace}/${id()}/${id()}.mp4`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: file.type } });
    return key;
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
  // Media URLs use the CDN origin when the Worker has MEDIA_CDN_URL set, and
  // the Worker origin otherwise. `/media/<key>` serves the same R2 object.
  const mediaOrigin = (request, env) => String(env?.MEDIA_CDN_URL ?? '').trim().replace(/\/+$/, '') || new URL(request.url).origin;
  const fileUrl = (request, env, key) => (key ? `${mediaOrigin(request, env)}/media/${String(key).replace(/^\/+/, '')}` : null);
  const postUrl = async (request, post, env, liveItems = null) => {
    const { media_key, media_keys, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys, media_metadata, ...rest } = post;
    const live = liveItems ?? await liveAiMediaKeys(env, storedKeys({ media_key, media_keys }));
    const keys = live.map((item) => item.key);
    const origin = new URL(request.url).origin;
    const url = `${origin}/api/ai/character-media/post/${post.id}`;
    const isVideo = post.media_type === 'video';
    const posterKey = poster_key ?? null;
    const coverThumb = thumb_key || (isVideo ? posterKey : keys[0]) || null;
    const coverPreview = preview_key || (isVideo ? posterKey : null) || null;
    const thumbList = jsonKeyList(thumb_keys);
    const previewList = jsonKeyList(preview_keys);
    const thumbUrl = fileUrl(request, env, coverThumb);
    const previewUrl = fileUrl(request, env, coverPreview);
    const lowUrl = fileUrl(request, env, low_key);
    let metadata = null;
    if (media_metadata) {
      try { metadata = typeof media_metadata === 'string' ? JSON.parse(media_metadata) : media_metadata; } catch { metadata = null; }
    }
    return { ...rest, media_type: isVideo ? 'video' : 'image',
      media_url: keys.length ? url : null,
      media_urls: keys.map((_, index) => `${url}/${index}`),
      poster_url: posterKey && post.id ? `${origin}/api/ai/character-media/poster/${post.id}` : null,
      thumbnail_url: thumbUrl,
      thumb_url: thumbUrl,
      preview_url: previewUrl,
      low_url: lowUrl,
      thumb_urls: keys.map((key, position) => fileUrl(request, env, thumbList[live[position]?.index ?? position] || (isVideo ? posterKey : key))),
      preview_urls: keys.map((key, position) => fileUrl(request, env, previewList[live[position]?.index ?? position] || (isVideo ? posterKey : null))),
      qualities: isVideo
        ? [
            ...(keys[0] ? [{ quality: 'high', label: 'High', url: fileUrl(request, env, keys[0]), mime_type: 'video/mp4' }] : []),
            ...(low_key ? [{ quality: 'low', label: 'Low', url: lowUrl, mime_type: 'video/mp4' }] : []),
          ]
        : [],
      media_metadata: metadata };
  };
  const streamMedia = async (request, env, key, isVideo, cacheControl = 'private, max-age=3600', thumbnail = false) => {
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
    if (thumbnail && Number(object.size ?? 0) > 160 * 1024) {
      await object.body?.cancel?.();
      throw missing();
    }
    const headers = new Headers({ 'access-control-allow-origin': '*', 'cache-control': cacheControl, 'x-content-type-options': 'nosniff' });
    object.writeHttpMetadata(headers);
    if (thumbnail && !headers.get('content-type')?.startsWith('image/')) {
      await object.body?.cancel?.();
      throw missing();
    }
    if (new URL(request.url).pathname.startsWith('/api/admin/')) {
      headers.set('vary', 'Authorization, x-esogram-session, x-2fa-device');
    }
    headers.set('accept-ranges', 'bytes');
    if (isVideo) {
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
  };
  const folderLetter = `CASE WHEN UPPER(SUBSTR(TRIM(c.name),1,1)) GLOB '[A-Z]'
    THEN UPPER(SUBSTR(TRIM(c.name),1,1)) ELSE '#' END`;
  const publishedCount = '(SELECT COUNT(*) FROM ai_character_posts p WHERE p.character_id=c.id)';
  const directoryColumns = `c.id, c.name, c.handle, c.active, c.avatar_key, ${folderLetter} AS letter,
    ${publishedCount} AS post_count,
    (SELECT MAX(p.created_at) FROM ai_character_posts p WHERE p.character_id=c.id) AS last_post_at`;
  const managedMediaUrl = (kind, postId, variant) =>
    `/api/admin/ai-character-post-media/${kind}/${postId}/${variant}`;
  const folderCharacter = ({ avatar_key, ...row }) => ({
    ...row, avatar_url: avatar_key ? `/api/admin/ai-character-avatar/${row.id}` : null,
  });
  const thumbnailKey = (post) =>
    post.thumb_key || jsonKeyList(post.thumb_keys)[0] || (post.media_type === 'video' ? post.poster_key : post.media_key);
  const changed = (result) => Number(result.meta?.changes ?? 0) > 0;
  // An AI character is also a normal user row. The profile, follow, post and
  // comment screens then work without any AI-only branch.
  const createCharacterRow = async (env, character, key) => {
    if (adminEmail && !(await getAiFollowAdmin(env, adminEmail))) {
      throw conflict('The verified platform Admin must open AI Character Studio before you can create a character.');
    }
    const timestamp = now();
    const [created] = await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO ai_characters (id,handle,name,bio,avatar_key,created_at)
        SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM ai_characters)<50
          AND NOT EXISTS(SELECT 1 FROM users WHERE lower(username)=lower(?))`)
        .bind(character.id, character.handle, character.name, character.bio, key, timestamp, character.handle),
      env.DB.prepare(`INSERT INTO users (id,username,display_name,bio,avatar_key,is_ai,role,created_at)
        SELECT id,handle,name,bio,avatar_key,1,'user',created_at FROM ai_characters WHERE id=?`).bind(character.id),
      ...(adminEmail ? adminFollowStatements(env, timestamp, character.id).slice(2) : []),
    ]);
    if (!changed(created)) throw conflict('This handle is taken or the 50 character limit has been reached.');
  };
  const mirrorUser = async (env, character) => {
    await run(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
      VALUES (?, ?, ?, ?, ?, 1, 'user', ?)`,
    character.id, character.handle, character.name, character.bio, character.avatar_key ?? null, now());
    await run(env, `UPDATE users SET username=?, display_name=?, bio=?, avatar_key=?, is_ai=1
      WHERE id=? AND is_ai=1`,
    character.handle, character.name, character.bio, character.avatar_key ?? null, character.id);
  };
  const mirrorPost = async (env, post, keys, body, isVideo, posterKey = null, thumbKey = null, previewKey = null) => {
    // Text posts need a normal post row for likes, saves and comments. They
    // reach Home through the character feed, avoiding an empty media card in
    // older clients that consume the normal Home API.
    await run(env, `INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, thumb_key, preview_key, media_type, caption, created_at, hide_from_feed)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ai_characters WHERE id=? AND active=1)`,
    post.id, post.character_id, keys[0] ?? '', posterKey, thumbKey, previewKey, keys.length ? (isVideo ? 'video' : 'image') : 'text', body || null, post.created_at ?? now(), keys.length ? 0 : 1, post.character_id);
    // Older mirrored rows predate the fast variants: fill them once they are known.
    if (thumbKey || previewKey || posterKey) {
      await run(env, 'UPDATE posts SET thumb_key=COALESCE(thumb_key, ?), preview_key=COALESCE(preview_key, ?), poster_key=COALESCE(poster_key, ?) WHERE id=? AND user_id=?',
        thumbKey, previewKey, posterKey, post.id, post.character_id);
    }
  };
  const mirrorComment = async (env, commentId, postId, userId, body, createdAt, parentId = null) => {
    // A character must have a normal user row so the canonical comments join
    // returns its username and avatar.
    await run(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
      SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE id = ?`, userId).catch(() => {});
    await run(env, 'INSERT OR IGNORE INTO comments (id, post_id, user_id, body, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      commentId, postId, userId, body, parentId, createdAt ?? now());
  };
  // Generated text is plain words only: no markup, links or media tokens.
  const asAdmin = (handler) => async (request, env, params) => {
    const admin = await requireAdmin(request, env);
    return handler(request, env, params, admin);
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

  // Shared Instagram import helpers live at module scope so the five-minute
  // cron can import new posts for connected profiles too.
  const instagramUsername = (value) => parseInstagramUsername(value, HttpError);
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
      const posts = await all(env, `SELECT p.id, p.character_id, p.body, p.media_key, p.media_keys, p.media_type, p.created_at, p.poster_key, p.thumb_key, p.preview_key, p.low_key, p.thumb_keys, p.preview_keys, p.media_metadata, p.source, p.source_post_id, p.source_shortcode, p.source_url, p.source_position, p.published_at, c.name AS author_name,
          mirror.audio_track_id AS audio_id, mirror.audio_title AS audio_name, mirror.audio_artist AS audio_artist,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) AS like_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked_by_me,
          EXISTS(SELECT 1 FROM saves s WHERE s.post_id=p.id AND s.user_id=?) AS saved_by_me
        FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1
        LEFT JOIN posts mirror ON mirror.id=p.id
        WHERE (?='' OR p.character_id=?)
        ${cursor ? 'AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : ''}
        ORDER BY p.created_at DESC, p.id DESC LIMIT 31`, viewer?.id ?? '', viewer?.id ?? '', characterId, characterId,
        ...(cursor ? [cursor.created_at, cursor.created_at, before] : []));
      const page = posts.slice(0, 30);
      // Keep only slides that still exist in storage. Drop a post only when no
      // slide remains, so a carousel with a missing cover still shows its
      // other photos.
      const liveByPost = new Map();
      for (const post of page) liveByPost.set(post.id, await liveAiMediaKeys(env, keysForPost(post)));
      let livePage = page;
      if (typeof env?.FILES?.head === 'function') {
        const alive = [];
        for (const post of page) {
          const key = liveByPost.get(post.id)?.[0]?.key || post.poster_key;
          if (!key) { alive.push(post); continue; }
          let exists = true;
          try { exists = Boolean(await env.FILES.head(key)); } catch { exists = true; }
          if (exists) alive.push(post);
        }
        livePage = alive;
      }
      // The comments under each photo travel with the page, so Home shows them
      // without one request per post.
      const repliesByPost = new Map();
      if (livePage.length) {
        // Character rows must exist in users before the comments join runs.
        await run(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
          SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE active=1`).catch(() => {});
        await run(env, `UPDATE users SET username=(SELECT handle FROM ai_characters WHERE id=users.id),
          display_name=(SELECT name FROM ai_characters WHERE id=users.id),
          bio=(SELECT bio FROM ai_characters WHERE id=users.id),
          avatar_key=(SELECT avatar_key FROM ai_characters WHERE id=users.id), is_ai=1
          WHERE id IN (SELECT id FROM ai_characters)`).catch(() => {});
        const ids = livePage.map((post) => post.id);
        // Preview comments come from the same comments table the sheet reads.
        const rows = await all(env, `SELECT c.id, c.post_id, c.user_id AS character_id, c.body, c.parent_id, c.created_at,
          u.display_name AS author_name, u.username AS author_handle, u.avatar_key, u.is_ai
          FROM comments c JOIN users u ON u.id=c.user_id
          WHERE c.deleted_at IS NULL AND c.post_id IN (${ids.map(() => '?').join(',')}) ORDER BY c.created_at, c.id`, ...ids);
        const origin = new URL(request.url).origin;
        const mediaBase = mediaOrigin(request, env);
        for (const row of rows) {
          const list = repliesByPost.get(row.post_id) ?? [];
          const isAi = Number(row.is_ai) === 1;
          list.push({
            ...row,
            author_avatar_url: row.avatar_key
              ? (isAi ? `${origin}/api/ai/character-media/avatar/${row.character_id}` : `${mediaBase}/media/${String(row.avatar_key).replace(/^\/+/, '')}`)
              : null,
            avatar_key: undefined,
            is_ai: undefined,
          });
          repliesByPost.set(row.post_id, list);
        }
      }
      for (const post of livePage) {
        const liveKeys = (liveByPost.get(post.id) ?? []).map((item) => item.key);
        const keys = liveKeys.length ? liveKeys : keysForPost(post);
        await mirrorPost(env, post, keys, post.body, post.media_type === 'video', post.poster_key ?? null,
          post.thumb_key ?? (post.media_type === 'video' ? post.poster_key ?? null : keys[0] ?? null),
          post.preview_key ?? (post.media_type === 'video' ? post.poster_key ?? null : null));
      }
      const mappedPosts = [];
      for (const post of livePage) {
        const replies = repliesByPost.get(post.id) ?? [];
        mappedPosts.push({ ...(await postUrl(request, post, env, liveByPost.get(post.id))), replies, reply_count: replies.length });
      }
      return json({
        posts: mappedPosts,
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
    ['GET', /^\/api\/ai\/character-media\/(?<kind>avatar|post|poster)\/(?<id>[\w-]+)(?:\/(?<index>\d+))?$/, async (request, env, params) => {
      const record = params.kind === 'avatar'
        ? await one(env, 'SELECT avatar_key AS media_key FROM ai_characters WHERE id=? AND active=1', params.id)
        : params.kind === 'poster'
          ? await one(env, `SELECT p.poster_key, p.media_type FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1 WHERE p.id=?`, params.id)
          : await one(env, `SELECT p.media_key, p.media_keys, p.media_type, p.poster_key FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1 WHERE p.id=?`, params.id);
      if (!record || (params.kind !== 'post' && params.index !== undefined)) throw missing();
      const index = params.index === undefined ? 0 : Number(params.index);
      const liveKeys = params.kind === 'post' ? await liveAiMediaKeys(env, keysForPost(record)) : [];
      const key = params.kind === 'avatar' ? record.media_key : params.kind === 'poster' ? record.poster_key : liveKeys[index]?.key;
      if (!key) throw missing();
      return streamMedia(request, env, key, record.media_type === 'video' && params.kind === 'post');
    }],
    ['GET', /^\/api\/ai\/character-posts\/(?<id>[\w-]+)\/replies$/, async (request, env, params) => {
      await findPost(env, params.id);
      const rows = await all(env, `SELECT c.id, c.post_id, c.user_id AS character_id, c.body, c.parent_id, c.created_at,
        u.display_name AS author_name, u.username AS author_handle, u.avatar_key, u.is_ai
        FROM comments c JOIN users u ON u.id=c.user_id
        LEFT JOIN ai_characters ch ON ch.id=c.user_id
        WHERE c.post_id=? AND c.deleted_at IS NULL
          AND (COALESCE(u.is_ai, 0)=0 OR ch.active=1)
        ORDER BY c.created_at, c.id`, params.id);
      const origin = new URL(request.url).origin;
      const mediaBase = mediaOrigin(request, env);
      const replies = rows.map((row) => ({
        ...row,
        author_avatar_url: row.avatar_key
          ? (Number(row.is_ai) === 1 ? `${origin}/api/ai/character-media/avatar/${row.character_id}` : `${mediaBase}/media/${String(row.avatar_key).replace(/^\/+/, '')}`)
          : null,
        avatar_key: undefined,
        is_ai: undefined,
      }));
      return json({ replies });
    }],
    ['GET', /^\/api\/admin\/ai-character-post-folders$/, asAdmin(async (request, env) => {
      const query = new URL(request.url).searchParams;
      const letter = query.get('letter');
      const search = query.get('q')?.trim().slice(0, 100);
      if (letter !== null && !/^[A-Z#]$/.test(letter)) throw invalid('Choose a letter folder.');
      if (letter !== null || search) {
        const term = (search || '').replace(/^@/, '');
        const where = letter !== null ? `${folderLetter}=?` : 'INSTR(LOWER(c.name), LOWER(?))>0 OR INSTR(LOWER(c.handle), LOWER(?))>0';
        const rows = await all(env, `SELECT ${directoryColumns} FROM ai_characters c
          WHERE ${where} ORDER BY c.name COLLATE NOCASE, c.id`, ...(letter !== null ? [letter] : [term, term]));
        return json({ characters: rows.map(folderCharacter) });
      }
      const folders = await all(env, `SELECT ${folderLetter} AS letter, COUNT(*) AS character_count,
        COALESCE(SUM(${publishedCount}),0) AS post_count FROM ai_characters c GROUP BY letter ORDER BY letter`);
      return json({ folders });
    })],
    ['GET', /^\/api\/admin\/ai-character-posts$/, asAdmin(async (request, env) => {
      const query = new URL(request.url).searchParams;
      const characterId = query.get('character') || '';
      const filter = query.get('filter') || 'all';
      if (!['all', 'photos', 'videos', 'scheduled', 'paused'].includes(filter)) throw invalid('Choose a post filter.');
      const scheduled = filter === 'scheduled';
      const table = scheduled ? 'ai_character_scheduled_posts' : 'ai_character_posts';
      const kind = scheduled ? 'scheduled' : 'published';
      const character = characterId ? await one(env, `SELECT ${directoryColumns} FROM ai_characters c WHERE c.id=?`, characterId) : null;
      if (characterId && !character) throw missing();
      const clauses = [];
      const args = [];
      if (characterId) { clauses.push('p.character_id=?'); args.push(characterId); }
      if (scheduled) clauses.push("p.status='pending'");
      if (filter === 'photos') clauses.push("p.media_type='image' AND COALESCE(p.media_key,'')<>''");
      if (filter === 'videos') clauses.push("p.media_type='video'");
      if (filter === 'paused') clauses.push('c.active=0');
      const before = query.get('before');
      if (before) {
        let cursor;
        try { cursor = JSON.parse(before); } catch { throw invalid('Invalid post cursor.'); }
        if (!Array.isArray(cursor) || cursor.length !== 2 ||
          typeof cursor[0] !== 'string' || cursor[0].length > 40 || !Number.isFinite(Date.parse(cursor[0])) ||
          typeof cursor[1] !== 'string' || !/^[\w-]{1,128}$/.test(cursor[1])) throw invalid('Invalid post cursor.');
        clauses.push('(p.created_at,p.id)<(?,?)');
        args.push(...cursor);
      }
      const rows = await all(env, `SELECT p.id, p.character_id, p.created_at, SUBSTR(p.body,1,180) AS body,
          p.media_type, p.media_key, p.thumb_key, p.thumb_keys, p.poster_key, p.media_metadata,
          c.name AS author_name, c.active AS character_active, ${scheduled ? 'p.scheduled_at' : 'NULL'} AS scheduled_at
        FROM ${table} p JOIN ai_characters c ON c.id=p.character_id
        ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''}
        ORDER BY p.created_at DESC, p.id DESC LIMIT 21`, ...args);
      const page = rows.slice(0, 20);
      return json({
        character: character ? folderCharacter(character) : null,
        posts: page.map(({ media_key, thumb_key, thumb_keys, poster_key, media_metadata, ...post }) => {
          let duration = null;
          try {
            const value = JSON.parse(media_metadata || '{}')?.duration_ms;
            if (typeof value === 'number' && Number.isFinite(value) && value > 0) duration = value;
          } catch { /* Legacy metadata can be absent. */ }
          return { ...post, duration_ms: duration, thumbnail_path: thumbnailKey({ ...post, media_key, thumb_key, thumb_keys, poster_key })
            ? managedMediaUrl(kind, post.id, 'thumb') : null };
        }),
        next: rows.length > 20 ? JSON.stringify([page[19].created_at, page[19].id]) : null,
      });
    })],
    ['GET', /^\/api\/admin\/ai-character-posts\/(?<kind>published|scheduled)\/(?<id>[\w-]+)$/, asAdmin(async (_request, env, params) => {
      const scheduled = params.kind === 'scheduled';
      const row = await one(env, `SELECT p.id, p.character_id, p.body, p.media_key, p.media_keys,
          p.media_type, p.created_at, c.name AS author_name, c.active AS character_active,
          ${scheduled ? 'p.scheduled_at' : 'NULL'} AS scheduled_at
        FROM ${scheduled ? 'ai_character_scheduled_posts' : 'ai_character_posts'} p JOIN ai_characters c ON c.id=p.character_id
        WHERE p.id=? ${scheduled ? "AND p.status='pending'" : ''}`, params.id);
      if (!row) throw missing();
      const { media_key, media_keys, ...post } = row;
      return json({ post: { ...post, media_paths: keysForPost({ media_key, media_keys })
        .map((_, index) => managedMediaUrl(params.kind, row.id, index)) } });
    })],
    ['GET', /^\/api\/admin\/ai-character-avatar\/(?<id>[\w-]+)$/, asAdmin(async (request, env, params) => {
      const row = await one(env, 'SELECT avatar_key FROM ai_characters WHERE id=?', params.id);
      if (!row?.avatar_key) throw missing();
      return streamMedia(request, env, row.avatar_key, false, 'private, max-age=3600', true);
    })],
    ['GET', /^\/api\/admin\/ai-character-post-media\/(?<kind>published|scheduled)\/(?<id>[\w-]+)\/(?<variant>thumb|\d+)$/, asAdmin(async (request, env, params) => {
      const scheduled = params.kind === 'scheduled';
      const row = await one(env, `SELECT media_key, media_keys, media_type, poster_key, thumb_key, thumb_keys
        FROM ${scheduled ? 'ai_character_scheduled_posts' : 'ai_character_posts'}
        WHERE id=? ${scheduled ? "AND status='pending'" : ''}`, params.id);
      if (!row) throw missing();
      const thumbnail = params.variant === 'thumb';
      const key = thumbnail ? thumbnailKey(row) : keysForPost(row)[Number(params.variant)];
      if (!key) throw missing();
      return streamMedia(request, env, key, !thumbnail && row.media_type === 'video',
        thumbnail ? 'private, max-age=3600' : 'private, no-store', thumbnail);
    })],
    ['PATCH', /^\/api\/admin\/ai-character-posts\/(?<kind>published|scheduled)\/(?<id>[\w-]+)$/, asAdmin(async (request, env, params) => {
      const input = await bodyOf(request);
      if (typeof input.body !== 'string') throw invalid('Send a caption.');
      const caption = validatePostCaption(input.body, HttpError);
      if (params.kind === 'scheduled') {
        const when = scheduledTime(input.scheduledAt);
        const result = await run(env, "UPDATE ai_character_scheduled_posts SET body=?, scheduled_at=? WHERE id=? AND status='pending'",
          caption, when, params.id);
        if (!changed(result)) throw conflict('This post has already published or was cancelled.');
      } else {
        const owner = await one(env, 'SELECT character_id FROM ai_character_posts WHERE id=?', params.id);
        if (!owner) throw missing();
        const tags = await characterTags(env, owner.character_id, params.id, caption, now());
        const [result] = await env.DB.batch([
          env.DB.prepare('UPDATE ai_character_posts SET body=? WHERE id=?').bind(tags.caption, params.id),
          env.DB.prepare(`UPDATE posts SET caption=? WHERE id=? AND EXISTS
            (SELECT 1 FROM ai_character_posts p WHERE p.id=posts.id AND p.character_id=posts.user_id)`).bind(tags.caption || null, params.id),
          ...tags.statements,
        ]);
        if (!changed(result)) throw missing();
      }
      return json({ ok: true });
    })],
    ['GET', /^\/api\/admin\/ai-characters$/, asAdmin(async (request, env, _params, admin) => {
      const characters = await all(env, `SELECT c.id, c.handle, c.name, c.bio, c.active, c.avatar_key,
          c.ai_auto_follow, c.instagram_initial_count, c.instagram_new_count,
          (SELECT j.imported FROM ai_character_import_jobs j WHERE j.character_id=c.id AND j.status='running'
            ORDER BY j.created_at DESC LIMIT 1) AS instagram_progress,
          (SELECT count(*) FROM follows f JOIN ai_characters a ON a.id=f.following_id WHERE f.follower_id=c.id) AS ai_following,
          c.instagram_username, c.instagram_auto_sync, c.instagram_connected_at, c.instagram_checked_at, c.instagram_last_synced_at, c.instagram_last_error,
          (SELECT frequency FROM ai_comment_settings WHERE character_id=c.id) AS comment_frequency,
          (SELECT paused FROM ai_comment_settings WHERE character_id=c.id) AS commenting_paused,
          (SELECT COUNT(*) FROM ai_character_posts p WHERE p.character_id=c.id) AS post_count
        FROM ai_characters c ORDER BY c.name, c.id`);
      return json({
        characters: characters.map((character) => ({
          ...characterUrl(request, character),
          post_count: Number(character.post_count ?? 0),
          comment_frequency: character.comment_frequency ?? 'medium',
          commenting_paused: Boolean(character.commenting_paused),
          ai_following: character.ai_following, ai_auto_follow: character.ai_auto_follow,
          instagram_progress: character.instagram_progress,
          instagram_initial_count: character.instagram_initial_count, instagram_new_count: character.instagram_new_count,
          instagram_next_sync: character.instagram_checked_at && character.instagram_auto_sync && character.active
            ? new Date(Date.parse(character.instagram_checked_at) + syncMinutes(env)*60000).toISOString() : null,
          instagram_username: character.instagram_username ?? null,
          instagram_auto_sync: Number(character.instagram_auto_sync ?? 0),
          instagram_connected_at: character.instagram_connected_at ?? null,
          instagram_checked_at: character.instagram_checked_at ?? null,
          instagram_last_synced_at: character.instagram_last_synced_at ?? null,
          instagram_last_error: character.instagram_last_error ?? null,
        })),
        is_admin: Boolean(admin?.is_admin),
      });
    })],
    ['GET', /^\/api\/admin\/ai-character-scheduled-posts$/, asAdmin(async (request, env) => {
      const query = new URL(request.url).searchParams;
      if (query.get('grouped') === '1' || query.get('grouped') === 'true') {
        const rows = await all(env, `SELECT s.id, s.character_id, s.body, s.media_key, s.media_keys, s.media_type, s.scheduled_at, s.created_at,
            c.name AS author_name, c.handle AS author_handle, c.active AS character_active, ${folderLetter} AS letter
          FROM ai_character_scheduled_posts s JOIN ai_characters c ON c.id=s.character_id
          WHERE s.status='pending' ORDER BY c.name COLLATE NOCASE, c.id, s.scheduled_at, s.id`);
        const foldersByLetter = new Map();
        for (const row of rows) {
          const { media_key, media_keys, ...rest } = row;
          const post = { ...rest, media_count: storedKeys({ media_key, media_keys }).length, scheduled_date: String(row.scheduled_at).slice(0, 10) };
          let folder = foldersByLetter.get(row.letter);
          if (!folder) {
            folder = { letter: row.letter, character_count: 0, post_count: 0, characters: [] };
            foldersByLetter.set(row.letter, folder);
          }
          let character = folder.characters.find((item) => item.id === row.character_id);
          if (!character) {
            character = { id: row.character_id, name: row.author_name, handle: row.author_handle, active: row.character_active, letter: row.letter, post_count: 0, posts: [] };
            folder.characters.push(character);
            folder.character_count += 1;
          }
          character.posts.push(post);
          character.post_count += 1;
          folder.post_count += 1;
        }
        const folders = [...foldersByLetter.values()].sort((left, right) => {
          if (left.letter === '#') return 1;
          if (right.letter === '#') return -1;
          return left.letter.localeCompare(right.letter);
        });
        return json({ folders, total: rows.length });
      }
      const before = query.get('after') ?? '';
      const cursor = before ? await one(env, "SELECT id, scheduled_at FROM ai_character_scheduled_posts WHERE id=? AND status='pending'", before) : null;
      if (before && !cursor) throw invalid('Refresh the scheduled list and try again.');
      const rows = await all(env, `SELECT s.id, s.character_id, s.body, s.media_key, s.media_keys, s.media_type, s.scheduled_at, s.created_at,
          c.name AS author_name, c.handle AS author_handle, c.active AS character_active
        FROM ai_character_scheduled_posts s JOIN ai_characters c ON c.id=s.character_id
        WHERE s.status='pending' ${cursor ? 'AND (s.scheduled_at>? OR (s.scheduled_at=? AND s.id>?))' : ''}
        ORDER BY s.scheduled_at, s.id LIMIT 51`, ...(cursor ? [cursor.scheduled_at, cursor.scheduled_at, cursor.id] : []));
      const page = rows.slice(0, 50);
      return json({ posts: page.map(({ media_key, media_keys, ...post }) => ({ ...post, media_count: storedKeys({ media_key, media_keys }).length, scheduled_date: String(post.scheduled_at).slice(0, 10) })),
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
      const caption = validatePostCaption(input.body, HttpError);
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
        await createCharacterRow(env, character, key);
      } catch (error) {
        await cleanupPhoto(env, key);
        throw error;
      }
      return json({ character: characterUrl(request, { ...character, avatar_key: key }) }, 201);
    })],
    ['DELETE', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)$/, async (request, env, params) => {
      const admin = await requireAdmin(request, env);
      const character = await one(env, 'SELECT id, handle, name, avatar_key FROM ai_characters WHERE id=?', params.id);
      if (!character) throw missing();
      const posts = await all(env, 'SELECT id, media_key, media_keys, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys FROM ai_character_posts WHERE character_id=?', params.id);
      const scheduled = await all(env, 'SELECT media_key, media_keys, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys FROM ai_character_scheduled_posts WHERE character_id=?', params.id);
      const jobs = await all(env, 'SELECT apify_key FROM ai_character_import_jobs WHERE character_id=?', params.id);
      const mediaKeys = new Set();
      if (character.avatar_key) mediaKeys.add(character.avatar_key);
      for (const post of posts) for (const key of allPostMediaKeys(post)) mediaKeys.add(key);
      for (const post of scheduled) for (const key of allPostMediaKeys(post)) mediaKeys.add(key);
      for (const job of jobs) if (job.apify_key) mediaKeys.add(job.apify_key);
      await Promise.all([...mediaKeys].map((key) => env.FILES.delete(key).catch(() => {})));
      const ownedPosts = 'SELECT id FROM ai_character_posts WHERE character_id=?';
      await env.DB.batch([
        env.DB.prepare(`DELETE FROM comments WHERE user_id=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id),
        env.DB.prepare(`DELETE FROM likes WHERE user_id=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id),
        env.DB.prepare(`DELETE FROM saves WHERE user_id=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id),
        env.DB.prepare(`DELETE FROM post_views WHERE user_id=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id),
        env.DB.prepare(`DELETE FROM post_tags WHERE user_id=? OR tagged_by=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id, params.id),
        env.DB.prepare(`DELETE FROM notifications WHERE actor_id=? OR user_id=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id, params.id),
        env.DB.prepare('DELETE FROM follows WHERE follower_id=? OR following_id=?').bind(params.id, params.id),
        env.DB.prepare('DELETE FROM follow_requests WHERE requester_id=? OR target_id=?').bind(params.id, params.id),
        env.DB.prepare('DELETE FROM user_blocks WHERE blocker_id=? OR blocked_id=?').bind(params.id, params.id),
        env.DB.prepare('DELETE FROM user_mutes WHERE muter_id=? OR muted_id=?').bind(params.id, params.id),
        env.DB.prepare(`DELETE FROM ai_character_replies WHERE character_id=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id),
        env.DB.prepare(`DELETE FROM ai_character_auto_likes WHERE user_id=? OR post_id IN (${ownedPosts})`).bind(params.id, params.id),
        env.DB.prepare(`DELETE FROM post_media WHERE post_id IN (${ownedPosts})`).bind(params.id),
        env.DB.prepare('DELETE FROM posts WHERE user_id=?').bind(params.id),
        env.DB.prepare('DELETE FROM ai_character_posts WHERE character_id=?').bind(params.id),
        env.DB.prepare('DELETE FROM ai_character_scheduled_posts WHERE character_id=?').bind(params.id),
        env.DB.prepare('DELETE FROM ai_character_import_jobs WHERE character_id=?').bind(params.id),
        env.DB.prepare('DELETE FROM story_views WHERE story_id IN (SELECT id FROM stories WHERE user_id=?)').bind(params.id),
        env.DB.prepare('DELETE FROM story_reactions WHERE story_id IN (SELECT id FROM stories WHERE user_id=?)').bind(params.id),
        env.DB.prepare('DELETE FROM story_poll_votes WHERE story_id IN (SELECT id FROM stories WHERE user_id=?)').bind(params.id),
        env.DB.prepare('DELETE FROM story_question_answers WHERE story_id IN (SELECT id FROM stories WHERE user_id=?)').bind(params.id),
        env.DB.prepare('DELETE FROM story_mentions WHERE story_id IN (SELECT id FROM stories WHERE user_id=?)').bind(params.id),
        env.DB.prepare('DELETE FROM story_archive WHERE user_id=?').bind(params.id),
        env.DB.prepare('DELETE FROM stories WHERE user_id=?').bind(params.id),
        env.DB.prepare('DELETE FROM ai_character_instagram_seen WHERE character_id=?').bind(params.id),
        env.DB.prepare('DELETE FROM ai_characters WHERE id=?').bind(params.id),
        env.DB.prepare('DELETE FROM users WHERE id=? AND is_ai=1').bind(params.id),
      ]);
      await run(env, `INSERT INTO moderation_audit (id, moderator_id, target_user_id, action, reason, created_at)
        VALUES (?, ?, ?, 'ai_character_deleted', ?, ?)`,
      id(), admin?.id ?? null, params.id, `Deleted AI character @${character.handle}`, now()).catch(() => {});
      return json({ ok: true, deleted: params.id });
    }],
    ['GET', /^\/api\/admin\/ai-characters\/admin-follow$/, async (request, env) => {
      await requirePlatformAdmin(request, env);
      return json(await aiAdminFollowStatus(env, adminEmail));
    }],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/admin-follow$/, async (request, env, params) => {
      await requirePlatformAdmin(request, env);
      const character = await one(env, 'SELECT id FROM ai_characters WHERE id=?', params.id);
      if (!character) throw missing();
      if (!(await getAiFollowAdmin(env, adminEmail))) throw conflict('The verified platform Admin needs to open AI Character Studio.');
      await repairAiAdminFollows(env, now(), params.id);
      return json(await aiAdminFollowStatus(env, adminEmail));
    }],
    ['GET', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/comments$/, asAdmin(async (_request, env, params) => {
      const comments = await all(env, `SELECT c.id,c.post_id,c.body,c.created_at FROM comments c
        JOIN ai_characters a ON a.id=c.user_id WHERE a.id=? AND c.deleted_at IS NULL ORDER BY c.created_at DESC,c.id LIMIT 40`, params.id);
      return json({ comments });
    })],
    ['PATCH', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/comment-settings$/, asAdmin(async (request, env, params) => {
      const body = await bodyOf(request);
      if (!['low', 'medium', 'high'].includes(body.frequency) || typeof body.paused !== 'boolean') throw invalid('Choose a comment frequency and pause state.');
      const character = await one(env, 'SELECT id FROM ai_characters WHERE id=?', params.id);
      if (!character) throw missing();
      await run(env, `INSERT INTO ai_comment_settings (character_id,frequency,paused) VALUES (?,?,?)
        ON CONFLICT(character_id) DO UPDATE SET frequency=excluded.frequency,paused=excluded.paused`, params.id, body.frequency, Number(body.paused));
      return json({ ok: true });
    })],
    ['PATCH', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)$/, asAdmin(async (request, env, params) => {
      const body = await bodyOf(request);
      if (typeof body.autoFollow === 'boolean') {
        const result = await run(env, 'UPDATE ai_characters SET ai_auto_follow=? WHERE id=?', Number(body.autoFollow), params.id);
        if (!changed(result)) throw missing();
        return json({ ok: true });
      }
      if (body.name !== undefined && body.active === undefined) {
        const name = text(body.name, 60, 'Character name');
        const [result] = await env.DB.batch([
          env.DB.prepare('UPDATE ai_characters SET name=? WHERE id=?').bind(name, params.id),
          env.DB.prepare('UPDATE users SET display_name=? WHERE id=? AND is_ai=1 AND EXISTS (SELECT 1 FROM ai_characters WHERE id=?)').bind(name, params.id, params.id),
        ]);
        if (!changed(result)) throw missing();
        return json({ ok: true });
      }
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
        ...(body.active && adminEmail ? adminFollowStatements(env, now(), params.id) : []),
      ]);
      if (!changed(result)) throw missing();
      if (body.active) {
        const character = await one(env, `SELECT id, handle, name, bio, active, instagram_username,
            instagram_highlights_checked_at FROM ai_characters WHERE id=?`, params.id);
        if (character?.instagram_username && !character.instagram_highlights_checked_at) {
          await syncAiCharacterHighlights(env, { ...character, active: 1 }, now(), HttpError).catch(() => {});
        }
      }
      return json({ ok: true });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/posts$/, asAdmin(async (request, env, params) => {
      const { body: input, files, videos } = await inputOf(request);
      const rawBody = input.body === undefined || input.body === null ? '' : input.body;
      const postId = id();
      const tags = await characterTags(env, params.id, postId, validatePostCaption(rawBody, HttpError), now());
      const body = tags.caption;
      const scheduledAt = Object.prototype.hasOwnProperty.call(input, 'scheduledAt') ? scheduledTime(input.scheduledAt) : null;
      const character = await findCharacter(env, params.id);
      // The admin may credit a catalogue track already mixed into the video.
      const track = typeof input.audioId === 'string' ? input.audioId.trim() : '';
      let title = typeof input.audioName === 'string' ? input.audioName.trim().slice(0, 160) : '';
      let artist = typeof input.audioArtist === 'string' ? input.audioArtist.trim().slice(0, 160) : '';
      let audioTrackId = track;

      const namespace = scheduledAt ? 'ai-scheduled' : 'ai-character';
      const cleanupKeys = new Set();
      // Multipart uploads work as before. The fast app path uploads compressed
      // files and variants to /api/uploads first, then sends their R2 keys here
      // as JSON; every key is checked to exist in this post's namespace.
      const objectExists = async (key) => env.FILES.head ? Boolean(await env.FILES.head(key)) : Boolean(await env.FILES.get(key));
      const checkedKey = async (value, label) => {
        const key = typeof value === 'string' ? value.trim() : '';
        if (!key) return null;
        const inUploadNamespace = key.startsWith(`${namespace}/`);
        const ownedDriveMedia = !inUploadNamespace && key.startsWith(`ai-character/library/${params.id}/google-drive/`)
          ? Boolean(await one(env, 'SELECT id FROM ai_character_media_library WHERE character_id=? AND media_key=?', params.id, key))
          : false;
        if ((!inUploadNamespace && !ownedDriveMedia) || key.includes('..') || key.length > 300 || !(await objectExists(key))) {
          throw new HttpError(400, `invalid_${label}`, 'Upload the media before publishing.');
        }
        if (!ownedDriveMedia) cleanupKeys.add(key);
        return key;
      };
      const checkedKeyList = async (value, label) => {
        let list = value;
        if (typeof value === 'string' && value.trim()) {
          try { list = JSON.parse(value); } catch { list = []; }
        }
        if (!Array.isArray(list)) return null;
        if (list.length > 10) throw invalid('Choose at most 10 photos.');
        const result = [];
        for (const item of list) result.push((await checkedKey(item, label)) ?? '');
        return result.length ? JSON.stringify(result) : null;
      };
      const isFileVideo = videos.length === 1;
      const keys = [];
      let isVideo = isFileVideo;
      let posterKey = null;
      let coverThumb = null;
      let coverPreview = null;
      let lowKey = null;
      let thumbKeysJson = null;
      let previewKeysJson = null;
      let mediaMetadataJson = null;
      try {
        if (files.length > 0 || isFileVideo) {
          if (isVideo) {
            const saved = await saveVideo(env, videos[0], namespace);
            keys.push(saved);
            cleanupKeys.add(saved);
          } else {
            for (const file of files) {
              const saved = await savePhoto(env, file, namespace);
              keys.push(saved);
              cleanupKeys.add(saved);
            }
          }
        } else {
          let photoKeys = input.media_keys ?? input.mediaKeys;
          if (typeof photoKeys === 'string' && photoKeys.trim()) {
            try { photoKeys = JSON.parse(photoKeys); } catch { photoKeys = []; }
          }
          if (!Array.isArray(photoKeys)) photoKeys = [];
          const videoUpload = typeof input.video_key === 'string' && input.video_key.trim();
          if (photoKeys.length && videoUpload) throw invalid('Choose photos or one video, not both.');
          if (photoKeys.length > 10) throw invalid('Choose at most 10 photos.');
          if (videoUpload) {
            isVideo = true;
            const saved = await checkedKey(input.video_key, 'video');
            if (saved) keys.push(saved);
          } else {
            for (const item of photoKeys) {
              const saved = await checkedKey(item, 'media');
              if (saved) keys.push(saved);
            }
          }
        }
        if (!keys.length) throw new HttpError(422, 'media_required', 'AI character posts need a photo or video.');
        posterKey = await checkedKey(input.poster_key, 'poster');
        const thumbKey = await checkedKey(input.thumb_key, 'thumb');
        const previewKey = await checkedKey(input.preview_key, 'preview');
        lowKey = await checkedKey(input.low_key, 'low');
        thumbKeysJson = await checkedKeyList(input.thumb_keys, 'thumb');
        previewKeysJson = await checkedKeyList(input.preview_keys, 'preview');
        if (input.media_metadata !== undefined && input.media_metadata !== null && input.media_metadata !== '') {
          let value = input.media_metadata;
          if (typeof value === 'string') {
            try { value = JSON.parse(value); } catch { value = null; }
          }
          if (value && typeof value === 'object' && !Array.isArray(value)) {
            const json = JSON.stringify(value);
            if (json.length <= 16384) mediaMetadataJson = json;
          }
        }
        const firstListKey = (json) => {
          if (!json) return null;
          try {
            const list = JSON.parse(json);
            return Array.isArray(list) ? list.find((value) => typeof value === 'string' && value) ?? null : null;
          } catch {
            return null;
          }
        };
        coverThumb = thumbKey ?? (isVideo ? posterKey : firstListKey(thumbKeysJson) ?? keys[0] ?? null);
        coverPreview = previewKey ?? (isVideo ? posterKey : firstListKey(previewKeysJson));
        if (track && (!isVideo || !/^[A-Za-z0-9-]{1,96}$/.test(track) || track.startsWith('audio-original-') || !title || !artist)) {
          throw invalid('A video soundtrack needs a catalogue track ID, name and artist.');
        }
        // An uploaded AI video carries its own music. When the admin gives song
        // details (without an existing catalogue track), register that music as
        // this post's original track so the editor sound picker lists it.
        if (isVideo && !track && (title || artist)) {
          audioTrackId = `audio-original-${postId}`;
          title = title || 'Original audio';
          artist = artist || character?.name || character?.handle || 'AI character';
        }
        if (scheduledAt) {
          scheduledTime(scheduledAt); // Uploads can finish after the selected time.
          const result = await run(env, `INSERT INTO ai_character_scheduled_posts
            (id, character_id, body, media_key, media_keys, media_type, scheduled_at, created_at, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys, media_metadata, audio_track_id, audio_title, audio_artist)
            SELECT ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM ai_characters WHERE id=? AND active=1`,
          postId, body, keys[0] ?? null, keys.length ? JSON.stringify(keys) : null,
          isVideo ? 'video' : 'image', scheduledAt, now(), posterKey, coverThumb, coverPreview, lowKey,
          thumbKeysJson, previewKeysJson, mediaMetadataJson,
          audioTrackId || null, audioTrackId ? title : (title || null), audioTrackId ? artist : (artist || null), params.id);
          if (!changed(result)) throw missing();
          await run(env, 'DELETE FROM ai_character_media_library WHERE character_id=? AND media_key IN (' + keys.map(() => '?').join(',') + ')', params.id, ...keys);
          cleanupKeys.clear();
          return json({ id: postId, scheduled_at: scheduledAt }, 201);
        }
        const [result] = await env.DB.batch([
          env.DB.prepare(`INSERT INTO ai_character_posts (id, character_id, body, media_key, media_keys, media_type, created_at, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys, media_metadata)
            SELECT ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM ai_characters WHERE id=? AND active=1`).bind(
            postId, body, keys[0] ?? null, keys.length ? JSON.stringify(keys) : null, isVideo ? 'video' : 'image', now(),
            posterKey, coverThumb, coverPreview, lowKey, thumbKeysJson, previewKeysJson, mediaMetadataJson, params.id),
          env.DB.prepare(`INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, thumb_key, preview_key, low_key, media_type, caption, created_at, hide_from_feed, audio_track_id, audio_title, audio_artist, music_volume)
            SELECT p.id, p.character_id, COALESCE(p.media_key, ''), p.poster_key, p.thumb_key, p.preview_key, p.low_key,
              CASE WHEN COALESCE(p.media_key, '') = '' THEN 'text' ELSE p.media_type END,
              NULLIF(p.body, ''), p.created_at, CASE WHEN COALESCE(p.media_key, '') = '' THEN 1 ELSE 0 END, ?, ?, ?, 0
            FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1 WHERE p.id=?`).bind(
              audioTrackId || null,
              audioTrackId ? title : (title || null),
              audioTrackId ? artist : (artist || null),
              postId),
          ...tags.statements,
        ]);
        if (!changed(result)) throw missing();
        await run(env, 'DELETE FROM ai_character_media_library WHERE character_id=? AND media_key IN (' + keys.map(() => '?').join(',') + ')', params.id, ...keys);
        cleanupKeys.clear();
      } catch (error) {
        await Promise.all([...cleanupKeys].map((key) => cleanupPhoto(env, key)));
        throw error;
      }
      const publishedPost = { id: postId, character_id: params.id, body, media_key: keys[0], media_type: isVideo ? 'video' : 'image' };
      await addAutomaticLikes(env, publishedPost, now());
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
      const postId = params.id;
      const post = await one(env, 'SELECT media_key, media_keys, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys FROM ai_character_posts WHERE id=?', postId);
      // Older databases can lack one of the social tables: skip it, but always
      // remove the post itself and every row that stores this post id.
      const removeRows = async (sql) => {
        try {
          await run(env, sql, postId);
        } catch { /* Optional table not present in this database. */ }
      };
      await removeRows('DELETE FROM ai_character_replies WHERE post_id=?');
      await removeRows('DELETE FROM ai_character_auto_likes WHERE post_id=?');
      await removeRows('DELETE FROM comments WHERE post_id=?');
      await removeRows('DELETE FROM likes WHERE post_id=?');
      await removeRows('DELETE FROM saves WHERE post_id=?');
      await removeRows('DELETE FROM notifications WHERE post_id=?');
      await removeRows('DELETE FROM post_views WHERE post_id=?');
      await removeRows('DELETE FROM post_tags WHERE post_id=?');
      await removeRows('DELETE FROM post_media WHERE post_id=?');
      await removeRows("DELETE FROM ai_moderation_items WHERE content_type IN ('post','reel') AND content_id=?");
      await removeRows("DELETE FROM platform_reports WHERE content_type IN ('post','reel') AND content_id=?");
      await removeRows('DELETE FROM posts WHERE id=?');
      await run(env, 'DELETE FROM ai_character_posts WHERE id=?', postId);
      if (post) {
        await Promise.all(allPostMediaKeys(post).map((key) => cleanupPhoto(env, key)));
      }
      return json({ ok: true });
    })],
    ['DELETE', /^\/api\/admin\/ai-character-replies\/(?<id>[\w-]+)$/, asAdmin(async (_request, env, params) => {
      await run(env, 'DELETE FROM ai_character_replies WHERE id=?', params.id);
      await run(env, 'UPDATE comments SET deleted_at=? WHERE id=? AND user_id IN (SELECT id FROM ai_characters)', now(), params.id);
      return json({ ok: true });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/import-instagram$/, asAdmin(async (request, env) => {
      const input = await bodyOf(request);
      const username = instagramUsername(input.profileUrl ?? input.username ?? input.handle);
      const maxPages = Math.min(100, Math.max(1, Math.floor(Number(input.maxPages ?? 100)) || 100));
      const deadline = AbortSignal.timeout(100000);
      let handle = username.replace(/[^a-z0-9_]/g, '_').slice(0, 30);
      if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(handle)) handle = `ig_${username.replace(/[^a-z0-9]/g, '').slice(0, 20)}`;
      if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(handle)) handle = `ig_${id().replace(/-/g, '').slice(0, 12)}`;
      const characterId = typeof input.characterId === 'string' && input.characterId ? input.characterId : null;
      if (input.resumeExisting === true) {
        const job = await one(env, `SELECT j.* FROM ai_character_import_jobs j JOIN ai_characters c ON c.id=j.character_id
          WHERE j.username=? AND c.instagram_username=j.username AND j.status='running'
            AND ((? IS NOT NULL AND c.id=?) OR (? IS NULL AND lower(c.handle)=?))
            AND (c.instagram_last_synced_at IS NULL OR c.instagram_last_synced_at<=j.created_at)
            AND datetime(j.updated_at)>datetime(?, '-15 minutes')
          ORDER BY j.updated_at DESC LIMIT 1`,
        username, characterId, characterId, characterId, handle, now());
        if (job) {
          const character = await one(env, 'SELECT id, handle, name, bio, avatar_key, active FROM ai_characters WHERE id=?', job.character_id);
          if (character) {
            const state = importJobState(job);
            const resolver = state.profile.resolver ?? {
              serpApi: Boolean(env.SERPAPI_API_KEY), apify: Boolean(job.apify_key?.endsWith('/apify.json')),
              galleryDl: Boolean(job.apify_key?.endsWith('/gallery-dl.json')), instaloader: false,
            };
            return json({ job: state, character: characterUrl(request, character), profile: state.profile, resolver });
          }
        }
      }
      const first = await serpApiPage(env, username, null, HttpError, deadline);
      const rawProfile = first.profile;
      const summary = instagramProfileSummary(rawProfile);
      let character = null;
      if (characterId) {
        character = await one(env, 'SELECT id, handle, name, bio, avatar_key, active FROM ai_characters WHERE id=?', characterId);
        if (!character) throw missing();
      } else {
        character = await one(env, 'SELECT id, handle, name, bio, avatar_key, active FROM ai_characters WHERE lower(handle)=?', handle.toLowerCase());
        if (!character) {
          const name = String(summary.fullName || summary.username).trim().slice(0, 60) || summary.username;
          const bio = String(summary.bio || `Public Instagram profile @${summary.username}.`).trim().slice(0, 240);
          const characterId = id();
          character = { id: characterId, handle, name, bio, avatar_key: null, active: 1 };
          await createCharacterRow(env, character, null);
        }
      }
      const window = await instagramWindow(env, username, first, await instagramBoundary(env, character.id), maxPages, HttpError, deadline);
      let avatarImported = false;
      const avatar = await downloadMedia([rawProfile.serpapi_profile_pic_url, rawProfile.profile_pic_url], 'image', instagramTimeout(12000, deadline));
      if (avatar) {
        const avatarKey = `ai-character/imported/${character.id}/avatar-${id()}`;
        try {
          await env.FILES.put(avatarKey, avatar.bytes, { httpMetadata: { contentType: avatar.type } });
          await run(env, 'UPDATE ai_characters SET avatar_key=? WHERE id=?', avatarKey, character.id);
          character = { ...character, avatar_key: avatarKey };
          avatarImported = true;
        } catch { /* The import continues; the profile reports no new avatar. */ }
      }
      await mirrorUser(env, character);
      const jobId = id();
      let apifyKey = null;
      const firstMedia = Array.isArray(first.mediaItems) ? first.mediaItems : [];
      const emptyProviderResult = ['gallery-dl', 'instaloader', 'apify'].includes(first.provider) && !firstMedia.length;
      let galleryDlUsed = first.provider === 'gallery-dl' && firstMedia.length > 0;
      let apifyUsed = first.provider === 'apify' && firstMedia.length > 0;
      let instaloaderUsed = first.provider === 'instaloader' && firstMedia.length > 0;
      const fallbackProviderUsed = galleryDlUsed || instaloaderUsed;
      let resolverError = emptyProviderResult ? 'Instagram returned no public media for this profile.' : null;
      if ((fallbackProviderUsed || apifyUsed) && firstMedia.length) {
        apifyKey = `ai-character-import/${jobId}/gallery-dl.json`;
        await env.FILES.put(apifyKey, JSON.stringify(first.mediaItems), { httpMetadata: { contentType: 'application/json' } });
      }
      // Public embed is a metadata fallback, not a reason to skip paid/self-hosted media resolvers.
      const publicEmbedUsed = first.provider === 'embed';
      if (!apifyKey && String(env.APIFY_TOKEN ?? '').trim()) {
        try {
          const items = await apifyPosts(env, username, INITIAL_LIMIT, deadline);
          if (items?.length) {
            apifyKey = `ai-character-import/${jobId}/apify.json`;
            await env.FILES.put(apifyKey, JSON.stringify(items), { httpMetadata: { contentType: 'application/json' } });
          }
        } catch (error) {
          resolverError = `Apify media lookup failed: ${String(error?.message ?? error).slice(0, 140)}`;
        }
      }
      if (!apifyKey && String(env.GALLERY_DL_URL ?? '').trim() && String(env.GALLERY_DL_TOKEN ?? '').trim()) {
        try {
          const items = await galleryDlPosts(env, username, INITIAL_LIMIT, deadline);
          if (items?.length) {
            apifyKey = `ai-character-import/${jobId}/gallery-dl.json`;
            await env.FILES.put(apifyKey, JSON.stringify(items), { httpMetadata: { contentType: 'application/json' } });
            galleryDlUsed = true;
          }
        } catch (error) {
          resolverError = [resolverError, `gallery-dl fallback failed: ${String(error?.message ?? error).slice(0, 140)}`].filter(Boolean).join(' | ');
        }
      }
      const resolver = { serpApi: first.provider === 'serpapi', apify: (Boolean(apifyKey) && !galleryDlUsed && !instaloaderUsed) || apifyUsed,
        galleryDl: galleryDlUsed, instaloader: instaloaderUsed, publicEmbed: publicEmbedUsed };
      const timestamp = now();
      const boundary = await instagramBoundary(env, character.id);
      const created = await run(env, `INSERT INTO ai_character_import_jobs
        (id, character_id, username, status, next_page_token, pending_json, profile_json, apify_key, page, avatar_imported,
          seen, imported, photos, videos, reels, carousels, skipped, failed, unavailable_json, resolver_error, last_error, created_at, updated_at, max_pages)
        SELECT ?, ?, ?, 'running', ?, ?, ?, ?, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, '[]', ?, NULL, ?, ?, ?
        FROM ai_characters c WHERE c.id=? AND (c.instagram_sync_lock_until IS NULL OR c.instagram_sync_lock_until<=?)
          AND NOT EXISTS (SELECT 1 FROM ai_character_import_jobs j WHERE j.character_id=c.id
            AND j.status='running' AND datetime(j.updated_at)>datetime(?, '-15 minutes'))`,
      jobId, character.id, username, null, JSON.stringify(window.posts), JSON.stringify({ ...summary, boundary, pages: window.pages, resolver }), apifyKey,
      avatarImported ? 1 : 0, resolverError, timestamp, timestamp, maxPages, character.id, timestamp, timestamp);
      if (!changed(created)) {
        if (apifyKey) await env.FILES.delete(apifyKey).catch(() => {});
        throw conflict('An Instagram import is already running for this character.');
      }
      // An import connects the character to the same public profile, so the
      // five-minute cron keeps importing new posts on Esogram automatically.
      await run(env, `UPDATE ai_characters SET instagram_username=?, instagram_connected_at=COALESCE(instagram_connected_at, ?),
        instagram_auto_sync=1, instagram_last_error=NULL WHERE id=?`, username, now(), character.id);
      // Start Highlights immediately but do not hold the post import response.
      // Scheduled Highlights checks also pick up characters still due.
      inBackground(request, syncAiCharacterHighlights(env, {
        ...character, active: Number(character.active ?? 1), instagram_username: username,
      }, now(), HttpError).catch(() => {}));
      const job = await one(env, 'SELECT * FROM ai_character_import_jobs WHERE id=?', jobId);
      return json({ job: importJobState(job), character: characterUrl(request, character), profile: summary, resolver }, 201);
    })],
    ['GET', /^\/api\/admin\/ai-characters\/import-instagram\/(?<id>[\w-]+)$/, asAdmin(async (_request, env, params) => {
      const job = await one(env, 'SELECT * FROM ai_character_import_jobs WHERE id=?', params.id);
      if (!job) throw missing();
      return json({ job: importJobState(job) });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/import-instagram\/(?<id>[\w-]+)\/step$/, asAdmin(async (_request, env, params) => {
      const job = await one(env, 'SELECT * FROM ai_character_import_jobs WHERE id=?', params.id);
      if (!job) throw missing();
      if (job.status !== 'running') return json({ job: importJobState(job) });
      const character = await one(env, 'SELECT id, handle, name, bio, avatar_key, active FROM ai_characters WHERE id=?', job.character_id);
      if (!character) {
        await run(env, "UPDATE ai_character_import_jobs SET status='failed', last_error='character_missing', updated_at=? WHERE id=?", now(), job.id);
        const failedJob = await one(env, 'SELECT * FROM ai_character_import_jobs WHERE id=?', job.id);
        return json({ job: importJobState(failedJob) });
      }
      const current = await one(env, 'SELECT instagram_username,instagram_last_synced_at FROM ai_characters WHERE id=?', job.character_id);
      if (current.instagram_username !== job.username || current.instagram_last_synced_at > job.created_at) {
        await run(env, "UPDATE ai_character_import_jobs SET status='failed', last_error='superseded' WHERE id=?", job.id);
        throw conflict('This import was superseded by a newer sync or connection.');
      }
      let apifyByShortcode = new Map();
      let resolverError = job.resolver_error || null;
      if (job.apify_key) {
        try {
          const object = await env.FILES.get(job.apify_key);
          const items = object ? await new Response(object.body).json() : [];
          if (Array.isArray(items)) {
            apifyByShortcode = new Map(items.map((item) => [String(item.shortCode ?? item.shortcode ?? ''), item]).filter(([key]) => key));
          }
        } catch {
          resolverError = 'Apify media lookup failed: cached media list could not be read.';
        }
      }
      let seen = Number(job.seen ?? 0);
      let imported = Number(job.imported ?? 0);
      const counts = { photos: Number(job.photos ?? 0), videos: Number(job.videos ?? 0), reels: Number(job.reels ?? 0), carousels: Number(job.carousels ?? 0), skipped: Number(job.skipped ?? 0), failed: Number(job.failed ?? 0) };
      let unavailable = [];
      try { const list = JSON.parse(job.unavailable_json || '[]'); if (Array.isArray(list)) unavailable = list; } catch { unavailable = []; }
      let pending = [];
      const profile = JSON.parse(job.profile_json || '{}');
      const boundary = Object.hasOwn(profile, 'boundary') ? profile.boundary : await instagramBoundary(env, character.id);
      try { const list = JSON.parse(job.pending_json || '[]'); if (Array.isArray(list)) pending = list; } catch { pending = []; }
      pending = pending.slice(0, Math.max(0, INITIAL_LIMIT - seen));
      const batchDeadline = Date.now() + 55000;
      for (let count = 0; count < 10 && pending.length && Date.now() < batchDeadline; count += 1) {
        const raw = pending.shift();
        const position = seen;
        seen += 1;
        let outcome;
        try {
          const shortcode = String(raw?.shortcode ?? raw?.shortCode ?? raw?.id ?? '');
          const normalized = normalizeInstagramPost(raw, apifyByShortcode.get(shortcode), position);
          if (boundary && (!normalized.publishedAt || normalized.publishedAt <= boundary)) continue;
          outcome = await importInstagramPost(env, character, normalized, now(), { deadline: AbortSignal.timeout(40000) });
        } catch {
          outcome = { status: 'failed', kind: 'post', reason: 'post_import_failed', shortcode: String(raw?.shortcode ?? ''), url: null };
        }
        if (outcome.status === 'imported') {
          imported += 1;
          if (outcome.kind === 'photo') counts.photos += 1;
          else if (outcome.kind === 'video') counts.videos += 1;
          else if (outcome.kind === 'reel') counts.reels += 1;
          else if (outcome.kind === 'carousel') counts.carousels += 1;
        } else if (outcome.status === 'unavailable') {
          counts.skipped += 1;
          if (unavailable.length < 200) unavailable.push({ shortcode: outcome.shortcode, kind: outcome.kind, reason: outcome.reason, url: outcome.url });
        } else if (outcome.status === 'failed') {
          counts.failed += 1;
          if (unavailable.length < 200) unavailable.push({ shortcode: outcome.shortcode, kind: outcome.kind, reason: outcome.reason, url: outcome.url });
        }
      }
      const processedPages = profile.pages ?? Number(job.page) + 1;
      const lastError = null;
      const done = pending.length === 0;
      if (done) await finishInstagramSync(env, character.id, job.username, boundary, imported, now());
      await run(env, `UPDATE ai_character_import_jobs SET status=?, next_page_token=?, pending_json=?, page=?, seen=?, imported=?, photos=?, videos=?, reels=?, carousels=?, skipped=?, failed=?, unavailable_json=?, resolver_error=?, last_error=?, updated_at=? WHERE id=?`,
        done ? 'completed' : 'running', null, JSON.stringify(pending), processedPages, seen, imported,
        counts.photos, counts.videos, counts.reels, counts.carousels, counts.skipped, counts.failed,
        JSON.stringify(unavailable), resolverError, lastError, now(), job.id);
      const updated = await one(env, 'SELECT * FROM ai_character_import_jobs WHERE id=?', job.id);
      return json({ job: { ...importJobState(updated), done, lastError } });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/instagram$/, asAdmin(async (request, env, params) => {
      const input = await bodyOf(request);
      const username = instagramUsername(input.profileUrl ?? input.username ?? input.handle);
      const character = await one(env, 'SELECT id, handle FROM ai_characters WHERE id=?', params.id);
      if (!character) throw missing();
      const first = await serpApiPage(env, username, null);
      const connectedAt = now();
      await run(env, `UPDATE ai_characters SET instagram_username=?, instagram_connected_at=?, instagram_checked_at=NULL,
        instagram_last_synced_at=NULL, instagram_last_error=NULL, instagram_auto_sync=1 WHERE id=?`, username, connectedAt, params.id);
      const connected = await one(env, 'SELECT id, handle, name, bio, active, instagram_username FROM ai_characters WHERE id=?', params.id);
      if (connected) await syncAiCharacterHighlights(env, connected, now(), HttpError).catch(() => {});
      return json({ ok: true, character: {
        id: character.id, handle: character.handle, instagram_username: username, instagram_auto_sync: 1,
        instagram_connected_at: connectedAt, instagram_checked_at: null, instagram_last_synced_at: null, instagram_last_error: null,
      }, profile: instagramProfileSummary(first.profile) });
    })],
    ['DELETE', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/instagram$/, asAdmin(async (_request, env, params) => {
      const character = await one(env, 'SELECT id FROM ai_characters WHERE id=?', params.id);
      if (!character) throw missing();
      await run(env, `UPDATE ai_characters SET instagram_username=NULL, instagram_connected_at=NULL, instagram_checked_at=NULL,
        instagram_last_synced_at=NULL, instagram_last_error=NULL, instagram_auto_sync=0 WHERE id=?`, params.id);
      return json({ ok: true });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/instagram\/sync$/, asAdmin(async (_request, env, params) => {
      const character = await one(env, 'SELECT id, handle, name, bio, instagram_username FROM ai_characters WHERE id=?', params.id);
      if (!character) throw missing();
      const result = await syncConnectedAiCharacterInstagram(env, character, now(), HttpError);
      if (result.alreadyRunning) {
        throw new HttpError(409, 'instagram_sync_running', 'An Instagram sync is already running for this character.');
      }
      return json({ ok: true, ...result });
    })],
    ['GET', /^\/api\/admin\/ai-characters\/highlights$/, asAdmin(async (request, env) => {
      return json(await adminHighlightsPayload(request, env));
    })],
    ['POST', /^\/api\/admin\/ai-characters\/highlights\/check-all$/, asAdmin(async (_request, env) => {
      const characters = await all(env, `SELECT id, handle, name, bio, active, instagram_username FROM ai_characters
        WHERE active=1 AND COALESCE(TRIM(instagram_username), '') != '' ORDER BY id`);
      const results = [];
      let newItems = 0;
      let failed = 0;
      for (const character of characters) {
        const result = await syncAiCharacterHighlights(env, character, now(), HttpError, { swallowError: true });
        results.push(result);
        if (result.ok === false) failed += 1;
        newItems += Number(result.newItems ?? 0);
      }
      return json({ ok: true, checked: results.filter((row) => !row.skipped).length, failed, newItems, results });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/(?<id>[\w-]+)\/highlights\/check$/, asAdmin(async (_request, env, params) => {
      const character = await one(env, `SELECT id, handle, name, bio, active, instagram_username FROM ai_characters WHERE id=?`, params.id);
      if (!character) throw missing();
      const result = await syncAiCharacterHighlights(env, character, now(), HttpError);
      return json({ ok: true, ...result });
    })],
    ['PATCH', /^\/api\/admin\/ai-characters\/highlights\/(?<id>[\w-]+)$/, asAdmin(async (request, env, params) => {
      const body = await bodyOf(request);
      if (typeof body.paused !== 'boolean') throw invalid('Choose pause or resume.');
      const row = await one(env, `SELECT h.id, h.user_id FROM story_highlights h
        JOIN ai_characters c ON c.id=h.user_id WHERE h.id=?`, params.id);
      if (!row) throw missing();
      await run(env, 'UPDATE story_highlights SET paused=? WHERE id=?', Number(body.paused), params.id);
      return json({ ok: true, id: params.id, paused: body.paused });
    })],
    ['DELETE', /^\/api\/admin\/ai-characters\/highlights\/(?<id>[\w-]+)$/, asAdmin(async (_request, env, params) => {
      const highlight = await one(env, `SELECT h.* FROM story_highlights h
        JOIN ai_characters c ON c.id=h.user_id WHERE h.id=?`, params.id);
      if (!highlight) throw missing();
      if (highlight.instagram_highlight_id) {
        await run(env, `INSERT OR IGNORE INTO ai_highlight_blocklist
          (character_id, instagram_highlight_id, instagram_item_id, created_at) VALUES (?, ?, '', ?)`,
        highlight.user_id, highlight.instagram_highlight_id, now());
      }
      const items = await all(env, `SELECT hi.story_id, s.media_key, s.poster_key
        FROM story_highlight_items hi LEFT JOIN stories s ON s.id=hi.story_id WHERE hi.highlight_id=?`, params.id);
      for (const item of items) {
        await run(env, 'DELETE FROM story_highlight_items WHERE highlight_id=? AND story_id=?', params.id, item.story_id);
        await run(env, 'DELETE FROM stories WHERE id=?', item.story_id);
        for (const key of [item.media_key, item.poster_key]) {
          if (key) await cleanupPhoto(env, key).catch(() => {});
        }
      }
      await run(env, 'DELETE FROM story_highlight_items WHERE highlight_id=?', params.id);
      await run(env, 'DELETE FROM story_highlights WHERE id=?', params.id);
      if (highlight.cover_key) await cleanupPhoto(env, highlight.cover_key).catch(() => {});
      return json({ ok: true, deleted: params.id });
    })],
    ['DELETE', /^\/api\/admin\/ai-characters\/highlights\/(?<id>[\w-]+)\/items\/(?<storyId>[^/]+)$/, asAdmin(async (_request, env, params) => {
      const highlight = await one(env, `SELECT h.* FROM story_highlights h
        JOIN ai_characters c ON c.id=h.user_id WHERE h.id=?`, params.id);
      if (!highlight) throw missing();
      const storyId = decodeURIComponent(params.storyId);
      const item = await one(env, `SELECT hi.highlight_id, hi.story_id, hi.instagram_item_id, s.media_key, s.poster_key
        FROM story_highlight_items hi LEFT JOIN stories s ON s.id=hi.story_id
        WHERE hi.highlight_id=? AND hi.story_id=?`, params.id, storyId);
      if (!item) throw missing();
      if (highlight.instagram_highlight_id && item.instagram_item_id) {
        await run(env, `INSERT OR IGNORE INTO ai_highlight_blocklist
          (character_id, instagram_highlight_id, instagram_item_id, created_at) VALUES (?, ?, ?, ?)`,
        highlight.user_id, highlight.instagram_highlight_id, item.instagram_item_id, now());
      }
      await run(env, 'DELETE FROM story_highlight_items WHERE highlight_id=? AND story_id=?', params.id, storyId);
      await run(env, 'DELETE FROM stories WHERE id=?', storyId);
      for (const key of [item.media_key, item.poster_key]) {
        if (key) await cleanupPhoto(env, key).catch(() => {});
      }
      const left = await one(env, 'SELECT COUNT(*) AS count FROM story_highlight_items WHERE highlight_id=?', params.id);
      if (Number(left?.count ?? 0) === 0) {
        await run(env, 'DELETE FROM story_highlights WHERE id=?', params.id);
        if (highlight.cover_key) await cleanupPhoto(env, highlight.cover_key).catch(() => {});
      }
      return json({ ok: true, deleted: storyId, blocklisted: true });
    })],
    ['POST', /^\/api\/admin\/ai-characters\/google-drive\/connect$/, async (request, env) => {
      const admin = await requireAdmin(request, env);
      if (!env.GOOGLE_DRIVE_CLIENT_ID || !env.GOOGLE_DRIVE_CLIENT_SECRET || String(env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY || '').length < 32) {
        throw new HttpError(503, 'google_drive_not_configured', 'Google Drive connection is not configured on the server yet.');
      }
      const stateBytes = crypto.getRandomValues(new Uint8Array(32));
      const state = base64Url(stateBytes);
      const stateHash = await sha256Hex(state);
      const createdAt = now();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      await run(env, 'DELETE FROM ai_character_google_drive_oauth_states WHERE expires_at <= ?', createdAt);
      await run(env, 'INSERT INTO ai_character_google_drive_oauth_states (state_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)',
        stateHash, admin.id, expiresAt, createdAt);
      const redirectUri = googleDriveRedirectUri(env);
      const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authorization.search = new URLSearchParams({
        client_id: env.GOOGLE_DRIVE_CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/userinfo.email',
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
        state,
      }).toString();
      return json({ authorizationUrl: authorization.toString(), redirectUri });
    }],
    ['GET', /^\/api\/ai-characters\/google-drive\/callback$/, async (request, env) => {
      const url = new URL(request.url);
      const code = url.searchParams.get('code') || '';
      const state = url.searchParams.get('state') || '';
      const oauthError = url.searchParams.get('error');
      const html = (title, message, deepLink = '') => new Response(
        `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px system-ui;background:#100b19;color:#fff;padding:32px;max-width:520px;margin:10vh auto"><h1>${title}</h1><p>${message}</p>${deepLink ? `<p><a style="color:#d7a8ff" href="${deepLink}">Return to Esogram</a></p>` : ''}</body></html>`,
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }
      );
      if (oauthError) return html('Google Drive connection cancelled', 'You can return to Esogram and try again.');
      if (!code || !state) return html('Could not connect Google Drive', 'The authorization response was incomplete.');
      const stateHash = await sha256Hex(state);
      const pending = await one(env, 'DELETE FROM ai_character_google_drive_oauth_states WHERE state_hash = ? AND expires_at > ? RETURNING user_id, expires_at', stateHash, now());
      if (!pending) {
        return html('Connection expired', 'Return to Esogram and start the Google Drive connection again.');
      }
      if (!env.GOOGLE_DRIVE_CLIENT_ID || !env.GOOGLE_DRIVE_CLIENT_SECRET || !env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY) {
        return html('Server configuration missing', 'Google Drive connection is not configured. Contact the Esogram administrator.');
      }
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_DRIVE_CLIENT_ID,
          client_secret: env.GOOGLE_DRIVE_CLIENT_SECRET,
          redirect_uri: googleDriveRedirectUri(env),
          grant_type: 'authorization_code',
        }),
      });
      const tokenData = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenData.refresh_token) {
        console.error('Google Drive OAuth token exchange failed', tokenResponse.status, tokenData.error || 'refresh_token_missing');
        return html('Google Drive connection failed', 'Google did not return a refresh token. Check the OAuth client and try connecting again.');
      }
      const userResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { authorization: `Bearer ${tokenData.access_token}` },
      });
      const userData = await userResponse.json().catch(() => ({}));
      const encrypted = await encryptGoogleDriveToken(tokenData.refresh_token, env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY);
      const timestamp = now();
      await run(env, `INSERT INTO ai_character_google_drive_connections (user_id,encrypted_refresh_token,google_email,connected_at,updated_at)
        VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET encrypted_refresh_token=excluded.encrypted_refresh_token,
        google_email=excluded.google_email, connected_at=excluded.connected_at, updated_at=excluded.updated_at`,
      pending.user_id, encrypted, String(userData.email || ''), timestamp, timestamp);
      const deepLink = 'esogram://studio/characters?drive=connected';
      return html('Google Drive connected', 'Your Google Drive account is now connected to Esogram.', deepLink);
    }],
    ['GET', /^\/api\/admin\/ai-characters\/google-drive\/status$/, async (request, env) => {
      const admin = await requireAdmin(request, env);
      const connection = await one(env, 'SELECT google_email, connected_at FROM ai_character_google_drive_connections WHERE user_id = ?', admin.id);
      return json({ connected: Boolean(connection), email: connection?.google_email || null, connectedAt: connection?.connected_at || null });
    }],
    ['GET', /^\/api\/admin\/ai-characters\/google-drive\/folders$/, async (request, env) => {
      const admin = await requireAdmin(request, env);
      const connection = await one(env, 'SELECT encrypted_refresh_token FROM ai_character_google_drive_connections WHERE user_id = ?', admin.id);
      if (!connection) throw new HttpError(404, 'google_drive_not_connected', 'Connect Google Drive first.');
      const secret = env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY;
      if (!secret) throw new HttpError(503, 'google_drive_not_configured', 'Google Drive token encryption is not configured.');
      const refreshToken = await decryptGoogleDriveToken(connection.encrypted_refresh_token, secret);
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.GOOGLE_DRIVE_CLIENT_ID || '',
          client_secret: env.GOOGLE_DRIVE_CLIENT_SECRET || '',
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      const tokenData = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenData.access_token) {
        console.error('Google Drive access-token refresh failed', tokenResponse.status, tokenData.error || 'unknown');
        throw new HttpError(502, 'google_drive_token_refresh_failed', 'Google Drive authorization expired. Disconnect and connect the account again.');
      }
      const query = new URL(request.url).searchParams;
      const parentId = query.get('parentId');
      if (parentId && !/^[a-zA-Z0-9_-]{1,200}$/.test(parentId)) throw new HttpError(400, 'invalid_folder', 'The folder ID is invalid.');
      const pageToken = query.get('pageToken') || '';
      const driveUrl = new URL('https://www.googleapis.com/drive/v3/files');
      driveUrl.search = new URLSearchParams({
        q: parentId ? `'${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false` : "mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false",
        pageSize: '100',
        orderBy: 'name',
        fields: 'nextPageToken,files(id,name,mimeType,parents)',
        ...(pageToken ? { pageToken } : {}),
      }).toString();
      const folderResponse = await fetch(driveUrl, { headers: { authorization: `Bearer ${tokenData.access_token}` } });
      const folderData = await folderResponse.json().catch(() => ({}));
      if (!folderResponse.ok) {
        console.error('Google Drive folder listing failed', folderResponse.status, folderData.error?.status || 'unknown');
        throw new HttpError(502, 'google_drive_folder_list_failed', 'Google Drive could not list folders. Check the connected account permissions.');
      }
      return json({ folders: folderData.files || [], nextPageToken: folderData.nextPageToken || null });
    }],
    ['GET', /^\/api\/admin\/ai-characters\/google-drive\/files$/, async (request, env) => {
      const admin = await requireAdmin(request, env);
      const connection = await one(env, 'SELECT encrypted_refresh_token FROM ai_character_google_drive_connections WHERE user_id = ?', admin.id);
      if (!connection) throw new HttpError(404, 'google_drive_not_connected', 'Connect Google Drive first.');
      const secret = env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY;
      if (!secret) throw new HttpError(503, 'google_drive_not_configured', 'Google Drive token encryption is not configured.');
      const refreshToken = await decryptGoogleDriveToken(connection.encrypted_refresh_token, secret);
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.GOOGLE_DRIVE_CLIENT_ID || '',
          client_secret: env.GOOGLE_DRIVE_CLIENT_SECRET || '',
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      const tokenData = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenData.access_token) {
        console.error('Google Drive access-token refresh failed', tokenResponse.status, tokenData.error || 'unknown');
        throw new HttpError(502, 'google_drive_token_refresh_failed', 'Google Drive authorization expired. Disconnect and connect the account again.');
      }
      const query = new URL(request.url).searchParams;
      const parentId = query.get('parentId');
      if (parentId && !/^[a-zA-Z0-9_-]{1,200}$/.test(parentId)) throw new HttpError(400, 'invalid_folder', 'The folder ID is invalid.');
      const driveUrl = new URL('https://www.googleapis.com/drive/v3/files');
      driveUrl.search = new URLSearchParams({
        q: parentId
          ? `'${parentId}' in parents and (mimeType contains 'image/' or mimeType contains 'video/') and trashed=false`
          : "'root' in parents and (mimeType contains 'image/' or mimeType contains 'video/') and trashed=false",
        pageSize: '100',
        orderBy: 'name',
        fields: 'nextPageToken,files(id,name,mimeType,size,thumbnailLink,webViewLink,modifiedTime,parents)',
      }).toString();
      const filesResponse = await fetch(driveUrl, { headers: { authorization: `Bearer ${tokenData.access_token}` } });
      const filesData = await filesResponse.json().catch(() => ({}));
      if (!filesResponse.ok) {
        console.error('Google Drive file listing failed', filesResponse.status, filesData.error?.status || 'unknown');
        throw new HttpError(502, 'google_drive_file_list_failed', 'Google Drive could not list media files. Check the connected account permissions.');
      }
      return json({ files: filesData.files || [], nextPageToken: filesData.nextPageToken || null });
    }],
    ['POST', /^\/api\/admin\/ai-characters\/google-drive\/attach$/, async (request, env) => {
      const admin = await requireAdmin(request, env);
      const input = await request.json().catch(() => ({}));
      const fileId = String(input.fileId || '');
      const characterId = String(input.characterId || '');
      if (!/^[a-zA-Z0-9_-]{1,200}$/.test(fileId)) throw new HttpError(400, 'invalid_drive_file', 'The Google Drive file ID is invalid.');
      if (!/^[a-zA-Z0-9_-]{1,200}$/.test(characterId)) throw new HttpError(400, 'invalid_character', 'Choose a valid AI character.');
      const character = await one(env, 'SELECT id FROM ai_characters WHERE id=?', characterId);
      if (!character) throw new HttpError(404, 'character_not_found', 'The selected AI character is not active or no longer exists.');
      const connection = await one(env, 'SELECT encrypted_refresh_token FROM ai_character_google_drive_connections WHERE user_id = ?', admin.id);
      if (!connection) throw new HttpError(404, 'google_drive_not_connected', 'Connect Google Drive first.');
      const secret = env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY;
      if (!secret) throw new HttpError(503, 'google_drive_not_configured', 'Google Drive token encryption is not configured.');
      const refreshToken = await decryptGoogleDriveToken(connection.encrypted_refresh_token, secret);
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.GOOGLE_DRIVE_CLIENT_ID || '',
          client_secret: env.GOOGLE_DRIVE_CLIENT_SECRET || '',
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      const tokenData = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenData.access_token) {
        console.error('Google Drive access-token refresh failed', tokenResponse.status, tokenData.error || 'unknown');
        throw new HttpError(502, 'google_drive_token_refresh_failed', 'Google Drive authorization expired. Disconnect and connect the account again.');
      }
      const authorization = { authorization: `Bearer ${tokenData.access_token}` };
      const metadataResponse = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,trashed`, { headers: authorization });
      const metadata = await metadataResponse.json().catch(() => ({}));
      if (!metadataResponse.ok || metadata.trashed) {
        throw new HttpError(metadataResponse.status === 404 ? 404 : 502, 'google_drive_file_unavailable', 'Google Drive could not access this video file.');
      }
      const allowedTypes = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'image/jpeg', 'image/png', 'image/webp']);
      const mimeType = String(metadata.mimeType || '').toLowerCase();
      if (!allowedTypes.has(mimeType)) throw new HttpError(415, 'unsupported_drive_media', 'Choose a JPEG, PNG, WebP photo or MP4, MOV, WebM or 3GPP video.');
      const declaredSize = Number(metadata.size || 0);
      const isVideo = mimeType.startsWith('video/');
      const maxSourceSize = isVideo ? MAX_IMPORT_VIDEO_BYTES : 8 * 1024 * 1024;
      if (!Number.isFinite(declaredSize) || declaredSize < 1 || declaredSize > maxSourceSize) {
        throw new HttpError(413, 'invalid_drive_media_size', isVideo ? 'Videos must be 80 MB or smaller.' : 'Photos must be 8 MB or smaller.');
      }
      const existing = await one(env, "SELECT id, media_key, mime_type, file_name, file_size, source FROM ai_character_media_library WHERE character_id=? AND source IN ('google_drive','google_drive_compressed') AND source_file_id=? ORDER BY CASE source WHEN 'google_drive_compressed' THEN 0 ELSE 1 END LIMIT 1",
        characterId, fileId);
      if (existing?.source === 'google_drive_compressed') {
        return json({ attached: true, alreadyAttached: true, id: existing.id, characterId, mediaKey: existing.media_key, mimeType: existing.mime_type, fileName: existing.file_name, size: existing.file_size, originalSize: existing.file_size });
      }
      // Replace files attached by the earlier uncompressed implementation.
      if (existing?.source === 'google_drive') {
        await env.FILES.delete(existing.media_key).catch(() => {});
        await run(env, 'DELETE FROM ai_character_media_library WHERE id=?', existing.id);
      }
      const mediaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
      let storedBytes;
      let storedMimeType;
      if (isVideo) {
        const response = await fetch(mediaUrl, { headers: authorization });
        if (!response.ok) {
          await response.body?.cancel?.();
          throw new HttpError(502, 'google_drive_download_failed', 'Google Drive could not download this video.');
        }
        const sourceBytes = new Uint8Array(await response.arrayBuffer());
        if (!sourceBytes.length || sourceBytes.byteLength > MAX_IMPORT_VIDEO_BYTES || sourceBytes.byteLength !== declaredSize) {
          throw new HttpError(413, 'invalid_video_download', 'The downloaded video is empty, incomplete or larger than 80 MB.');
        }
        const encoded = await transcodeVideoBytesToMp4(env, sourceBytes, mimeType, metadata.name || 'google-drive-video');
        if (!encoded?.bytes?.length) throw new HttpError(503, 'video_compression_unavailable', 'Cloudflare Stream compression is not configured. The original video was not saved.');
        storedBytes = encoded.bytes;
        storedMimeType = 'video/mp4';
      } else {
        // Transform the authenticated Drive response with the Images binding before writing to R2.
        if (!env.IMAGES) {
          throw new HttpError(503, 'image_compression_unavailable', 'Cloudflare Images is not configured. The original photo was not saved.');
        }
        const sourceResponse = await fetch(mediaUrl, { headers: authorization });
        if (!sourceResponse.ok || !sourceResponse.body) {
          await sourceResponse.body?.cancel?.();
          throw new HttpError(502, 'google_drive_download_failed', 'Google Drive could not download this photo.');
        }
        const transformed = await env.IMAGES.input(sourceResponse.body)
          .transform({ width: 2560, fit: 'scale-down' })
          .output({ format: 'image/webp', quality: 82 });
        const response = transformed.response();
        const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!response.ok || contentType !== 'image/webp' || !response.body) {
          await response.body?.cancel?.();
          throw new HttpError(503, 'image_compression_failed', 'Cloudflare could not compress this photo. The original photo was not saved.');
        }
        storedBytes = new Uint8Array(await response.arrayBuffer());
        if (storedBytes.length < 12 || storedBytes.length > 8 * 1024 * 1024
          || String.fromCharCode(...storedBytes.slice(0, 4)) !== 'RIFF'
          || String.fromCharCode(...storedBytes.slice(8, 12)) !== 'WEBP') {
          throw new HttpError(415, 'invalid_compressed_image', 'Cloudflare Images did not return a valid compressed WebP photo.');
        }
        storedMimeType = 'image/webp';
      }
      const safeName = String(metadata.name || (isVideo ? 'video' : 'photo')).replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 180) || (isVideo ? 'video' : 'photo');
      const key = `ai-character/library/${characterId}/google-drive/${crypto.randomUUID()}`;
      await env.FILES.put(key, storedBytes, { httpMetadata: { contentType: storedMimeType } });
      const id = crypto.randomUUID();
      try {
        await run(env, `INSERT INTO ai_character_media_library
          (id, character_id, media_key, file_name, mime_type, file_size, source, source_file_id, created_at)
          VALUES (?,?,?,?,?,?,?,?,?)`,
        id, characterId, key, safeName, storedMimeType, storedBytes.byteLength, 'google_drive_compressed', fileId, now());
      } catch (error) {
        await env.FILES.delete(key).catch(() => {});
        throw error;
      }
      return json({
        attached: true, alreadyAttached: false, id, characterId, mediaKey: key,
        mimeType: storedMimeType, fileName: safeName, size: storedBytes.byteLength,
        originalSize: declaredSize, compressionSavingsPercent: Math.round((1 - storedBytes.byteLength / declaredSize) * 100),
      });
    }],
    ['DELETE', /^\/api\/admin\/ai-characters\/google-drive\/connection$/, async (request, env) => {
      const admin = await requireAdmin(request, env);
      await run(env, 'DELETE FROM ai_character_google_drive_connections WHERE user_id = ?', admin.id);
      return json({ disconnected: true });
    }],
  ];
}
