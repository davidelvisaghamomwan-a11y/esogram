const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

const SSV_KEYS_URL = 'https://gstatic.com/admob/reward/verifier-keys.json';
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_CALLBACK_AGE_MS = 24 * 60 * 60 * 1000;
let cachedKeys = null;
let cachedKeysAt = 0;

function decodeBase64(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function derToRaw(signature) {
  // WebCrypto ECDSA expects fixed-width r||s; AdMob signs using DER encoding.
  let offset = 0;
  if (signature[offset++] !== 0x30) throw new Error('Invalid ECDSA signature');
  let sequenceLength = signature[offset++];
  if (sequenceLength & 0x80) {
    const count = sequenceLength & 0x7f;
    sequenceLength = 0;
    for (let i = 0; i < count; i++) sequenceLength = (sequenceLength << 8) | signature[offset++];
  }
  if (offset + sequenceLength !== signature.length) throw new Error('Invalid ECDSA signature length');
  const readInteger = () => {
    if (signature[offset++] !== 0x02) throw new Error('Invalid ECDSA integer');
    const length = signature[offset++];
    const value = signature.slice(offset, offset + length);
    offset += length;
    let start = 0;
    while (start < value.length - 32 && value[start] === 0) start++;
    const trimmed = value.slice(start);
    if (trimmed.length > 32) throw new Error('Invalid ECDSA integer size');
    const result = new Uint8Array(32);
    result.set(trimmed, 32 - trimmed.length);
    return result;
  };
  const r = readInteger();
  const s = readInteger();
  if (offset !== signature.length) throw new Error('Invalid ECDSA signature payload');
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}

async function getVerifierKey(keyId) {
  if (!cachedKeys || Date.now() - cachedKeysAt > 23 * 60 * 60 * 1000) {
    const response = await fetch(SSV_KEYS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!response.ok) throw new Error('AdMob verification keys unavailable');
    const data = await response.json();
    if (!Array.isArray(data.keys) || data.keys.length === 0) throw new Error('No AdMob verification keys');
    cachedKeys = new Map(data.keys.map((key) => [String(key.keyId), key.base64]));
    cachedKeysAt = Date.now();
  }
  const encoded = cachedKeys.get(String(keyId));
  if (!encoded) {
    cachedKeys = null;
    cachedKeysAt = 0;
    throw new Error('Unknown AdMob signing key');
  }
  return crypto.subtle.importKey(
    'spki',
    decodeBase64(encoded),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
}

async function verifyAdMobCallback(url) {
  const query = url.search.slice(1);
  const marker = '&signature=';
  const signatureAt = query.lastIndexOf(marker);
  if (signatureAt < 0) throw new Error('Missing signature');

  const suffix = query.slice(signatureAt + marker.length);
  const keyMarker = '&key_id=';
  const keyAt = suffix.indexOf(keyMarker);
  if (keyAt < 0 || suffix.indexOf(keyMarker, keyAt + 1) >= 0) {
    throw new Error('Missing or duplicated key id');
  }

  const signatureText = suffix.slice(0, keyAt);
  const keyId = suffix.slice(keyAt + keyMarker.length);
  if (!signatureText || !/^\d+$/.test(keyId)) {
    throw new Error('Malformed signature metadata');
  }

  // Preserve the exact raw query bytes preceding signature.
  const signedBytes = new TextEncoder().encode(query.slice(0, signatureAt));
  const key = await getVerifierKey(keyId);
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    derToRaw(decodeBase64(signatureText)),
    signedBytes
  );
}

export async function createAdRewardSession(request, env, requireUser) {
  const user = await requireUser(request, env);
  if (!env.ADMOB_REWARDED_AI) return json({ error: 'Rewarded AI ads are not configured' }, 503);
  const settings = await env.DB.prepare('SELECT hide_ads FROM ad_settings WHERE user_id = ?')
    .bind(user.id).first();
  if (settings?.hide_ads) return json({ error: 'Ads are disabled for this account' }, 403);

  const day = new Date().toISOString().slice(0, 10);
  const createdAt = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE ad_reward_sessions SET status = 'expired'
       WHERE user_id = ? AND status = 'pending' AND expires_at <= ?`
  ).bind(user.id, createdAt).run();
  const used = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM ad_rewards WHERE user_id = ? AND day = ?) +
       (SELECT COUNT(*) FROM ad_reward_sessions WHERE user_id = ? AND status = 'pending') AS total`
  ).bind(user.id, day, user.id).first();
  const limit = 5;
  if (Number(used?.total ?? 0) >= limit) {
    return json({ error: 'Daily reward limit reached' }, 429);
  }

  const pending = await env.DB.prepare(
    "SELECT id FROM ad_reward_sessions WHERE user_id = ? AND status = 'pending' LIMIT 1"
  ).bind(user.id).first();
  if (pending) return json({ error: 'A rewarded video is already in progress' }, 409);

  const sessionId = crypto.randomUUID();
  const sessionCreatedAt = new Date();
  const expiresAt = new Date(sessionCreatedAt.getTime() + SESSION_TTL_MS).toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO ad_reward_sessions
        (id, user_id, ad_unit_id, placement, status, created_at, expires_at)
       VALUES (?, ?, ?, 'ai_studio', 'pending', ?, ?)`
    ).bind(sessionId, user.id, String(env.ADMOB_REWARDED_AI), sessionCreatedAt.toISOString(), expiresAt).run();
  } catch (error) {
    if (/unique/i.test(String(error?.message ?? error))) {
      return json({ error: 'A rewarded video is already in progress' }, 409);
    }
    throw error;
  }

  return json({
    sessionId,
    customData: sessionId,
    userId: user.id,
    adUnitId: String(env.ADMOB_REWARDED_AI),
    rewardAmount: 2,
    rewardItem: 'AI_CREDITS',
    expiresAt,
  }, 201);
}

export async function getAdRewardSession(request, env, requireUser, sessionId) {
  const user = await requireUser(request, env);
  const row = await env.DB.prepare(
    'SELECT status, rewarded_at, expires_at FROM ad_reward_sessions WHERE id = ? AND user_id = ?'
  ).bind(String(sessionId ?? ''), user.id).first();
  if (!row) return json({ error: 'Reward session not found' }, 404);
  if (row.status === 'pending' && Date.parse(row.expires_at) <= Date.now()) {
    await env.DB.prepare("UPDATE ad_reward_sessions SET status = 'expired' WHERE id = ? AND status = 'pending'")
      .bind(String(sessionId)).run();
    row.status = 'expired';
  }
  const credits = await env.DB.prepare(
    'SELECT ai_credits FROM user_ad_credits WHERE user_id = ?'
  ).bind(user.id).first();
  return json({
    status: row.status,
    rewardedAt: row.rewarded_at ?? null,
    aiCredits: Number(credits?.ai_credits ?? 0),
  });
}

export async function cancelAdRewardSession(request, env, requireUser, sessionId) {
  const user = await requireUser(request, env);
  await env.DB.prepare(
    `UPDATE ad_reward_sessions SET status = 'cancelled'
       WHERE id = ? AND user_id = ? AND status = 'pending'`
  ).bind(String(sessionId ?? ''), user.id).run();
  return json({ ok: true });
}

export async function adMobRewardSsv(request, env) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const transactionId = params.get('transaction_id');
  const sessionId = params.get('custom_data');
  const userId = params.get('user_id');
  const timestamp = Number(params.get('timestamp'));
  const rewardAmount = Number(params.get('reward_amount'));
  const rewardItem = params.get('reward_item');
  const adUnitId = params.get('ad_unit');

  if (!transactionId || !sessionId || !userId || !Number.isFinite(timestamp)) {
    return json({ error: 'Missing required callback fields' }, 400);
  }
  if (Math.abs(Date.now() - timestamp) > MAX_CALLBACK_AGE_MS) {
    return json({ error: 'Expired callback' }, 400);
  }

  let verified = false;
  try {
    verified = await verifyAdMobCallback(url);
  } catch (error) {
    console.error('AdMob SSV verification failed', String(error?.message ?? error));
  }
  if (!verified) return json({ error: 'Invalid AdMob signature' }, 401);

  if (adUnitId !== String(env.ADMOB_REWARDED_AI ?? '') ||
      rewardAmount !== 2 || rewardItem !== 'AI_CREDITS') {
    return json({ error: 'Unexpected reward configuration' }, 400);
  }

  const session = await env.DB.prepare(
    `SELECT id, user_id, ad_unit_id, status, expires_at
       FROM ad_reward_sessions WHERE id = ?`
  ).bind(sessionId).first();
  if (!session || session.user_id !== userId || session.ad_unit_id !== adUnitId) {
    return json({ error: 'Reward session mismatch' }, 400);
  }
  if (session.status === 'completed') return json({ ok: true, duplicate: true });
  if (session.status !== 'pending' || Date.parse(session.expires_at) < Date.now()) {
    return json({ error: 'Reward session expired' }, 410);
  }

  const rewardedAt = new Date(timestamp).toISOString();
  const createdAt = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO user_ad_credits (user_id, ai_credits, updated_at)
       VALUES (?, 0, ?)`
    ).bind(userId, createdAt),
    env.DB.prepare(
      `INSERT OR IGNORE INTO admin_ai_credit_budget (id, ai_credits, total_earned, updated_at)
       VALUES (1, 0, 0, ?)`
    ).bind(createdAt),
    env.DB.prepare(
      `UPDATE ad_reward_sessions SET status = 'completed', transaction_id = ?, rewarded_at = ?
       WHERE id = ? AND user_id = ? AND status = 'pending' AND expires_at >= ?`
    ).bind(transactionId, rewardedAt, sessionId, userId, createdAt),
    env.DB.prepare(
      `INSERT OR IGNORE INTO ad_reward_ledger
        (transaction_id, session_id, user_id, user_credits, admin_credits, created_at)
       SELECT ?, ?, ?, 1, 1, ? WHERE changes() = 1`
    ).bind(transactionId, sessionId, userId, createdAt),
    env.DB.prepare(
      `UPDATE user_ad_credits SET ai_credits = ai_credits + 1, updated_at = ?
       WHERE user_id = ? AND changes() = 1`
    ).bind(createdAt, userId),
    env.DB.prepare(
      `UPDATE admin_ai_credit_budget SET ai_credits = ai_credits + 1,
         total_earned = total_earned + 1, updated_at = ?
       WHERE id = 1 AND changes() = 1`
    ).bind(createdAt),
    env.DB.prepare(
      `INSERT OR IGNORE INTO ad_rewards
        (id, user_id, ad_unit_id, placement, reward_type, reward_amount, day, created_at)
       SELECT ?, ?, ?, 'ai_studio', 'AI_GENERATION', 1, ?, ?
       WHERE EXISTS (SELECT 1 FROM ad_reward_ledger WHERE transaction_id = ?)`
    ).bind(transactionId, userId, adUnitId, rewardedAt.slice(0, 10), createdAt, transactionId),
  ]);

  return json({ ok: true });
}


export async function getAdminAiCreditBudget(request, env, requireModerator) {
  await requireModerator(request, env);
  const row = await env.DB.prepare(
    'SELECT ai_credits, total_earned, updated_at FROM admin_ai_credit_budget WHERE id = 1'
  ).first();
  return json({
    aiCredits: Number(row?.ai_credits ?? 0),
    totalEarned: Number(row?.total_earned ?? 0),
    updatedAt: row?.updated_at ?? null,
    allocation: { userPercent: 50, adminPercent: 50 },
  });
}
