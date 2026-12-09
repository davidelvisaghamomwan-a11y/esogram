/**
 * Esogram API — Cloudflare Worker over D1 (rows) and R2 (media).
 *
 * One fetch handler, no dependencies. Routes are listed in docs/api-contract.md
 * and implemented in the ROUTES table at the bottom.
 *
 * Bindings: env.DB (D1), env.FILES (R2).
 * Sessions: opaque bearer tokens in D1 (`Authorization: Bearer <token>`).
 */

const JSON_CT = 'application/json; charset=utf-8';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
  'access-control-max-age': '86400',
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const now = () => new Date().toISOString();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': JSON_CT, 'cache-control': 'no-store', ...CORS },
  });
}

function error(res) {
  if (res instanceof HttpError) {
    return json({ error: { code: res.code, message: res.message } }, res.status);
  }
  console.error('unhandled', res);
  return json({ error: { code: 'internal', message: 'Something went wrong' } }, 500);
}

/* -------------------------------------------------------------------------- */
/* D1 helpers                                                                 */
/* -------------------------------------------------------------------------- */

async function one(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).first();
}

async function all(env, sql, ...args) {
  const result = await env.DB.prepare(sql).bind(...args).all();
  return result.results ?? [];
}

async function run(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).run();
}

/* -------------------------------------------------------------------------- */
/* Schema (idempotent bootstrap; also mirrored in worker/schema.sql)          */
/* -------------------------------------------------------------------------- */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, email TEXT, firebase_uid TEXT, display_name TEXT, bio TEXT, website TEXT, avatar_key TEXT, password_hash TEXT NOT NULL, is_private INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS follows (follower_id TEXT NOT NULL, following_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (follower_id, following_id))`,
  `CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, image_key TEXT NOT NULL, media_type TEXT NOT NULL DEFAULT 'image', caption TEXT, tags TEXT, created_at TEXT NOT NULL, deleted_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS likes (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS saves (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, media_key TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS story_views (story_id TEXT NOT NULL, viewer_id TEXT NOT NULL, seen_at TEXT NOT NULL, PRIMARY KEY (story_id, viewer_id))`,
  `CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, actor_id TEXT NOT NULL, type TEXT NOT NULL, post_id TEXT, created_at TEXT NOT NULL, read_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS thread_members (thread_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (thread_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, sender_id TEXT NOT NULL, body TEXT, media_key TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_tokens (user_id TEXT NOT NULL, token TEXT NOT NULL, platform TEXT, created_at TEXT NOT NULL, PRIMARY KEY (user_id, token))`,
  `CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_posts_user ON posts (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_comments_post ON comments (post_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_stories_user ON stories (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages (thread_id, created_at)`,
];

let schemaReady = false;

async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)));
  // Databases created before accounts had an email address need the column
  // added; SQLite has no ADD COLUMN IF NOT EXISTS, so the second run throws and
  // is ignored. The index needs the column, so it runs after the ALTER.
  await env.DB.prepare('ALTER TABLE users ADD COLUMN email TEXT').run().catch(() => {});
  await env.DB.prepare('ALTER TABLE users ADD COLUMN firebase_uid TEXT').run().catch(() => {});
  // Older accounts predate the privacy setting; default them to public without data loss.
  await env.DB.prepare('ALTER TABLE users ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0').run().catch(() => {});
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users (firebase_uid) WHERE firebase_uid IS NOT NULL').run();
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (lower(email))')
    .run()
    .catch(() => {});
  schemaReady = true;
}

/* -------------------------------------------------------------------------- */
/* Auth                                                                       */
/* -------------------------------------------------------------------------- */

const encoder = new TextEncoder();
const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const toHex = (bytes) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, 100_000);
  return `pbkdf2$100000$${toB64(salt)}$${toB64(bits)}`;
}

async function verifyPassword(password, stored) {
  const [scheme, iterations, salt, hash] = String(stored).split('$');
  if (scheme !== 'pbkdf2' || !salt || !hash) return false;
  const bits = await pbkdf2(password, fromB64(salt), Number(iterations));
  return toB64(bits) === hash;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return toHex(digest);
}

// Firebase Secure Token signing keys are Google-published public keys. Cache them
// per Worker isolate and honour Google's cache lifetime.
let firebaseSigningKeys = null;
let firebaseSigningKeysExpiresAt = 0;

function decodeJwtPart(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return JSON.parse(new TextDecoder().decode(fromB64(padded)));
}

async function getFirebaseSigningKeys() {
  if (firebaseSigningKeys && Date.now() < firebaseSigningKeysExpiresAt) return firebaseSigningKeys;
  const response = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!response.ok) throw new Error(`Firebase signing-key request failed: ${response.status}`);
  const body = await response.json();
  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAge = Number(cacheControl.match(/max-age=(\d+)/)?.[1] ?? 3600);
  firebaseSigningKeys = body.keys ?? [];
  firebaseSigningKeysExpiresAt = Date.now() + Math.max(60, maxAge) * 1000;
  return firebaseSigningKeys;
}

async function verifyFirebaseIdToken(token, env) {
  const projectId = env.FIREBASE_PROJECT_ID || 'esogram-fa6c6';
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new HttpError(401, 'invalid_firebase_token', 'Invalid Firebase ID token');
  let header;
  let claims;
  try {
    header = decodeJwtPart(parts[0]);
    claims = decodeJwtPart(parts[1]);
  } catch {
    throw new HttpError(401, 'invalid_firebase_token', 'Invalid Firebase ID token');
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (header.alg !== 'RS256' || !header.kid || claims.aud !== projectId ||
      claims.iss !== `https://securetoken.google.com/${projectId}` ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
      !Number.isFinite(claims.exp) || claims.exp <= nowSeconds ||
      !Number.isFinite(claims.iat) || claims.iat > nowSeconds + 300 ||
      (claims.nbf != null && claims.nbf > nowSeconds + 300) ||
      (claims.auth_time != null && claims.auth_time > nowSeconds + 300)) {
    throw new HttpError(401, 'invalid_firebase_token', 'Firebase ID token claims are invalid or expired');
  }
  const jwks = await getFirebaseSigningKeys();
  const jwk = jwks.find((key) => key.kid === header.kid && key.kty === 'RSA');
  if (!jwk) {
    firebaseSigningKeysExpiresAt = 0;
    throw new HttpError(401, 'invalid_firebase_token', 'Firebase signing key is not recognised');
  }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signature = parts[2].replace(/-/g, '+').replace(/_/g, '/');
  const paddedSignature = signature + '='.repeat((4 - (signature.length % 4)) % 4);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', key, fromB64(paddedSignature), encoder.encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new HttpError(401, 'invalid_firebase_token', 'Firebase ID token signature is invalid');
  return claims;
}

async function firebaseIdentity(request, env) {
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) throw new HttpError(401, 'unauthorized', 'Firebase sign-in is required');
  return verifyFirebaseIdToken(header.slice(7).trim(), env);
}

async function createSession(env, userId) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(Date.now() + 30 * 86_400_000).toISOString();
  await run(
    env,
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)',
    token,
    userId,
    now(),
    expires
  );
  return token;
}

async function currentUser(request, env) {
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  // Firebase ID tokens are verified on every protected request. Never treat a
  // malformed three-part JWT as a legacy opaque session token.
  if (token.split('.').length === 3) {
    try {
      const identity = await verifyFirebaseIdToken(token, env);
      return await one(env, 'SELECT * FROM users WHERE firebase_uid = ? OR id = ? LIMIT 1', identity.sub, identity.sub);
    } catch {
      return null;
    }
  }
  const row = await one(
    env,
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ?`,
    token,
    now()
  );
  return row ?? null;
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'unauthorized', 'Sign in first');
  return user;
}

/* -------------------------------------------------------------------------- */
/* Row mapping                                                                */
/* -------------------------------------------------------------------------- */

const originOf = (request) => new URL(request.url).origin;
const mediaUrl = (request, key) => (key ? `${originOf(request)}/media/${key}` : null);

function mapUser(request, row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name ?? row.username,
    bio: row.bio ?? '',
    website: row.website ?? null,
    avatar_key: row.avatar_key ?? null,
    avatar_url: mediaUrl(request, row.avatar_key),
    is_private: Number(row.is_private ?? 0),
    created_at: row.created_at,
  };
}

async function profilePayload(request, env, userId, viewerId) {
  const row = await one(
    env,
    `SELECT u.*,
       (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL) AS post_count,
       (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS follower_count,
       (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count,
       EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) AS is_following
     FROM users u WHERE u.id = ?`,
    viewerId ?? '',
    userId
  );
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  return {
    ...mapUser(request, row),
    post_count: Number(row.post_count ?? 0),
    follower_count: Number(row.follower_count ?? 0),
    following_count: Number(row.following_count ?? 0),
    is_following: Boolean(row.is_following),
    is_me: viewerId === row.id,
  };
}

const POST_SELECT = `
  SELECT p.id, p.user_id, u.username, u.avatar_key, p.image_key, p.media_type,
         p.caption, p.tags, p.created_at,
         (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
         EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
         EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) AS saved_by_me
    FROM posts p JOIN users u ON u.id = p.user_id
   WHERE p.deleted_at IS NULL
     AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
       OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))`;

async function canViewPrivateAccount(env, ownerId, viewerId) {
  if (!ownerId) return false;
  const owner = await one(env, 'SELECT is_private FROM users WHERE id = ?', ownerId);
  if (!owner) return false;
  if (!Number(owner.is_private ?? 0) || ownerId === viewerId) return true;
  if (!viewerId) return false;
  return Boolean(await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', viewerId, ownerId));
}

async function assertCanViewPost(env, postId, viewerId) {
  const post = await one(env, 'SELECT p.user_id FROM posts p WHERE p.id = ? AND p.deleted_at IS NULL', postId);
  if (!post || !(await canViewPrivateAccount(env, post.user_id, viewerId))) {
    throw new HttpError(404, 'not_found', 'No such post');
  }
  return post;
}

async function commentsFor(env, postIds) {
  if (postIds.length === 0) return new Map();
  const placeholders = postIds.map(() => '?').join(',');
  const rows = await all(
    env,
    `SELECT c.id, c.post_id, c.user_id, u.username, c.body, c.created_at
       FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.deleted_at IS NULL AND c.post_id IN (${placeholders})
      ORDER BY c.created_at ASC`,
    ...postIds
  );
  const grouped = new Map();
  for (const row of rows) {
    const list = grouped.get(row.post_id) ?? [];
    list.push({
      id: row.id,
      user_id: row.user_id,
      username: row.username,
      body: row.body,
      created_at: row.created_at,
    });
    grouped.set(row.post_id, list);
  }
  return grouped;
}

async function mapPosts(request, env, rows, viewerId) {
  const comments = await commentsFor(env, rows.map((row) => row.id));
  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    username: row.username,
    avatar_key: row.avatar_key ?? null,
    avatar_url: mediaUrl(request, row.avatar_key),
    image_key: row.image_key,
    image_url: mediaUrl(request, row.image_key),
    media_type: row.media_type ?? 'image',
    caption: row.caption ?? '',
    tags: row.tags ?? '',
    created_at: row.created_at,
    like_count: Number(row.like_count ?? 0),
    liked_by_me: Boolean(row.liked_by_me),
    saved_by_me: Boolean(row.saved_by_me),
    comments: comments.get(row.id) ?? [],
  }));
}

async function postPayload(request, env, postId, viewerId) {
  const row = await one(env, `${POST_SELECT} AND p.id = ?`, viewerId ?? '', viewerId ?? '', viewerId ?? '', viewerId ?? '', postId);
  if (!row) throw new HttpError(404, 'not_found', 'No such post');
  return (await mapPosts(request, env, [row], viewerId))[0];
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const [createdAt, id] = atob(cursor).split('|');
    return { createdAt, id };
  } catch {
    return null;
  }
}

function encodeCursor(createdAt, id) {
  return btoa(`${createdAt}|${id}`);
}

async function notify(env, userId, actorId, type, postId = null) {
  if (userId === actorId) return;
  await run(
    env,
    'INSERT INTO notifications (id, user_id, actor_id, type, post_id, created_at) VALUES (?,?,?,?,?,?)',
    crypto.randomUUID(),
    userId,
    actorId,
    type,
    postId,
    now()
  );
}

/* -------------------------------------------------------------------------- */
/* Handlers                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Health plus a key inventory: which bindings and secrets this deployment can
 * see. Booleans only; values are never echoed, so it is safe to poll after
 * adding a secret to confirm it reached the Worker.
 */
async function health(_request, env) {
  return json({
    ok: true,
    service: 'esogram-api',
    time: now(),
    keys: {
      db: Boolean(env.DB),
      files: Boolean(env.FILES),
      email_provider: env.RESEND_API_KEY ? 'resend' : null,
      email_sender: env.RESET_FROM ? 'custom' : env.RESEND_API_KEY ? 'resend_default' : null,
      reset_codes_in_response: env.RESET_CODE_IN_RESPONSE === 'true',
      firebase_project_id: Boolean(env.FIREBASE_PROJECT_ID || 'esogram-fa6c6'),
    },
  });
}

async function firebaseRegister(request, env) {
  const identity = await firebaseIdentity(request, env);
  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? '').trim().toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(username)) {
    throw new HttpError(400, 'invalid_username', 'Use 3-30 letters, numbers, dots or underscores');
  }
  const email = normaliseEmail(identity.email);
  if (!email) throw new HttpError(400, 'invalid_email', 'Your Firebase account must have a valid email address');
  const requestedEmail = normaliseEmail(body.email);
  if (requestedEmail && requestedEmail !== email) {
    throw new HttpError(400, 'email_mismatch', 'The registration email does not match the signed-in Firebase account');
  }

  // Idempotent: if Firebase account creation succeeded but the app lost the
  // Worker response, retrying registration returns the already-created profile.
  const linked = await one(env, 'SELECT * FROM users WHERE firebase_uid = ? OR id = ? LIMIT 1', identity.sub, identity.sub);
  if (linked) return json({ token: request.headers.get('authorization').slice(7), user: mapUser(request, linked) });

  const existing = await one(env, 'SELECT id FROM users WHERE username = ?', username);
  if (existing) throw new HttpError(409, 'username_taken', 'That username is taken');
  const emailOwner = await one(env, 'SELECT id FROM users WHERE lower(email) = ?', email);
  if (emailOwner) throw new HttpError(409, 'email_taken', 'That email address already has an account');

  const id = identity.sub;
  await run(
    env,
    'INSERT INTO users (id, username, email, firebase_uid, display_name, bio, password_hash, created_at) VALUES (?,?,?,?,?,?,?,?)',
    id,
    username,
    email,
    identity.sub,
    String(body.display_name ?? '').trim() || username,
    String(body.bio ?? ''),
    'firebase$managed',
    now()
  );
  const user = await one(env, 'SELECT * FROM users WHERE id = ?', id);
  return json({ token: request.headers.get('authorization').slice(7), user: mapUser(request, user) }, 201);
}

async function linkAccount(request, env) {
  const identity = await firebaseIdentity(request, env);
  const uid = String(identity.sub);
  const email = normaliseEmail(identity.email);
  if (!email) throw new HttpError(400, 'missing_email', 'This sign-in has no email address');
  if (identity.email_verified !== true) {
    throw new HttpError(403, 'email_not_verified', 'Verify your email address first');
  }
  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? '').trim().toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(username)) {
    throw new HttpError(400, 'invalid_username', 'Enter your old username');
  }
  const legacy = await one(env, 'SELECT * FROM users WHERE username = ?', username);
  if (!legacy) throw new HttpError(404, 'not_found', 'No account with that username');
  if (legacy.firebase_uid === uid || legacy.id === uid) return json({ user: mapUser(request, legacy) });
  if (legacy.firebase_uid) throw new HttpError(409, 'already_linked', 'That old account is already linked');
  if (normaliseEmail(legacy.email) !== email) {
    throw new HttpError(403, 'email_mismatch', 'That username does not use this email address');
  }
  const existing = await one(env, 'SELECT id FROM users WHERE id = ? OR firebase_uid = ? LIMIT 1', uid, uid);
  if (existing) throw new HttpError(409, 'already_registered', 'This sign-in already has a profile');
  const result = await run(env,
    'UPDATE users SET firebase_uid = ? WHERE id = ? AND (firebase_uid IS NULL OR firebase_uid = ?)',
    uid, legacy.id, '');
  if (Number(result?.meta?.changes ?? 0) === 0) {
    const current = await one(env, 'SELECT * FROM users WHERE id = ?', legacy.id);
    if (current?.firebase_uid === uid) return json({ user: mapUser(request, current) });
    throw new HttpError(409, 'already_linked', 'That old account is already linked');
  }
  const linked = await one(env, 'SELECT * FROM users WHERE id = ?', legacy.id);
  return json({ user: mapUser(request, linked) });
}

async function legacyRegister(request, env) {
  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!/^[a-z0-9._]{3,30}$/.test(username)) {
    throw new HttpError(400, 'invalid_username', 'Use 3-30 letters, numbers, dots or underscores');
  }
  if (password.length < 8) {
    throw new HttpError(400, 'weak_password', 'Passwords need at least 8 characters');
  }
  const email = normaliseEmail(body.email);
  if (!email) throw new HttpError(400, 'invalid_email', 'Enter a valid email address');
  const existing = await one(env, 'SELECT id FROM users WHERE username = ?', username);
  if (existing) throw new HttpError(409, 'username_taken', 'That username is taken');
  const emailOwner = await one(env, 'SELECT id FROM users WHERE lower(email) = ?', email);
  if (emailOwner) throw new HttpError(409, 'email_taken', 'That email address already has an account');

  const id = crypto.randomUUID();
  await run(
    env,
    'INSERT INTO users (id, username, email, display_name, bio, password_hash, created_at) VALUES (?,?,?,?,?,?,?)',
    id,
    username,
    email,
    String(body.display_name ?? '').trim() || username,
    String(body.bio ?? ''),
    await hashPassword(password),
    now()
  );
  const token = await createSession(env, id);
  const user = await one(env, 'SELECT * FROM users WHERE id = ?', id);
  return json({ token, user: mapUser(request, user) }, 201);
}


async function authSession(request, env) {
  const identity = await firebaseIdentity(request, env);
  const user = await one(env, 'SELECT * FROM users WHERE firebase_uid = ? OR id = ? LIMIT 1', identity.sub, identity.sub);
  if (!user) throw new HttpError(404, 'profile_missing', 'Finish creating your Esogram profile first');
  return json({ token: request.headers.get('authorization').slice(7), user: mapUser(request, user) });
}

async function login(request, env) {
  const body = await request.json().catch(() => ({}));
  const identifier = String(body.identifier ?? body.username ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const user = await one(
    env,
    'SELECT * FROM users WHERE username = ? OR id = ?',
    identifier,
    identifier
  );
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw new HttpError(401, 'invalid_credentials', 'Wrong username or password');
  }
  const token = await createSession(env, user.id);
  return json({ token, user: mapUser(request, user) });
}

async function logout(request, env) {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token) await run(env, 'DELETE FROM sessions WHERE token = ?', token);
  return json({ ok: true });
}

const RESET_CODE_TTL_MS = 15 * 60_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Lower-cased address, or null when the input is not a usable email. */
function normaliseEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

/**
 * Sends the reset code with Resend (https://resend.com) over plain HTTP, which
 * is all a Worker needs. RESEND_API_KEY comes from Sites -> Secrets; RESET_FROM
 * defaults to Resend's onboarding sender, which only delivers to the address on
 * the Resend account until a domain is verified.
 */
async function sendResetCodeEmail(env, { to, username, code }) {
  const key = env.RESEND_API_KEY;
  if (!key) return { sent: false, reason: 'not_configured' };

  const text = `Hi @${username},\n\nYour Esogram password reset code is ${code}.\nIt expires in 15 minutes.\n\nIf you did not ask for a reset, you can ignore this email.`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.RESET_FROM || 'Esogram <onboarding@resend.dev>',
      to: [to],
      subject: `Your Esogram reset code is ${code}`,
      text,
      html: `<p>Hi @${username},</p><p>Your Esogram password reset code is <strong style="font-size:20px;letter-spacing:3px">${code}</strong>.</p><p>It expires in 15 minutes.</p><p>If you did not ask for a reset, you can ignore this email.</p>`,
    }),
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300);
    console.error('resend_send_failed', response.status, detail);
    return { sent: false, reason: 'provider_error' };
  }
  return { sent: true };
}

/**
 * Starts a password reset. The identifier is a username or an email address,
 * and the answer never says whether an account matched, so the endpoint cannot
 * be used to enumerate them.
 *
 * The code goes out by email through Resend. Deployments without a
 * RESEND_API_KEY fail with 503 instead of pretending to send, except when
 * RESET_CODE_IN_RESPONSE=true (the preview build), which returns the code so the
 * screen can be exercised without mail delivery.
 */
async function requestPasswordReset(request, env) {
  const body = await request.json().catch(() => ({}));
  const identifier = String(body.identifier ?? '').trim().toLowerCase();
  if (!identifier) throw new HttpError(400, 'missing_identifier', 'Enter your email or username');

  const preview = env.RESET_CODE_IN_RESPONSE === 'true';
  const canEmail = Boolean(env.RESEND_API_KEY);
  if (!preview && !canEmail) {
    throw new HttpError(503, 'email_not_configured', 'Email delivery is not configured yet');
  }

  const user = await one(
    env,
    'SELECT id, username, email FROM users WHERE username = ? OR lower(email) = ?',
    identifier,
    identifier
  );
  // Unknown accounts look the same as known ones to the caller.
  if (!user) return json({ ok: true, delivery: preview ? 'none' : 'email' });

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
  const tokenHash = await sha256Hex(`${user.id}:${code}`);
  const current = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').bind(user.id),
    env.DB.prepare('DELETE FROM password_resets WHERE expires_at < ?').bind(current),
    env.DB.prepare(
      'INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)'
    ).bind(tokenHash, user.id, current, new Date(Date.now() + RESET_CODE_TTL_MS).toISOString()),
  ]);

  if (preview) return json({ ok: true, delivery: 'code', code });
  if (!user.email) return json({ ok: true, delivery: 'none' });

  const result = await sendResetCodeEmail(env, { to: user.email, username: user.username, code });
  if (!result.sent) {
    throw new HttpError(502, 'email_send_failed', 'The reset email could not be sent');
  }
  return json({ ok: true, delivery: 'email' });
}

/** Redeems a reset code, replaces the password and starts a fresh session. */
async function completePasswordReset(request, env) {
  const body = await request.json().catch(() => ({}));
  const identifier = String(body.identifier ?? '').trim().toLowerCase();
  const code = String(body.code ?? '').trim();
  const password = String(body.password ?? '');

  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'invalid_code', 'Enter the 6-digit code');
  if (password.length < 8) {
    throw new HttpError(400, 'weak_password', 'Passwords need at least 8 characters');
  }

  const user = await one(
    env,
    'SELECT id, username FROM users WHERE username = ? OR lower(email) = ?',
    identifier,
    identifier
  );
  if (!user) throw new HttpError(400, 'invalid_code', 'That code does not match');

  const tokenHash = await sha256Hex(`${user.id}:${code}`);
  const reset = await one(
    env,
    'SELECT user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?',
    tokenHash,
    now()
  );
  if (!reset) throw new HttpError(400, 'invalid_code', 'That code is wrong or has expired');

  await run(env, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), user.id);
  await run(env, 'UPDATE password_resets SET used_at = ? WHERE token_hash = ?', now(), tokenHash);
  // Old sessions are revoked: a reset means "sign everyone out".
  await run(env, 'DELETE FROM sessions WHERE user_id = ?', user.id);

  const token = await createSession(env, user.id);
  const fresh = await one(env, 'SELECT * FROM users WHERE id = ?', user.id);
  return json({ ok: true, token, user: mapUser(request, fresh) });
}

async function me(request, env) {
  const user = await requireUser(request, env);
  const profile = await profilePayload(request, env, user.id, user.id);
  // The email address is private: it is only attached to the viewer's own account.
  return json({ user: { ...profile, email: user.email ?? null } });
}

async function updateMe(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));

  let email = null;
  if (body.email !== undefined) {
    email = normaliseEmail(body.email);
    if (!email) throw new HttpError(400, 'invalid_email', 'Enter a valid email address');
    const owner = await one(env, 'SELECT id FROM users WHERE lower(email) = ? AND id != ?', email, user.id);
    if (owner) throw new HttpError(409, 'email_taken', 'That email address already has an account');
  }

  await run(
    env,
    'UPDATE users SET display_name = COALESCE(?, display_name), bio = COALESCE(?, bio), website = COALESCE(?, website), is_private = COALESCE(?, is_private), email = COALESCE(?, email) WHERE id = ?',
    body.display_name ?? null,
    body.bio ?? null,
    body.website ?? null,
    body.is_private === undefined ? null : body.is_private ? 1 : 0,
    email,
    user.id
  );
  const profile = await profilePayload(request, env, user.id, user.id);
  const fresh = await one(env, 'SELECT email FROM users WHERE id = ?', user.id);
  return json({ user: { ...profile, email: fresh?.email ?? null } });
}

async function getUser(request, env, params) {
  const viewer = await currentUser(request, env);
  const row = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  return json({ user: await profilePayload(request, env, row.id, viewer?.id ?? null) });
}

async function getMyPosts(request, env) {
  const viewer = await requireUser(request, env);
  const limit = Math.min(Math.max(Number(new URL(request.url).searchParams.get('limit') ?? 60), 1), 60);
  const rows = await all(
    env,
    `${POST_SELECT} AND p.user_id = ? ORDER BY p.created_at DESC LIMIT ?`,
    viewer.id, viewer.id, viewer.id, viewer.id, viewer.id, limit
  );
  return json(await mapPosts(request, env, rows, viewer.id));
}

async function getUserPosts(request, env, params) {
  const viewer = await currentUser(request, env);
  const row = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  const limit = Math.min(Number(new URL(request.url).searchParams.get('limit') ?? 30), 60);
  const rows = await all(
    env,
    `${POST_SELECT} AND p.user_id = ? ORDER BY p.created_at DESC LIMIT ?`,
    viewer?.id ?? '',
    viewer?.id ?? '',
    viewer?.id ?? '',
    viewer?.id ?? '',
    row.id,
    limit
  );
  return json(await mapPosts(request, env, rows, viewer?.id ?? null));
}

async function setFollow(request, env, params) {
  const user = await requireUser(request, env);
  if (user.id === params.id) throw new HttpError(400, 'self_follow', 'You cannot follow yourself');
  const body = await request.json().catch(() => ({}));
  const following = Boolean(body.following);
  const target = await one(env, 'SELECT id, is_private FROM users WHERE id = ?', params.id);
  if (!target) throw new HttpError(404, 'not_found', 'No such profile');
  if (following && Number(target.is_private ?? 0)) {
    const alreadyFollowing = await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', user.id, params.id);
    if (!alreadyFollowing) {
      throw new HttpError(409, 'follow_request_required', 'This account is private and is not accepting direct follows yet');
    }
  }
  if (following) {
    const inserted = await run(
      env,
      'INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?,?,?)',
      user.id,
      params.id,
      now()
    );
    // Same rule as likes: only a follow that created a row is news, so repeat
    // requests and re-sent taps do not stack notifications on the profile owner.
    if (Number(inserted?.meta?.changes ?? 0) > 0) {
      await notify(env, params.id, user.id, 'follow');
    }
  } else {
    await run(env, 'DELETE FROM follows WHERE follower_id = ? AND following_id = ?', user.id, params.id);
  }
  return json({ following });
}

async function home(request, env) {
  const viewer = await currentUser(request, env);
  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get('limit') ?? 10), 30);
  const cursor = decodeCursor(url.searchParams.get('cursor'));

  const rows = cursor
    ? await all(
        env,
        `${POST_SELECT} AND p.created_at < ? ORDER BY p.created_at DESC LIMIT ?`,
        viewer?.id ?? '',
        viewer?.id ?? '',
        viewer?.id ?? '',
        viewer?.id ?? '',
        cursor.createdAt,
        limit
      )
    : await all(
        env,
        `${POST_SELECT} ORDER BY p.created_at DESC LIMIT ?`,
        viewer?.id ?? '',
        viewer?.id ?? '',
        viewer?.id ?? '',
        viewer?.id ?? '',
        limit
      );

  const stories = await all(
    env,
    `SELECT s.id, s.user_id, u.username, u.avatar_key, s.created_at, s.expires_at,
            EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = ?) AS seen
       FROM stories s JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > ?
        AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
          OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
      ORDER BY s.created_at DESC LIMIT 30`,
    viewer?.id ?? '',
    now(),
    viewer?.id ?? '',
    viewer?.id ?? ''
  );

  const last = rows[rows.length - 1];
  return json({
    posts: await mapPosts(request, env, rows, viewer?.id ?? null),
    stories: stories.map((story) => ({
      id: story.id,
      user_id: story.user_id,
      username: story.username,
      avatar_key: story.avatar_key,
      avatar_url: mediaUrl(request, story.avatar_key),
      created_at: story.created_at,
      expires_at: story.expires_at,
      seen: Boolean(story.seen),
      is_mine: viewer?.id === story.user_id,
    })),
    next_cursor: rows.length === limit && last ? encodeCursor(last.created_at, last.id) : null,
  });
}

async function likePost(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const post = await assertCanViewPost(env, params.id, user.id);
  if (body.liked) {
    const inserted = await run(
      env,
      'INSERT OR IGNORE INTO likes (post_id, user_id, created_at) VALUES (?,?,?)',
      params.id,
      user.id,
      now()
    );
    // Only a like that created a row is news; retries and repeat taps must not
    // notify the author again.
    if (Number(inserted?.meta?.changes ?? 0) > 0) {
      await notify(env, post.user_id, user.id, 'like', params.id);
    }
  } else {
    await run(env, 'DELETE FROM likes WHERE post_id = ? AND user_id = ?', params.id, user.id);
  }
  const row = await one(env, 'SELECT COUNT(*) AS total FROM likes WHERE post_id = ?', params.id);
  return json({ liked: Boolean(body.liked), like_count: Number(row?.total ?? 0) });
}

async function savePost(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  await assertCanViewPost(env, params.id, user.id);
  if (body.saved) {
    await run(
      env,
      'INSERT OR IGNORE INTO saves (post_id, user_id, created_at) VALUES (?,?,?)',
      params.id,
      user.id,
      now()
    );
  } else {
    await run(env, 'DELETE FROM saves WHERE post_id = ? AND user_id = ?', params.id, user.id);
  }
  return json({ saved: Boolean(body.saved) });
}

async function listComments(request, env, params) {
  const viewer = await currentUser(request, env);
  await assertCanViewPost(env, params.id, viewer?.id ?? null);
  const rows = await all(
    env,
    `SELECT c.id, c.post_id, c.user_id, u.username, c.body, c.created_at
       FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.post_id = ? AND c.deleted_at IS NULL ORDER BY c.created_at ASC LIMIT 200`,
    params.id
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      post_id: row.post_id,
      user_id: row.user_id,
      username: row.username,
      body: row.body,
      created_at: row.created_at,
    }))
  );
}

async function addComment(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const text = String(body.body ?? body.text ?? '').trim();
  if (!text) throw new HttpError(400, 'empty_comment', 'Write something first');
  const post = await assertCanViewPost(env, params.id, user.id);
  const id = crypto.randomUUID();
  await run(
    env,
    'INSERT INTO comments (id, post_id, user_id, body, created_at) VALUES (?,?,?,?,?)',
    id,
    params.id,
    user.id,
    text.slice(0, 2000),
    now()
  );
  await notify(env, post.user_id, user.id, 'comment', params.id);
  return json(
    {
      id,
      post_id: params.id,
      user_id: user.id,
      username: user.username,
      body: text,
      created_at: now(),
    },
    201
  );
}

async function createPost(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const imageKey = String(body.image_key ?? '');
  if (!imageKey) throw new HttpError(400, 'missing_media', 'Upload media first');
  if (!imageKey.startsWith(`post/${user.id}/`) || !(await env.FILES.head(imageKey))) {
    throw new HttpError(400, 'invalid_media', 'Upload your post media before publishing');
  }
  const id = crypto.randomUUID();
  await run(
    env,
    'INSERT INTO posts (id, user_id, image_key, media_type, caption, tags, created_at) VALUES (?,?,?,?,?,?,?)',
    id,
    user.id,
    imageKey,
    body.media_type === 'video' ? 'video' : 'image',
    String(body.caption ?? '').slice(0, 2200),
    Array.isArray(body.tags) ? body.tags.join(',') : String(body.tags ?? ''),
    now()
  );
  return json(await postPayload(request, env, id, user.id), 201);
}

async function deletePost(request, env, params) {
  const user = await requireUser(request, env);
  const post = await one(
    env,
    'SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL',
    params.id
  );
  if (!post) throw new HttpError(404, 'not_found', 'No such post');
  if (post.user_id !== user.id) throw new HttpError(403, 'forbidden', 'That post is not yours');
  await run(env, 'UPDATE posts SET deleted_at = ? WHERE id = ?', now(), params.id);
  return json({ deleted: true, id: params.id });
}

async function explore(request, env) {
  const viewer = await currentUser(request, env);
  const limit = Math.min(Number(new URL(request.url).searchParams.get('limit') ?? 30), 60);
  const rows = await all(
    env,
    `${POST_SELECT} AND (? IS NULL OR p.user_id != ?) ORDER BY like_count DESC, p.created_at DESC LIMIT ?`,
    viewer?.id ?? '',
    viewer?.id ?? '',
    viewer?.id ?? '',
    viewer?.id ?? '',
    viewer?.id ?? null,
    viewer?.id ?? '',
    limit
  );
  return json(await mapPosts(request, env, rows, viewer?.id ?? null));
}

async function search(request, env) {
  const viewer = await currentUser(request, env);
  const query = (new URL(request.url).searchParams.get('q') ?? '').trim().replace(/^#/, '');
  if (!query) return json({ users: [], hashtags: [], posts: [] });
  const like = `%${query.toLowerCase()}%`;

  const users = await all(
    env,
    `SELECT * FROM users WHERE lower(username) LIKE ? OR lower(COALESCE(display_name, '')) LIKE ? LIMIT 20`,
    like,
    like
  );
  const postRows = await all(
    env,
    `${POST_SELECT} AND (lower(COALESCE(p.tags,'')) LIKE ? OR lower(COALESCE(p.caption,'')) LIKE ?)
     ORDER BY p.created_at DESC LIMIT 30`,
    viewer?.id ?? '',
    viewer?.id ?? '',
    viewer?.id ?? '',
    viewer?.id ?? '',
    like,
    like
  );
  const tagRows = await all(
    env,
    `SELECT p.tags FROM posts p JOIN users u ON u.id = p.user_id
       WHERE p.tags IS NOT NULL AND lower(p.tags) LIKE ?
         AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
           OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
       LIMIT 200`,
    like,
    viewer?.id ?? '',
    viewer?.id ?? ''
  );
  const hashtags = [
    ...new Set(
      tagRows
        .flatMap((row) => String(row.tags).split(/[\s,]+/))
        .map((tag) => tag.replace(/^#/, '').toLowerCase())
        .filter((tag) => tag && tag.includes(query.toLowerCase()))
    ),
  ].slice(0, 20);

  return json({
    users: users.map((user) => mapUser(request, user)),
    hashtags,
    posts: await mapPosts(request, env, postRows, viewer?.id ?? null),
  });
}

async function suggestions(request, env) {
  const viewer = await currentUser(request, env);
  const users = await all(
    env,
    `SELECT u.*, (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers
       FROM users u WHERE (? IS NULL OR u.id != ? AND u.id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?))
       ORDER BY followers DESC LIMIT 10`,
    viewer?.id ?? null,
    viewer?.id ?? '',
    viewer?.id ?? ''
  );
  const tagRows = await all(
    env,
    `SELECT p.tags FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.tags IS NOT NULL AND p.created_at > ?
          AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
            OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
        LIMIT 300`,
    new Date(Date.now() - 30 * 86_400_000).toISOString(),
    viewer?.id ?? '',
    viewer?.id ?? ''
  );
  const counts = new Map();
  for (const row of tagRows) {
    for (const tag of String(row.tags).split(/[\s,]+/)) {
      const clean = tag.replace(/^#/, '').toLowerCase();
      if (clean) counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  const hashtags = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag]) => tag);
  return json({ users: users.map((user) => mapUser(request, user)), hashtags });
}

async function listStories(request, env) {
  const viewer = await currentUser(request, env);
  const rows = await all(
    env,
    `SELECT s.*, u.username, u.avatar_key,
            EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = ?) AS seen
       FROM stories s JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > ?
        AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
          OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
      ORDER BY s.created_at DESC LIMIT 40`,
    viewer?.id ?? '',
    now(),
    viewer?.id ?? '',
    viewer?.id ?? ''
  );
  return json(
    rows.map((story) => ({
      id: story.id,
      user_id: story.user_id,
      username: story.username,
      avatar_url: mediaUrl(request, story.avatar_key),
      media_url: mediaUrl(request, story.media_key),
      created_at: story.created_at,
      expires_at: story.expires_at,
      seen: Boolean(story.seen),
      is_mine: viewer?.id === story.user_id,
    }))
  );
}

async function createStory(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const mediaKey = String(body.media_key ?? '');
  if (!mediaKey) throw new HttpError(400, 'missing_media', 'Upload media first');
  if (!mediaKey.startsWith(`story/${user.id}/`) || !(await env.FILES.head(mediaKey))) {
    throw new HttpError(400, 'invalid_media', 'Upload your story media before publishing');
  }
  const id = crypto.randomUUID();
  const createdAt = now();
  await run(
    env,
    'INSERT INTO stories (id, user_id, media_key, created_at, expires_at) VALUES (?,?,?,?,?)',
    id,
    user.id,
    mediaKey,
    createdAt,
    new Date(Date.now() + 86_400_000).toISOString()
  );
  return json({ id, media_key: mediaKey, created_at: createdAt }, 201);
}

async function deleteStory(request, env, params) {
  const user = await requireUser(request, env);
  const story = await one(env, 'SELECT user_id FROM stories WHERE id = ?', params.id);
  if (!story) throw new HttpError(404, 'not_found', 'No such story');
  if (story.user_id !== user.id) throw new HttpError(403, 'forbidden', 'That story is not yours');
  await run(env, 'DELETE FROM stories WHERE id = ?', params.id);
  return json({ deleted: true, id: params.id });
}

async function markStorySeen(request, env, params) {
  const user = await requireUser(request, env);
  await run(
    env,
    'INSERT OR IGNORE INTO story_views (story_id, viewer_id, seen_at) VALUES (?,?,?)',
    params.id,
    user.id,
    now()
  );
  return json({ seen: true });
}

async function notifications(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT n.*, u.username AS actor_username, u.avatar_key AS actor_avatar
       FROM notifications n JOIN users u ON u.id = n.actor_id
      WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT 50`,
    user.id
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      type: row.type,
      post_id: row.post_id,
      created_at: row.created_at,
      read_at: row.read_at,
      actor: {
        id: row.actor_id,
        username: row.actor_username,
        avatar_url: mediaUrl(request, row.actor_avatar),
      },
    }))
  );
}

