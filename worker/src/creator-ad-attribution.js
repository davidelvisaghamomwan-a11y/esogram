const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Issues an opaque, short-lived creator attribution token.
 * The raw token is returned once and must be attached only to eligible creator-content ad requests.
 * D1 stores only its hash; no Firebase UID, username, email, or other direct identifier is sent to Google.
 */
export async function issueCreatorAdAttributionToken(request, env, user) {
  if (request.method !== 'POST') return json({ error: { code: 'method_not_allowed' } }, 405);
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS creator_ad_attribution_tokens (
    token_hash TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT
  )`).run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_creator_ad_attribution_creator ON creator_ad_attribution_tokens(creator_id, expires_at)').run();

  const token = `esg_${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;
  const tokenHash = await sha256Hex(token);
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 30 * 24 * 60 * 60 * 1000);
  await env.DB.prepare(`INSERT INTO creator_ad_attribution_tokens
    (token_hash, creator_id, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, NULL)`)
    .bind(tokenHash, user.id, createdAt.toISOString(), expiresAt.toISOString()).run();

  return json({
    attribution_token: token,
    expires_at: expiresAt.toISOString(),
    scope: 'eligible_creator_content_ad_requests_only',
  }, 201);
}

export async function resolveCreatorAttributionToken(env, token) {
  if (typeof token !== 'string' || !/^esg_[a-f0-9]{64}$/.test(token)) return null;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS creator_ad_attribution_tokens (
    token_hash TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT
  )`).run();
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(`SELECT creator_id FROM creator_ad_attribution_tokens
    WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?`)
    .bind(tokenHash, new Date().toISOString()).first();
  return row?.creator_id || null;
}