async function markNotificationsRead(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids : [];
  if (ids.length === 0) {
    await run(env, 'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), user.id);
  } else {
    const placeholders = ids.map(() => '?').join(',');
    await run(
      env,
      `UPDATE notifications SET read_at = ? WHERE user_id = ? AND id IN (${placeholders})`,
      now(),
      user.id,
      ...ids
    );
  }
  return json({ ok: true });
}

async function listThreads(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT t.id, t.created_at,
            (SELECT body FROM messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_body,
            (SELECT created_at FROM messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_at,
            (SELECT u.username FROM thread_members tm JOIN users u ON u.id = tm.user_id
              WHERE tm.thread_id = t.id AND tm.user_id != ? LIMIT 1) AS peer_username,
            (SELECT u.avatar_key FROM thread_members tm JOIN users u ON u.id = tm.user_id
              WHERE tm.thread_id = t.id AND tm.user_id != ? LIMIT 1) AS peer_avatar
       FROM threads t
      WHERE t.id IN (SELECT thread_id FROM thread_members WHERE user_id = ?)
      ORDER BY COALESCE(last_at, t.created_at) DESC LIMIT 50`,
    user.id,
    user.id,
    user.id
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      created_at: row.created_at,
      last_message: row.last_body,
      last_message_at: row.last_at,
      peer: {
        username: row.peer_username,
        avatar_url: mediaUrl(request, row.peer_avatar),
      },
    }))
  );
}

async function ensureThreadMember(env, threadId, userId) {
  const member = await one(
    env,
    'SELECT 1 AS ok FROM thread_members WHERE thread_id = ? AND user_id = ?',
    threadId,
    userId
  );
  if (!member) throw new HttpError(403, 'not_a_member', 'You are not in this thread');
}

async function threadMessages(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const rows = await all(
    env,
    `SELECT m.id, m.sender_id, u.username, m.body, m.media_key, m.created_at
       FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.thread_id = ? ORDER BY m.created_at ASC LIMIT 200`,
    params.id
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      sender_id: row.sender_id,
      username: row.username,
      body: row.body,
      media_url: mediaUrl(request, row.media_key),
      created_at: row.created_at,
      is_mine: row.sender_id === user.id,
    }))
  );
}

async function sendMessage(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const body = await request.json().catch(() => ({}));
  const text = String(body.body ?? '').trim();
  const mediaKey = String(body.media_key ?? body.mediaKey ?? '').trim();
  if (!text && !mediaKey) throw new HttpError(400, 'empty_message', 'Write something or attach media first');
  if (mediaKey && (!mediaKey.startsWith(`message/${user.id}/`) || !(await env.FILES.head(mediaKey)))) {
    throw new HttpError(400, 'invalid_media', 'Message attachments must be uploaded by the sender');
  }
  const id = crypto.randomUUID();
  const createdAt = now();
  await run(
    env,
    'INSERT INTO messages (id, thread_id, sender_id, body, media_key, created_at) VALUES (?,?,?,?,?,?)',
    id,
    params.id,
    user.id,
    text.slice(0, 4000) || null,
    mediaKey || null,
    createdAt
  );
  return json({ id, body: text, media_url: mediaKey ? mediaUrl(request, mediaKey) : null, created_at: createdAt }, 201);
}

async function createThread(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const peerId = String(body.user_id ?? '');
  if (!peerId || peerId === user.id) throw new HttpError(400, 'invalid_peer', 'Pick someone else');
  const peer = await one(env, 'SELECT id FROM users WHERE id = ?', peerId);
  if (!peer) throw new HttpError(404, 'not_found', 'No such user');
  const existing = await one(
    env,
    `SELECT t.id FROM threads t
      JOIN thread_members a ON a.thread_id = t.id AND a.user_id = ?
      JOIN thread_members b ON b.thread_id = t.id AND b.user_id = ? LIMIT 1`,
    user.id,
    peerId
  );
  if (existing) return json({ id: existing.id });
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO threads (id, created_at) VALUES (?,?)').bind(id, now()),
    env.DB.prepare('INSERT INTO thread_members (thread_id, user_id) VALUES (?,?)').bind(id, user.id),
    env.DB.prepare('INSERT INTO thread_members (thread_id, user_id) VALUES (?,?)').bind(id, peerId),
  ]);
  return json({ id }, 201);
}

async function upload(request, env) {
  const user = await requireUser(request, env);
  const form = await request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') {
    throw new HttpError(400, 'missing_file', 'No file in the request');
  }
  const kind = String(form.get('kind') ?? 'post');
  if (!['post', 'story', 'avatar', 'message'].includes(kind)) {
    throw new HttpError(400, 'invalid_kind', 'Unknown upload kind');
  }
  const type = file.type || 'application/octet-stream';
  const isImage = /^image\/(jpeg|png|webp|gif)$/.test(type);
  const isVideo = /^video\/(mp4|quicktime|webm)$/.test(type);
  if (!isImage && !isVideo) throw new HttpError(415, 'unsupported_type', 'Images and videos only');
  const bytes = await file.arrayBuffer();
  const max = isVideo ? 60 * 1024 * 1024 : 8 * 1024 * 1024;
  if (bytes.byteLength > max) throw new HttpError(413, 'too_large', 'File is too big');

  const ext = (type.split('/')[1] ?? 'bin').replace('jpeg', 'jpg').replace('quicktime', 'mov');
  const key = `${kind}/${user.id}/${crypto.randomUUID()}.${ext}`;
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
  return json({ key, url: `${originOf(request)}/media/${key}`, size: bytes.byteLength }, 201);
}

async function setAvatar(request, env) {
  const user = await requireUser(request, env);
  const form = await request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') {
    throw new HttpError(400, 'missing_file', 'No file in the request');
  }
  const type = file.type || 'image/jpeg';
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) throw new HttpError(415, 'unsupported_type', 'JPEG, PNG, WebP and GIF images only');
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > 8 * 1024 * 1024) throw new HttpError(413, 'too_large', 'File is too big');
  const key = `avatar/${user.id}/${crypto.randomUUID()}.${type.split('/')[1] ?? 'jpg'}`;
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
  await run(env, 'UPDATE users SET avatar_key = ? WHERE id = ?', key, user.id);
  return json({ avatar_key: key, avatar_url: `${originOf(request)}/media/${key}` });
}

async function serveMedia(request, env, params) {
  const key = String(params.key ?? '');
  const parts = key.split('/');
  const kind = parts[0];
  const ownerId = parts[1];
  if (!['avatar', 'post', 'story', 'message'].includes(kind) || !ownerId) {
    return new Response('Not found', { status: 404, headers: CORS });
  }
  if (kind === 'post' || kind === 'story') {
    const viewer = await currentUser(request, env);
    if (!(await canViewPrivateAccount(env, ownerId, viewer?.id ?? null))) {
      return new Response('Not found', { status: 404, headers: CORS });
    }
  } else if (kind === 'message') {
    const viewer = await currentUser(request, env);
    if (!viewer) return new Response('Not found', { status: 404, headers: CORS });
    const allowed = await one(env,
      `SELECT 1 AS ok FROM messages m
        JOIN thread_members tm ON tm.thread_id = m.thread_id
       WHERE m.media_key = ? AND tm.user_id = ? LIMIT 1`, key, viewer.id);
    if (!allowed) return new Response('Not found', { status: 404, headers: CORS });
  }
  const object = await env.FILES.get(key);
  if (!object) return new Response('Not found', { status: 404, headers: CORS });
  const headers = new Headers(CORS);
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('cache-control', kind === 'avatar' ? 'public, max-age=86400' : 'private, no-store');
  return new Response(object.body, { headers });
}

async function savePushToken(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const token = String(body.token ?? '').trim();
  if (!token) throw new HttpError(400, 'missing_token', 'No device token');
  await run(
    env,
    'INSERT OR REPLACE INTO push_tokens (user_id, token, platform, created_at) VALUES (?,?,?,?)',
    user.id,
    token,
    String(body.platform ?? ''),
    now()
  );
  return json({ ok: true });
}

/* -------------------------------------------------------------------------- */
/* Router                                                                     */
/* -------------------------------------------------------------------------- */

const ROUTES = [
  ['GET', /^\/api\/health$/, health],
  ['POST', /^\/api\/auth\/register$/, legacyRegister],
  ['POST', /^\/api\/auth\/firebase\/register$/, firebaseRegister],
  ['POST', /^\/api\/auth\/link$/, linkAccount],
  ['POST', /^\/api\/auth\/session$/, authSession],
  ['POST', /^\/api\/auth\/login$/, login],
  ['POST', /^\/api\/auth\/logout$/, logout],
  ['POST', /^\/api\/auth\/password-reset\/request$/, requestPasswordReset],
  ['POST', /^\/api\/auth\/password-reset\/complete$/, completePasswordReset],
  ['GET', /^\/api\/me$/, me],
  ['GET', /^\/api\/me\/posts$/, getMyPosts],
  ['PATCH', /^\/api\/me$/, updateMe],
  ['POST', /^\/api\/me\/avatar$/, setAvatar],
  ['POST', /^\/api\/me\/push-token$/, savePushToken],
  ['GET', /^\/api\/users\/(?<username>[^/]+)$/, getUser],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/posts$/, getUserPosts],
  ['POST', /^\/api\/users\/(?<id>[^/]+)\/follow$/, setFollow],
  ['GET', /^\/api\/home$/, home],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/like$/, likePost],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/save$/, savePost],
  ['GET', /^\/api\/posts\/(?<id>[^/]+)\/comments$/, listComments],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/comments$/, addComment],
  ['POST', /^\/api\/posts$/, createPost],
  ['DELETE', /^\/api\/posts\/(?<id>[^/]+)$/, deletePost],
  ['GET', /^\/api\/explore$/, explore],
  ['GET', /^\/api\/search$/, search],
  ['GET', /^\/api\/search\/suggestions$/, suggestions],
  ['GET', /^\/api\/stories$/, listStories],
  ['POST', /^\/api\/stories$/, createStory],
  ['DELETE', /^\/api\/stories\/(?<id>[^/]+)$/, deleteStory],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/seen$/, markStorySeen],
  ['GET', /^\/api\/notifications$/, notifications],
  ['POST', /^\/api\/notifications\/read$/, markNotificationsRead],
  ['GET', /^\/api\/threads$/, listThreads],
  ['POST', /^\/api\/threads$/, createThread],
  ['GET', /^\/api\/threads\/(?<id>[^/]+)\/messages$/, threadMessages],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/messages$/, sendMessage],
  ['POST', /^\/api\/uploads$/, upload],
  ['GET', /^\/media\/(?<key>.+)$/, serveMedia],
];

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    try {
      await ensureSchema(env);
      const url = new URL(request.url);
      for (const [method, pattern, handler] of ROUTES) {
        if (method !== request.method) continue;
        const match = pattern.exec(url.pathname);
        if (!match) continue;
        return await handler(request, env, match.groups ?? {});
      }
      return json({ error: { code: 'not_found', message: 'No such endpoint' } }, 404);
    } catch (res) {
      return error(res);
    }
  },
};
